import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createDocument } from './mini-dom.mjs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const LANGS = {
  zh: { page: 'learn.html', data: 'course-data.js', tier: { must: '必学', should: '建议', opt: '选修' }, all: '全站', toggle: '只看必学' },
  en: { page: 'learn.en.html', data: 'course-data.en.js', tier: { must: 'Core', should: 'Suggested', opt: 'Optional' }, all: 'All lessons', toggle: 'Core only' },
  ko: { page: 'learn.ko.html', data: 'course-data.ko.js', tier: { must: '필수', should: '추천', opt: '선택' }, all: '전체', toggle: '필수만 보기' }
};
const PROGRESS = 'ai_course_progress_v1';

/* 按 HTML 里 <script> 的先后顺序跑阅读页：目录、分档、阅读页自己的脚本。登录那份不跑，等于每节都能打开。 */
function reader(lang = 'zh', { storage = {}, hash = '', blockedStorage = false } = {}) {
  const values = new Map(Object.entries(storage)), windowEvents = {};
  const document = createDocument(read('slides/' + LANGS[lang].page));
  const refuse = () => { if (blockedStorage) throw new Error('storage blocked'); };
  const context = {
    document,
    location: { hash, search: '', pathname: '/slides/' + LANGS[lang].page, hostname: 'study.waytoaic.com' },
    localStorage: {
      getItem(key) { refuse(); return values.get(key) ?? null; },
      setItem(key, value) { refuse(); values.set(key, String(value)); }
    },
    navigator: {}, console, URLSearchParams,
    setTimeout: () => 0, clearTimeout() {},
    addEventListener(type, fn) { (windowEvents[type] ||= []).push(fn); }
  };
  context.window = context;
  vm.createContext(context);
  const loaded = [];
  for (const el of document.querySelectorAll('body script')) {
    const src = (el.attrs.src || '').split('?')[0];
    if (/^course-/.test(src)) { loaded.push(src); vm.runInContext(read('slides/' + src), context, { filename: src }); }
    else if (!src && el.textContent.includes('window.COURSE_FLAT')) vm.runInContext(el.textContent, context, { filename: LANGS[lang].page });
  }
  const $ = id => document.getElementById(id), nav = $('navTree');
  /* 篇章收起靠 .part-shut，轨道、搜索、只看必学靠 display:none；主题自己默认收着，这里不算 */
  const shown = el => { for (let n = el; n !== nav; n = n.parentNode) if (n.style.display === 'none' || n.classList.contains('part-shut')) return false; return true; };
  return {
    context, document, values, loaded, $, shown,
    flat: [...context.COURSE_FLAT],
    parts: [...context.COURSE.parts],
    part: id => nav.querySelectorAll('.part-divider').find(d => d.dataset.part === id),
    lesson: file => nav.querySelectorAll('.lesson-item').find(a => a.dataset.file === file),
    visible: () => nav.querySelectorAll('.lesson-item').filter(shown).map(a => a.dataset.file),
    playing: () => $('lessonFrame').src.replace('?embed=1', '').replace(/\.(en|ko)\.html$/, '.html'),
    go(file) { context.location.hash = '#' + file; windowEvents.hashchange.forEach(fn => fn()); },
    only(on) { $('mustOnly').checked = on; $('mustOnly').fire('change'); },
    search(q) { $('searchInput').value = q; $('searchInput').fire('input'); }
  };
}
const tierOf = r => Object.fromEntries(r.flat.map(l => [l.file, l.priority]));
const track = (r, l) => r.parts.find(p => p.id === l.partId).track || 'base';

test('每节课都有档位；电商轨全必学，一人公司和雷军创业课全选修；三种语言同一节课同一档', () => {
  const zh = reader('zh'), tiers = tierOf(zh);
  for (const l of zh.flat) {
    assert.ok(['must', 'should', 'opt'].includes(l.priority), l.file);
    if (track(zh, l) === 'aic') assert.equal(l.priority, 'must', l.file);
    if (l.partId === 'p8' || l.partId === 'p9') assert.equal(l.priority, 'opt', l.file);
  }
  for (const lang of ['en', 'ko']) for (const [file, tier] of Object.entries(tierOf(reader(lang)))) assert.equal(tier, tiers[file], lang + ' ' + file);
});

