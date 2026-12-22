import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createDocument } from './mini-dom.mjs';

const url = path => new URL('../slides/' + path, import.meta.url);
const source = readFileSync(url('aic-rel.js'), 'utf8');
/* 带三问卡的课：从数据里按「每个文件名一段」切出来，新加的卡自动纳入 */
const cards = source.slice(0, source.indexOf('var TITLES')).split(/\n    (?=')/).slice(1)
  .filter(block => block.includes('biz:')).map(block => block.match(/^'([^']+\.html)'/)[1]);

/* 打开仓里真实的课页，再跑一遍 aic-rel.js */
function open(file, { js = source, address = file } = {}) {
  const document = createDocument(readFileSync(url(file), 'utf8'));
  const context = { document, location: { pathname: '/slides/' + address } };
  context.window = context;
  vm.createContext(context);
  vm.runInContext(js, context, { filename: 'slides/aic-rel.js' });
  return { document, card: document.querySelector('.aic-biz') };
}
const texts = (el, sel) => el.querySelectorAll(sel).map(n => n.textContent);

test('中文课页：卡片紧跟标题，三问齐全，每问一到两句，没有表情符号', () => {
  assert.ok(cards.length >= 5, cards.join());
  for (const file of cards) {
    const { card } = open(file);
    assert.ok(card, file);
    assert.equal(card.previousElementSibling.tagName, 'HEADER', file);
    assert.equal(card.querySelector('.aic-biz-h').textContent, '跨境卖家这样用');
    assert.deepEqual(texts(card, 'dt'), ['这节对卖家意味着什么', '你什么时候会用到', '哪些可以跳过']);
    for (const answer of texts(card, 'dd')) {
      const sentences = answer.split(/[。！？]/).filter(s => s.replace(/[」』”]/g, '').trim()).length;
      assert.ok(sentences >= 1 && sentences <= 2, file + ' ' + answer);
    }
    assert.doesNotMatch(card.textContent, /\p{Extended_Pictographic}/u, file);
  }
});

test('英文、韩文课页没有译文就不出卡，不拿中文顶', () => {
  let checked = 0;
  for (const file of cards) for (const lang of ['en', 'ko']) {
    const page = file.replace('.html', '.' + lang + '.html');
    if (!existsSync(url(page))) continue;
    checked++;
    assert.equal(open(page).card, null, page);
  }
  assert.ok(checked >= 8);
});

test('写了译文才出卡，标题和正文是同一种语言', () => {
  const js = source.replace(/(\n    '[^']+': \{\n      biz: \{ )/, "$1en: { scene: 'S', example: 'E', skip: 'K' }, ");
  const page = cards[0].replace('.html', '.en.html'), { card } = open(page, { js });
  assert.deepEqual(texts(card, 'dd'), ['S', 'E', 'K']);
  assert.doesNotMatch(card.textContent, /\p{Script=Han}/u);
  assert.equal(open(page.replace('.en.', '.ko.'), { js }).card, null);
  assert.equal(open(cards[0], { js }).card.querySelector('.aic-biz-h').textContent, '跨境卖家这样用');
});

test('配色用站里的蓝，深色另有一档；外框和知识点关联同一套', () => {
  const css = texts(open(cards[0]).document, 'style').find(s => s.includes('.aic-biz{'));
  assert.match(css, /\.aic-biz\{--biz:#2563eb;[^}]*background:var\(--card,#fff\)[^}]*border-radius:14px;padding:20px 24px;/);
  assert.match(css, /\[data-theme="dark"\] \.aic-biz\{--biz:#60a5fa;/);
  assert.match(source, /\.aic-rel-card\{background:var\(--card,#fff\)[^}]*border-radius:14px;padding:20px 24px;/);
  assert.deepEqual([...new Set(css.match(/#[0-9a-f]{3,6}\b/g))].sort(), ['#1c1c1e', '#2563eb', '#60a5fa', '#fff']);
});

test('知识点关联紧跟在正文后面；原课页的正文是 article.lesson，也不能掉到 body 外面去压住正文', () => {
  const files = [...new Set(source.match(/'[^' /]+\.html'/g).map(s => s.slice(1, -1)))];
  const pages = files.map(file => [file, open(file).document]).filter(([, d]) => d.querySelector('.aic-rel'));
  assert.ok(pages.length >= 30, String(pages.length));
  for (const [file, d] of pages) {
    const rel = d.querySelector('.aic-rel');
    assert.ok(rel.closest('body'), file);
    assert.ok(rel.previousElementSibling.classList.contains('lesson'), file);
  }
  assert.ok(pages.filter(([, d]) => d.querySelector('article.lesson')).length >= 6);
});

test('竖屏上知识点关联底下留出空：翻页条和备案号固定在屏幕底部 130px 以内，不能盖住最后的链接', () => {
  const css = [...open('1-2-hallucination.html').document.querySelectorAll('style')].map(e => e.textContent).join('');
  const base = css.search(/\.aic-rel\{/), m = css.match(/@media \(orientation:portrait\) and \(max-width:1024px\)\{\.aic-rel\{padding-bottom:(\d+)px;\}\}/);
  assert.ok(m && Number(m[1]) > 130);
  assert.ok(m.index > base, '写在基础样式后面才压得过它');
  const nav = readFileSync(url('nav-inject.js'), 'utf8');
  assert.match(nav, /matchMedia\('\(orientation: portrait\)'\)[\s\S]{0,80}matchMedia\('\(max-width: 1024px\)'\)/, '条件要和 nav-inject 写死 body 高度的条件一致');
});

test('季度同步先列出源页变更，再改同步锚点；反过来就是自己跟自己比，永远列不出来', () => {
  const sync = readFileSync(url('../scripts/upstream-sync.sh'), 'utf8');
  const list = sync.search(/^bash scripts\/upstream-diff\.sh/m), move = sync.search(/^[^#\n]*\bsed [^\n]*上次同步上游/m);
  assert.ok(list > 0 && move > list, list + ' ' + move);
});

test('脚本里变量名后面紧跟中文的，都写成 ${名字}：不然 Mac 自带的 bash 在中文终端里会报 unbound variable，同步停在半路', () => {
  const dir = url('../scripts/'), scripts = readdirSync(dir).filter(name => name.endsWith('.sh'));
  assert.ok(scripts.length >= 2);
  for (const name of scripts) assert.doesNotMatch(readFileSync(new URL(name, dir), 'utf8'), /\$\w+[^\x00-\x7f]/, name);
});

test('没登记的课页不出卡，知识点关联照旧；网址省了 .html 也认得', () => {
  const plain = open('aic-listing-1.html');
  assert.equal(plain.card, null);
  assert.equal(plain.document.querySelectorAll('.aic-rel-card').length, 1);
  assert.equal(open('aic-d-5-1.html').document.querySelectorAll('.aic-rel-card').length, 1);
  assert.ok(open('zero-0.html', { address: 'zero-0' }).card);
});
