import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { get } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CHROME, openBrowser, serve } from './browser.mjs';

/* 单独打开课页（不经过阅读页），手机和电脑上都不能有字压字。压没压只有排出版来才知道，所以真开一个 Chrome 量。
   平时量有代表性的二十几页。改了 nav-inject.js、i18n.js 或 lesson.css，找台闲着的机器把一千四百多页全量一遍，要跑很久：
   OVERLAP=all node --test tests/overlap.test.mjs */
const slides = new URL('../slides/', import.meta.url);
const SAMPLE = [
  ...['learn-5', '12-20', 'roadmap', 'llm-story', '1-2-vocab'].flatMap(f => ['', '.en', '.ko'].map(lang => f + lang + '.html')),   // 普通课页、第一行最靠上的、选路页、幻灯片页、画布比一屏长的幻灯片页
  'algo-8.en.html',   // 翻页条上的课名最长，折成四行
  'aic-listing-1.html', 'aic-case-4.html',   // 正文后面还跟着「知识点关联」；后一页的正文末尾自己也有链接
  'zero-5.html', 'zero-q-token.ko.html', 'summary-2.en.html', 'summary-final.en.html', 'opc-final.ko.html', 'vector-db-1.ko.html', 'vector-db-4.html'   // 开头淡入得晚，全量时被量早过
];
const PAGES = process.env.OVERLAP === 'all'
  ? readdirSync(slides).filter(f => f.endsWith('.html') && /<script[^>]*src="nav-inject\.js/.test(readFileSync(new URL(f, slides), 'utf8')))
  : SAMPLE;

/* 每个尺寸管一处分界：手机；横过来的手机；窄屏版式最宽处；竖着的平板；访问人数刚显示出来，顶栏最挤；电脑；最窄的手机横过来，翻页条和备案号挨得最近 */
const SIZES = [[390, 844], [667, 375], [768, 1024], [820, 1180], [961, 800], [1280, 800], [568, 320]];

/* 按登录后的样子看。访问人数在真站上是联网取来的，会把顶栏撑宽，这里给个位数多的假数 */
const BEFORE = `
  localStorage.setItem('xa_auth', '1');
  sessionStorage.setItem('slide_rotate_mask_dismissed', '1');
  window.WA = { ready: Promise.resolve(), track() {} };
  window.WA_CONFIG = { supabaseUrl: 'http://127.0.0.1:9', supabaseAnonKey: 'x' };
  const realFetch = window.fetch;
  window.fetch = (url, ...rest) => /\\/pv_hit$/.test(url) ? Promise.resolve(new Response('{"total":1234567,"month":45678,"today":3210}')) : realFetch(url, ...rest);`;

/* 在页面里跑：返回这一页的毛病，一条一句话 */
async function look() {
  const $ = s => document.querySelector(s), wait = ms => new Promise(ok => setTimeout(ok, ms)), scroller = document.scrollingElement;
  const go = y => scrollTo({ top: y, behavior: 'instant' });
  /* 等画面真画过一次。只等多少毫秒的话，机器一忙就量早了，字还是透明的 */
  const frame = () => new Promise(ok => requestAnimationFrame(() => setTimeout(ok)));
  for (let i = 0; i < 400 && !$('#nav-pv'); i++) await wait(25);
  /* 有些段落滚到才显出来：先从头滚到尾，再把动画都推到最后一帧 */
  for (let y = 0; y < scroller.scrollHeight; y += innerHeight * 0.8) { go(y); await frame(); }
  document.head.insertAdjacentHTML('beforeend', '<style>*, ::before, ::after { transition: none !important; }</style>');
  go(0); await frame(); await frame();
  for (const a of document.getAnimations()) try { a.finish(); } catch { /* 一直循环的没有最后一帧 */ }
  go(0);   // 有的课页边演边自己滚，量之前再回一次顶，往下到量完中间不等

  const bad = [], max = scroller.scrollHeight - innerHeight;
  const bar = $('#nav-top-bar'), lang = $('#lang-switcher .ls-btn'), icp = $('#wa-icp-bar'), visitors = $('#nav-pv');
  const box = el => el.getBoundingClientRect(), across = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left), down = (a, b) => Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  const hits = (a, b) => across(a, b) > 1 && down(a, b) > 1;
  /* 点它（折了行就点第一行）正中间，点到的是不是它自己 */
  const clickable = el => { const b = el.getClientRects()[0]; return !!b && el.contains(document.elementFromPoint((b.left + b.right) / 2, (b.top + b.bottom) / 2)); };
  /* 正文里看得见的每一行字在哪（光是标点的不算）；自己滚动、自己裁掉的地方只算露出来的部分 */
  const lines = [], walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node; (node = walker.nextNode());) {
    const el = node.parentElement;
    if (!/[\p{L}\p{N}]/u.test(node.data) || el.closest('#nav-top-bar, #lang-switcher, #wa-icp-bar, #slide-nav, #slide-nav-trigger, #slide-rotate-mask, script, style, noscript') || !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
    const range = document.createRange(); range.selectNodeContents(node);
    for (const r of range.getClientRects()) {
      const line = { left: r.left, top: r.top, right: r.right, bottom: r.bottom, node, text: node.data.trim().slice(0, 20), map: el.closest('.bd-map') };
      for (let p = el; p !== document.body; p = p.parentElement) if (getComputedStyle(p).overflow !== 'visible') { const c = box(p); line.left = Math.max(line.left, c.left); line.top = Math.max(line.top, c.top); line.right = Math.min(line.right, c.right); line.bottom = Math.min(line.bottom, c.bottom); }
      if (line.right - line.left > 1 && line.bottom - line.top > 1) lines.push(line);
    }
  }

  if (lines.length < 3) bad.push('只找到 ' + lines.length + ' 行字，这一页等于没量');

  /* 顶栏：和语言菜单不叠，两个链接都点得到，停在最上面时不盖正文第一行 */
  if (hits(box(bar), box(lang))) bad.push('顶栏和语言菜单叠了 ' + Math.round(across(box(bar), box(lang))) + ' 像素');
  for (const a of bar.querySelectorAll('a')) if (!clickable(a)) bad.push('顶栏的「' + a.textContent.trim() + '」点不到');
  if (!visitors) bad.push('顶栏没等到访问人数，这一页没按真站的样子量');
  else if (box(visitors).width && box(visitors).right > box(bar).right) bad.push('访问人数被切掉一截');
  for (const line of lines) if (hits(box(bar), line) || hits(box(lang), line)) bad.push('顶上的浮条压住了「' + line.text + '」');

  /* 备案号：浮在屏幕上的，滚到哪都不能压字；跟着页面走的，不能和字挤在一起 */
  const floats = getComputedStyle(icp).position === 'fixed';
  const under = lines.filter(line => floats ? across(box(icp), line) > 1 && line.bottom - 1 > box(icp).top && line.top - max < box(icp).bottom - 1 : hits(box(icp), line));
  if (under.length) bad.push('备案号会压住 ' + under.length + ' 行字，如「' + under.at(-1).text + '」');

  /* 翻页条也弹出来，滚到底：两个备案号都要点得到。有的课页会自己越演越长，滚完马上看，中间不等 */
  $('#slide-nav')?.classList.add('visible'); go(scroller.scrollHeight);
  const numbers = [...icp.querySelectorAll('a')];
  if (numbers.length !== 2 || !numbers.every(clickable)) bad.push('滚到底，两个备案号没有都露出来、点得到');
  /* 反过来，备案号也不能挡住翻页条。翻页条多宽看字体，先撑到最宽：两样叠着的地方，每一点都得是翻页条在上面 */
  const pager = $('#slide-nav');
  if (pager) {
    /* 翻页条上的课名和页码，字都要在自己那一格里，整条都要在屏幕里 */
    for (const cell of pager.querySelectorAll('.snav-btn, .snav-info')) {
      const words = document.createRange(); words.selectNodeContents(cell);
      if (box(words).left < box(cell).left - 1 || box(words).right > box(cell).right + 1) bad.push('翻页条上的「' + cell.textContent.trim() + '」被切掉一截');
    }
    if (box(pager).left < 0 || box(pager).right > innerWidth) bad.push('翻页条伸出了屏幕');
    pager.style.width = '100vw';
    const a = box(icp), b = box(pager); let blocked = false;
    for (let x = Math.max(a.left, b.left); x < Math.min(a.right, b.right); x += 4) for (let y = Math.max(a.top, b.top); y < Math.min(a.bottom, b.bottom); y += 4) {
      const layers = document.elementsFromPoint(x, y), level = el => layers.findIndex(layer => el.contains(layer));
      if (level(icp) >= 0 && level(pager) > level(icp)) blocked = true;
    }
    if (blocked) bad.push('备案号挡住了翻页条的按钮');
    pager.style.width = '';
  }
  /* 正文、「知识点关联」各自的最后一个链接，滚过去要点得到 */
  for (const part of ['.lesson', '.aic-rel']) {
    const last = [...document.querySelectorAll(part + ' a[href]')].filter(a => a.checkVisibility()).at(-1);
    last?.scrollIntoView({ block: 'center', behavior: 'instant' });
    if (last && !clickable(last)) bad.push('最后一个链接「' + last.textContent.trim().slice(0, 20) + '」滚过去也点不到');
  }

  /* 选路页：左边的篇章名和右边的课名不叠 */
  const map = lines.filter(line => line.map);
  map.forEach((a, i) => map.slice(i + 1).forEach(b => { if (a.node !== b.node && hits(a, b)) bad.push('选路页「' + a.text + '」和「' + b.text + '」叠了'); }));
  return bad;
}