test('人工覆盖表：课节压过主题，主题压过篇章，都压过路线标签', () => {
  const lesson = file => ({ file });
  const context = {
    COURSE: { parts: [
      { id: 'a', routes: ['use'], topics: [{ id: 't1', lessons: [lesson('1'), lesson('2')] }, { id: 't2', routes: ['pro'], lessons: [lesson('3')] }, { id: 't3', routes: ['deep'], lessons: [lesson('4')] }] },
      { id: 'b', track: 'aic', topics: [{ id: 't1', lessons: [lesson('5')] }] }
    ] },
    COURSE_FLAT: ['1', '2', '3', '4', '5'].map(lesson)
  };
  context.window = context;
  vm.createContext(context);
  vm.runInContext(read('slides/course-priority.js'), context);
  const tiers = () => context.COURSE_FLAT.map(l => context.priorityOf(...context.COURSE.parts.flatMap(p => p.topics.flatMap(t => t.lessons.map(x => [p, t, x]))).find(([, , x]) => x.file === l.file)));
  assert.deepEqual(context.COURSE_FLAT.map(l => l.priority), ['must', 'must', 'should', 'opt', 'must']);
  assert.deepEqual(context.COURSE.parts.map(p => p.priority), ['must', 'must']);
  Object.assign(context.COURSE_PRIORITY_OVERRIDE, { parts: { a: 'opt' }, topics: { 'a/t1': 'should' }, lessons: { 2: 'must' } });
  assert.deepEqual(tiers(), ['should', 'must', 'opt', 'opt', 'must']);   // b 篇章里同名的 t1 不受影响
});

