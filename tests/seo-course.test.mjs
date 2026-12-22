import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import vm from 'node:vm';
import { OLD_SEO } from './old-seo.mjs';

/* 「SEO 与 GEO」中文 18 讲、英文韩文旧 6 讲。上游哪天补齐译文，这里会报错：
   那时把 nav-inject.js 的 SEO_OLD、seo_heads.py 的 OLD_SEO、tests/old-seo.mjs 和用到它的测试一起收掉 */
const at = f => new URL('../' + f, import.meta.url), read = f => readFileSync(at(f), 'utf8');
const named = (file, lang) => lang === 'zh' ? file : file.replace('.html', `.${lang}.html`);
const nav = read('slides/nav-inject.js');
const cut = (from, to) => { const i = nav.indexOf(from), j = nav.indexOf(to, i); assert.ok(i >= 0 && j > i, 'nav-inject.js 里找不到：' + from); return nav.slice(i, j); };
const plain = x => JSON.parse(JSON.stringify(x));

function course(lang) {
  const context = { location: { search: '' }, localStorage: { getItem: () => null, setItem() {} } };
  context.window = context;
  vm.runInNewContext(read(`slides/course-data${lang === 'zh' ? '' : '.' + lang}.js`), context);
  return context.COURSE;
}
const files = part => part.topics.flatMap(t => t.lessons.map(l => l.file));
const seo = lang => plain(files(course(lang).parts.find(p => p.id === 'p-seo')));
const base = lang => plain(course(lang).parts.filter(p => (p.track || 'base') === 'base').flatMap(files));

/* 顺序表和英韩那段替换真跑一遍 */
const ORDER = cut('const SLIDE_ORDER', '// 嵌入模式'), SWAP = cut('const SEO_OLD', '// Cloudflare Pages');
const run = (lang, more, extra = {}) => { const context = { I18N: { lang, baseFile: f => f.replace(/\.(en|ko)\.html$/, '.html') }, ...extra }; context.window = context; vm.runInNewContext(ORDER + SWAP + more, context); return context; };
const order = lang => plain(run(lang, ';window.out = SLIDE_ORDER').out);

/* 没登录的人直接打开这一页，会不会出登录卡 */
function gated(lang, file) {
  let card = false;
  run(lang, cut('(function () {\n  if (EMBED_MODE) return; // 阅读器 iframe 内由外壳闸管', '// ── WaytoAIC 访问人数'), {
    EMBED_MODE: false, WA_normFile: f => f, COURSE: course('zh'), WA: { track() {} }, setTimeout() {},
    location: { pathname: '/slides/' + named(file, lang) }, localStorage: { getItem: () => null },
    document: { createElement: () => ({}), head: { appendChild() {} }, body: { insertBefore() { card = true; } } },
  });
  return card;
}

test('英文、韩文还是旧 6 讲：三处名单一致，上下节的名字和先后照旧，每一页都在', () => {
  assert.equal(seo('zh').length, 18);
  for (const lang of ['en', 'ko']) {
    assert.deepEqual(seo(lang), OLD_SEO, lang + ' 目录和 seo_heads.py 的 OLD_SEO');
    const now = order(lang);
    assert.deepEqual(now.filter(s => OLD_SEO.includes(s.file)).map(s => s.title), ['为什么没人来', 'SEO 最低可行清单', 'GEO 让 AI 引用你', '拆本站真实改造', '一个人的优先级', '被搜到验收清单'], lang);
    const rest = list => list.filter(f => !/^exam-[67]\.html$/.test(f));   // 考试 6、7 两页，英韩目录里原来就和上下节的先后反着
    assert.deepEqual(rest(now.map(s => s.file)), ['llm-story.html', ...rest(base(lang))], lang + ' 上下节和目录');
    assert.deepEqual(now.filter(s => !existsSync(at('slides/' + named(s.file, lang)))), [], lang + ' 上下节里打不开的页');
  }
  assert.deepEqual(order('zh').filter(s => /^(seo|geo)-/.test(s.file)).map(s => s.file), seo('zh'));
});

