#!/usr/bin/env node
/**
 * build-sitemap.mjs —— 从课程数据生成根目录 sitemap.xml 与 llms.txt（docs/13 §2.2）
 *
 * 数据源：slides/course-data.js（含 .en/.ko），用 vm 执行拿 window.COURSE；再跑 course-priority.js 补上档位。
 *   · 草稿篇章（draft:true）不进；页头带 noindex 的页不进；文件不存在的不进
 *   · 首页和每节课都是三语一组，互为 xhtml:link alternate，x-default 指中文
 *   · lastmod 取页头 JSON-LD 的 dateModified（没有就不写），保证同一份仓库跑几遍结果都一样
 * llms.txt：篇章 → 主题 → 课节链接清单，按「WaytoAIC 原创 / 原作·洛小山」两组署名；
 *   必学/建议/选修：整章同一档标在篇章后，一章里有几档就标到主题，主题里还有几档就标到课节。
 * 最后带着跑 build-home.mjs：三语首页 HTML 里的课程地图也来自同一份课程数据，一起更新免得漏跑。
 * 用法：node scripts/build-sitemap.mjs（upstream-sync.sh 在 seo_heads.py 之后调用）
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { buildHome } from './build-home.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SLIDES = path.join(ROOT, 'slides');
const SITE = 'https://study.waytoaic.com';
const LANGS = { zh: 'course-data.js', en: 'course-data.en.js', ko: 'course-data.ko.js' };
const HREFLANG = { zh: 'zh-CN', en: 'en', ko: 'ko' };

function loadParts(name) {
  const ctx = { window: {}, location: { search: '' }, localStorage: { getItem: () => null, setItem() {} } };
  vm.createContext(ctx);
  for (const f of [name, 'course-priority.js']) vm.runInContext(fs.readFileSync(path.join(SLIDES, f), 'utf8'), ctx);
  return ctx.window.COURSE.parts.filter((p) => !p.draft);
}

const localized = (file, lang) => (lang === 'zh' ? file : file.replace(/\.html$/, `.${lang}.html`));
const xml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const headCache = new Map();
function head(file) {
  if (!headCache.has(file)) {
    const p = path.join(SLIDES, file);
    const s = fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null;
    headCache.set(file, s === null ? null : s.slice(0, s.indexOf('</head>')));
  }
  return headCache.get(file);
}
// 页头里写着「这种语言的版本就是那一页」，网址也要对得上
const attr = (tag, name) => { const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i')); return m && (m[1] ?? m[2]); };
const declares = (file, lang, other) => [...head(file).replace(/<!--[\s\S]*?-->/g, '').matchAll(/<link\b[^>]*>/gi)].some(([tag]) =>
  attr(tag, 'rel') === 'alternate' && attr(tag, 'hreflang') === HREFLANG[lang] && attr(tag, 'href') === `${SITE}/slides/${other}`);
const indexable = (file) => {
  const h = head(file);
  return h !== null && !/<meta name="robots" content="[^"]*noindex/.test(h);
};
const metaDesc = (file) => ((head(file) || '').match(/<meta name="description" content="([^"]*)"/) || [])[1];
const lastmod = (file) => (head(file).match(/"dateModified"\s*:\s*"(\d{4}-\d{2}-\d{2})/) || [])[1];

// ── 收集：base file → { zh: 'x.html', en: 'x.en.html', ... }，保持中文课程顺序 ──
const parts = {};
for (const [lang, name] of Object.entries(LANGS)) parts[lang] = loadParts(name);
const pages = new Map();
for (const lang of Object.keys(LANGS)) {
  for (const part of parts[lang]) {
    for (const t of part.topics || []) {
      for (const l of t.lessons || []) {
        if (!l || !l.file) continue;
        const f = localized(l.file, lang);
        if (!indexable(f)) continue;
        if (!pages.has(l.file)) pages.set(l.file, {});
        pages.get(l.file)[lang] = f;
      }
    }
  }
}

// ── sitemap.xml ──
// 首页打头：中文在根路径（记成空文件名），英韩是 slides/ 下的独立页
const home = { zh: '' };
for (const lang of ['en', 'ko']) if (indexable(`home.${lang}.html`)) home[lang] = `home.${lang}.html`;
const loc = (f) => SITE + (f ? `/slides/${f}` : '/');
const out = ['<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">'];
let n = 0;
for (const variants of [home, ...pages.values()]) {
  for (const [lang, f] of Object.entries(variants)) {
    // 互为译文的才写进一组：两边页头都指着对方才算（「SEO 与 GEO」有 6 页中文换了新课、英韩还是旧课，文件名一样但不是同一课）
    const alts = Object.entries(variants).filter(([lg, g]) => variants === home || lg === lang || (declares(f, lg, g) && declares(g, lang, f)));
    const links = alts.length > 1
      ? alts.map(([lg, f]) => `    <xhtml:link rel="alternate" hreflang="${HREFLANG[lg]}" href="${loc(f)}"/>`)
        .concat(alts.some(([lg]) => lg === 'zh') ? [`    <xhtml:link rel="alternate" hreflang="x-default" href="${loc(variants.zh)}"/>`] : [])
      : [];
    const lm = f && lastmod(f);
    out.push('  <url>', `    <loc>${loc(f)}</loc>`, ...(lm ? [`    <lastmod>${lm}</lastmod>`] : []), ...links, '  </url>');
    n++;
  }
}
out.push('</urlset>', '');
fs.writeFileSync(path.join(ROOT, 'sitemap.xml'), out.join('\n'));

// ── llms.txt（中文目录为准，注明三语后缀）──
const ours = (part) => part.track === 'aic';
const TIER = { must: '（必学）', should: '（建议）', opt: '（选修）' };
const mixed = (box, items) => items.some((x) => x.priority !== box.priority);
const section = (list) => list.flatMap((part) => [
  `### ${part.num ? part.num + ' · ' : ''}${part.title}${mixed(part, part.topics) ? '' : TIER[part.priority]}`, '',
  ...(part.desc ? [part.desc.replace(/\s+/g, ' '), ''] : []),
  ...(part.topics || []).flatMap((t) => {
    const ls = (t.lessons || []).filter((l) => l && l.file && pages.has(l.file) && pages.get(l.file).zh);
    if (!ls.length) return [];
    const line = (l) => {
      const d = (l.desc || metaDesc(l.file) || '').replace(/\s+/g, ' ').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
      return `- [${l.title}](${SITE}/slides/${l.file})${mixed(t, t.lessons) ? TIER[l.priority] : ''}${d ? ': ' + d : ''}`;
    };
    const tag = mixed(part, part.topics) && !mixed(t, t.lessons) ? TIER[t.priority] : '';
    return [`#### ${t.title}${tag}`, '', ...ls.map(line), ''];
  }),
]);
const llms = [
  '# WaytoAIC 学习站',
  '',
  '> 免费的 AI 学习站（study.waytoaic.com）：从大模型原理、提示词与上下文工程到 AI Agent，外加 AI×跨境电商实战篇章。每节课是一个独立 HTML 页；原课的英文版与韩文版把后缀换成 `.en.html` / `.ko.html`，AI×跨境电商实战目前只有中文。',
  '',
  '原课内容来自开源项目 [itshen/learn-ai](https://github.com/itshen/learn-ai)（作者洛小山，AGPL-3.0），本站在其基础上二次开发并保持免费；站点源码 https://github.com/WaytoAIC/study 。引用原课内容请保留原作者署名，不得用于付费课程或付费社群。',
  '',
  '课程分必学、建议、选修三档，标在篇章或主题名后面。时间不多就先学必学的，其余按需要挑。',
  '',
  '## WaytoAIC 原创（AI×跨境电商实战）',
  '',
  ...section(parts.zh.filter(ours)),
  '## 原作·洛小山（AI 从入门到精通）',
  '',
  ...section(parts.zh.filter((p) => !ours(p))),
];
fs.writeFileSync(path.join(ROOT, 'llms.txt'), llms.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n');

// ── 三个阅读页的静态目录：目录平时由页面脚本画，不跑 JS 的人和 Agent 只看得到这一份（D28）──
const LABEL = { zh: { must: '必学', should: '建议', opt: '选修' }, en: { must: 'Core', should: 'Suggested', opt: 'Optional' }, ko: { must: '필수', should: '추천', opt: '선택' } };
const HOWTO = {
  zh: '课程分必学、建议、选修三档，标在篇章、主题或课名后面。时间不多就先学必学的，其余按需要挑。',
  en: 'Lessons are marked Core, Suggested or Optional after the part, topic or lesson name. Short on time? Take the Core ones first and pick the rest as you need them.',
  ko: '강의는 필수, 추천, 선택으로 나뉘며 파트나 주제, 강의 이름 뒤에 표시됩니다. 시간이 부족하면 필수부터 보고 나머지는 필요할 때 고르세요.',
};
for (const lang of Object.keys(LANGS)) {
  const tag = (x) => ` [${LABEL[lang][x.priority]}]`;
  const html = parts[lang].map((p) => `<h3>${p.num} · ${p.title}${mixed(p, p.topics) ? '' : tag(p)}</h3>` + p.topics.map((t) => {
    const items = t.lessons.map((l) => `<li><a href="${localized(l.file, lang)}">${l.title}</a>${mixed(t, t.lessons) ? tag(l) : ''}</li>`);
    return `<h4>${t.title}${mixed(p, p.topics) && !mixed(t, t.lessons) ? tag(t) : ''}</h4><ul>${items.join('')}</ul>`;
  }).join('')).join('\n');
  const file = path.join(SLIDES, localized('learn.html', lang));
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/(id="navTree">)[^]*?(<\/nav>)/, (_, open, close) => `${open}<noscript>\n<p>${HOWTO[lang]}</p>\n${html}\n</noscript>${close}`));
}

const homes = buildHome();

console.log(`build-sitemap: sitemap.xml ${n} 个 URL（${pages.size} 节课），llms.txt 和三个阅读页的静态目录已更新，首页${homes.length ? '改动 ' + homes.join(' ') : '无改动'}`);
