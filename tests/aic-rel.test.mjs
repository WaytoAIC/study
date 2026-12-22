import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createDocument } from './mini-dom.mjs';

const url = path => new URL('../slides/' + path, import.meta.url);
const source = readFileSync(url('aic-rel.js'), 'utf8');

/* 打开仓里真实的课页，再跑一遍 aic-rel.js */
function open(file, address = file) {
  const document = createDocument(readFileSync(url(file), 'utf8'));
  const context = { document, location: { pathname: '/slides/' + address } };
  context.window = context;
  vm.createContext(context);
  vm.runInContext(source, context, { filename: 'slides/aic-rel.js' });
  return document;
}

test('知识点关联紧跟在正文后面；原课页的正文是 article.lesson，也不能掉到 body 外面去压住正文', () => {
  const files = [...new Set(source.match(/'[^' /]+\.html'/g).map(s => s.slice(1, -1)))];
  const pages = files.map(file => [file, open(file)]).filter(([, d]) => d.querySelector('.aic-rel'));
  assert.ok(pages.length >= 30, String(pages.length));
  for (const [file, d] of pages) {
    const rel = d.querySelector('.aic-rel');
    assert.ok(rel.closest('body'), file);
    assert.ok(rel.previousElementSibling.classList.contains('lesson'), file);
  }
  assert.ok(pages.filter(([, d]) => d.querySelector('article.lesson')).length >= 6);
});

test('竖屏上知识点关联底下留出空：翻页条和备案号固定在屏幕底部 130px 以内，不能盖住最后的链接', () => {
  const css = [...open('1-2-hallucination.html').querySelectorAll('style')].map(e => e.textContent).join('');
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

test('登记过的课页出一张知识点关联；网址省了 .html 也认得', () => {
  assert.equal(open('aic-listing-1.html').querySelectorAll('.aic-rel-card').length, 1);
  assert.equal(open('aic-d-5-1.html', 'aic-d-5-1').querySelectorAll('.aic-rel-card').length, 1);
});
