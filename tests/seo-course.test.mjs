import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import vm from 'node:vm';
import { OLD_SEO } from './old-seo.mjs';

/* 「SEO 与 GEO」中文 18 讲、英文韩文旧 6 讲。上游哪天补齐译文，这里会报错：
   那时把 nav-inject.js 的 SEO_OLD、seo_heads.py 的 OLD_SEO 和这份测试一起收掉 */
const at = f => new URL('../' + f, import.meta.url), read = f => readFileSync(at(f), 'utf8');
const named = (file, lang) => lang === 'zh' ? file : file.replace('.html', `.${lang}.html`);
const nav = read('slides/nav-inject.js');
const cut = (from, to) => { const i = nav.indexOf(from), j = nav.indexOf(to, i); assert.ok(i >= 0 && j > i, 'nav-inject.js 里找不到：' + from); return nav.slice(i, j); };
const plain = x => JSON.parse(JSON.stringify(x));

function course(lang) {
  const context = { location: { search: '' }, localStorage: { getItem: () => null, setItem() {} } };
  context.window = context;
  vm.runInNewContext(read(`slides/course-data${lang === 'zh' ? '' : '.' + lang}.js`), context);
  return context.COURSE;
}
const files = part => part.topics.flatMap(t => t.lessons.map(l => l.file));
const seo = lang => plain(files(course(lang).parts.find(p => p.id === 'p-seo')));
const base = lang => plain(course(lang).parts.filter(p => (p.track || 'base') === 'base').flatMap(files));

/* 顺序表和英韩那段替换真跑一遍 */
const ORDER = cut('const SLIDE_ORDER', '// 嵌入模式'), SWAP = cut('const SEO_OLD', '// Cloudflare Pages');
const run = (lang, more, extra = {}) => { const context = { I18N: { lang, baseFile: f => f.replace(/\.(en|ko)\.html$/, '.html') }, ...extra }; context.window = context; vm.runInNewContext(ORDER + SWAP + more, context); return context; };
const order = lang => plain(run(lang, ';window.out = SLIDE_ORDER').out);

/* 没登录的人直接打开这一页，会不会出登录卡 */
function gated(lang, file) {
  let card = false;
  run(lang, cut('(function () {\n  if (EMBED_MODE) return; // 阅读器 iframe 内由外壳闸管', '// ── WaytoAIC 访问人数'), {
    EMBED_MODE: false, WA_normFile: f => f, COURSE: course('zh'), WA: { track() {} }, setTimeout() {},
    location: { pathname: '/slides/' + named(file, lang) }, localStorage: { getItem: () => null },
    document: { createElement: () => ({}), head: { appendChild() {} }, body: { insertBefore() { card = true; } } },
  });
  return card;
}

test('英文、韩文还是旧 6 讲：三处名单一致，上下节的名字和先后照旧，每一页都在', () => {
  assert.equal(seo('zh').length, 18);
  for (const lang of ['en', 'ko']) {
    assert.deepEqual(seo(lang), OLD_SEO, lang + ' 目录和 seo_heads.py 的 OLD_SEO');
    const now = order(lang);
    assert.deepEqual(now.filter(s => OLD_SEO.includes(s.file)).map(s => s.title), ['为什么没人来', 'SEO 最低可行清单', 'GEO 让 AI 引用你', '拆本站真实改造', '一个人的优先级', '被搜到验收清单'], lang);
    const rest = list => list.filter(f => !/^exam-[67]\.html$/.test(f));   // 考试 6、7 两页，英韩目录里原来就和上下节的先后反着
    assert.deepEqual(rest(now.map(s => s.file)), ['llm-story.html', ...rest(base(lang))], lang + ' 上下节和目录');
    assert.deepEqual(now.filter(s => !existsSync(at('slides/' + named(s.file, lang)))), [], lang + ' 上下节里打不开的页');
  }
  assert.deepEqual(order('zh').filter(s => /^(seo|geo)-/.test(s.file)).map(s => s.file), seo('zh'));
});

