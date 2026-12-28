#!/usr/bin/env bash
# upstream-sync.sh —— 季度同步上游 itshen/learn-ai 的标准流程（2026-09-10 首跑口径固化）
#
# 口径（维正 2026-08-11 / 09-10 拍板）：
#   · 框架层永不跟上游：壳/登录/付费墙/导航注入/多语言/门户/证书 = 保留我们的版本（只有 i18n.js 里翻页条用的英韩短课名表跟上游）
#   · 内容层全跟：新增课件、配图、英韩译文照单全收；考试页取上游后重打"解锁+换牌"补丁
#   · 课程数据取上游，再嫁接我们的三块：品牌 meta、电商实战篇章、默认轨+草稿开关
#   · 页头元数据（标题后缀/canonical/hreflang/og/JSON-LD）合并后由 seo_heads.py 统一换成本站，sitemap/llms 由 build-sitemap.mjs 重出
#   · 不要：繁中台港版(.tw/.hk)、爸妈版(elder-*)、上游新增的英韩证书页、playground、上游自己的维护脚本和编写记录(tools/、docs/seo-geo/)
# 脚本停在"合并已解决、补丁已打、未提交"状态，人工按 docs/内容维护SOP.md 验证后再 commit+push。
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
[ -z "$(git status --short)" ] || { echo "工作区不干净，先处理"; exit 1; }

git fetch upstream
git merge upstream/main --no-commit --no-ff || true

OURS="README.md index.html robots.txt slides/index.html slides/ask-alice.js slides/auth.js slides/i18n.js slides/nav-inject.js slides/paywall.js slides/track.js slides/watermark.js slides/lesson.js slides/certificate.html slides/home.html slides/home.en.html slides/home.ko.html slides/locked.html slides/locked.en.html slides/locked.ko.html slides/learn.html slides/learn.en.html slides/learn.ko.html"
for f in $OURS; do git ls-files --error-unmatch "$f" >/dev/null 2>&1 && git checkout HEAD -- "$f" && git add "$f"; done
# 内容层冲突一律取上游：课页 <head> 被 seo_heads.py 改过，上游一改同页就会撞；取上游后下面重打页头补丁即可
# 这张名单和下面那张都用 NUL 隔开，git 也照原样认名字：带空格、中文、星号的文件名不会拆错，也不牵连别的文件
TAKE=$(mktemp); DROP=$(mktemp); page='^slides/(exam-|course-data|[^/]+\.html$)'
git diff -z --name-only --diff-filter=U | while IFS= read -r -d '' f; do if [[ $f =~ $page ]]; then printf '%s\0' "$f"; fi; done > "$TAKE"
[ -s "$TAKE" ] && { xargs -0 git --literal-pathspecs checkout --theirs -- < "$TAKE"; xargs -0 git --literal-pathspecs add -- < "$TAKE"; }
# 剔除不要的上游文件。放在查冲突之前：我们没收、上游又改过的文件，合并时会算成冲突
git ls-files -z --cached -- 'slides/*.tw.html' 'slides/*.hk.html' 'slides/*.tw.js' 'slides/*.hk.js' 'slides/elder*' \
  'slides/certificate.en.html' 'slides/certificate.ko.html' 'slides/playground/*' 'slides/redesign-preview.html' > "$DROP"
# 这两个目录只剔上游带来的；我们自己提交过的留着
git ls-files -z --cached -- 'tools/*' 'docs/seo-geo/*' | while IFS= read -r -d '' f; do git cat-file -e "HEAD:$f" 2>/dev/null || printf '%s\0' "$f"; done >> "$DROP"
[ -s "$DROP" ] && { xargs -0 git --literal-pathspecs rm -q --cached --ignore-unmatch -- < "$DROP"; xargs -0 rm -f -- < "$DROP"; }
rm -f "$TAKE" "$DROP"
[ -z "$(git diff --name-only --diff-filter=U)" ] || { echo "仍有未处理冲突："; git diff --name-only --diff-filter=U; exit 1; }

