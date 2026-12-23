import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

// 季度同步脚本：在临时目录里搭一个小仓，真跑一遍 scripts/upstream-sync.sh。
// 上游 = 站上的目录去掉我们加的电商篇章和默认轨；我们 = 站上现在的目录；然后两边各改各的，再同步。
const root = fileURLToPath(new URL('../', import.meta.url));
const read = f => readFileSync(path.join(root, f), 'utf8');
const ZH = 'slides/course-data.js', EN = 'slides/course-data.en.js', KO = 'slides/course-data.ko.js', NAV = 'slides/nav-inject.js', I18N = 'slides/i18n.js';
const OURS = read(ZH);
const PARTS_END = '\n  ],\n};';
const FIRST_LESSONS = '          lessons: [\n';
const env = {
  ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: 'test', GIT_AUTHOR_EMAIL: 'test@example.invalid', GIT_COMMITTER_NAME: 'test', GIT_COMMITTER_EMAIL: 'test@example.invalid',
};

function upstreamCatalog() {
  const from = OURS.lastIndexOf('    {\n', OURS.indexOf("id: 'p-aic-listing'"));
  const track = OURS.indexOf('\n/* 默认轨道'), flat = OURS.indexOf('\n/* ── 工具：扁平化');
  assert.ok(from > 0 && track > 0 && flat > track, '课程目录的写法变了，同步脚本也要跟着改');
  const s = OURS.slice(0, from).trimEnd() + OURS.slice(OURS.indexOf(PARTS_END), track) + OURS.slice(flat);
  assert.ok(!s.includes('p-aic-') && !s.includes('默认轨道'));
  return s;
}

