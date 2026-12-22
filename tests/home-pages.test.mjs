import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import vm from 'node:vm';
import { buildHome } from '../scripts/build-home.mjs';

const ROOT = new URL('../', import.meta.url);
const read = file => readFileSync(new URL(file, ROOT), 'utf8');
const SITE = 'https://study.waytoaic.com/';
const HOMES = { zh: 'index.html', en: 'slides/home.en.html', ko: 'slides/home.ko.html' };
const url = lang => SITE + (lang === 'zh' ? '' : HOMES[lang]);
const pages = Object.fromEntries(Object.entries(HOMES).map(([lang, file]) => [lang, read(file)]));

// 根页 <head> 里的第一段脚本就是语言分流
const router = pages.zh.match(/<script>([\s\S]*?)<\/script>/)[1];
function visit({ search = '', stored = null, browser = 'en-US', blocked = false }) {
  let to = null;
  const window = { location: { replace: target => { to = target; } } };
  const localStorage = { getItem: key => { if (blocked) throw new Error('storage blocked'); return key === 'xueai_lang' ? stored : null; } };
  vm.runInNewContext(router, { window, location: { search }, localStorage, navigator: { language: browser } });
  return to === null ? 'zh' : Object.keys(HOMES).find(lang => HOMES[lang] === to);
}

test('root page honors ?lang= first, then stored choice, then browser language', () => {
  for (const [visitor, want] of [
    [{ search: '?lang=zh', browser: 'en-US', blocked: true }, 'zh'],
    [{ search: '?lang=zh', browser: 'ko-KR', blocked: true }, 'zh'],
    [{ search: '?lang=en', browser: 'zh-CN', blocked: true }, 'en'],
    [{ search: '?lang=ko', browser: 'zh-CN', blocked: true }, 'ko'],
    [{ search: '?lang=zh', stored: 'en' }, 'zh'],
    [{ search: '?utm_source=x&lang=ko&y=1', stored: 'zh' }, 'ko'],
    [{ search: '?lang=fr', stored: 'ko' }, 'ko'],
    [{ search: '?slang=zh', stored: 'en' }, 'en'],
    [{ stored: 'zh', browser: 'en-US' }, 'zh'],
    [{ stored: 'en', browser: 'zh-CN' }, 'en'],
    [{ browser: 'ko-KR', blocked: true }, 'ko'],
    [{ browser: 'zh-TW', blocked: true }, 'zh'],
    [{ browser: 'fr-FR' }, 'en'],
  ]) assert.equal(visit(visitor), want, JSON.stringify(visitor));
});

test('every language link back to the Chinese home carries ?lang=zh', () => {
  assert.match(pages.zh, /<a class="brand" href="\.\/\?lang=zh">/);
  assert.match(pages.zh, /<a class="on" href="\.\/\?lang=zh" data-lang="zh">/);
  for (const lang of ['en', 'ko']) assert.match(pages[lang], /<a href="\.\.\/\?lang=zh" data-lang="zh">/);
});

test('static course map, entry links and counts match the course data', () => {
  assert.deepEqual(buildHome({ check: true }), [], '首页静态内容过期，跑 node scripts/build-home.mjs');
});

test('without JS every entry and map row opens a lesson page that exists', () => {
  for (const [lang, file] of Object.entries(HOMES)) {
    const body = pages[lang].slice(pages[lang].indexOf('<body>')).replace(/<script[\s\S]*?<\/script>/g, '');
    const links = cls => [...body.matchAll(new RegExp(`<a class="${cls}"[^>]* href="([^"]+)"`, 'g'))].map(m => m[1]);
    const starts = links('start'), rows = links('part');
    assert.equal(new Set(starts).size, 3, `${file} 三个学习入口要各去各的课`);
    assert.ok(rows.length > 20, `${file} 课程地图是空的`);
    for (const href of [...starts, ...links('track'), ...rows]) {
      assert.doesNotMatch(href, /learn(\.\w+)?\.html/, `${file} 还指向阅读器`);
      assert.ok(existsSync(new URL(href, new URL(file, ROOT))), `${file} → ${href} 不存在`);
    }
  }
});

test('sitemap lists all three home pages with the same alternates as their heads', () => {
  const sitemap = read('sitemap.xml');
  const want = [['zh-CN', url('zh')], ['en', url('en')], ['ko', url('ko')], ['x-default', url('zh')]];
  for (const lang of Object.keys(HOMES)) {
    const entry = sitemap.split('<url>').find(block => block.includes(`<loc>${url(lang)}</loc>`));
    assert.ok(entry, `${url(lang)} 不在 sitemap.xml`);
    const alternates = text => [...text.matchAll(/rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)].map(m => [m[1], m[2]]);
    assert.deepEqual(alternates(entry), want);
    assert.deepEqual(alternates(pages[lang]), want);
    assert.ok(pages[lang].includes(`<link rel="canonical" href="${url(lang)}">`));
  }
});
