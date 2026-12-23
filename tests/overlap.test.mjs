import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { CHROME, openBrowser } from './browser.mjs';

/* 单独打开课页（不经过阅读页），手机和电脑上都不能有字压字。压没压只有排出版来才知道，所以真开一个 Chrome 量。
   平时量有代表性的十几页，几秒钟。改了 nav-inject.js、i18n.js 或 lesson.css，把一千四百多页全量一遍（几分钟）：
   OVERLAP=all node --test tests/overlap.test.mjs */
const slides = new URL('../slides/', import.meta.url);
const SAMPLE = [
  ...['learn-5', '12-20', 'roadmap', 'llm-story'].flatMap(f => ['', '.en', '.ko'].map(lang => f + lang + '.html')),   // 普通课页、第一行最靠上的、选路页、幻灯片页
  'aic-listing-1.html'   // 正文后面还跟着「知识点关联」
];
const PAGES = process.env.OVERLAP === 'all'
  ? readdirSync(slides).filter(f => f.endsWith('.html') && /<script[^>]*src="nav-inject\.js/.test(readFileSync(new URL(f, slides), 'utf8')))
  : SAMPLE;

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
  for (let i = 0; i < 40 && !$('#nav-pv'); i++) await wait(25);
  /* 有些段落滚到才显出来：先从头滚到尾，再让动画都停在最后一帧 */
  for (let y = 0; y < scroller.scrollHeight; y += innerHeight * 0.8) { go(y); await wait(20); }
  document.head.insertAdjacentHTML('beforeend', '<style>*, ::before, ::after { transition: none !important; animation-duration: .001s !important; animation-delay: 0s !important; }</style>');
  go(0); await wait(100);

  const bad = [], max = scroller.scrollHeight - innerHeight;
  const bar = $('#nav-top-bar'), lang = $('#lang-switcher .ls-btn'), icp = $('#wa-icp-bar'), visitors = $('#nav-pv');
  const box = el => el.getBoundingClientRect(), across = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left), down = (a, b) => Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  const hits = (a, b) => across(a, b) > 1 && down(a, b) > 1;
  /* 点它正中间，点到的是不是它自己 */
  const clickable = el => { const b = box(el); return el.contains(document.elementFromPoint((b.left + b.right) / 2, (b.top + b.bottom) / 2)); };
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

  /* 顶栏：和语言菜单不叠，两个链接都点得到，停在最上面时不盖正文第一行 */
  if (hits(box(bar), box(lang))) bad.push('顶栏和语言菜单叠了 ' + Math.round(across(box(bar), box(lang))) + ' 像素');
  for (const a of bar.querySelectorAll('a')) if (!clickable(a)) bad.push('顶栏的「' + a.textContent.trim() + '」点不到');
  if (!visitors) bad.push('顶栏没等到访问人数，这一页没按真站的样子量');
  else if (box(visitors).width && box(visitors).right > box(bar).right) bad.push('访问人数被切掉一截');
  for (const line of lines) if (hits(box(bar), line) || hits(box(lang), line)) bad.push('顶上的浮条压住了「' + line.text + '」');

  /* 备案号：浮在屏幕上的，滚到哪都不能压字；跟着页面走的，不能和字挤在一起。滚到底两个号都要点得到 */
  const floats = getComputedStyle(icp).position === 'fixed';
  const under = lines.filter(line => floats ? across(box(icp), line) > 1 && line.bottom - 1 > box(icp).top && line.top - max < box(icp).bottom - 1 : hits(box(icp), line));
  if (under.length) bad.push('备案号会压住 ' + under.length + ' 行字，如「' + under.at(-1).text + '」');
  go(scroller.scrollHeight);   // 有的课页会自己越演越长：滚到底就马上看，中间不等
  const numbers = [...icp.querySelectorAll('a')];
  if (numbers.length !== 2 || !numbers.every(clickable)) bad.push('滚到底，两个备案号没有都露出来、点得到');

  /* 选路页：左边的篇章名和右边的课名不叠 */
  const map = lines.filter(line => line.map);
  map.forEach((a, i) => map.slice(i + 1).forEach(b => { if (a.node !== b.node && hits(a, b)) bad.push('选路页「' + a.text + '」和「' + b.text + '」叠了'); }));
  return bad;
}

let browser;
after(() => browser?.close());
const inChrome = (name, fn) => test(name, { skip: !CHROME && '没找到 Chrome' }, async t => {
  try { browser ??= await openBrowser(); } catch (e) { return t.skip(e.message); }
  await fn();
  assert.deepEqual(browser.outside, [], '有请求漏到了外网，会把线上访客数加 1');
});

for (const width of [390, 1280]) inChrome(`单独打开课页，宽 ${width}：备案号、顶栏、选路页都没有字压字`, async () => {
  const todo = [...PAGES], found = [];
  await Promise.all(Array.from({ length: 6 }, async () => {
    const tab = await browser.tab(BEFORE);
    for (let page; (page = todo.shift());) for (const what of await tab.run('slides/' + page, width, look)) found.push(`${page}: ${what}`);
  }));
  assert.deepEqual(found.sort(), []);
});

inChrome('换一部字体更宽的手机，语言按钮变宽了，顶栏照样让得开', async () => {
  const wide = `document.addEventListener('DOMContentLoaded', () => document.head.insertAdjacentHTML('beforeend', '<style>#lang-switcher .ls-btn { letter-spacing: 8px; }</style>'));`;
  const tab = await browser.tab(BEFORE + wide);
  assert.deepEqual(await tab.run('slides/learn-5.en.html', 390, look), []);
});
