/* aic-rel.js —— 知识点双向关联网络（数据 + 渲染器，自包含）
 *
 * 设计（2026-08-11 维正需求）：
 *   1) 学了 A 可以干嘛 → next（学完可以去：实战/案例）
 *   2) A 提到了 B，B 在哪 → needs（先懂这些）+ terms（本节提到的概念）
 *   3) 双向 = 只声明正向，反向（"哪些课用到本节"）由渲染器扫全表自动推导——
 *      单点维护：加一条正向声明，两头页面同时生效。
 *   4) 跨境卖家三问卡（维正 2026-09-10）→ biz，显示在课页标题下面。按中文文件名登记，
 *      每种语言各写一份：biz: { zh: {scene 对卖家意味着什么, example 什么时候会用到, skip 哪些可以跳过} }；
 *      英文页、韩文页要等写了 biz.en / biz.ko 才出卡，没写就不显示，不拿中文顶。
 *
 * 维护：只改本文件 AIC_REL 段。file 必须是 slides/ 下真实存在的页面。
 * 挂载：nav-inject.js 动态加载本文件，全部内容页（含原课 231 页被引用时）自动生效。
 */
(function () {
  'use strict';

  var REL = {
    /* ── 跨境卖家三问卡：写法见 docs/内容口径台账.md「写给卖家的写法规范」 ── */
    'zero-0.html': {
      biz: { zh: {
        scene: '填表、翻评论、写文案、回邮件，这些每天占着你时间的活，说一句话就能让 AI 先做一版，你再改。看完这节，你会知道哪些活可以这样交出去。',
        example: '有一堆英文差评要看时，整段贴给 AI，让它按问题归类、列成中文要点。课里把录音整理成会议纪要，用的是同一个办法。',
        skip: '「不会编程，也能做出小工具」那个现场可以先跳过，不影响后面的课。' } } },
    'zero-q-prompt.html': {
      biz: { zh: {
        scene: '同一个 AI，写出来的 Listing 和客服回复能不能直接用，多半看你交代得清不清楚。',
        example: '写五点描述、回客户邮件、让 AI 拆竞品评论之前，先把背景、要求、限制这三块写清楚，再让它动手。',
        skip: '面包店那个拼图玩一遍就行。网上几百字的提示词模板也不用收藏，会这三块就够。' } } },
    'learn-1.html': {
      biz: { zh: {
        scene: 'AI 说某个类目能做、某种打法划算，说的往往是大多数卖家的情况。把你的预算、人手和底线交代清楚，它才是在替你算。',
        example: '问「这个品要不要做」「要不要开沃尔玛」之前，先写清手里有多少钱、几个人、最多能亏多少。拿到回答，再让它标出哪几条是按你的情况说的。',
        skip: '健身房年卡的故事快速看完就行，别跳过最后那两句可以整段抄走的提问。' } } },
    '1-2-hallucination.html': {
      biz: { zh: {
        scene: 'AI 不知道的时候，也会给你一个听起来很像真的答案。竞品一个月卖多少、平台规定怎么写、佣金是几个点，都可能是它编的。',
        example: 'AI 给出的具体数字、规则条文、竞品数据，先回平台后台或官方页面核一遍，再写进选品表。',
        skip: '逐字生成的动画看一个案例就够，原理不用背。只要记住：碰到具体数字、出处、只有你自己店里才有的信息，就多核对一遍。' } } },

    /* ── 实战一 · Listing 与主图 ── */
    'aic-listing-1.html': {
      next: [
        { file: 'aic-listing-2.html', why: '把 3 条假设做成 5 版图' },
        { file: 'aic-listing-3.html', why: '上架实验验证假设' },
      ],
      terms: [{ t: '可证伪的假设', file: 'aic-listing-3.html' }],
    },
    'aic-listing-2.html': {
      needs: [
        { file: 'aic-listing-1.html', why: '先有改图假设，再谈出图' },
        { file: 'zero-q-prompt.html', why: '给 AI 写"图纸"= 写好提示词' },
      ],
      next: [{ file: 'aic-listing-3.html', why: '5 版图交给数据裁决' }],
    },
    'aic-listing-3.html': {
      needs: [{ file: 'aic-listing-1.html', why: '实验验证的就是这节写的假设' }],
      next: [{ file: 'aic-listing-5.html', why: '实验跑完沉淀成 SOP' }],
      terms: [{ t: '数据幻觉与自欺', file: 'aic-select-2.html' }],
    },
    'aic-listing-4.html': {
      needs: [{ file: 'zero-q-prompt.html', why: '写给算法的部分=关键词思维' }],
      next: [{ file: 'aic-listing-3.html', why: '文案改动同样要上架实验' }],
    },
    'aic-listing-5.html': {
      needs: [{ file: 'aic-listing-3.html', why: 'SOP 沉淀的是这轮实验' }],
      next: [{ file: 'aic-team-4.html', why: '把 SOP 里的重复步骤交给 AI' }],
    },

    /* ── 实战二 · 选品 ── */
    'aic-select-1.html': {
      next: [
        { file: 'aic-select-2.html', why: '第一问"需求真不真"展开' },
        { file: 'aic-select-3.html', why: '第二问"打不打得过"展开' },
        { file: 'aic-select-4.html', why: '第三问"赚不赚钱"展开' },
      ],
    },
    'aic-select-2.html': {
      needs: [{ file: 'aic-select-1.html', why: '三问框架的第一问' }],
      terms: [{ t: 'AI 也会编数据（幻觉）', file: '1-2-hallucination.html' }],
    },
    'aic-select-3.html': {
      needs: [{ file: 'aic-select-1.html', why: '三问框架的第二问' }],
      terms: [{ t: '让 AI 独立体检=交代清楚背景', file: 'aic-team-1.html' }],
    },
    'aic-select-4.html': {
      needs: [{ file: 'aic-select-1.html', why: '三问框架的第三问' }],
      next: [{ file: 'aic-select-5.html', why: '四刀账进流水线第④步' }],
    },
    'aic-select-5.html': {
      needs: [
        { file: 'aic-select-2.html', why: '流水线第③步的验真方法' },
        { file: 'aic-select-3.html', why: '流水线第③步的首页体检' },
        { file: 'aic-select-4.html', why: '流水线第④步的四刀账' },
      ],
      next: [{ file: 'aic-team-3.html', why: '第⑤步"AI 抬杠"背后的验证思维' }],
      terms: [{ t: '上下文/背景包', file: 'aic-team-2.html' }],
    },

    /* ── 实战三 · 团队 AI 上岗 ── */
    'aic-team-1.html': {
      needs: [{ file: 'zero-q-prompt.html', why: '五要素=提示词写法的岗位版' }],
      next: [
        { file: 'aic-team-2.html', why: '把背景固化成背景包' },
        { file: 'aic-listing-2.html', why: '实战应用：给 AI 写出图"图纸"' },
      ],
      terms: [{ t: '上下文窗口', file: '5-1.html' }],
    },
    'aic-team-2.html': {
      needs: [{ file: 'aic-team-1.html', why: '先会交代，再谈固化背景' }],
      next: [{ file: 'aic-select-5.html', why: '实战应用：选品流水线的第①步立标准' }],
      terms: [{ t: '上下文溢出（背景包别贴成小说）', file: '5-2.html' }],
    },
    'aic-team-3.html': {
      needs: [{ file: '1-2-hallucination.html', why: '先看幻觉现场演示，再学验证' }],
      next: [{ file: 'aic-select-2.html', why: '实战应用：选品数据的验真' }],
      terms: [{ t: '缓解幻觉的 Prompt 手段', file: '1-2-mitigation-prompt.html' }],
    },
    'aic-d-5-1.html': {
      needs: [{ file: '5-1.html', why: '通用版：上下文窗口的机制详解（本页为电商场景版）' }],
      next: [{ file: 'aic-team-2.html', why: '结论落背景包的完整做法' }],
      terms: [{ t: '上下文溢出的三种处理策略', file: '5-2.html' }],
      biz: { zh: {
        scene: '选品、文案、广告都挤在一个对话里聊，聊得越久，AI 越容易把你早先定的预算和要求忘掉。这节教你怎么把重要的事留住。',
        example: '发现 AI 开始忘事、说重复话的时候，让它把已经定下的结论总结成几条，贴进一个新对话接着聊。',
        skip: '原理可以跳过，想深挖再去看通用版。记住一件事一个对话、重要结论自己存下来就够。' } } },
    'aic-team-4.html': {
      needs: [
        { file: 'aic-team-1.html', why: '交接模板=固定化的任务交代' },
        { file: 'aic-team-3.html', why: '兜底核验用这节的三招' },
      ],
      next: [{ file: 'aic-listing-5.html', why: '实战应用：图文实验 SOP 交给 AI 跑' }],
    },

    /* ── 实战四 · 案例拆解（2026-09-18 发布，已补外向关联） ── */
    'aic-case-1.html': {
      needs: [{ file: 'aic-team-2.html', why: '授权与安全边界的底线：凭证永不进对话框' }],
      next: [
        { file: 'aic-case-2.html', why: '同一套接入，换一个经营问题：复购' },
        { file: 'aic-team-3.html', why: '巡检报告里的数字，抽查着用' },
      ],
    },
    'aic-case-2.html': {
      needs: [
        { file: 'aic-case-1.html', why: '先把紫鸟 CLI 接好，复购分析用的是同一套接入' },
        { file: 'aic-select-4.html', why: 'CPA 上限接的是"盈亏平衡广告费"这本账' },
      ],
      next: [{ file: 'aic-case-3.html', why: '同一个分析跑了 3 次以上？该沉淀成 Skills' }],
    },
    'aic-case-3.html': {
      needs: [{ file: 'aic-team-4.html', why: '先会挑活（三个筛子），再谈沉淀成 Skills' }],
      terms: [
        { t: '通用版：Skill 是什么', file: 'zero-q-skill.html' },
        { t: 'Listing 例子背后的标题与五点口径', file: 'aic-listing-4.html' },
      ],
      next: [
        { file: 'aic-case-4.html', why: '不想从头攒？复刻 + 改造别人的' },
        { file: 'aic-case-5.html', why: '团队已有 SOP？直接转' },
      ],
    },
    'aic-case-4.html': {
      needs: [{ file: 'aic-case-3.html', why: 'Skills 是演化出来的——别人的演化不等于你的' }],
      next: [{ file: 'aic-case-5.html', why: '把你自己的 SOP 也封装进去' }],
    },
    'aic-case-5.html': {
      needs: [
        { file: 'aic-case-3.html', why: '先搞清 Skills 是什么、两个维度怎么判' },
        { file: 'aic-listing-5.html', why: '先有一页纸 SOP，才有东西可转' },
        { file: '10-1.html', why: '通用版：流程固定用 Workflow，不固定用 Agent' },
      ],
      next: [{ file: 'aic-team-4.html', why: '回到你的周任务清单，挑下一个标的' }],
    },

    /* ── 实战五 · AI 工程设计模式（2026-09-20 发布，已补外向关联）── */
    'aic-d-10-1.html': {
      needs: [{ file: '10-1.html', why: '通用版：Workflow 与 Agent 的定义与机制（本页为电商场景版）' }],
      terms: [
        { t: '挑活三筛：这活值不值得交出去', file: 'aic-team-4.html' },
        { t: '交给 AI 还是交给脚本：两个维度', file: 'aic-case-3.html' },
      ],
      next: [
        { file: 'aic-d-10-2.html', why: '决定写死之后，这几步怎么排' },
        { file: 'aic-case-1.html', why: '实例：叫 Agent 的巡检里，固定的那几段仍是流程' },
      ],
    },
    'aic-d-10-2.html': {
      needs: [
        { file: 'aic-d-10-1.html', why: '先判该不该写死，再谈怎么排' },
        { file: '10-2.html', why: '通用版：五种模式的原理、原图与调度器动画（本页为电商场景版）' },
      ],
      terms: [
        { t: '挑刺清单里的标题与五点口径', file: 'aic-listing-4.html' },
        { t: '投票降随机，但不治编数字', file: '1-2-hallucination.html' },
      ],
      next: [
        { file: 'aic-case-3.html', why: '把排法固化下来，就是一份 Skills' },
        { file: 'aic-listing-3.html', why: '文案定稿只是自检，对错交给上架实验' },
      ],
    },
  };

  /* ── 标题表：链接显示用。原课页从 COURSE_FLAT 取不到（内容页不加载 course-data），手工登记被引用者 ── */
  var TITLES = {
    'aic-listing-1.html': '主图决定第一次点击', 'aic-listing-2.html': 'AI 出图：一次 5 版主图',
    'aic-listing-3.html': '上架实验：让数据判对错', 'aic-listing-4.html': '标题与五点：写给两个读者',
    'aic-listing-5.html': '把实验变成 SOP',
    'aic-select-1.html': '能做 ≠ 值得做', 'aic-select-2.html': '需求验真：榜单会骗人',
    'aic-select-3.html': '竞争强弱一眼判', 'aic-select-4.html': '财务底线：一单赚不赚钱',
    'aic-select-5.html': 'AI 上岗：60 分钟选品流水线',
    'aic-team-1.html': 'AI 是同事，不是搜索框', 'aic-team-2.html': '喂料与边界',
    'aic-team-3.html': '验证 AI 的活', 'aic-team-4.html': '一人一流水线',
    'zero-q-prompt.html': '提示词到底怎么写才好？', '1-2-hallucination.html': '大模型幻觉演示',
    '1-2-mitigation-prompt.html': '应对幻觉：Prompt Engineering', '5-1.html': '上下文窗口：AI 的工作记忆', 'aic-d-5-1.html': '上下文窗口：为什么 AI 记不住你的店铺（电商场景版）',
    '5-2.html': '上下文溢出：三种处理策略',
    'aic-case-1.html': '多店铺巡检 Agent', 'aic-case-2.html': '复购分析 Agent',
    'aic-case-3.html': '把重复任务变成 Skills', 'aic-case-4.html': '复刻 + 改造别人的 Skills',
    'aic-case-5.html': '把业务 SOP 转 Skills',
    '10-1.html': 'Workflow vs Agent：先搞清楚你要什么', 'zero-q-skill.html': '最近很火的 Skill 是什么？',
    '10-2.html': '五种 Workflow 模式',
    'aic-d-10-1.html': '写死流程还是放手：Workflow 和 Agent 怎么选（电商场景版）',
    'aic-d-10-2.html': '五种 Workflow 模式：五个电商场景（电商场景版）',
  };

  var CUR = location.pathname.split('/').pop().split('?')[0];
  if (CUR && !/\.[a-z0-9]+$/i.test(CUR)) CUR += '.html'; // 托管美化 URL 补回扩展名
  /* 页面是什么语言看文件名后缀，和 i18n.js 同一口径；不看读者偏好，免得英文标题配中文正文 */
  var LANG = (CUR.match(/\.(en|ko)\.html$/) || [])[1] || 'zh';
  var BASE = CUR.replace(/\.(en|ko)\.html$/, '.html');

  /* 反向推导：谁的 needs/next/terms 指向本页 */
  function backlinks() {
    var out = [];
    Object.keys(REL).forEach(function (src) {
      if (src === CUR) return;
      var r = REL[src];
      var hit = null;
      (r.needs || []).forEach(function (x) { if (x.file === CUR) hit = x.why; });
      (r.next || []).forEach(function (x) { if (x.file === CUR) hit = x.why; });
      (r.terms || []).forEach(function (x) { if (x.file === CUR) hit = x.t; });
      if (hit) out.push({ file: src, why: hit });
    });
    return out;
  }

  function lessonUrl(file) { return 'learn.html#' + encodeURIComponent(file); }
  function titleOf(file) { return TITLES[file] || file; }

  function render() {
    var rel = REL[CUR] || {};
    var back = backlinks();
    var groups = [];
    if (rel.needs && rel.needs.length) groups.push(['🧩 先懂这些', rel.needs.map(function (x) { return { f: x.file, d: x.why }; })]);
    if (rel.terms && rel.terms.length) groups.push(['📖 本节提到的概念', rel.terms.map(function (x) { return { f: x.file, d: x.t }; })]);
    if (rel.next && rel.next.length) groups.push(['🚀 学完可以去', rel.next.map(function (x) { return { f: x.file, d: x.why }; })]);
    if (back.length) groups.push(['🔗 哪些课用到本节', back.map(function (x) { return { f: x.file, d: x.why }; })]);
    if (!groups.length) return;

    var st = document.createElement('style');
    st.textContent =
      '.aic-rel{max-width:var(--content-w,880px);margin:8px auto 40px;padding:0 28px;}' +
      /* 竖屏时 nav-inject 把 body 高度写死，body 底部给翻页条和备案号留的空就不起作用了；这里补上和宽屏一样的 150px，不然最后的链接被盖住点不到 */
      '@media (orientation:portrait) and (max-width:1024px){.aic-rel{padding-bottom:150px;}}' +
      '.aic-rel-card{background:var(--card,#fff);border:1.5px solid var(--border,rgba(0,0,0,.07));border-radius:14px;padding:20px 24px;}' +
      '.aic-rel-h{font-size:13px;font-weight:800;letter-spacing:1px;color:var(--sub,#6b7280);margin-bottom:12px;}' +
      '.aic-rel-g{margin:12px 0 0;}' +
      '.aic-rel-g h5{font-size:13px;font-weight:800;color:var(--text,#1c1c1e);margin:0 0 6px;}' +
      '.aic-rel-g a{display:block;font-size:13.5px;line-height:1.7;color:var(--accent,#0066ff);text-decoration:none;margin:3px 0;}' +
      '.aic-rel-g a:hover{text-decoration:underline;}' +
      '.aic-rel-g a .d{color:var(--sub,#6b7280);}';
    document.head.appendChild(st);

    var box = document.createElement('div');
    box.className = 'aic-rel';
    var html = '<div class="aic-rel-card"><div class="aic-rel-h">知识点关联</div>';
    groups.forEach(function (g) {
      html += '<div class="aic-rel-g"><h5>' + g[0] + '</h5>';
      g[1].forEach(function (it) {
        html += '<a href="' + lessonUrl(it.f) + '" target="_top">' + titleOf(it.f) + ' <span class="d">— ' + it.d + '</span></a>';
      });
      html += '</div>';
    });
    html += '</div>';
    box.innerHTML = html;

    /* 本站的页正文是 main.lesson，原课多半是 article.lesson；都要认，不然会插到 body 外面，窄屏上压住正文 */
    var main = document.querySelector('main.lesson, article.lesson') || document.body.lastElementChild;
    main.parentNode.insertBefore(box, main.nextSibling);
  }

  /* ── 跨境卖家三问卡：插在课页标题下面（阅读器里和单独打开都有）。
     外框和下面「知识点关联」同一套，只把标题和边框换成站里的蓝；深色单独给一档亮蓝 ── */
  function renderBiz() {
    var b = REL[BASE] && REL[BASE].biz && REL[BASE].biz[LANG];
    if (!b) return;
    var T = { zh: ['跨境卖家这样用', '这节对卖家意味着什么', '你什么时候会用到', '哪些可以跳过'],
              en: ['For cross-border sellers', 'What it means for sellers', 'When you will use it', 'What you can skip'],
              ko: ['크로스보더 셀러를 위해', '셀러에게 의미하는 것', '언제 쓰게 되나', '건너뛰어도 되는 부분'] }[LANG];
    var st = document.createElement('style');
    st.textContent =
      '.aic-biz{--biz:#2563eb;--biz-line:rgba(37,99,235,.28);margin:20px 0 8px;background:var(--card,#fff);border:1.5px solid var(--biz-line);border-radius:14px;padding:20px 24px;}' +
      '[data-theme="dark"] .aic-biz{--biz:#60a5fa;--biz-line:rgba(96,165,250,.36);}' +
      '.aic-biz-h{font-size:13px;font-weight:800;letter-spacing:1px;color:var(--biz);margin-bottom:12px;}' +
      '.aic-biz dl{display:grid;grid-template-columns:max-content 1fr;gap:10px 20px;margin:0;}' +
      '.aic-biz dt,.aic-biz dd{margin:0;line-height:1.75;color:var(--text,#1c1c1e);}' +
      '.aic-biz dt{font-size:13px;font-weight:800;padding-top:1px;}' +
      '.aic-biz dd{font-size:14.5px;}' +
      '@media(max-width:600px){.aic-biz{padding:18px;}.aic-biz dl{grid-template-columns:1fr;gap:2px;}.aic-biz dd+dt{margin-top:10px;}}';
    document.head.appendChild(st);
    var box = document.createElement('div');
    box.className = 'aic-biz';
    box.innerHTML = '<div class="aic-biz-h">' + T[0] + '</div><dl>' +
      [b.scene, b.example, b.skip].map(function (v, i) {
        return v ? '<dt>' + T[i + 1] + '</dt><dd>' + v + '</dd>' : '';
      }).join('') + '</dl>';
    var head = document.querySelector('main.lesson > header, article.lesson > header, .lesson-header');
    if (head && head.parentNode) head.parentNode.insertBefore(box, head.nextSibling);
    else { var m = document.querySelector('main.lesson, article.lesson, .slide-container') || document.body; m.insertBefore(box, m.firstChild); }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { renderBiz(); render(); });
  else { renderBiz(); render(); }
})();
