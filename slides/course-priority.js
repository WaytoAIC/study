/* course-priority.js —— 课程分档：必学 must / 建议 should / 选修 opt
   中英韩三个阅读页在 course-data*.js 之后加载，scripts/build-sitemap.mjs 出 llms.txt 时也用它。
   只往每节课、每个主题、每个篇章上写一个 priority，目录结构不动。

   规则（维正 2026-09-10 拍板），从上往下命中为止：
     1. 下面的人工覆盖表：课节 > 主题 > 篇章
     2. 电商实战轨（track:'aic'）全部必学
     3. 上游的学习路线标签 routes（主题自己标了用主题的，没标用篇章的）：
        含 use「只想会用」→ 必学；含 pro「用到专业」→ 建议；其余 → 选修
   要调档位只改覆盖表。单独放一个文件，是因为英韩目录每季度整份取上游，写在里面会被冲掉。 */
window.COURSE_PRIORITY_OVERRIDE = {
  parts:   {
    'p9': 'opt', 'p8': 'opt',              // 一人公司 OPC、雷军创业课 → 选修（维正 2026-09-10）
    'p-ds': 'opt', 'p-algo': 'opt'         // 数据结构、算法：写代码才用得上
  },
  topics:  {                               // 写成 '篇章id/主题id'：主题 id 会重名，p2 和 p3 都有 t-security
    /* 小白三千问：34 个小问题，遇到了再查，不用从头学 */
    'p0/t-zero-faq-usage': 'should', 'p0/t-zero-faq-basics': 'should', 'p0/t-zero-faq-myth': 'should', 'p0/t-zero-faq-money': 'should',
    /* Vibe Coding、SEO 与 GEO：要自己做工具、做独立站时再学 */
    'p7/t-vibe-why': 'should', 'p7/t-vibe-comm': 'should', 'p7/t-vibe-final': 'should',
    'p-seo/t-seo-foundations': 'should', 'p-seo/t-seo-why': 'should', 'p-seo/t-seo-content': 'should',
    'p-seo/t-seo-field': 'should'          // 英文、韩文目录里才有：还是原来的 6 讲
  },
  lessons: {                               // 写中文文件名，三种语言一起生效
    /* AI 教我学习后加的 19 节：先学前 11 节，这些遇到了再学；必学不加量 */
    'learn-12.html': 'should', 'learn-13.html': 'should', 'learn-14.html': 'should', 'learn-15.html': 'should',
    'learn-16.html': 'should', 'learn-17.html': 'should', 'learn-18.html': 'should', 'learn-19.html': 'should',
    'learn-20.html': 'should', 'learn-21.html': 'should', 'learn-22.html': 'should', 'learn-23.html': 'should',
    'learn-24.html': 'should', 'learn-25.html': 'should', 'learn-26.html': 'should', 'learn-27.html': 'should',
    'learn-28.html': 'should', 'learn-29.html': 'should', 'learn-34.html': 'should'
  }
};

window.priorityOf = function (part, topic, lesson) {
  var o = window.COURSE_PRIORITY_OVERRIDE;
  var hand = o.lessons[lesson.file] || o.topics[part.id + '/' + topic.id] || o.parts[part.id];
  if (hand) return hand;
  if (part.track === 'aic') return 'must';
  var routes = topic.routes || part.routes || [];
  if (routes.indexOf('use') >= 0) return 'must';
  if (routes.indexOf('pro') >= 0) return 'should';
  return 'opt';
};

(function () {
  'use strict';
  if (!window.COURSE || !window.COURSE.parts) return;

  /* 主题、篇章取里面最高的一档：有必学就标必学，不然有建议就标建议 */
  function top(list) {
    return list.indexOf('must') >= 0 ? 'must' : (list.indexOf('should') >= 0 ? 'should' : 'opt');
  }

  var byFile = {};
  window.COURSE.parts.forEach(function (p) {
    p.topics.forEach(function (t) {
      t.lessons.forEach(function (l) { l.priority = byFile[l.file] = window.priorityOf(p, t, l); });
      t.priority = top(t.lessons.map(function (l) { return l.priority; }));
    });
    p.priority = window.COURSE_PRIORITY_OVERRIDE.parts[p.id]
      || top(p.topics.map(function (t) { return t.priority; }));
  });
  /* COURSE_FLAT 是目录文件里先拷好的一份，要补写 */
  (window.COURSE_FLAT || []).forEach(function (l) { l.priority = byFile[l.file]; });
})();