python3 - << 'PY'
import re, glob, json, os, subprocess, sys
def rd(p): return open(p, encoding='utf-8').read()
def wr(p, s): open(p, 'w', encoding='utf-8').write(s)
def head(p): return subprocess.run(['git', 'show', 'HEAD:' + p], capture_output=True, text=True, check=True).stdout  # 合并前我们的版本
ours = head('slides/course-data.js'); up = rd('slides/course-data.js')
def brand(s, b):
    for k, v in [('brand', b), ('author', 'WaytoAIC'), ('authorUrl', 'https://www.waytoaic.com'), ('github', 'https://github.com/WaytoAIC/study')]:
        s, n = re.subn(r"(\n\s+%s:\s*')[^']*(')" % k, r"\g<1>%s\g<2>" % v, s, count=1); assert n == 1, k
    return s
up = brand(up, 'WaytoAIC · AI 电商之路')
# 电商篇章和默认轨，目录里没有才补：撞车时上面取的是上游整份，没有这两块；没撞车时自动合并已经留着，再补就成两份
if "id: 'p-aic-listing'" not in up:
    i = ours.find("id: 'p-aic-listing'"); st = ours.rfind('    {\n', 0, i); en = ours.find('\n  ],\n', st)
    up = up.replace('\n  ],\n};', '\n' + ours[st:en+1].rstrip('\n') + '\n  ],\n};', 1)
if '\n/* 默认轨道' not in up:
    ts = ours.find('\n/* 默认轨道'); te = ours.find('\n/* ── 工具：扁平化')
    up = up.replace('\n/* ── 工具：扁平化', ours[ts:te] + '\n/* ── 工具：扁平化', 1)
wr('slides/course-data.js', up)
for p, b in [('slides/course-data.en.js', 'WaytoAIC · AI Commerce'), ('slides/course-data.ko.js', 'WaytoAIC · AI 커머스')]: wr(p, brand(rd(p), b))
# 目录和顺序表交给 node 读，不用正则：上游有手写的单引号条目，也有脚本生成的双引号条目，还可能带转义
def js(src): return json.loads(subprocess.run(['node', '-e', "console.log(JSON.stringify(require('vm').runInNewContext(require('fs').readFileSync(0, 'utf8'))))"], input=src, capture_output=True, text=True, check=True).stdout)
# 按预览模式读（?preview=1），没上线的草稿篇章也一起核对
def catalog(s): return js('var window = {}, location = { search: "?preview=1" }, localStorage = { getItem() { return "1" }, setItem() {} };' + s + ';[window.COURSE_FLAT.map(l => l.file), window.COURSE_DEFAULT_TRACK || ""]')
def dup(fs): return sorted({f for f in fs if fs.count(f) > 1})
def gone(fs, l=''): return [f for f in fs if not (f.endswith('.html') and os.path.isfile('slides/' + f[:-5] + l + '.html'))]
def stop(p, bad):
    if any(bad.values()): sys.exit('%s 不对，先别提交: %s' % (p, {k: v for k, v in bad.items() if v}))
# 三份目录都核一遍：有课重复、课页不在、电商课或默认轨丢了就停下；别的课少了只列出来，可能是上游自己撤的
for l in ['', '.en', '.ko']:
    p = 'slides/course-data%s.js' % l; (now, track), (was, was_track) = catalog(rd(p)), catalog(head(p)); lost = [f for f in was if f not in now]
    stop(p, {'重复的课': dup(now), '课页不在': gone(now, l), '丢了的电商课': [f for f in lost if f.startswith('aic-')], '默认轨变了': [was_track, track] if track != was_track else []})
    if lost: print('%s 少了这些课，确认是上游撤的还是合并丢的: %s' % (p, lost))
for p in glob.glob('slides/exam-*.html'):
    s = rd(p)
    s = re.sub(r"<script>try\{if\(localStorage\.getItem\('xa_auth'\)!=='1'\)[^<]*</script>", '<!-- WaytoAIC: 考试页开放，不加锁 -->', s)
    s = s.replace('content="洛小山"', 'content="WaytoAIC"')
    s = re.sub(r'https://(xueai\.miyang\.cn|xueai\.app)/slides/', 'https://study.waytoaic.com/slides/', s)
    # 标题 / og:site_name / hreflang 等页头元数据已并入 scripts/seo_heads.py（全站同一口径），这里不再单独处理
    wr(p, s)
