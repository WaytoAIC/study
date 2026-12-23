import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';

// 课页没有构建步骤，页内脚本少一个引号，整段互动就不执行，而且只有读者的浏览器会报错。
// 这里把每页的脚本逐段编译一遍：只查语法，不运行。
const root = new URL('../', import.meta.url);
const pages = ['', 'slides/'].flatMap(dir => readdirSync(new URL(dir || '.', root)).filter(f => f.endsWith('.html')).map(f => dir + f));

function brokenScripts(file) {
  const html = readFileSync(new URL(file, root), 'utf8');
  const broken = [];
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const [, attrs, code] = m;
    if (/\bsrc\s*=/i.test(attrs)) continue;
    const type = attrs.match(/\btype\s*=\s*["']?([^"'\s>]+)/i)?.[1] ?? 'text/javascript';
    try {
      if (/json|^speculationrules$/i.test(type)) JSON.parse(code);  // 预取规则也是 JSON
      else if (/javascript/i.test(type)) new vm.Script(code);
      else throw new Error(`没见过的脚本类型 ${type}，先教会这个测试怎么查`);
    } catch (e) {
      broken.push(`${file} 第 ${html.slice(0, m.index).split('\n').length} 行起的脚本：${e.message}`);
    }
  }
  return broken;
}

test('每个页面的页内脚本都没有语法错', () => {
  assert.ok(pages.length > 1400, `只扫到 ${pages.length} 页`);
  assert.deepEqual(pages.flatMap(brokenScripts), []);
});

test('slides/ 下的公用脚本都没有语法错', () => {
  const files = readdirSync(new URL('slides/', root)).filter(f => f.endsWith('.js'));
  assert.ok(files.length > 0);
  for (const f of files) assert.doesNotThrow(() => new vm.Script(readFileSync(new URL('slides/' + f, root), 'utf8')), f);
});