function sync(t, { base = {}, upstream = {}, ours = {} }) {
  const dir = mkdtempSync(path.join(tmpdir(), 'upstream-sync-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const up = path.join(dir, 'upstream'), site = path.join(dir, 'site');
  const git = (cwd, ...args) => execFileSync('git', args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const commit = (cwd, files, message) => {
    for (const [f, text] of Object.entries(files)) {
      const at = path.join(cwd, f);
      if (text === null) { rmSync(at); continue; }   // 我们没收的文件
      const before = existsSync(at) ? readFileSync(at, 'utf8') : '';
      const after = typeof text === 'function' ? text(before) : text;
      if (typeof text === 'function') assert.notEqual(after, before, `没改到 ${f}`);
      mkdirSync(path.dirname(at), { recursive: true });
      writeFileSync(at, after);
    }
    git(cwd, 'add', '-A');
    git(cwd, 'commit', '-qm', message);
  };

  mkdirSync(up);
  git(up, 'init', '-q', '-b', 'main');
  const pages = [[OURS, ''], [read(EN), '.en'], [read(KO), '.ko']].flatMap(([s, l]) => catalog(s).files.map(f => ['slides/' + f.replace(/\.html$/, l + '.html'), '']))
    .concat(slideOrder(read(NAV)).map(([f]) => ['slides/' + f, '']));   // 顺序表里还有一张目录外的页
  commit(up, { ...Object.fromEntries(pages), [ZH]: upstreamCatalog(), [EN]: read(EN), [KO]: read(KO), [NAV]: read(NAV), [I18N]: read(I18N), 'slides/auth.js': '', ...base }, '上次同步到这里');
  git(dir, 'clone', '-q', '-o', 'upstream', up, site);
  commit(site, {
    [ZH]: OURS, 'slides/course-priority.js': '', 'slides/aic-rel.js': '', 'docs/派生台账.md': '上次同步上游: 0000000\n',
    'sitemap.xml': '', 'llms.txt': '', 'robots.txt': '', 'index.html': '', 'scripts/upstream-sync.sh': read('scripts/upstream-sync.sh'),
    // 只测合并目录和顺序表这一段：页头、站点地图、源页巡检换成空脚本
    'scripts/seo_heads.py': '', 'scripts/build-sitemap.mjs': '', 'scripts/upstream-diff.sh': '',
  }, '我们加了电商篇章和默认轨');
  if (Object.keys(ours).length) commit(site, ours, '我们又改了');
  if (Object.keys(upstream).length) commit(up, upstream, '上游有更新');

  const run = spawnSync('bash', ['scripts/upstream-sync.sh'], { cwd: site, env, encoding: 'utf8' });
  return { ...run, tip: git(up, 'rev-parse', '--short', 'HEAD'), out: f => readFileSync(path.join(site, f), 'utf8'), staged: f => git(site, 'show', ':' + f) };
}

function catalog(source) {
  const window = {};
  vm.runInNewContext(source, { window, location: { search: '?preview=1' }, localStorage: { getItem: () => '1', setItem() {} } });
  return { parts: window.COURSE.parts, files: Array.from(window.COURSE_FLAT, l => l.file), track: window.COURSE_DEFAULT_TRACK };
}
function slideOrder(source) {
  return Array.from(vm.runInNewContext(source.match(/const SLIDE_ORDER = (\[\n[\s\S]*?\n\]);/)[1]), x => [x.file, x.title]);
}
const before = catalog(OURS);
const aic = parts => JSON.stringify(parts.filter(p => p.id.startsWith('p-aic-')));

function checkCatalog(r, ...added) {
  assert.equal(r.status, 0, r.stderr);
  const source = r.out(ZH), now = catalog(source);
  assert.equal(new Set(now.parts.map(p => p.id)).size, now.parts.length, '有篇章插了两遍');
  assert.deepEqual([...now.files].sort(), [...before.files, ...added].sort(), '除了上游的新课，一节不多一节不少');
  assert.equal(aic(now.parts), aic(before.parts), '电商篇章的顺序和内容不变');
  assert.equal(now.track, 'aic');
  assert.equal(source.split('/* 默认轨道').length, 2, '默认轨那段只能有一份');
}
// 上游有两种写法：手写的用单引号，脚本生成的用双引号。课名里两种引号、反斜杠、换行都可能出现，脚本还可能把汉字写成 \\u 转义
const TITLE = `带 ' 和 " 和 \\ 和\n换行的课名`;
const ascii = s => JSON.stringify(s).replace(/[^\x00-\x7f]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
const single = s => `'${JSON.stringify(s).slice(1, -1).replaceAll('\\"', '"').replaceAll("'", "\\'")}'`;
const lesson = f => `            { file: '${f}', title: ${single(TITLE)}, desc: '', tag: '入门' },\n`;
const generated = f => `            { "file": "${f}", "title": ${ascii(TITLE)}, "desc": "", "tag": "入门" },\n`;

test('上游自己的维护脚本、编写记录不带进来', t => {
  const r = sync(t, { upstream: { 'tools/a.py': 'x', 'docs/seo-geo/README.md': 'x', 'slides/new.css': 'x' } });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.out('slides/new.css'), 'x');
  for (const f of ['tools/a.py', 'docs/seo-geo/README.md']) assert.throws(() => r.out(f), { code: 'ENOENT' }, f);
});

test('我们没收的文件，上游后来又改了，同步不会卡住；我们自己放进 tools/ 的留着', t => {
  const skipped = { 'tools/a.py': 'x\n', 'tools/b c.py': 'x\n', 'docs/seo-geo/说明.md': 'x\n', 'slides/elder-1.html': 'x\n' };
  const r = sync(t, { base: skipped, ours: { 'tools/ours.sh': 'ours', 'c.py': 'ours', 'tools/b': 'ours', ...Object.fromEntries(Object.keys(skipped).map(f => [f, null])) }, upstream: Object.fromEntries(Object.keys(skipped).map(f => [f, 'x\ny\n'])) });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  for (const f of ['tools/ours.sh', 'c.py', 'tools/b']) assert.equal(r.out(f), 'ours', f);   // 带空格的名字不能拆成两个，错删别的文件
  for (const f of Object.keys(skipped)) assert.throws(() => r.out(f), { code: 'ENOENT' }, f);
});

test('文件名带星号的，只剔它自己；两边都改过的课页取上游的，名字带空格、中文也一样', t => {
  const r = sync(t, {
    base: { 'slides/课 一.html': '原来\n' }, ours: { 'tools/ours.sh': 'ours', 'slides/课 一.html': '我们改的\n' }, upstream: { 'tools/o*.sh': 'x', 'slides/课 一.html': '上游改的\n' },
  });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(r.staged('tools/ours.sh'), 'ours', '还在要提交的内容里');
  assert.throws(() => r.out('tools/o*.sh'), { code: 'ENOENT' });
  assert.equal(r.staged('slides/课 一.html'), '上游改的');
});

test('上游没改到同一处：电商篇章不会插两遍', t => {
  const r = sync(t, { upstream: { [ZH]: s => s.replace(FIRST_LESSONS, FIRST_LESSONS + lesson('up-a.html') + generated('up-b.html')), 'slides/up-a.html': '', 'slides/up-b.html': '' } });
  checkCatalog(r, 'up-a.html', 'up-b.html');
  assert.equal(r.out('docs/派生台账.md'), `上次同步上游: ${r.tip}\n`);
});

test('上游也在末尾加了篇章、两边撞车：取上游整份，再把电商篇章补回来', t => {
  const part = `\n    { id: 'p-up', num: '新', title: '新篇', color: '#000', topics: [{ id: 't-up', title: '新', lessons: [\n${lesson('up-tail.html')}    ] }] },`;
  checkCatalog(sync(t, { upstream: { [ZH]: s => s.replace(PARTS_END, part + PARTS_END), 'slides/up-tail.html': '' } }), 'up-tail.html');
});

test('同一节课我们和上游各加了一遍：停下来，并说出是哪份目录、哪节课', t => {
  const last = s => s.lastIndexOf(FIRST_LESSONS) + FIRST_LESSONS.length;
  const r = sync(t, {
    ours: { [EN]: s => s.replace(FIRST_LESSONS, FIRST_LESSONS + lesson('both.html')), 'slides/both.en.html': '' },
    upstream: { [EN]: s => s.slice(0, last(s)) + generated('both.html') + s.slice(last(s)) },
  });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /course-data\.en\.js.*'重复的课': \['both\.html'\]/);
});

test('上游的韩文目录收了没有韩文页的课、写错后缀的课：停下来，不把死链带上线', t => {
  const r = sync(t, { upstream: { [KO]: s => s.replace(FIRST_LESSONS, FIRST_LESSONS + generated('no-page.html') + generated('typo.htmX')), 'slides/typo.ko.html': '' } });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /course-data\.ko\.js.*'课页不在': \['no-page\.html', 'typo\.htmX'\]/);
});

test('上游也写了同名的默认轨注释、却没有那行设置：停下来，默认轨不能悄悄变', t => {
  const r = sync(t, { upstream: { [ZH]: s => s.replace('\n/* ── 工具：扁平化', '\n/* 默认轨道：上游自己的说明 */\n\n/* ── 工具：扁平化') } });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /course-data\.js.*'默认轨变了': \['aic', ''\]/);
});

