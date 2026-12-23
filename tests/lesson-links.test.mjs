import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import vm from 'node:vm';

/* 单独打开英文、韩文课页时，正文里的课程链接要到同一种语言的页。nav-inject.js 里那一段在这里真跑，不用浏览器 */
const slides = new URL('../slides/', import.meta.url), read = f => readFileSync(new URL(f, slides), 'utf8');
const SITE = 'https://study.waytoaic.com/slides/', LANGS = ['en', 'ko'];
const nav = read('nav-inject.js');
/* 顺序表，和紧跟着的那一段：英文、韩文页里「SEO 与 GEO」换回旧 6 讲 */
const order = nav.match(/const SLIDE_ORDER = \[\n[\s\S]*?\n\];/)[0].replace('const ', 'var ') + '\n' + nav.match(/\nconst SEO_OLD = [\s\S]*?\nif \(SEO_OLD\.length\) \{\n[\s\S]*?\n\}\n/)[0];
const block = nav.match(/\n(\(function \(\) \{\n  if \(I18N\.lang === 'zh'\) return;\n[\s\S]*?\n\}\)\(\);)/)[1];

/* 阅读页框里点课程链接，交给外壳换课的那一段 */
const handover = nav.match(/\n(\(function \(\) \{\n  if \(!EMBED_MODE\) return;\n\n  \/\/ 只接管[\s\S]*?\n\}\)\(\);)/)[1];

class Link {
  constructor(href, { menu = false, tag = 'a' } = {}) { this.attrs = { href }; this.menu = menu; this.tag = tag; this.writes = 0; }
  getAttribute(k) { return this.attrs[k] ?? null; }
  setAttribute(k, v) { this.attrs[k] = v; this.writes++; }
  matches(sel) { assert.equal(sel, 'a[href]'); return this.tag === 'a'; }
  querySelectorAll() { return []; }
  closest(sel) { return sel === '#lang-switcher' ? (this.menu ? {} : null) : this; }
  get href() { return this.attrs.href; }
}
/* 跑那一段。links 是页面里一开始就有的链接；返回的 added 模拟页内脚本后来画出一块内容，changed 模拟改了某个链接的地址，click 模拟在阅读页框里点 */
function run(lang, links, embed = false) {
  const i18n = {}, clicks = [], top = { location: { hash: '' } }; let seen;
  vm.runInNewContext(read('i18n.js'), { window: i18n, location: { pathname: '/slides/x' + (lang === 'zh' ? '' : '.' + lang) + '.html', search: '?embed=1' }, document: {}, navigator: {} });
  class MutationObserver {
    constructor(fn) { this.fn = fn; }
    observe(root, opt) { assert.equal(root, 'html'); assert.ok(opt.childList && opt.subtree && opt.attributes); assert.deepEqual([...opt.attributeFilter], ['href']); seen = this.fn; }
  }
  const document = { documentElement: 'html', querySelectorAll: () => links, addEventListener: (type, fn) => type === 'click' && clicks.push(fn) };
  vm.runInNewContext([order, handover, block].join('\n'), { I18N: i18n.XUEAI_I18N, EMBED_MODE: embed, window: { top }, document, MutationObserver, encodeURIComponent });
  return {
    added: (...nodes) => seen && seen([{ type: 'childList', addedNodes: nodes }]),
    changed: a => seen && seen([{ type: 'attributes', target: a }]),
    click(a) { let kept = true; clicks.forEach(fn => fn({ target: a, button: 0, defaultPrevented: false, preventDefault() { kept = false; } })); return { hash: top.location.hash, kept }; }
  };
}
const after = (lang, href, opt) => { const a = new Link(href, opt); run(lang, [a]); return a.href; };

