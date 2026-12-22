import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

/* 顶栏右边的登录按钮是阅读页唯一的登录入口，不能被挤出屏幕，也不能折行。
   三个阅读页各有一份样式和 fitTopbar()，改一份容易忘另两份，所以逐页查 */
const PAGES = ['learn.html', 'learn.en.html', 'learn.ko.html'];
const bare = s => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ').trim();   // 注释各写各的语言，不比

function topbar(page) {
  const html = readFileSync(new URL('../slides/' + page, import.meta.url), 'utf8');
  const css = bare([...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]).join('\n'));
  const js = html.match(/var TB_GAP = [\s\S]*?(?=\n  function loadLesson)/)[0];
  /* 某个选择器在样式里写过的每一条，按先后 */
  const rules = sel => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(m => m[1].split(',').some(s => s.trim() === sel)).map(m => m[2].trim());
  return { css, js, rules };
}

test('登录按钮不折行、不让位；让步规则和 fitTopbar 三个阅读页一样', () => {
  const same = PAGES.map(page => {
    const { css, js, rules } = topbar(page);
    assert.ok(rules('#authSlot').includes('flex:none;'), page);
    assert.ok(rules('#authSlot button').includes('white-space:nowrap;'), page);
    /* fitTopbar 里的 20 和 14 抄的是顶栏左右内边距，样式改了这里要跟着改 */
    const pad = rules('.topbar').map(r => r.match(/padding:0 (\d+)px/)?.[1]).filter(Boolean);
    assert.deepEqual(js.match(/innerWidth > 900 \? (\d+) : (\d+)/).slice(1), pad, page);
    return { js: bare(js), css: css.match(/[^{}]*\.tb-(?:pv-off|tight)[^{}]*\{[^{}]*\}/g).map(bare) };
  });
  assert.deepEqual(same[1], same[0]);
  assert.deepEqual(same[2], same[0]);
});

/* 没有浏览器可量，就给每个元素一个假宽度：wants 是什么都不收时登录按钮的右边缘。
   访问人数在窄窗口本来就被样式藏掉，收它腾不出地方；从多宽起藏，照页面自己的样式来 */
function bar(page, width, wants, { icons = 100, first = 40, room = 50 } = {}) {
  const { css, js } = topbar(page), hidden = +css.match(/@media\(max-width:(\d+)px\)\{\.pv-badge\{display:none;\}\}/)[1];
  const on = new Set(), frames = [], watched = new Map(), box = { wants }, pv = width > hidden ? 200 : 0;
  const at = rect => ({ style: {}, getBoundingClientRect: () => rect() });
  const crumb = Object.assign(at(() => ({ left: 100 })), { scrollWidth: 0, firstElementChild: { offsetWidth: first } });
  const els = {
    '.topbar': { clientWidth: width, style: { setProperty() {} }, classList: { add: c => on.add(c), remove: (...cs) => cs.forEach(c => on.delete(c)) } },
    '.prog-wrap': { offsetWidth: 0 }, crumb,
    shareLesson: at(() => ({ left: 100 + 18 + room })),
    authSlot: at(() => ({ right: box.wants - (on.has('tb-pv-off') ? pv : 0) - (on.has('tb-tight') ? icons : 0) })),
    pvBadge: {}, markDone: {}
  };
  const context = {
    innerWidth: width, addEventListener() {}, requestAnimationFrame: fn => frames.push(fn),
    document: { querySelector: s => els[s] || null, getElementById: id => els[id] || null },
    ResizeObserver: class { constructor(fn) { this.fn = fn; } observe(el) { watched.set(el, this.fn); } }
  };
  context.window = context;
  vm.runInNewContext(js, context);
  context.fitTopbar();
  return {
    get on() { return [...on]; }, get crumb() { return crumb.style.maxWidth; },
    /* 某个后到的元素变宽了：先通知，到下一帧才重排 */
    grow(id, to) { box.wants = to; assert.ok(watched.has(els[id]), `${page} 没盯着 ${id}`); watched.get(els[id])(); frames.splice(0).forEach(fn => fn()); }
  };
}

test('放不下时先收访问人数，再收成图标；窄窗口没有访问人数可收，直接收成图标；刚好放得下就都不收', () => {
  for (const page of PAGES) {
    for (const [width, fits] of [[1280, 1261], [1024, 1005], [961, 942], [960, 941], [901, 882], [900, 887], [390, 377], [320, 307]]) {
      assert.deepEqual(bar(page, width, fits).on, [], `${page} ${width}`);
      assert.deepEqual(bar(page, width, fits + 1).on, width > 960 ? ['tb-pv-off'] : ['tb-pv-off', 'tb-tight'], `${page} ${width}`);
      assert.deepEqual(bar(page, width, fits + 201).on, ['tb-pv-off', 'tb-tight'], `${page} ${width}`);
    }
  }
});

test('登录按钮、访问人数、「标为未学会」后到也会重排；腾出地方就放回来', () => {
  for (const page of PAGES) for (const id of ['authSlot', 'pvBadge', 'markDone']) {
    const b = bar(page, 1024, 900);
    assert.deepEqual(b.on, [], page);
    b.grow(id, 1300);
    assert.deepEqual(b.on, ['tb-pv-off', 'tb-tight'], `${page} ${id}`);
    b.grow(id, 900);
    assert.deepEqual(b.on, [], `${page} ${id} 放回来`);
  }
});

test('窄屏上篇章名放不全就整条不显示，不露半个字；宽屏照旧截断', () => {
  for (const page of PAGES) {
    assert.equal(bar(page, 390, 300, { first: 50 }).crumb, '50px', page);
    assert.equal(bar(page, 390, 300, { first: 51 }).crumb, '0px', page);
    assert.equal(bar(page, 1024, 900, { first: 51 }).crumb, '50px', page);
  }
});
