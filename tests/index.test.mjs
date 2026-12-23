import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

// `node --test tests/` 只跑 index.js 里登记的文件，新加的忘了登记就悄悄不跑，照样报全过。
// 自动检查（.github/workflows/check.yml）会先单独跑这个文件，登记表被清空、它自己没登记也查得出来。
const dir = new URL('./', import.meta.url);

test('tests/ 下每个测试文件都登记进了 index.js', () => {
  const index = readFileSync(new URL('index.js', dir), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const listed = [...index.matchAll(/^\s*import\(['"]\.\/([^'"]+)['"]\)/gm)].map(m => m[1]);   // 注释掉的不算登记
  const missing = readdirSync(dir, { recursive: true }).filter(f => /\.test\.[cm]?js$/.test(f) && !listed.includes(f));
  assert.ok(!missing.length, `没登记进 tests/index.js，跑不到：${missing.join('、')}`);
});
