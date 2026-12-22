import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import vm from 'node:vm';
import { OLD_SEO } from './old-seo.mjs';

const slides = new URL('../slides/', import.meta.url);
const script = new vm.Script(readFileSync(new URL('i18n.js', slides), 'utf8'));

// 只搭语言菜单用得到的那几样；hreflang 从真实课页里读，菜单里的网址就是用户点得到的网址
function menuOf(file, { hash = '' } = {}) {
  const html = readFileSync(new URL(file, slides), 'utf8');
  const langs = new Set([...html.matchAll(/<link rel="alternate" hreflang="([^"]+)"/g)].map(x => x[1]));
  const made = [];
  const element = tag => {
    const node = {
      tag, children: [], className: '', textContent: '', attrs: {},
      setAttribute(k, v) { this.attrs[k] = v; }, addEventListener() {},
      appendChild(child) { this.children.push(child); },
      querySelector: () => ({}), classList: { toggle() {}, remove() {} },
    };
    made.push(node);
    return node;
  };
  const context = {
    location: { pathname: '/slides/' + file, search: '', hash },
    localStorage: { setItem() {} },
    document: {
      readyState: 'complete', head: { appendChild() {} }, body: { appendChild() {} },
      documentElement: { hasAttribute: name => new RegExp('<html[^>]*' + name).test(html) },
      getElementById: () => null, addEventListener() {}, createElement: element,
      querySelector: q => { const m = q.match(/hreflang="([^"]+)"/); return m && langs.has(m[1]) ? {} : null; },
    },
  };
  context.window = context; context.self = context; context.top = context;
  script.runInNewContext(context);
  return Object.fromEntries(made.filter(x => x.tag === 'a').map(x => [x.attrs.lang, { href: x.href, text: x.textContent }]));
}

// 阅读页自己的语言按钮：一节一节换课，看每次装好以后按钮指到哪
function readerMenu(reader) {
  const html = readFileSync(new URL(reader, slides), 'utf8'), on = {};
  const links = [...html.match(/<div class="lang-dd-menu">([\s\S]*?)<\/div>/)[1].matchAll(/<a [^>]*href="([^"]+)"[^>]*>([^<]*)<\/a>/g)]
    .map(m => ({ attrs: { href: m[1] }, textContent: m[2], getAttribute(k) { return this.attrs[k]; }, setAttribute(k, v) { this.attrs[k] = v; } }));
  const frame = { contentDocument: null, addEventListener: (type, fn) => { on[type] = fn; } };
  const box = { querySelectorAll: () => links, addEventListener() {} };
  const context = {
    location: { pathname: '/slides/' + reader, search: '', hash: '' }, localStorage: { setItem() {} },
    document: {
      readyState: 'complete', documentElement: { hasAttribute: name => new RegExp('<html[^>]*' + name).test(html) },
      getElementById: id => ({ langSwitcher: box, lessonFrame: frame })[id] || null, addEventListener() {}, querySelector: () => null,
    },
  };
  context.window = context; context.self = context; context.top = context;
  script.runInNewContext(context);
  return file => {
    const head = readFileSync(new URL(file, slides), 'utf8').split('</head>')[0];
    frame.contentDocument = { querySelector: q => { const m = q.match(/hreflang="([^"]+)"/); return head.includes(m ? `rel="alternate" hreflang="${m[1]}"` : 'rel="canonical"') ? {} : null; } };
    context.location.hash = '#' + file.replace(/\.(en|ko)\.html$/, '.html'); on.load();
    return links.map(a => a.attrs.href + ' ' + a.textContent);
  };
}

const pages = readdirSync(slides).filter(f => f.endsWith('.html') && readFileSync(new URL(f, slides), 'utf8').includes('i18n.js'));

test('语言菜单里每个网址都有对应的页面，点了不会 404', () => {
  assert.ok(pages.length > 1000, `只扫到 ${pages.length} 页`);
  const missing = [];
  for (const file of pages) {
    for (const { href } of Object.values(menuOf(file))) {
      if (href && !href.startsWith('javascript:') && !existsSync(new URL(href.split('#')[0], slides))) missing.push(`${file} → ${href}`);
    }
  }
  assert.deepEqual(missing, []);
});

test('没有译文的电商课去那种语言的首页，并在菜单里写明', () => {
  const menu = menuOf('aic-listing-1.html', { hash: '#part2' });
  assert.deepEqual(menu.en, { href: 'home.en.html', text: 'English (home)' });
  assert.deepEqual(menu.ko, { href: 'home.ko.html', text: '한국어 (홈)' });
});

test('有译文的课照旧换到同一节，保留页内位置', () => {
  const zh = menuOf('zero-0.html', { hash: '#s3' });
  assert.deepEqual(zh.en, { href: 'zero-0.en.html#s3', text: 'English' });
  assert.deepEqual(zh.ko, { href: 'zero-0.ko.html#s3', text: '한국어' });
  assert.equal(menuOf('zero-0.en.html').ko.href, 'zero-0.ko.html');
  assert.equal(menuOf('zero-0.en.html')['zh-CN'].href, 'zero-0.html');
});

test('有译文的页面，菜单一定去译文（漏写 hreflang 会悄悄改去首页）', () => {
  const lost = [];
  for (const file of pages) {
    const base = file.replace(/(\.(en|ko))?\.html$/, '.html'), menu = menuOf(file);
    for (const [lang, own] of [['zh-CN', base], ['en', base.replace('.html', '.en.html')], ['ko', base.replace('.html', '.ko.html')]]) {
      if (OLD_SEO.includes(base) && (file === base || own === base)) continue;   // 中文换了课，英韩还是旧课，下面单独查
      const href = menu[lang]?.href;
      if (href && !href.startsWith('javascript:') && existsSync(new URL(own, slides)) && href !== own) lost.push(`${file} → ${href}`);
    }
  }
  assert.deepEqual(lost, []);
});

test('「SEO 与 GEO」同名不同课的 6 页：中文和英韩之间都去对方的首页，英文、韩文之间照旧互换', () => {
  for (const file of OLD_SEO) {
    const zh = menuOf(file), en = menuOf(file.replace('.html', '.en.html')), ko = menuOf(file.replace('.html', '.ko.html'));
    assert.deepEqual([zh.en.href, zh.ko.href], ['home.en.html', 'home.ko.html'], file);
    assert.deepEqual([en.ko.href, ko.en.href], [file.replace('.html', '.ko.html'), file.replace('.html', '.en.html')], file);
    for (const menu of [en, ko]) assert.deepEqual(menu['zh-CN'], { href: 'home.html', text: '中文 (首页)' }, file);
  }
});

test('阅读页的语言按钮同一条规矩：有译文留在同一节，没有译文去首页，换回有译文的课要恢复', () => {
  const zh = readerMenu('learn.html'), en = readerMenu('learn.en.html'), ko = readerMenu('learn.ko.html');
  const home = ['learn.html 中文', 'home.en.html English (home)', 'home.ko.html 한국어 (홈)'];
  for (const file of ['seo-1.html', 'seo-basics-tdk.html', 'aic-listing-1.html']) assert.deepEqual(zh(file), home, file);
  assert.deepEqual(zh('zero-0.html'), ['learn.html 中文', 'learn.en.html#zero-0.html English', 'learn.ko.html#zero-0.html 한국어']);
  assert.deepEqual(en('seo-1.en.html'), ['home.html 中文 (首页)', 'learn.en.html English', 'learn.ko.html#seo-1.html 한국어']);
  assert.deepEqual(ko('seo-final.ko.html'), ['home.html 中文 (首页)', 'learn.en.html#seo-final.html English', 'learn.ko.html 한국어']);
  assert.deepEqual(ko('zero-0.ko.html'), ['learn.html#zero-0.html 中文', 'learn.en.html#zero-0.html English', 'learn.ko.html 한국어']);
});