let browser;
after(() => browser?.close());
/* 没装 Chrome 的机器跳过；GitHub 上不许跳过，装了却起不来也算没过，不然等于没查 */
const inChrome = (name, fn) => test(name, { skip: !CHROME && !process.env.CI && '没装 Chrome' }, async () => {
  browser ??= await openBrowser();
  await fn();
  assert.deepEqual(browser.outside, [], '有请求漏到了外网，会把线上访客数加 1');
});

for (const size of SIZES) inChrome(`单独打开课页，${size.join('×')}：备案号、顶栏、选路页都没有字压字，翻页条不切字`, async () => {
  const tab = await browser.tab(BEFORE), found = [];   // 只开一个标签页，一页一页量，不抢电脑
  for (const page of PAGES) for (const what of await tab.run('slides/' + page, size, look)) found.push(`${page}: ${what}`);
  assert.deepEqual(found, []);
});

inChrome('没登录、正文被登录门挡住时，备案号照样露得出来', async () => {
  const tab = await browser.tab(BEFORE + `localStorage.removeItem('xa_auth');`), found = [];
  const gated = `async () => document.querySelector('.wa-gatepage') ? (${look})() : ['登录门没出来，等于没量']`;
  for (const page of ['12-20.en.html', '1-2-vocab.html']) for (const size of [SIZES[0], SIZES[3], SIZES[5]]) for (const what of await tab.run('slides/' + page, size, gated)) found.push(`${page} ${size.join('×')}: ${what}`);
  assert.deepEqual(found, []);
});

