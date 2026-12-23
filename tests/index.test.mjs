import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

// `node --test tests/` 只跑 index.js 里登记的文件，新加的忘了登记就悄悄不跑，照样报全过。
// 自动检查（.github/workflows/check.yml）会先单独跑这个文件，登记表被清空、它自己没登记也查得出来。
const dir = new URL('./', import.meta.url);

test('tests/ 下每个测试文件都登记进了 index.js', () => {
  const want = readdirSync(dir, { recursive: true }).filter(f => /\.test\.[cm]?js$/.test(f)).map(f => `import('./${f.replaceAll('\\', '/')}');`);
  // 去掉注释以后只能有登记行：写在函数、条件里的不一定会跑，不算登记
  const have = readFileSync(new URL('index.js', dir), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '').split('\n').map(l => l.trim()).filter(Boolean);
  const missing = want.filter(l => !have.includes(l)), odd = have.filter(l => !want.includes(l));
  assert.ok(!missing.length, `有测试文件没登记，跑不到。tests/index.js 里要加上：${missing.join(' ')}`);
  assert.ok(!odd.length, `tests/index.js 里只放登记行，这几行不是，或者文件已经不在：${odd.join(' ')}`);
});