for (const [lang, L] of Object.entries(LANGS)) {
  test(lang + '：选修篇章默认收起、篇章头还在，点一下或按回车空格能展开', () => {
    const r = reader(lang, { hash: '#zero-0.html' });
    assert.deepEqual(r.loaded, [L.data, 'course-priority.js']);
    assert.match(read('slides/' + L.page), /\.topic-block\.part-shut\{display:none;\}/);
    for (const p of r.parts.filter(p => !p.track)) {
      const head = r.part(p.id), shut = p.priority === 'opt';
      assert.notEqual(head.style.display, 'none', p.id);
      assert.equal(head.getAttribute('aria-expanded'), String(!shut), p.id);
      assert.equal(p.topics.some(t => t.lessons.some(l => r.shown(r.lesson(l.file)))), !shut, p.id);
      assert.ok(head.querySelector('.pr-tag').textContent.startsWith(L.tier[p.priority]), p.id);
    }
    const head = r.part('p8'), first = r.lesson(r.parts.find(p => p.id === 'p8').topics[0].lessons[0].file);
    head.fire('click');
    assert.equal(r.shown(first), true);
    assert.equal(head.fire('keydown', { key: 'Enter' }).prevented, true);
    assert.equal(r.shown(first), false);
    head.fire('keydown', { key: ' ' });
    assert.equal(r.shown(first), true);
  });

  test(lang + '：整章同一档只标篇章，一章里有几档才逐个主题标', () => {
    const r = reader(lang);
    for (const p of r.parts) {
      const mixed = new Set(p.topics.map(t => t.priority)).size > 1;
      for (let el = r.part(p.id).nextElementSibling; el && el.classList.contains('topic-block'); el = el.nextElementSibling) {
        const tag = el.querySelector('.topic-head .pr-tag');
        assert.equal(tag ? tag.textContent : null, mixed ? L.tier[p.topics.find(t => t.id === el.dataset.topic).priority] : null, p.id + '/' + el.dataset.topic);
      }
    }
  });

  test(lang + '：篇章名、主题名放不下就折行，不因为旁边多了小标就截成省略号', () => {
    for (const name of ['part-name', 'ttitle']) {
      const css = read('slides/' + L.page).match(new RegExp('\\n\\.' + name + '\\{([^}]*)\\}'))[1];
      assert.doesNotMatch(css, /nowrap|ellipsis|overflow:hidden/, name);
      assert.match(css, /overflow-wrap:anywhere/, name);
    }
  });

  test(lang + '：只看必学藏掉别的档，刷新后还开着，关掉就恢复', () => {
    const r = reader(lang, { hash: '#zero-0.html' }), before = r.visible();
    assert.equal(r.$('mustOnly').parentElement.textContent.trim(), L.toggle);
    assert.equal(r.$('mustOnly').checked, false);
    r.only(true);
    const must = r.flat.filter(l => track(r, l) === 'base' && l.priority === 'must').map(l => l.file);
    assert.deepEqual(r.visible(), must);
    assert.equal(r.part('p8').style.display, 'none');
    assert.equal(r.values.get('wa_must_only'), '1');
    const again = reader(lang, { hash: '#zero-0.html', storage: Object.fromEntries(r.values) });
    assert.equal(again.$('mustOnly').checked, true);
    assert.deepEqual(again.visible(), must);
    again.only(false);
    assert.equal(again.values.get('wa_must_only'), '0');
    assert.deepEqual(again.visible(), before);
  });

  test(lang + '：直达收起篇章里的课会自动展开；开着只看必学时，正在看的这节也留在目录里', () => {
    const r = reader(lang, { storage: { wa_must_only: '1' } });
    const [a, b] = r.flat.filter(l => l.partId === 'p8').map(l => l.file);
    assert.equal(r.shown(r.lesson(a)), false);
    r.go(a);
    assert.equal(r.playing(), a);
    assert.equal(r.shown(r.lesson(a)), true);
    assert.equal(r.lesson(a).closest('.topic-block').classList.contains('collapsed'), false);
    assert.equal(r.part('p8').getAttribute('aria-expanded'), 'true');
    assert.equal(r.shown(r.lesson(b)), false);
    r.go('zero-0.html');
    assert.equal(r.shown(r.lesson(a)), false);
    const whole = reader(lang, { hash: '#' + a });   // 没开只看必学：整章都展开
    assert.equal(whole.shown(whole.lesson(b)), true);
  });

  test(lang + '：主进度只算必学，全站进度在提示里，证书和结课横幅按全站', () => {
    const files = reader(lang).flat, must = files.filter(l => l.priority === 'must'), opt = files.find(l => l.priority === 'opt');
    const with_ = done => reader(lang, { storage: { [PROGRESS]: JSON.stringify(Object.fromEntries(done.map(l => [l.file, 1]))) } });
    const text = (r, d) => {
      assert.equal(r.$('progText').textContent, L.tier.must + ' ' + d + ' / ' + must.length);
      return [r.$('progText').title, r.$('progBar').parentElement.title];
    };
    assert.deepEqual(text(with_([must[0], opt]), 1), Array(2).fill(L.all + ' 2 / ' + files.length));
    const half = with_(must);   // 必学全学完
    assert.deepEqual(text(half, must.length), Array(2).fill(L.all + ' ' + must.length + ' / ' + files.length));
    assert.equal(half.$('progBar').style.width, '100%');
    assert.equal(half.$('certLink').classList.contains('show'), false);
    assert.equal(half.$('finishBanner').classList.contains('show'), false);
    assert.ok(half.$('cpNote').textContent.includes(String(files.length - must.length)));
    const all = with_(files);
    assert.equal(all.$('certLink').classList.contains('show'), true);
    assert.equal(all.$('finishBanner').classList.contains('show'), true);
  });

  test(lang + '：点「学会了」当场更新必学进度和篇章上的小标', () => {
    const r = reader(lang, { hash: '#zero-0.html' }), n = r.parts.find(p => p.id === r.flat.find(l => l.file === 'zero-0.html').partId);
    const total = n.topics.flatMap(t => t.lessons).filter(l => l.priority === 'must').length, tag = r.part(n.id).querySelector('.pr-tag');
    assert.equal(tag.textContent, L.tier.must + ' 0/' + total);
    r.$('learnedBtn').fire('click');
    assert.equal(tag.textContent, L.tier.must + ' 1/' + total);
    assert.ok(r.$('progText').textContent.startsWith(L.tier.must + ' 1 / '));
  });

  test(lang + '：搜索不受收起和只看必学影响，清空后回到原样', () => {
    const r = reader(lang, { hash: '#zero-0.html', storage: { wa_must_only: '1' } }), before = r.visible();
    const target = r.flat.find(l => l.partId === 'p8');
    r.search(target.title);
    assert.ok(r.visible().includes(target.file));
    r.part('p8').fire('click');   // 搜索时点篇章头不收起
    assert.ok(r.visible().includes(target.file));
    r.search('');
    assert.deepEqual(r.visible(), before);
  });

  test(lang + '：浏览器禁用本地存储也能用，开关当场有效', () => {
    const r = reader(lang, { blockedStorage: true }), first = lang === 'zh' ? 'aic-listing-1.html' : r.flat[0].file;
    assert.equal(r.playing(), first);
    r.go('zero-0.html');
    r.only(true);
    assert.equal(r.visible().every(f => tierOf(r)[f] === 'must'), true);
    r.part('p8').fire('click');
    r.$('learnedBtn').fire('click');
    assert.ok(r.$('progText').textContent.startsWith(L.tier.must + ' 1 / '));
  });

  test(lang + '：有上次进度的回到上次那节', () => {
    const last = 'zero-0.html';
    assert.equal(reader(lang, { storage: { [PROGRESS]: JSON.stringify({ __last: last }), wa_must_only: '1' } }).playing(), last);
  });
}