# 页面顺序表：取上游 SLIDE_ORDER，去掉本站不收的老年版和繁体页；其余的有重复、课页不在就停下
upnav = subprocess.run(['git', 'show', 'upstream/main:slides/nav-inject.js'], capture_output=True, text=True).stdout
ent = [(x['file'], x['title']) for x in js(re.search(r'const SLIDE_ORDER = (\[\n[\s\S]*?\n\]);', upnav).group(1))]
kept = [(f, t) for f, t in ent if not re.search(r'^elder|\.(tw|hk)\.', f)]
stop('slides/nav-inject.js', {'重复的课': dup([f for f, t in kept]), '课页不在': gone([f for f, t in kept])})
def q(v): return "'" + json.dumps(v, ensure_ascii=False)[1:-1].replace('\\"', '"').replace("'", "\\'") + "'"  # 单引号的 JS 字符串，换行、反斜杠都转义
block = 'const SLIDE_ORDER = [\n' + ''.join('  { file: %s, title: %s, num: 0 },\n' % (q(f), q(t)) for f, t in kept) + '];'
nav = rd('slides/nav-inject.js'); m2 = re.search(r'const SLIDE_ORDER = \[\n[\s\S]*?\n\];', nav)
wr('slides/nav-inject.js', nav[:m2.start()] + block + nav[m2.end():])
# 翻页条上的英韩短课名写在 i18n.js 里：文件用我们的，只有这两张表取上游，不然新课的翻页条露中文
lang = rd('slides/i18n.js'); uplang = subprocess.run(['git', 'show', 'upstream/main:slides/i18n.js'], capture_output=True, text=True).stdout
for l in ['EN', 'KO']:
    table = re.compile(r'/\* @@TITLES_%s_BEGIN@@ \*/[\s\S]*?/\* @@TITLES_%s_END@@ \*/' % (l, l)); theirs = table.search(uplang)
    stop('slides/i18n.js', {'上游没有短课名表': [] if theirs else [l]})
    lang = table.sub(lambda m: theirs.group(0), lang)
# 上游韩文表里的四处错字，换成对的；上游自己改了，这里就碰不到了
for wrong, right in [("'AI로 알고리즘 배우'", "'AI로 알고리즘 배우기'"), ("'PM 심리학 서단'", "'PM 심리학 추천 도서'"), ("'Profile와 Bundle'", "'Profile과 Bundle'"), ("'JSONL와 SQLite'", "'JSONL과 SQLite'")]:
    lang = lang.replace(wrong, right)
wr('slides/i18n.js', lang)
# 上游依赖其后端的新脚本：缺什么就补空壳（与 ask-alice 同口径）
refs = set()
for p in glob.glob('slides/*.html'):
    refs.update(re.findall(r'src="([a-zA-Z0-9_.-]+\.js)(?:\?[^"]*)?"', rd(p)))
for r in sorted(refs):
    if not os.path.exists('slides/' + r):
        wr('slides/' + r, "/* %s — WaytoAIC 版：已停用（上游后端耦合脚本占位壳）。原实现见 upstream。 */\n(function () { 'use strict'; })();\n" % r); print('补占位壳:', r)
PY
# 头部元数据 = 框架层机械补丁：标题/canonical/hreflang/og/JSON-LD 换成本站、锁定课节声明（正文不动）；再从课程数据出 sitemap/llms 和首页课程地图
python3 scripts/seo_heads.py --all
node scripts/build-sitemap.mjs
# 先按旧的同步锚点列出派生页、带关联课的源页有没有变更，再把锚点改到这次同步的提交。
# 顺序别反：先改锚点就成了自己跟自己比，永远列不出来。--no-fetch：比的就是刚合并的这一版
bash scripts/upstream-diff.sh --no-fetch
# 不用 sed -i：Mac 和 Linux 的写法不一样
UPTIP=$(git rev-parse --short upstream/main) python3 -c 'import os, re
p = "docs/派生台账.md"; s = open(p, encoding="utf-8").read()
open(p, "w", encoding="utf-8").write(re.sub(r"(上次同步上游: )[0-9a-f]+", lambda m: m.group(1) + os.environ["UPTIP"], s))'
git add -A slides/ docs/ scripts/ 2>/dev/null || true
git add sitemap.xml llms.txt robots.txt index.html
for f in slides/course-data.js slides/course-data.en.js slides/course-data.ko.js slides/course-priority.js slides/aic-rel.js slides/nav-inject.js slides/i18n.js slides/auth.js; do node --check "$f"; done
echo "合并已就绪（未提交）。接下来：node --test tests/ 全过 → 照上面列出的源页变更核对派生页和关联说明 → 本地起服务验证阅读器/登录墙/双轨 → git commit → git push"