test('免费的是新课头两讲；英文、韩文旧课的头两讲照旧免费；页头写的和实际一样', () => {
  const FREE = { zh: ['seo-basics-tdk.html', 'seo-basics-onpage.html'], en: ['seo-1.html', 'seo-2.html'], ko: ['seo-1.html', 'seo-2.html'] };
  for (const [lang, free] of Object.entries(FREE)) for (const file of seo(lang)) {
    const open = free.includes(file), page = named(file, lang);
    assert.equal(gated(lang, file), !open, page + ' 的登录卡');
    const says = [...read('slides/' + page).split('</head>')[0].matchAll(/"isAccessibleForFree"\s*:\s*"?(\w+)/g)].map(m => m[1].toLowerCase());
    assert.ok(says.length && says.every(v => v === String(open)), `${page} 的页头写着 ${says}`);
  }
});

test('每章头两节免费，正文里不能又截一段', () => {
  const cutShort = course('zh').parts.filter(p => !p.prologue && !p.freeAll).flatMap(p => files(p).slice(0, 2)).filter(f => /class="[^"]*\bpaywall-locked\b/.test(read('slides/' + f)));
  assert.deepEqual(plain(cutShort), []);
});

test('同名不同课的 6 页，中文和英韩互不声明译文；英韩之间照旧', () => {
  const says = page => [...read('slides/' + page).split('</head>')[0].matchAll(/hreflang="([^"]+)"/g)].map(m => m[1]).sort();
  for (const file of OLD_SEO) {
    assert.deepEqual(says(file), ['x-default', 'zh-CN'], file);
    for (const lang of ['en', 'ko']) assert.deepEqual(says(named(file, lang)), ['en', 'ko'], named(file, lang));
  }
});

test('英文、韩文旧课之间的链接留在本语言，不跳到已经换掉的中文课', () => {
  for (const lang of ['en', 'ko']) for (const file of OLD_SEO)
    assert.deepEqual([...read('slides/' + named(file, lang)).matchAll(/href="((?:seo|geo)-[\w-]+\.html)/g)].map(m => m[1]), [], named(file, lang));
});

test('全章目录页列的课和目录一样；18 讲都能回到它；两张辅助页有本站顶栏和备案号', () => {
  const guide = read('slides/seo-guide.html');
  assert.deepEqual([...guide.matchAll(/class="sc-guide-card" href="([^"]+)"/g)].map(m => m[1]), seo('zh'));
  for (const file of seo('zh')) assert.match(read('slides/' + file), /href="seo-guide\.html"/, file);
  for (const page of ['seo-guide.html', 'seo-gallery.html']) assert.match(read('slides/' + page), /src="i18n\.js[^>]*>[\s\S]*src="nav-inject\.js/, page);
});

/* 上游的配图有的单张 1.5 MB，手机上要等很久：页面里放 -small.webp，点开再看原图 */
test('页面上直接显示的图，单张不超过 400 KB', () => {
  const heavy = new Set();
  for (const page of readdirSync(at('slides/')).filter(f => f.endsWith('.html')))
    for (const [, src] of read('slides/' + page).matchAll(/<img\b[^>]*?\ssrc="([^"?#$]+)"/g))
      if (!/^(https?:|data:|\/)/.test(src) && existsSync(at('slides/' + src)) && statSync(at('slides/' + src)).size > 400 * 1024) heavy.add(`${page} ${src}`);
  assert.deepEqual([...heavy], []);
});

/* 运维仓 D29：线上页面不写整理过程。上游原来有「重新生成并替换为小狗」「保留作者的老号经历」这类话，同步要是带回来，这里会报错 */
test('两张辅助页和各讲的简介不写整理过程；目录、课页、全章目录页的简介是同一句', () => {
  for (const page of ['seo-guide.html', 'seo-gallery.html']) assert.doesNotMatch(read('slides/' + page), /重新生成|小黑|双眼睁开|素材位置|docs\//, page);
  const guide = read('slides/seo-guide.html');
  for (const { file, desc } of course('zh').parts.find(p => p.id === 'p-seo').topics.flatMap(t => t.lessons)) {
    assert.doesNotMatch(desc, /原文|保留|作者列出/, file);
    assert.ok(guide.includes(desc), file + ' 在全章目录页');
    assert.ok(read('slides/' + file).split('</head>')[0].split(desc).length > 3, file + ' 的页头');
  }
});

test('分享图不用带收入设问的封面和别人的主页截图', () => {
  for (const file of seo('zh')) assert.doesNotMatch(read('slides/' + file).split('</head>')[0], /2110342528948113829\/01-cover|2108374618365108603\/02\.png/, file);
});

/* 下方切换条左右各放一个课名。2026-12-23 量过：两个名字加起来 48 格（汉字算两格）在 1280 宽还是一行，60 格就折行了 */
test('下方切换条的前后两个课名加起来不超过 48 格', () => {
  const cells = t => [...(t || '')].reduce((n, c) => n + (c.charCodeAt(0) > 255 ? 2 : 1), 0);
  const list = order('zh');
  assert.deepEqual(list.map((s, i) => [s.file, cells(list[i - 1]?.title) + cells(list[i + 1]?.title)]).filter(r => r[1] > 48), []);
});
