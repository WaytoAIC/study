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

// 阅读页自己的语言按钮：go(网址里写的课, 框里装着的课) 之后去点，另外两种语言指到哪
function readerMenu(reader) {
  const html = readFileSync(new URL(reader, slides), 'utf8'), frame = { src: '', getAttribute: () => frame.src }; let click;
  const links = [...html.match(/<div class="lang-dd-menu">([\s\S]*?)<\/div>/)[1].matchAll(/<a class="lang-btn"[^>]*href="([^"]+)"[^>]*>([^<]*)<\/a>/g)]
    .map(m => ({ href: m[1], textContent: m[2], getAttribute() { return this.href; }, setAttribute(k, v) { this[k] = v; } }));
  const context = {
    location: { pathname: '/slides/' + reader, search: '', hash: '' }, localStorage: { getItem: () => null, setItem() {} },
    document: {
      readyState: 'complete', documentElement: { hasAttribute: name => new RegExp('<html[^>]*' + name).test(html) },
      getElementById: id => ({ lessonFrame: frame, langSwitcher: { querySelectorAll: () => links, addEventListener: (type, fn, capture) => { if (type === 'click' && capture) click = fn; } } })[id] || null, addEventListener() {}, querySelector: () => null,
    },
  };
  context.window = context; context.self = context; context.top = context;
  vm.runInNewContext(readFileSync(new URL(reader.replace('learn', 'course-data').replace('.html', '.js'), slides), 'utf8'), context);
  script.runInNewContext(context);
  const go = (hash, shown = '') => {
    context.location.hash = hash && '#' + hash; frame.src = shown && shown + '?embed=1';
    for (const a of links) a.href = a.href.split('#')[0] + context.location.hash;   // 阅读页自己换课时会这样改
    click();
    return links.map(a => a.href + ' ' + a.textContent);
  };
  return { go, files: Array.from(context.COURSE_FLAT, l => l.file) };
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

test('阅读页的语言按钮同一条规矩：三份目录每节课都核一遍，有译文留在同一节，没有就去首页', () => {
  const name = (page, lang) => lang === 'zh' ? page : page.replace('.html', `.${lang}.html`), text = { zh: '中文', en: 'English', ko: '한국어' }, home = { zh: ' (首页)', en: ' (home)', ko: ' (홈)' };
  let went = 0;
  for (const lang of ['zh', 'en', 'ko']) {
    const { go, files } = readerMenu(name('learn.html', lang));
    for (const file of files) {
      const head = readFileSync(new URL(name(file, lang), slides), 'utf8').split('</head>')[0];
      const want = ['zh', 'en', 'ko'].filter(to => to !== lang).map(to => {
        if (head.includes(`rel="alternate" hreflang="${to === 'zh' ? 'zh-CN' : to}"`)) return `${name('learn.html', to)}#${file} ${text[to]}`;
        went++; return name('home.html', to) + ' ' + text[to] + home[to];
      });
      assert.deepEqual(go(file), want, lang + ' ' + file);
    }
  }
  assert.equal(went, (22 + 18) * 2 + 6 * 2);
});

test('阅读页的语言按钮看的是要读哪一节：框里还是上一节、或者网址里没写课名，也不会带错', () => {
  const { go } = readerMenu('learn.html'), home = ['home.en.html English (home)', 'home.ko.html 한국어 (홈)'];
  assert.deepEqual(go('seo-1.html', 'zero-0.html'), home);
  assert.deepEqual(go('zero-0.html', 'seo-1.html'), ['learn.en.html#zero-0.html English', 'learn.ko.html#zero-0.html 한국어']);
  assert.deepEqual(go('', 'aic-listing-1.html'), home);
  assert.deepEqual(go('', 'zero-0.html'), ['learn.en.html English', 'learn.ko.html 한국어']);
  assert.deepEqual(readerMenu('learn.en.html').go('', 'seo-1.en.html'), ['home.html 中文 (首页)', 'learn.ko.html 한국어']);
  assert.deepEqual(go('%', 'seo-1.html'), home, '网址里的 % 写坏了，按框里那节课算');
});