test('新访客落在电商轨第一课，轨道不被写死', () => {
  const r = reader('zh');
  assert.equal(r.playing(), 'aic-listing-1.html');
  assert.equal(r.values.get('wa_track'), undefined);
  assert.equal(r.visible().every(f => track(r, r.flat.find(l => l.file === f)) === 'aic'), true);
});

test('分档文件没加载到时照旧能看：没有小标、不收起，必学等于全站', () => {
  const page = read('slides/learn.html');
  assert.equal(page.match(/course-priority\.js/g).length, 2);   // 一处引用，一处注释
  const r = reader('zh'), plain = r.flat.map(l => ({ ...l, priority: undefined }));
  const inline = r.document.querySelectorAll('body script').find(s => s.textContent.includes('window.COURSE_FLAT')).textContent;
  const document = createDocument(page), context = { document, location: { hash: '#zero-0.html' }, localStorage: { getItem: () => null, setItem() {} }, addEventListener() {}, setTimeout: () => 0 };
  Object.assign(context, { window: context, COURSE_FLAT: plain, COURSE_DEFAULT_TRACK: 'aic', COURSE: { parts: r.parts.map(p => ({ ...p, priority: undefined, topics: p.topics.map(t => ({ ...t, priority: undefined, lessons: t.lessons.map(l => ({ ...l, priority: undefined })) })) })) } });
  vm.createContext(context);
  vm.runInContext(inline, context);
  assert.equal(document.querySelectorAll('.pr-tag').length, 0);
  assert.equal(document.querySelectorAll('.part-shut').length, 0);
  assert.ok(document.getElementById('progText').textContent.endsWith('0 / ' + plain.length));
});

test('llms.txt 和档位表一致，已发布的课一节不少', () => {
  const llms = read('llms.txt'), r = reader('zh');
  const label = { must: '（必学）', should: '（建议）', opt: '（选修）' };
  for (const p of r.parts) {
    const same = p.topics.every(t => t.priority === p.priority);
    assert.ok(llms.includes(`${p.title}${same ? label[p.priority] : ''}\n`), p.title);
    if (!same) for (const t of p.topics) assert.ok(llms.includes(`#### ${t.title}${label[t.priority]}\n`), t.title);
  }
  for (const l of r.flat) assert.ok(llms.includes(`/slides/${l.file})`), l.file);
});

test('不跑 JS 也看得到目录和档位：三个阅读页里的静态目录和数据一致，一节不少', () => {
  for (const [lang, conf] of Object.entries(LANGS)) {
    const nav = read('slides/' + conf.page).match(/id="navTree"><noscript>([^]*?)<\/noscript>/)[1], r = reader(lang);
    assert.equal(nav.match(/<li>/g).length, r.flat.length);
    for (const l of r.flat) assert.ok(nav.includes(`>${l.title}</a>`), l.file);
    let part, topic;   // 档位标在哪一层就管到哪一层：课名后面有就用它，没有看主题，再没有看篇章
    const got = [...nav.matchAll(/<(h3|h4|li)>([^]*?)<\/\1>/g)].flatMap(([, kind, inner]) => {
      const tag = (inner.replace(/<[^>]+>/g, '').match(/ \[([^\]]+)\]$/) || [])[1];
      if (kind === 'h3') { part = tag; return []; }
      if (kind === 'h4') { topic = tag; return []; }
      return [tag || topic || part];
    });
    assert.deepEqual(got, r.flat.map(l => conf.tier[l.priority]), lang + ' 静态目录的档位过期了，跑一遍 node scripts/build-sitemap.mjs');
    assert.match(nav, new RegExp(`^\\s*<p>[^<]*${conf.tier.must}[^<]*${conf.tier.opt}`));
  }
});

