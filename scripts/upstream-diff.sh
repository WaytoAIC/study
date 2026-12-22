#!/usr/bin/env bash
# upstream-diff.sh —— 派生页脱钩巡检
# 用法：季度同步时 upstream-sync.sh 会自己跑一遍（带 --no-fetch，不重新拉上游）；
#       平时想看上游动了哪些页，在仓库根目录跑 `bash scripts/upstream-diff.sh`
# 逻辑：读 docs/派生台账.md 的表格行，对每个派生对检查
#       源页在「派生时版本 → upstream/main」之间是否有变更；有则列出。
# 变量名后面紧跟中文要写 ${名字}：Mac 自带的 bash 3.2 在中文终端里会把「：」的头一个字节算进变量名，报 unbound variable 中断
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

LEDGER="docs/派生台账.md"
[ -f "$LEDGER" ] || { echo "找不到 $LEDGER"; exit 1; }

if [ "${1:-}" != "--no-fetch" ]; then
  echo "拉取 upstream ..."
  git fetch upstream --quiet
fi

echo
echo "══ 派生页脱钩巡检（$(git rev-parse --short upstream/main) @ upstream/main）══"
FOUND=0
# 匹配数据行：| aic-d-x.html | src.html | <40位sha> | ... |
grep -E '^\| *aic-d-[^|]+\| *[^|]+\| *[0-9a-f]{40} *\|' "$LEDGER" | while IFS='|' read -r _ derived src sha _rest; do
  derived=$(echo "$derived" | xargs); src=$(echo "$src" | xargs); sha=$(echo "$sha" | xargs)
  if ! git cat-file -e "$sha" 2>/dev/null; then
    echo "⚠️  $derived ← ${src}：登记的版本 $sha 在本仓找不到，请核对台账"
    continue
  fi
  if git diff --quiet "$sha" upstream/main -- "slides/$src"; then
    echo "✓  $derived ← ${src}：源页无上游变更"
  else
    FOUND=1
    echo "●  $derived ← ${src}：源页在上游有变更，评估是否移植——"
    git log --oneline "$sha..upstream/main" -- "slides/$src" | sed 's/^/     /'
  fi
done
echo
LAST=$(grep -oE "上次同步上游: [0-9a-f]+" "$LEDGER" | awk '{print $2}' || true)   # 没有锚点也往下走，不中断同步
echo "══ 关联课、三问卡源页变更（自上次同步 ${LAST}）══"
if [ -n "$LAST" ] && git cat-file -e "$LAST" 2>/dev/null; then
  [ "$(git rev-parse "$LAST")" != "$(git rev-parse upstream/main)" ] || echo "（上次同步之后上游没有新提交。刚同步完的话，看同步脚本当时列出的结果）"
  # aic-rel.js 里点到名的页都看：有三问卡的、登记了关联课的、被别的课引用的（页上会出「哪些课用到本节」）
  for f in $(grep -oE "'[^' /]+\.html'" slides/aic-rel.js | tr -d "'" | sort -u); do
    git diff --quiet "$LAST" upstream/main -- "slides/$f" || echo "●  ${f}：源页有上游变更（核对关联说明和三问卡还对不对）"
  done
else
  echo "（台账缺少「上次同步上游」锚点，跳过）"
fi
echo
echo "处置口径见 docs/派生台账.md「操作口径」。"