test('草稿篇章平时不显示，核对时一样要查到', t => {
  const draft = `\n    { id: 'p-draft', num: '草稿', title: '没上线的篇章', color: '#000', draft: true, topics: [{ id: 't-draft', title: '草稿', lessons: [\n${lesson('no-draft.html')}    ] }] },`;
  const r = sync(t, { ours: { [ZH]: s => s.replace(PARTS_END, draft + PARTS_END) } });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /course-data\.js.*'课页不在': \['no-draft\.html'\]/);
});

test('上游的顺序表有重复、有课页不在的：停下来', t => {
  const r = sync(t, { upstream: {
    [NAV]: s => s.replace(/const SLIDE_ORDER = \[\n[\s\S]*?\n\];/, `const SLIDE_ORDER = [\n${lesson('a.html')}${lesson('a.html')}${generated('no-page.html')}${lesson('elder-1.html')}];`),
    'slides/a.html': '<!DOCTYPE html>',
  } });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /nav-inject\.js.*'重复的课': \['a\.html'\], '课页不在': \['no-page\.html'\]/);
});

test('上游补了英文、韩文短课名：两张表跟上游，四处韩文错字改好，i18n.js 别的地方还是我们的；上游没了这张表就停下来', t => {
  const add = s => s.replace('var TITLES_EN = {\n', "$&'up.html': 'New one',\n").replace('var TITLES_KO = {\n', "$&'up.html': '새 강의',\n");
  const typos = s => [["'AI로 알고리즘 배우기'", "'AI로 알고리즘 배우'"], ["'PM 심리학 추천 도서'", "'PM 심리학 서단'"], ["'Profile과 Bundle'", "'Profile와 Bundle'"], ["'JSONL과 SQLite'", "'JSONL와 SQLite'"]].reduce((s, [right, wrong]) => { assert.ok(s.includes(right), right); return s.replace(right, wrong); }, s);
  const r = sync(t, { upstream: { [I18N]: s => typos(add(s)).replace("toc: 'Contents'", "toc: 'Theirs'") } });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.staged(I18N), add(read(I18N)).trim());
  const gone = sync(t, { upstream: { [I18N]: s => s.replace('@@TITLES_KO_BEGIN@@', '') } });
  assert.notEqual(gone.status, 0);
  assert.match(gone.stderr, /i18n\.js.*'上游没有短课名表': \['KO'\]/);
});

test('上游换了写法的课也进顺序表，单独打开时有上一节、下一节', t => {
  const r = sync(t, { upstream: {
    [NAV]: s => s.replace(/const SLIDE_ORDER = \[\n[\s\S]*?\n\];/, `const SLIDE_ORDER = [\n${lesson('a.html')}${generated('b.html')}];`),
    'slides/a.html': '<!DOCTYPE html>', 'slides/b.html': '<!DOCTYPE html>',
  } });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(slideOrder(r.out(NAV)), [['a.html', TITLE], ['b.html', TITLE]]);
});