inChrome('词表页一步步演下去，画布变长变短，备案号一直跟在它后面', async () => {
  const tab = await browser.tab(BEFORE), found = [];
  const played = clicks => `async () => {
    for (let i = 0; i < ${clicks}; i++) document.querySelector('#next-btn').click();
    const bad = await (${look})(), gap = document.querySelector('#wa-icp-bar').getBoundingClientRect().top - document.querySelector('.slide-container').getBoundingClientRect().bottom;
    return Math.abs(gap) > 20 ? [...bad, '备案号离画布底边 ' + Math.round(gap) + ' 像素'] : bad;
  }`;
  for (const size of [SIZES[0], SIZES[3]]) for (const clicks of [1, 2, 3]) for (const what of await tab.run('slides/1-2-vocab.html', size, played(clicks))) found.push(`${size.join('×')} 第 ${clicks + 1} 步: ${what}`);
  assert.deepEqual(found, []);
});

/* 在页面里跑：这几样东西各摆在哪 */
async function where() {
  for (let i = 0; i < 400 && !document.querySelector('#nav-pv'); i++) await new Promise(ok => setTimeout(ok, 25));
  for (let i = 0; i < 3; i++) await new Promise(ok => requestAnimationFrame(() => setTimeout(ok)));
  return ['#nav-top-bar', '#lang-switcher', '#wa-icp-bar', '.slide, .slide-container, .lesson'].map(s => {
    const b = document.querySelector(s).getBoundingClientRect();
    return s + ' ' + [b.left, b.top, b.right, b.bottom].map(Math.round);
  });
}
inChrome('平板转个屏，和直接那样打开摆得一样', async () => {
  const tab = await browser.tab(BEFORE), up = [820, 1180], flat = [1180, 820];
  for (const page of ['12-20.en.html', '1-2-vocab.html', 'llm-story.html']) for (const [size, from] of [[up, flat], [flat, up]])   // 都是摆好就不动的页
    assert.deepEqual(await tab.run('slides/' + page, size, where, from), await tab.run('slides/' + page, size, where), `${page} 从 ${from.join('×')} 转到 ${size.join('×')}`);
});

inChrome('页面开着时语言按钮变宽了（换了字体、调大字号），顶栏照样让得开', async () => {
  const tab = await browser.tab(BEFORE);
  const widened = `async () => {
    for (let i = 0; i < 3; i++) await new Promise(ok => requestAnimationFrame(() => setTimeout(ok)));   // 先照原来的宽度摆好，再变宽
    document.head.insertAdjacentHTML('beforeend', '<style>#lang-switcher .ls-btn { letter-spacing: 8px; }</style>');
    return (${look})();
  }`;
  assert.deepEqual(await tab.run('slides/learn-5.en.html', SIZES[0], widened), []);
});

test('检查用的本地小服务只给仓里的文件，快捷方式指到仓外也不给', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'study-serve-')), repo = join(dir, 'repo');
  await mkdir(repo); await writeFile(join(repo, 'in.html'), '仓里'); await writeFile(join(dir, 'out.html'), '仓外'); await symlink(join(dir, 'out.html'), join(repo, 'link.html'));
  const server = await serve(repo);
  const ask = path => new Promise((ok, bad) => get({ host: '127.0.0.1', port: server.address().port, path }, res => { res.resume(); ok(res.statusCode); }).on('error', bad));
  try { assert.deepEqual(await Promise.all(['/in.html', '/link.html', '/../out.html', '/..%2fout.html', '/%E0%A4%A'].map(ask)), [200, 404, 404, 404, 404]); }
  finally { server.close(); await rm(dir, { recursive: true }); }
});
