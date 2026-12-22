#!/usr/bin/env node
/**
 * build-home.mjs —— 把三语首页的课程地图、入口链接和节数预先写进 HTML，不跑 JS 也读得到（运维仓 D28）
 *
 * 首页这几处原来只由页尾脚本现算。这里用 vm 跑同一段脚本，把它算出来的结果写回页面：
 *   · 分组、文案、算法只有首页脚本那一份，本文件不抄模板，两边不会走样
 *   · 有 JS 时页尾脚本照旧现算并覆盖；忘了重跑本脚本，也只影响不跑 JS 的读者
 *   · 写进 HTML 的链接直达课节页：阅读器 learn*.html 靠 JS 载入课节，不跑 JS 是空壳
 * 由 build-sitemap.mjs 带着跑，挂目录时不用多记一条命令；幂等。
 *
 * 用法：
 *   node scripts/build-home.mjs          # 重写三张首页
 *   node scripts/build-home.mjs --check  # 只报告会改哪些，不写盘；有改动则退出码 1
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PAGES = ['index.html', 'slides/home.en.html', 'slides/home.ko.html'];

// ── 跑首页正文里的脚本（课程目录 + 页尾渲染），记下它往各元素上写了什么 ──
function run(page, dir) {
  const els = new Map();
  const el = (key, attrs = {}) => {
    if (!els.has(key)) els.set(key, { addEventListener() {}, getAttribute: (k) => attrs[k] });
    return els.get(key);
  };
  const having = (attr) => [...page.matchAll(new RegExp(` ${attr}="([^"]+)"`, 'g'))].map(([, v]) => el(`${attr}=${v}`, { [attr]: v }));
  const queries = { '.lang a': () => [], '[data-n]': () => having('data-n'), '.start[data-part]': () => having('data-part') };
  const ctx = {
    document: {
      getElementById: (id) => el(`#${id}`),
      querySelectorAll(sel) {
        if (!queries[sel]) throw new Error(`首页脚本用了没登记的选择器 ${sel}，在 build-home.mjs 的 queries 里补上`);
        return queries[sel]();
      },
    },
    location: { search: '' },
    localStorage: { getItem: () => null, setItem() {} },
    setTimeout() {},
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  for (const [, src, code] of page.slice(page.indexOf('<body>')).matchAll(/<script(?: src="([^"?]+)[^"]*")?>([\s\S]*?)<\/script>/g)) {
    vm.runInContext(src ? fs.readFileSync(path.join(dir, src), 'utf8') : code, ctx);
  }
  return (key, prop) => {
    const v = els.get(key)?.[prop];
    if (v === undefined) throw new Error(`首页脚本没有给 ${key} 写 ${prop}`);
    return String(v);
  };
}

// ── 写回：只动脚本会写的那几处 ──
export function buildHome({ check = false } = {}) {
  const changed = [];
  for (const file of PAGES) {
    const full = path.join(ROOT, file);
    const dir = path.dirname(full);
    const page = fs.readFileSync(full, 'utf8');
    const got = run(page, dir);
    // learn.en.html#zero-0.html → zero-0.en.html；文件不存在就当场报错，首页不放死链
    const direct = (href) => {
      const [, prefix = '', lang = '', base] = href.match(/^(slides\/)?learn(\.\w+)?\.html#(.+)\.html$/) || [];
      const target = `${prefix}${base}${lang}.html`;
      if (!base || !fs.existsSync(path.join(dir, target))) throw new Error(`${file}: ${href} 找不到对应的课节页`);
      return target;
    };
    let next = page;
    const fill = (re, fn) => {
      if (next.search(re) < 0) throw new Error(`${file}: 找不到要写的位置 ${re}`);
      next = next.replace(re, fn);
    };
    fill(/(<(?:b|span) data-n="([^"]+)">)[^<]*/g, (_, open, key) => open + got(`data-n=${key}`, 'textContent'));
    fill(/(<a class="track" id="(\w+)" href=")[^"]*/g, (_, open, id) => open + direct(got(`#${id}`, 'href')));
    fill(/(<a class="start" href=")[^"]*(" data-part="([^"]+)")/g, (_, open, rest, id) => open + direct(got(`data-part=${id}`, 'href')) + rest);
    const map = got('#groups', 'innerHTML')
      .replace(/(<a class="part" href=")([^"]*)/g, (_, open, href) => open + direct(href))
      .replace(/(<\/(?:h3|span)>)(?=<span)/g, '$1 ') // 弹性布局不显示这些空格，留给按文本读的，免得篇章名和节数连成一串
      .replace(/(?=<div class="group[ "]|<p class="group-desc">|<a class="part")/g, '\n');
    fill(/(<!-- build-home:begin[^>]*-->)[\s\S]*?(<!-- build-home:end -->)/, (_, begin, end) => `${begin}${map}\n${end}`);
    if (next === page) continue;
    changed.push(file);
    if (!check) fs.writeFileSync(full, next);
  }
  return changed;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes('--check');
  const changed = buildHome({ check });
  console.log(`build-home: ${changed.length} 页${check ? '将' : '已'}改动 / 共 ${PAGES.length} 页${changed.length ? '：' + changed.join(' ') : ''}`);
  if (check && changed.length) process.exitCode = 1;
}
