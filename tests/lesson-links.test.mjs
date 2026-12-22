import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import vm from 'node:vm';

/* 单独打开英文、韩文课页时，正文里的课程链接要到同一种语言的页。nav-inject.js 里那一段在这里真跑，不用浏览器 */
const slides = new URL('../slides/', import.meta.url), read = f => readFileSync(new URL(f, slides), 'utf8');
const SITE = 'https://study.waytoaic.com/slides/', LANGS = ['en', 'ko'];
const nav = read('nav-inject.js');
const order = nav.match(/const SLIDE_ORDER = \[\n[\s\S]*?\n\];/)[0].replace('const ', 'var ');
const block = nav.match(/\n(\(function \(\) \{\n  if \(I18N\.lang === 'zh'\) return;\n[\s\S]*?\n\}\)\(\);)/)[1];

class Link {
  constructor(href, menu = false) { this.attrs = { href }; this.menu = menu; }
  getAttribute(k) { return this.attrs[k] ?? null; }
  setAttribute(k, v) { this.attrs[k] = v; }
  closest(sel) { return sel === '#lang-switcher' ? (this.menu ? {} : null) : this; }
  get href() { return this.attrs.href; }
}
/* 跑那一段；links 是页面里一开始就有的链接，返回值能模拟碰到后来才画出来的链接 */
function run(lang, links) {
  const on = {}, i18n = {};
  vm.runInNewContext(read('i18n.js'), { window: i18n, location: { pathname: '/slides/x' + (lang === 'zh' ? '' : '.' + lang) + '.html', search: '?embed=1' }, document: {}, navigator: {} });
  vm.runInNewContext(order + '\n' + block, { I18N: i18n.XUEAI_I18N, document: { querySelectorAll: () => links, addEventListener(type, fn, capture) { assert.equal(capture, true, '要抢在别的点击处理前面换'); on[type] = fn; } } });
  return (type, a) => on[type] && on[type]({ target: a });
}
const after = (lang, href, menu) => { const a = new Link(href, menu); run(lang, [a]); return a.href; };

const decode = s => s.replace(/&#(?:x([\da-f]+)|(\d+));?/gi, (_, hex, dec) => String.fromCodePoint(hex ? parseInt(hex, 16) : +dec)).replace(/&amp;/g, '&');
/* 页面里所有可能成为课程链接的地址：标签里写着的（双引号、单引号、不带引号），和页内脚本拿来画链接的 'learn-24.html' 这种字样 */
const addresses = html => {
  const body = html.slice(html.indexOf('<body'));
  const tags = [...body.matchAll(/<a\b[^>]*?\shref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi)].map(m => decode(m[1] ?? m[2] ?? m[3]).trim());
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
  assert.deepEqual(addresses(`<body><a href="a.html"><a class=x href='./b.html#c'><a href=d.html><a HREF="learn-&#50;4.html"><script>x('e.html')</script>`), ['a.html', './b.html#c', 'd.html', 'learn-24.html', 'e.html'], '取地址的办法漏了写法');
  for (const lang of LANGS) {
    let changed = 0;
    for (const page of readdirSync(slides).filter(f => f.endsWith(`.${lang}.html`))) {
      const html = read(page);
      if (!/<script[^>]*src="nav-inject\.js/.test(html)) continue;
      const before = addresses(html), links = before.map(h => new Link(h));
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

test('底部顺序表里的课都有英文、韩文页，换过去不会打不开', () => {
  const files = [...vm.runInNewContext(order + '\nSLIDE_ORDER')].map(s => s.file);
  assert.ok(files.length > 400);
  for (const lang of LANGS) assert.deepEqual(files.filter(f => !existsSync(new URL(f.replace(/\.html$/, `.${lang}.html`), slides))), [], lang);
});

test('不该换的都不换：语言菜单、只有中文的课、外链、页内跳转、中文页', () => {
  for (const lang of LANGS) {
    for (const href of ['#top', 'https://www.waytoaic.com/', 'https://example.com/slides/learn-24.html', '../about.html', 'certificate.html', 'aic-select-1.html', 'learn.html#aic-select-1.html', 'learn-24.' + lang + '.html', 'javascript:void(0)', '']) assert.equal(after(lang, href), href);
    assert.equal(after(lang, 'learn-24.html', true), 'learn-24.html', '语言菜单里的「中文」要能回到中文页');
    assert.equal(after(lang, 'learn-24.html'), `learn-24.${lang}.html`);
    assert.equal(after(lang, './zero-4.html?a=1#x'), `zero-4.${lang}.html?a=1#x`);
    assert.equal(after(lang, 'learn.html'), `learn.${lang}.html`);
    assert.equal(after(lang, 'learn.html#zero-4.html'), `learn.${lang}.html#zero-4.html`);
  }
  for (const href of ['learn-24.html', 'learn.html#zero-4.html']) assert.equal(after('zh', href), href);
});

test('页面打开以后才画出来的链接，碰到它的时候换', () => {
  const touch = run('en', []);
  for (const type of ['pointerover', 'pointerdown', 'focusin', 'click']) { const a = new Link('learn-9.html'); touch(type, a); assert.equal(a.href, 'learn-9.en.html', type); }
  assert.doesNotThrow(() => touch('click', { closest: () => null }));
  assert.doesNotThrow(() => touch('focusin', {}));
});