const decode = s => s.replace(/&#(?:x([\da-f]+)|(\d+));?/gi, (_, hex, dec) => String.fromCodePoint(hex ? parseInt(hex, 16) : +dec)).replace(/&amp;/g, '&');
/* 取出每个 <tag> 的某个属性：双引号、单引号、不带引号都认，前面别的属性里带 > 也不会断 */
const attrs = (html, tag, name) => [...html.matchAll(new RegExp(`<${tag}(?=[\\s/])(?:"[^"]*"|'[^']*'|[^>"'])*?[\\s"'/]${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, 'gi'))].map(m => decode(m[1] ?? m[2] ?? m[3]));
/* 按浏览器的规则看这一页载入了 nav-inject.js 没有，不管地址怎么写、后面带不带 ?v= */
const loadsNav = html => attrs(html, 'script', 'src').some(s => { try { const u = new URL(s, SITE + 'x.html'); return u.origin + u.pathname === SITE + 'nav-inject.js'; } catch { return false; } });
/* 不载入它的只有这几页：两个跳转页、阅读页外壳、登录提示页、两个演示台、作品页和登记页。别的英文、韩文页都要查到，多一页少一页都报错 */
const NO_NAV = ['dsh-playground', 'home', 'index', 'learn', 'locked', 'oss-playground', 'projects', 'projects-submit'];
/* 页面里所有可能成为课程链接的地址：标签里写着的，和页内脚本拿来画链接的 'learn-24.html' 这种字样 */
const addresses = html => {
  const body = html.slice(html.indexOf('<body'));
  const tags = attrs(body, 'a', 'href');
  const words = [...body.matchAll(/(["'`])((?:\.\/)?[\w-]+\.html(?:[?#][^"'`\s]*)?)\1/g)].map(m => m[2]);
  return [...new Set([...tags, ...words])];
};
/* 这个地址按浏览器的规则指到本站哪个中文课页，它在这种语言里该是哪一页；不该换的回 null */
const wanted = (href, page, lang) => {
  let u; try { u = new URL(href, SITE + page); } catch { return null; }
  const file = decodeURIComponent(u.pathname).slice('/slides/'.length), part = u.hash.slice(1), own = f => f.replace(/\.html$/, `.${lang}.html`);
  if (!u.href.startsWith(SITE) || !/^[\w-]+\.html$/.test(file) || !existsSync(new URL(own(file), slides))) return null;
  if (file === 'learn.html' && part && !existsSync(new URL(own(part), slides))) return null;
  return SITE + own(file) + u.search + u.hash;
};

test('英文、韩文课页里每个有译文的课程链接，不管怎么写，都到同一种语言的页', () => {
  assert.deepEqual(addresses(`<body><a href="a.html"><a class=x href='./b.html#c'><a href=d.html><a HREF="learn-&#50;4.html"><a title="1 > 0" href="f.html"><a data-href="g"><script>x('e.html')</script>`), ['a.html', './b.html#c', 'd.html', 'learn-24.html', 'f.html', 'e.html'], '取地址的办法漏了写法');
  for (const src of ['"nav-inject.js?v=1"', "'nav-inject.js'", 'nav-inject.js', '"./nav-inject.js?v=1"', '"/slides/nav-inject.js"', `"${SITE}nav-inject.js#x"`, '" nav-inject.js "']) assert.ok(loadsNav(`<script defer src=${src}></script>`), `认不出 ${src}`);
  for (const no of ['<script src="i18n.js"></script>', '<script src="../nav-inject.js"></script>', '<script data-src="nav-inject.js"></script>', '<a href="nav-inject.js">']) assert.ok(!loadsNav(no), no);
  for (const lang of LANGS) {
    const all = readdirSync(slides).filter(f => f.endsWith(`.${lang}.html`)), pages = all.filter(f => loadsNav(read(f)));
    assert.deepEqual(all.filter(f => !pages.includes(f)).sort(), NO_NAV.map(n => `${n}.${lang}.html`).sort(), '没查到的页和说好的不一样');
    let changed = 0;
    for (const page of pages) {
      const html = read(page), before = addresses(html), links = before.map(h => new Link(h));
      run(lang, links);
      links.forEach((a, i) => {
        const to = wanted(before[i], page, lang);
        if (to) { assert.equal(new URL(a.href, SITE + page).href, to, `${page} 里的 ${before[i]}`); changed++; }
        else assert.equal(a.href, before[i], `${page} 里的 ${before[i]} 不该换`);
      });
    }
    assert.ok(changed > 300, `${lang} 只换了 ${changed} 处`);
  }
});

/* 页面里有 <base href> 时，learn-24.html 这种地址就不再从课页所在目录算起，可能指到外站，那时不能换。现在一页都没有；以后哪页带进来，这里先报错，再去改 nav-inject.js */
const usesBase = s => /<base(?=[\s/>])|createElement\(\s*["'`]base["'`]/i.test(s);
test('课页和页面脚本里都没有 <base>，链接一律从课页所在目录算起', () => {
  for (const yes of ['<base href="https://example.com/">', '<BASE target=_top>', '<base/>', "document.createElement('base')"]) assert.ok(usesBase(yes), yes);
  for (const no of ['<basefont>', '<a href="1-2-base.html">Base</a>', '&lt;base&gt;']) assert.ok(!usesBase(no), no);
  assert.deepEqual(readdirSync(slides).filter(f => /\.(html|js)$/.test(f) && usesBase(read(f))), []);
});

test('换过去的页都在：全站每个中文页都试一遍，写成课程链接和写成整个阅读页都算', () => {
  const zh = readdirSync(slides).filter(f => /^[\w-]+\.html$/.test(f));
  assert.ok(zh.length > 480);
  for (const lang of LANGS) {
    const gone = [], own = f => f.replace(/\.html$/, `.${lang}.html`), has = f => existsSync(new URL(f, slides)); let n = 0;
    for (const f of zh) {
      const a = after(lang, f), b = after(lang, 'learn.html#' + f);
      if (a !== f) { n++; if (a !== own(f) || !has(a)) gone.push(a); }
      if (b !== 'learn.html#' + f && (b !== `learn.${lang}.html#${f}` || !has(own(f)))) gone.push(b);
    }
    assert.deepEqual(gone, [], lang); assert.ok(n > 460, `${lang} 只认得 ${n} 页`);
  }
});

test('不该换的都不换：语言菜单、只有中文的课、外链、页内跳转、中文页', () => {
  for (const lang of LANGS) {
    for (const href of ['#top', 'https://www.waytoaic.com/', 'https://example.com/slides/learn-24.html', '../about.html', 'certificate.html', 'aic-select-1.html', 'learn.html#aic-select-1.html', 'learn-24.' + lang + '.html', 'javascript:void(0)', '',
      'learn-999.html', 'learn.html#learn-999.html', 'learn-24.html.bak']) assert.equal(after(lang, href), href);
    assert.equal(after(lang, 'learn-24.html', { menu: true }), 'learn-24.html', '语言菜单里的「中文」要能回到中文页');
    assert.equal(after(lang, 'learn-24.html'), `learn-24.${lang}.html`);
    assert.equal(after(lang, ' learn-24.html '), `learn-24.${lang}.html`, '首尾有空格，浏览器照样能打开');
    assert.equal(after(lang, './zero-4.html?a=1#x'), `zero-4.${lang}.html?a=1#x`);
    assert.equal(after(lang, 'learn.html'), `learn.${lang}.html`);
    assert.equal(after(lang, 'learn.html#zero-4.html'), `learn.${lang}.html#zero-4.html`);
  }
  for (const href of ['learn-24.html', 'learn.html#zero-4.html']) assert.equal(after('zh', href), href);
});

test('页内脚本后来画出来、改出来的链接，不用碰就换好，换过的不再动', () => {
  for (const lang of LANGS) {
    const page = run(lang, []), own = `learn-9.${lang}.html`, one = new Link('learn-9.html'), inBox = new Link('learn-9.html'), late = new Link('learn-9.html');
    page.added({ nodeType: 3 }, one, { matches: () => false, querySelectorAll: () => [inBox] });
    assert.deepEqual([one.href, inBox.href], [own, own]);
    page.changed(late); assert.equal(late.href, own);
    for (const a of [one, inBox, late]) { page.added(a); page.changed(a); assert.deepEqual([a.href, a.writes], [own, 1]); }
    const menu = new Link('learn-9.html', { menu: true }); page.added(menu); page.changed(menu); assert.equal(menu.href, 'learn-9.html');
    for (const tag of ['link', 'base', 'area', 'use']) { const other = new Link('learn-9.html', { tag }); page.added(other); page.changed(other); assert.deepEqual([other.href, other.writes], ['learn-9.html', 0], `<${tag}> 不是课程链接，不该动`); }
  }
});

test('底部翻页条上，上一节、下一节写的是译好的短课名，不露中文', () => {
  const bar = nav.match(/\n  nav\.innerHTML = (`[\s\S]*?`);\n/)[1];
  for (const lang of LANGS) {
    const i18n = {}; vm.runInNewContext(read('i18n.js'), { window: i18n, location: { pathname: `/slides/x.${lang}.html`, search: '?embed=1' } });
    const bars = vm.runInNewContext(`${order}; var total = SLIDE_ORDER.length; SLIDE_ORDER.map((s, idx) => { const prev = SLIDE_ORDER[idx - 1], next = SLIDE_ORDER[idx + 1]; return [s.file, ${bar}]; })`, { I18N: i18n.XUEAI_I18N });
    assert.ok(bars.length > 450);
    assert.deepEqual(Array.from(bars).flatMap(([file, html]) => (html.match(/[^<>]*\p{Script=Han}[^<>]*/gu) || []).map(t => `${file}: ${t.trim()}`)), [], `${lang} 的短课名表（i18n.js）缺了课`);
  }
});

test('在阅读页框里点换过的课程链接，还是交给外壳换课，目录照样跟着走', () => {
  for (const lang of LANGS) {
    const a = new Link('learn-24.html'), page = run(lang, [a], true);
    assert.equal(a.href, `learn-24.${lang}.html`);
    assert.deepEqual(page.click(a), { hash: '#learn-24.html', kept: false });
    const only = new Link('learn-31.html'), other = run(lang, [only], true); /* 没收进目录的课，外壳不接，框里自己打开本语言的页 */
    assert.deepEqual([only.href, other.click(only)], [`learn-31.${lang}.html`, { hash: '', kept: true }]);
  }
});