test('免费的是新课头两讲；英文、韩文旧课的头两讲照旧免费；页头写的和实际一样', () => {
  const FREE = { zh: ['seo-basics-tdk.html', 'seo-basics-onpage.html'], en: ['seo-1.html', 'seo-2.html'], ko: ['seo-1.html', 'seo-2.html'] };
  for (const [lang, free] of Object.entries(FREE)) for (const file of seo(lang)) {
    const open = free.includes(file), page = named(file, lang);
    assert.equal(gated(lang, file), !open, page + ' 的登录卡');
    const says = [...read('slides/' + page).split('</head>')[0].matchAll(/"isAccessibleForFree"\s*:\s*"?(\w+)/g)].map(m => m[1].toLowerCase());
    assert.ok(says.length && says.every(v => v === String(open)), `${page} 的页头写着 ${says}`);
  }
});

test('每章头两节免费，正文里不能又截一段；这门课三种语言免费的六页，连截断脚本也不带', () => {
  const cutShort = course('zh').parts.filter(p => !p.prologue && !p.freeAll).flatMap(p => files(p).slice(0, 2)).filter(f => /class="[^"]*\bpaywall-locked\b/.test(read('slides/' + f)));
  assert.deepEqual(plain(cutShort), []);
  assert.match(course('zh').parts.find(p => p.id === 'p-seo').desc, /不承诺排名。前两节免登录，其余登录后学习。$/);
  for (const lang of ['zh', 'en', 'ko']) for (const f of seo(lang).slice(0, 2)) assert.doesNotMatch(read('slides/' + named(f, lang)), /paywall(-locked|\.js)/, named(f, lang));
});

test('同名不同课的 6 页，中文和英韩互不声明译文；英韩之间照旧', () => {
  const says = page => [...read('slides/' + page).split('</head>')[0].matchAll(/hreflang="([^"]+)"/g)].map(m => m[1]).sort();
  for (const file of OLD_SEO) {
    assert.deepEqual(says(file), ['x-default', 'zh-CN'], file);
    for (const lang of ['en', 'ko']) assert.deepEqual(says(named(file, lang)), ['en', 'ko'], named(file, lang));
  }
});

test('站点地图认译文声明：换个属性顺序也认得，注释掉的、不是译文的、网址或语言不对的都不算', () => {
  const src = read('scripts/build-sitemap.mjs'), url = 'https://study.waytoaic.com/slides/x.en.html', ok = `<link rel="alternate" hreflang="en" href="${url}">`;
  const declares = html => vm.runInNewContext(src.slice(src.indexOf('const attr ='), src.indexOf('const indexable')) + ';declares("x.html", "en", "x.en.html")', { head: () => html, HREFLANG: { en: 'en' }, SITE: 'https://study.waytoaic.com' });
  assert.deepEqual([ok, `<link href="${url}" hreflang="en" rel="alternate">`, `<!-- ${ok} -->`, ok.replace('alternate', 'canonical'), ok.replace('x.en', 'y.en'), ok.replace('="en"', '="ko"'),
    `<LINK REL = 'alternate' hreflang='en' href='${url}'>`].map(declares), [true, true, false, false, false, false, true]);
});

test('英文、韩文旧课之间的链接留在本语言，不跳到已经换掉的中文课', () => {
  for (const lang of ['en', 'ko']) for (const file of OLD_SEO)
    assert.deepEqual([...read('slides/' + named(file, lang)).split('</head>')[1].matchAll(/href="([^"#?]+)/g)]
      .map(m => new URL(m[1], 'https://study.waytoaic.com/slides/').href).filter(u => /\/slides\/(seo|geo)-/.test(u) && !OLD_SEO.some(f => u === `https://study.waytoaic.com/slides/${named(f, lang)}`)), [], named(file, lang));
});

test('全章目录页列的课和目录一样；18 讲都能回到它；两张辅助页有本站顶栏和备案号', () => {
  const guide = read('slides/seo-guide.html');
  assert.deepEqual([...guide.matchAll(/class="sc-guide-card" href="([^"]+)"/g)].map(m => m[1]), seo('zh'));
  for (const file of seo('zh')) {
    const links = read('slides/' + file).match(/<a [^>]*href="seo-(guide|gallery)\.html[^>]*>[^<]*/g);
    for (const text of ['href="seo-guide.html" target="_top">SEO 与 GEO · 本章目录', 'href="seo-guide.html#agent" target="_top">交给 Agent']) assert.ok(links.includes('<a ' + text), file + text);
    // 在阅读页里点，要整页打开：装进框里的话，从目录点回同一节，外壳的网址没变，就不会重新装课
    assert.deepEqual(links.filter(a => !a.includes('target="_top"')), [], file);
  }
  assert.match(guide, /<section[^>]* id="agent"/);
  for (const page of ['seo-guide.html', 'seo-gallery.html']) assert.match(read('slides/' + page), /src="i18n\.js[^>]*>[\s\S]*src="nav-inject\.js/, page);
  for (const n of ['https://beian.miit.gov.cn" target="_blank" rel="noopener">粤ICP备2026120136号-1<', 'webSearch?code=44030002017077" target="_blank" rel="noopener">粤公网安备44030002017077号<']) assert.ok(cut("bar.id = 'wa-icp-bar'", 'document.body.appendChild(bar)').includes(n), n);
});

/* 运维仓 D28：原课页的正文不改，「交给 Agent」放在本章目录页，每讲顶上有直达链接；提示词里说到的几栏，课页里要真有 */
test('本章目录页有「交给 Agent」：不跑脚本也读得到，四段都在，说到的内容课页里真有', () => {
  const prompt = read('slides/seo-guide.html').match(/<pre[^>]*id="agentPrompt"[^>]*>([^<]*)<\/pre>/)[1];
  for (const part of ['目标：', '我要办的事：', '步骤：', '验证（全部满足才算完成）：', '必须我自己做的事（你不要代做）：', 'https://study.waytoaic.com/slides/seo-guide.html ']) assert.ok(prompt.includes(part), part);
  const has = word => seo('zh').filter(f => read('slides/' + f).includes(word));
  assert.deepEqual(has('把这一讲用到自己的业务'), seo('zh').slice(4));
  assert.deepEqual(has('本节交付'), seo('zh').slice(4));
  assert.deepEqual(has('基础工作单'), seo('zh').slice(0, 4));
  for (const word of ['把这一讲用到自己的业务', '本节交付', '基础工作单', '整理补充']) assert.ok(prompt.includes(`「${word}」`), word);
  // 新 Agent 实测时卡过的几处：没有网址、没有「整理补充」、材料不全、没改过东西
  for (const words of ['没有网址就列出手上的材料', '有「整理补充」的一起读', '写明缺什么、要找谁拿', '没改的写明没改', '在真实网站上提交表单', '收不回来的事']) assert.ok(prompt.includes(words), words);
});

test('配图索引分得清哪些是原图、哪些是课程新生成的；全章目录页写的配图处数是真的', () => {
  const caps = [...read('slides/seo-gallery.html').matchAll(/<figure[\s\S]*?<\/figure>/g)].map(m => m[0]), of = (re, list = caps) => list.filter(c => re.test(c)).length;
  assert.deepEqual([caps.length, of(/沿用黄啊码原文配图/), of(/依原文图意重新生成/), of(/foundations\//)], [32, 22, 6, 4]);
  assert.equal(of(/-dog[-.]/), of(/依原文图意重新生成/, caps.filter(c => /-dog[-.]/.test(c))));
  const used = seo('zh').flatMap(f => read('slides/' + f).split('</head>')[1].match(/<img[^>]*\ssrc="images\/seo-geo\//g) || []).length;
  assert.equal(used, 48);
  assert.ok(read('slides/seo-guide.html').includes('48 处正文配图'));
});

/* 练习工具在浏览器里跑，这里搭一个够用的假页面 */
test('练习工具：改了输入，旧结果就清掉；清单勾选记录，网址带不带 .html 是同一份', () => {
  const node = more => { const on = {}; return { dataset: {}, textContent: '', addEventListener(k, f) { (on[k] ||= []).push(f); }, fire(k) { (on[k] || []).forEach(f => f({ preventDefault() {} })); }, ...more }; };
  const fields = Object.entries({ revenue: '100', cash_cost: '30', hours: '2', hourly: '10' }).map(([name, value]) => ({ name, value }));
  const out = node({ textContent: '填写后点一下' }), form = node({ dataset: { scWorkbook: 'economics' }, querySelectorAll: () => fields, querySelector: q => q === '[data-output]' ? out : node() });
  const saved = new Map(), open = path => {
    const box = node({ name: 'a', checked: false });
    const list = { querySelectorAll: () => [box], querySelector: () => node() };
    vm.runInNewContext(read('slides/seo-course.js'), { location: { pathname: path }, localStorage: { getItem: k => saved.get(k) ?? null, setItem: (k, v) => saved.set(k, v) },
      document: { querySelectorAll: q => q === '[data-sc-workbook]' ? [form] : q === '[data-sc-checklist]' ? [list] : [] } });
    return box;
  };
  const box = open('/slides/seo-final.html');
  form.fire('submit'); assert.match(out.textContent, /^确认收入减直接成本：70\.00\n再减未重复计算的时间机会成本：50\.00/);
  fields[0].value = '200'; form.fire('input'); assert.equal(out.textContent, '填写后点一下');
  fields[2].value = fields[3].value = '1e200'; form.fire('submit'); assert.match(out.textContent, /^数字太大/);
  box.checked = true; box.fire('change');
  assert.equal(open('/slides/seo-final').checked, true);
});

/* 上游的配图有的单张 1.5 MB，手机上要等很久：页面里放 -small.webp，点开再看原图 */
test('页面上直接显示的图，单张不超过 400 KB', () => {
  const heavy = new Set();
  for (const page of readdirSync(at('slides/')).filter(f => f.endsWith('.html')))
    for (const [, src] of read('slides/' + page).matchAll(/<img\b[^>]*?\ssrc="([^"?#$]+)"/g))
      if (!/^(https?:|data:|\/)/.test(src) && existsSync(at('slides/' + src)) && statSync(at('slides/' + src)).size > 400 * 1024) heavy.add(`${page} ${src}`);
  assert.deepEqual([...heavy], []);
});

/* 运维仓 D29：线上页面不写整理过程。上游原来有「其中六张“小黑”图已重新生成并替换为小狗」「保留作者的老号经历」这类话，同步要是带回来，这里会报错 */
test('两张辅助页和各讲的简介不写整理过程；目录、课页、全章目录页的简介是同一句', () => {
  for (const page of ['seo-guide.html', 'seo-gallery.html']) assert.doesNotMatch(read('slides/' + page), /小黑|双眼睁开|素材位置|docs\//, page);
  const guide = read('slides/seo-guide.html');
  for (const { file, desc } of course('zh').parts.find(p => p.id === 'p-seo').topics.flatMap(t => t.lessons)) {
    assert.doesNotMatch(desc, /原文|保留|作者列出/, file);
    assert.ok(guide.includes(desc), file + ' 在全章目录页');
    assert.ok(read('slides/' + file).split('</head>')[0].split(desc).length > 3, file + ' 的页头');
  }
});

/* 课页正文原样用上游的，只有 seo-wording.json 里这些句子改过。同步要是把原话带回来，这里会报错 */
test('正文里改过的句子，没被上游的原话盖回来', () => {
  const rows = JSON.parse(read('tests/seo-wording.json')), text = Object.fromEntries(seo('zh').map(f => [f, read('slides/' + f)]));
  for (const { file, was, now } of rows) assert.ok(text[file].includes(now), `${file} 该是：${now}`);
  assert.deepEqual(rows.flatMap(({ was }) => seo('zh').filter(f => text[f].includes(was)).map(f => `${f} 又有：${was}`)), []);
  // 改过哪几讲，本章目录页的来源说明里写给读者看，要和这张表对得上
  const said = read('slides/seo-guide.html').match(/案例 ([\d、 到]+) 有个别说法本站改过/)[1].split('、').flatMap(x => {
    const [from, to = from] = x.split(' 到 ').map(Number); return Array.from({ length: to - from + 1 }, (_, i) => from + i);
  });
  assert.deepEqual(said, [...new Set(rows.map(r => seo('zh').indexOf(r.file) - 3))].sort((a, b) => a - b));
});

test('分享图不用带收入设问的封面和别人的主页截图', () => {
  for (const file of seo('zh')) assert.doesNotMatch(read('slides/' + file).split('</head>')[0], /2110342528948113829\/01-cover|2108374618365108603\/02\.png/, file);
});

/* 下方切换条左右各放一个课名。2026-12-23 量过：两个名字加起来 48 格（汉字算两格）在 1280 宽还是一行，60 格就折行了 */
test('下方切换条的前后两个课名加起来不超过 48 格', () => {
  const cells = t => [...(t || '')].reduce((n, c) => n + (c.charCodeAt(0) > 255 ? 2 : 1), 0);
  const list = order('zh');
  assert.deepEqual(list.map((s, i) => [s.file, cells(list[i - 1]?.title) + cells(list[i + 1]?.title)]).filter(r => r[1] > 48), []);
});