test('关掉脚本时抽屉打不开，目录要直接铺在正文位置：手机上也看得到', () => {
  for (const conf of Object.values(LANGS)) {
    const page = read('slides/' + conf.page), head = page.slice(0, page.indexOf('</head>'));
    const css = head.match(/<noscript><style>([^]*?)<\/style><\/noscript>/)[1];
    assert.match(css, /\.sidebar\{position:static;transform:none;width:auto;height:auto;/, conf.page);
    assert.match(css, /\.content,[^{]*\.menu-btn,[^{]*\.pr-toggle\{display:none;\}/, conf.page);
    assert.ok(head.indexOf('<noscript><style>') > head.lastIndexOf('@media(max-width:900px)'), '写在手机样式后面才压得过它');
  }
});

/* 上游的中文目录里《AI 教我学习》还是旧课名，同步时要是取了上游整份，课名、分组、顺序会被悄悄改回去 */
test('《AI 教我学习》《解剖 OpenAI Codex》：一节不多不少、按顺序，课名和简介就是课页的标题和一句话速览', () => {
  const PARTS = { 'p-learn': [2, 3, 3, 3, 3, 6, 6, 4], 'p-codex': [5, 4, 3, 5, 3, 3, 4, 3, 2] };   // 每组几节
  /* 用字写的节数，上面的分组一变就要跟着改 */
  const SAID = { zh: /。三十节课分别讲/, en: /\. Thirty lessons cover/, ko: /\. 서른 개 수업에서/ };
  assert.match(read('slides/0-how.html'), /<a href="learn-1\.html">AI 教我学习<\/a> 这一章：三十节课分别讲/, '「怎样学，知识才能过脑子」那页写的节数');
  for (const lang of Object.keys(LANGS)) {
    const { parts } = reader(lang);
    for (const [id, sizes] of Object.entries(PARTS)) {
      const part = parts.find(p => p.id === id);
      assert.ok(part, `${lang} 目录里没有 ${id}`);
      const groups = [...part.topics].map(t => [...t.lessons]), lessons = groups.flat();
      assert.deepEqual(groups.map(g => g.length), sizes, `${lang} ${id} 分组`);
      assert.deepEqual(lessons.map(l => l.file), lessons.map((_, i) => id === 'p-learn' ? `learn-${i < 29 ? i + 1 : 34}.html` : `codex-${String(i + 1).padStart(2, '0')}.html`), `${lang} ${id} 顺序`);
      if (id === 'p-learn') {
        /* 前 11 节必学，后加的 19 节只标建议 */
        assert.deepEqual(lessons.map(l => l.priority), lessons.map((_, i) => i < 11 ? 'must' : 'should'), `${lang} ${id} 档位`);
        assert.match(part.desc, SAID[lang], `${lang} ${id} 简介里写的节数`);
      }
      for (const l of lessons) {
        const page = l.file.replace('.html', lang === 'zh' ? '.html' : `.${lang}.html`);
        const doc = createDocument(read('slides/' + page)), text = q => doc.querySelectorAll(q)[0].textContent.replace(/\s+/g, ' ').trim();
        assert.equal(l.title, text('h1'), page);
        assert.equal(l.desc, text('.xa-tldr p'), page);
      }
    }
  }
});

/* 没收进目录的几节讲的是本站没有的助手。上游原文里有两处指过去，原文不改；同步后要是多出来，得先看一眼 */
test('《AI 教我学习》课页里指到目录外的课，只有已知的两处', () => {
  for (const lang of Object.keys(LANGS)) {
    const files = [...reader(lang).parts.find(p => p.id === 'p-learn').topics].flatMap(t => [...t.lessons].map(l => l.file)), out = [];
    for (const f of files) {
      const page = read('slides/' + (lang === 'zh' ? f : f.replace('.html', `.${lang}.html`)));
      for (const m of page.matchAll(/href="(learn-\d+)(?:\.en|\.ko)?\.html["#?]/g)) if (!files.includes(m[1] + '.html')) out.push(f.replace('.html', '') + ' → ' + m[1]);
    }
    assert.deepEqual(out, ['learn-26 → learn-32', 'learn-34 → learn-35'], lang);
  }
});

test('站点地图和目录一致：每节课每种语言各一条、语言互链齐全，《AI 教我学习》没收的几节不在里面', () => {
  const CODE = { zh: 'zh-CN', en: 'en', ko: 'ko' }, url = (f, lang) => 'https://study.waytoaic.com/slides/' + (lang === 'zh' ? f : f.replace('.html', `.${lang}.html`));
  const got = new Map();
  for (const block of read('sitemap.xml').split('<url>').slice(1)) {
    const loc = block.match(/<loc>([^<]+)<\/loc>/)[1];
    assert.ok(!got.has(loc), loc + ' 写了两遍');
    got.set(loc, [...block.matchAll(/hreflang="([^"]+)" href="([^"]+)"/g)].map(m => m[1] + ' ' + m[2]));
  }
  const flat = Object.fromEntries(Object.keys(LANGS).map(lang => [lang, new Set(reader(lang).flat.map(l => l.file))]));
  for (const f of flat.zh) {
    const langs = Object.keys(LANGS).filter(lang => flat[lang].has(f));
    const want = langs.length > 1 ? [...langs.map(lang => CODE[lang] + ' ' + url(f, lang)), 'x-default ' + url(f, 'zh')] : [];
    for (const lang of langs) assert.deepEqual(got.get(url(f, lang)), want, url(f, lang));
  }
  const learn = [...got.keys()].filter(u => /\/learn-\d+\./.test(u)).sort();
  assert.deepEqual(learn, Object.keys(LANGS).flatMap(lang => [...flat[lang]].filter(f => /^learn-\d/.test(f)).map(f => url(f, lang))).sort());
});

/* 卡片上的数字打开页面后会现算；标题、简介、搜索结果里的是写死的，目录一动就过时 */
test('选路页写着的节数、课时和专题，跟目录算出来的一样，三种语言都查', () => {
  const ROUTES = ['use', 'pro', 'pm', 'build'], IDS = [...ROUTES, 'all'];
  /* 四个专题，卡片和说明各要写明的话：全都要那档前后两次说「四」；做产品、动手搭两档写明不学它们。
     开源那个得连着 source 认，OpenAI 里也有 open */
  const SAYS = {
    zh: { open: /开源/, all: [[/四个硬核专题共 \d+ 节/, /看完这四块/], [/多四个专题共 \d+ 节/, /这四块难度最高/]],
      pm: /跳过[^。]*四个硬核专题/, build: [/三个硬核源码专题和开源模型专题留到有余力再看/, /三个源码专题和开源模型专题不在这条路上/] },
    en: { open: /open[- ]source/i, all: [[/the four hardcore electives too, \d+ lessons in all/, /Finish those four/], [/adds four electives — \d+ lessons/, /These four are the hardest/]],
      pm: /Skip [^.:]*the four hardcore electives/, build: [/Leave the three hardcore source-code electives and the open-source models one for when you have bandwidth/, /The three source-code electives and the open-source models one aren't on this path/] },
    ko: { open: /오픈소스/, all: [[/하드코어 특집 네 개, 합계 \d+ 레슨/, /이 네 덩어리를 보면/], [/특집 네 개, 합계 \d+ 레슨을 더합니다/, /이 네 덩어리가 가장 어렵고/]],
      pm: /하드코어 특집 네 개는 건너뜁니다/, build: [/하드코어 소스 특집 세 개와 오픈소스 모델 특집은 여유가 생길 때 보세요/, /소스 특집 세 개와 오픈소스 모델 특집은 이 길에 없어요/] },
  };
  const nums = s => [...s.matchAll(/\d{2,}/g)].map(m => +m[0]);
  for (const lang of Object.keys(LANGS)) {
    const { parts } = reader(lang), html = read('slides/' + LANGS[lang].page.replace('learn', 'roadmap'));
    /* 和 slides/build.js 的 routeCount 同一个算法 */
    const lessons = (p, id) => p.topics.reduce((k, t) => k + (id === 'all' || (t.routes || p.routes || ROUTES).includes(id) ? t.lessons.length : 0), 0);
    const want = IDS.map(id => parts.reduce((n, p) => n + lessons(p, id), 0)), [use, , , build, all] = want;
    const cards = [...html.matchAll(/data-route-id="(\w+)"[\s\S]*?data-route-count>\D*(\d+)[\s\S]*?data-route-hours>\D*(\d+)/g)];
    assert.deepEqual(cards.map(m => [m[1], +m[2], +m[3]]), IDS.map((id, i) => [id, want[i], Math.round(want[i] / 6)]), lang + ' 卡片');
    assert.deepEqual(nums(html.match(/<h1>(.*?)<\/h1>/)[1]), [all], lang + ' 标题');
    assert.deepEqual(nums(html.match(/<p class="subtitle">(.*?)<\/p>/)[1]), [use, all], lang + ' 副标题');
    /* 四处简介各写各的数，逐处对，不能互相遮掩 */
    const intro = re => [...html.matchAll(re)].map(m => nums(m[1]));
    assert.deepEqual(intro(/ name="description" content="([^"]+)"/g), [[all, ...want]], lang + ' description');
    assert.deepEqual(intro(/ property="og:description" content="([^"]+)"/g), [want], lang + ' og:description');
    assert.deepEqual(intro(/ name="twitter:description" content="([^"]+)"/g), [[all]], lang + ' twitter:description');
    assert.deepEqual(intro(/"description":"([^"]+)"/g), [[all, ...want]], lang + ' 结构化数据');
    /* 只有「全都要」才有的专题：几个、叫什么、共几节，卡片和说明两处都要对 */
    const says = SAYS[lang], names = [/Grok Build/, /DeepSeek Harness/, /OpenAI Codex/, says.open];
    const extra = parts.filter(p => lessons(p, 'all') > lessons(p, 'build'));
    assert.deepEqual(extra.map(p => names.findIndex(n => n.test(p.title))).sort(), [0, 1, 2, 3], lang + ' 目录里的专题');
    for (const p of extra) assert.deepEqual(ROUTES.map(id => lessons(p, id)), [0, 0, 0, 0], `${lang} ${p.id} 混进了别的路线`);
    /* 先卡片，后说明 */
    const copy = id => [`data-route-id="${id}"[\\s\\S]*?<p>(.*?)</p>`, `data-route-summary="${id}"[^>]*>(.*?)</p>`].map(re => html.match(new RegExp(re))[1].replace(/<[^>]+>/g, ''));
    copy('all').forEach((text, i) => {
      assert.deepEqual(nums(text), [all - build], `${lang} 全都要 ${i}`);
      for (const w of [...says.all[i], ...names]) assert.match(text, w, `${lang} 全都要 ${i}`);
    });
    assert.match(copy('pm')[1], says.pm, lang + ' 做 AI 产品');
    copy('build').forEach((text, i) => assert.match(text, says.build[i], `${lang} 自己动手搭 ${i}`));
  }
});

/* 单独打开课页时，底部的上一节、下一节按 nav-inject.js 的顺序表走，和目录是两份，改了一份容易忘另一份 */
test('底部上一节、下一节一节挨一节，先后跟目录一样；目录里的原课都接得上', () => {
  const src = read('slides/nav-inject.js').match(/const SLIDE_ORDER = (\[\n[\s\S]*?\n\]);/)[1];
  const order = [...vm.runInNewContext(src)].map(x => x.file);
  const base = [...reader('zh').parts].filter(p => (p.track || 'base') === 'base').flatMap(p => [...p.topics].flatMap(t => [...t.lessons].map(l => l.file)));
  assert.deepEqual(order, ['llm-story.html', ...base]);   // 目录外的页只有「完整目录」这一张，排在最前面
});
