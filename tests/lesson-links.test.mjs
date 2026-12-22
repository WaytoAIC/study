import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import vm from 'node:vm';

/* 单独打开英文、韩文课页时，正文里的课程链接要到同一种语言的页。nav-inject.js 里那一段在这里真跑，不用浏览器 */
const slides = new URL('../slides/', import.meta.url), read = f => readFileSync(new URL(f, slides), 'utf8');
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
/* 课页正文里指到本站页面、又没带语言后缀的链接 */
const plain = html => [...html.slice(html.indexOf('<body')).matchAll(/<a\b[^>]*\shref\s*=\s*(["'])([^"']+)\1/g)].map(m => m[2]).filter(h => /^(\.\/)?[\w-]+\.html([?#].*)?$/.test(h));
const file = h => h.replace(/^\.\//, '').split(/[?#]/)[0];

test('英文、韩文课页里每个有译文的课程链接都换成同一种语言，换完的页都在', () => {
  for (const lang of ['en', 'ko']) {
    let changed = 0;
    for (const page of readdirSync(slides).filter(f => f.endsWith(`.${lang}.html`))) {
      const html = read(page);
      if (!/<script[^>]*src="nav-inject\.js/.test(html)) continue;
      const before = plain(html), links = before.map(h => new Link(h));
      run(lang, links);
      links.forEach((a, i) => {
        const own = file(before[i]).replace('.html', `.${lang}.html`), hash = (before[i].split('#')[1] || '').split('?')[0];
        const has = existsSync(new URL(own, slides)) && (file(before[i]) !== 'learn.html' || !hash || existsSync(new URL(hash.replace('.html', `.${lang}.html`), slides)));
        assert.equal(a.href, has ? before[i].replace(/^\.\//, '').replace('.html', `.${lang}.html`) : before[i], `${page} 里的 ${before[i]}`);
        if (has) changed++;
      });
    }
    assert.ok(changed > 200, `${lang} 只换了 ${changed} 处`);
  }
});

test('不该换的都不换：语言菜单、只有中文的课、外链、页内跳转、中文页', () => {
  for (const lang of ['en', 'ko']) {
    for (const href of ['#top', 'https://www.waytoaic.com/', 'https://study.waytoaic.com/slides/learn-24.html', '../about.html', 'certificate.html', 'aic-select-1.html', 'learn.html#aic-select-1.html', 'learn-24.' + lang + '.html', 'javascript:void(0)']) assert.equal(after(lang, href), href);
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
