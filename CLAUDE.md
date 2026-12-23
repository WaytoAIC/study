# CLAUDE.md — study(学习站 study.waytoaic.com)

只放推不出来的。本仓 fork 自 `itshen/learn-ai`,**公开 AGPL-3.0**:写进来的每一行都是公开的。运维(DNS / 证书 / 备案 / 发布账本 / 自治等级)在私有运维仓 `WaytoAIC/waytoaic-ops`。

## 发布纪律(最重要)
- **`main` = 生产**:push 即火山 IGA Pages 构建上线。禁直推 main(`.claude/settings.json` deny + 分支保护:需 PR + `guard` 必过 + 禁强推删除,管理员同样生效)
- 从 `origin/main` 开分支;因为是 fork,开 PR 要写全:`gh pr create --repo WaytoAIC/study --head WaytoAIC:<branch>`
- 课页发布 = 运维仓 `publish-page` skill(reviewer 只读审 → 合并 → 线上验证 → 账本)。D22 审过就发(CI 绿 + reviewer「可合并」+ Codex bot 无未处理问题 + 无未决 L0);同仓串行,上一发验证通过才合下一发,不再预建撤回草稿 PR,24h 只作观察期
- 火山 webhook 偶发 500/502:合并后 5 分钟没上线,开一个空提交 PR 补触发,或控制台重新部署
- 不改页面的仓内配置(CLAUDE.md、`.claude/`)可 PR 自合并;改 `slides/nav-inject.js`、登录墙、付费墙 = L0,先问维正
- 提交标题末尾落款 `@Claude Code`,只 add 自己动过的路径

## 内容:四个单一数据源 + 新增知识点七步
权威在 [`docs/内容维护SOP.md`](docs/内容维护SOP.md),这里不复制。要点:
- 目录与轨道只改 `slides/course-data.js`;知识点关联只改 `slides/aic-rel.js`;观点口径先改 [`docs/内容口径台账.md`](docs/内容口径台账.md);审稿进度记在运维仓(D29),不写到页面上
- **原课页永不改**。电商场景版另写派生页 `slides/aic-d-<原名>.html`,登记 [`docs/派生台账.md`](docs/派生台账.md)
- 草稿:`draft:true` 的篇章访客不可见,带 `?preview=1` 才看得到;发布 = 删 `draft:true`
- 挂完目录跑 `python3 scripts/seo_heads.py --all && node scripts/build-sitemap.mjs`(页头换本站 + 重出 `sitemap.xml` / `llms.txt`)
- **页面上不出现审稿进度、待办和占位说明**(如初稿标记、「待某某替换素材」,运维仓 D29,2026-12-17 维正定),CI `guard` 会拦;第一人称与对外口径由维正本人写(L0)

## 给 Agent 用(核心原则,运维仓 D28,扩写自 D25)
**标准**:有人把网址和一件事交给一个全新的 Agent,它不用猜就能办成。新增和改版的页面都适用,没有豁免的类别;错别字和配置类改动不触发。原课页永不改的规矩不变。
- **先写验收题**:写页面前,先写一句用户会交给 Agent 的具体的事。课页通常是「读完这节,回答某个问题」
- **读懂(所有页)**:答案在 HTML 正文里,不跑 JS 也有。图、视频、动画、交互演示里的关键信息有对应文字;数字带单位、日期和适用范围。别拿 `llms.txt` 顶替正文,它很少被读
- **做成(有方法要照做的页)**:放「交给 Agent」模块:一段可复制的提示词,写清目标、步骤、验证方法,以及哪些事必须用户自己做。看有没有要照做的方法,不看页面类型
- **纠错(接口)**:Agent 能直接调用的接口,报错时除错误码外还要说明哪里错了、怎么改、下一步做什么,不带密钥和内部信息。站内接口(拒绝外站请求的)不强制
- **人和 Agent 看同一份内容**:不做只给 Agent 的隐藏文字;给 Agent 的话写成说明,由用户交给它,别写成对来访 Agent 的命令
- **上线前**:开一个全新的 Agent 会话,只给网址和验收题,结果写进 PR。没办成先改页面。不放密钥,付费和不可逆操作留给用户自己做
- **发布**:提示词是功能文字,随页面走 L1;涉及定价或对外口径的部分仍是 L0

## 公开仓红线(提交前自查,CI `guard` 同款)
- 无本机绝对路径:`git grep -nE '/Users/[a-z]+/' -- . ':!.github/*'` 应为空
- 无私钥样字符串与非公开业务数据:规则见 `.github/workflows/check.yml` 的「红线」步骤;Supabase anon key 是设计上公开的,其它任何 key 都不进仓
- 上游原作者不授权课程用于付费社群销售:站内不做「免费课 → 付费社群」阶梯(运维仓 D12)

## 备案号(两处)
- `index.html` 首页底部 + `slides/nav-inject.js` 注入条:ICP `粤ICP备2026120136号-1`、公安 `粤公网安备44030002017077号`;CI 查 `index.html`

## Supabase(学习站账号库,将升格全站账号库)
- 表结构只增不改;改动 SQL 留档在 `supabase/`(如 `supabase/pv_live.sql`)
- `supabase/.temp/` 是 CLI 本地缓存,已 gitignore,不提交

## 上游同步
- 季度跑 `bash scripts/upstream-sync.sh`(口径写在脚本头注释:框架层保留我们的、内容层跟上游、页头由 `seo_heads.py` 重打),停在提交前人工核验;之后 `bash scripts/upstream-diff.sh` 做派生巡检

## 验收与预览
- 纯静态无构建;本地预览 `python3 -m http.server 8809` 后开 `/slides/learn.html?preview=1`
- 测试:推之前本地跑 `node --test tests/`,CI `guard` 也会全跑;新测试文件登记进 `tests/index.js`,漏了会红
- 分支预览:Cloudflare Pages 冷备项目 `study-7v2` 给每个分支一个预览地址 `<branch>.study-7v2.pages.dev`(分支名里的 `/` 变 `-`)
- 线上改动后在运维仓跑 `bash scripts/check-site.sh` 前后各一次
