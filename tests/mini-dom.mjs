// 给 slides/ 里的浏览器脚本用的最小 DOM：直接解析仓里真实的 HTML，只实现阅读页和 aic-rel.js 用到的那部分。
// 不排版、不联网；.html 的 CSS 不生效，看得见看不见由测试按 class 和 style.display 判断。
const VOID = new Set(['area', 'br', 'col', 'hr', 'img', 'input', 'link', 'meta', 'source', 'wbr']);
const RAW = new Set(['script', 'style', 'textarea', 'title']);

const one = (el, s) => {
  const [, tag, rest] = s.match(/^([\w-]*)(.*)$/);
  return (!tag || el.tagName === tag.toUpperCase())
    && (rest.match(/[.#][\w-]+/g) || []).every(t => t[0] === '.' ? el.classList.contains(t.slice(1)) : el.id === t.slice(1));
};
function hit(el, steps) {   // 选择器从右往左配，支持 'a, b'、'a b'、'a > b' 和 tag.class#id
  const last = steps[steps.length - 1], rest = steps.slice(0, -1);
  if (!(el instanceof El) || !one(el, last.replace('>', ''))) return false;
  if (!rest.length) return true;
  if (last[0] === '>') return hit(el.parentNode, rest);
  for (let p = el.parentNode; p; p = p.parentNode) if (hit(p, rest)) return true;
  return false;
}

export class El {
  constructor(tag) {
    this.tagName = tag.toUpperCase();
    this.attrs = {};
    this.childNodes = [];
    this.parentNode = null;
    this.listeners = {};
    this.style = { setProperty() {}, removeProperty() {} };
    const el = this;
    this.dataset = new Proxy({}, {
      get: (_, k) => el.attrs['data-' + String(k)],
      set: (_, k, v) => { el.attrs['data-' + String(k)] = String(v); return true; }
    });
    const names = () => (el.attrs.class || '').split(/\s+/).filter(Boolean);
    const write = list => { el.attrs.class = [...new Set(list)].join(' '); };
    this.classList = {
      contains: c => names().includes(c),
      add: (...c) => write([...names(), ...c]),
      remove: (...c) => write(names().filter(n => !c.includes(n))),
      toggle(c, force) {
        const on = force === undefined ? !names().includes(c) : !!force;
        on ? this.add(c) : this.remove(c);
        return on;
      }
    };
  }
  get id() { return this.attrs.id || ''; }
  set id(v) { this.attrs.id = v; }
  get className() { return this.attrs.class || ''; }
  set className(v) { this.attrs.class = v; }
  get children() { return this.childNodes.filter(n => n instanceof El); }
  get parentElement() { return this.parentNode; }
  get firstChild() { return this.childNodes[0] || null; }
  get nextSibling() { const s = this.parentNode.childNodes; return s[s.indexOf(this) + 1] || null; }
  get nextElementSibling() { const s = this.parentNode.children; return s[s.indexOf(this) + 1] || null; }
  get previousElementSibling() { const s = this.parentNode.children; return s[s.indexOf(this) - 1] || null; }
  get textContent() { return this.childNodes.map(n => n instanceof El ? n.textContent : n.text).join(''); }
  set textContent(v) { this.childNodes = [{ text: String(v), parentNode: this }]; }
  set innerHTML(html) { this.childNodes = []; parse(html, this); }
  getAttribute(k) { return this.attrs[k] ?? null; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  removeAttribute(k) { delete this.attrs[k]; }
  insertBefore(node, ref) {
    const i = ref ? this.childNodes.indexOf(ref) : this.childNodes.length;
    this.childNodes.splice(i, 0, node);
    node.parentNode = this;
    return node;
  }
  appendChild(node) { return this.insertBefore(node, null); }
  remove() { const s = this.parentNode.childNodes; s.splice(s.indexOf(this), 1); this.parentNode = null; }
  matches(sel) { return sel.split(',').some(s => hit(this, s.trim().replace(/\s*>\s*/g, ' >').split(/\s+/))); }
  closest(sel) { for (let n = this; n; n = n.parentNode) if (n.matches(sel)) return n; return null; }
  querySelectorAll(sel) { return this.children.flatMap(c => [...(c.matches(sel) ? [c] : []), ...c.querySelectorAll(sel)]); }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  getBoundingClientRect() { return { left: 0, top: 0, width: 0, height: 0 }; }
  scrollIntoView() {}
  focus() {}
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  fire(type, props = {}) {   // 触发事件并一路冒泡上去
    const ev = { type, target: this, prevented: false, preventDefault() { ev.prevented = true; }, ...props };
    for (let n = this; n; n = n.parentNode) for (const fn of n.listeners[type] || []) fn.call(n, ev);
    return ev;
  }
}

export function parse(html, root) {
  const re = /<!--[\s\S]*?-->|<![^>]*>|<\/([\w-]+)\s*>|<([\w-]+)((?:[^"'>]|"[^"]*"|'[^']*')*)>|[^<]+|</g;
  const text = (at, s) => at.childNodes.push({ text: s, parentNode: at });
  let at = root;
  for (let m; (m = re.exec(html));) {
    const [token, close, open, rest] = m;
    if (close) {
      for (let n = at; n !== root; n = n.parentNode) if (n.tagName === close.toUpperCase()) { at = n.parentNode; break; }
    } else if (open) {
      const el = at.appendChild(new El(open));
      for (const a of rest.matchAll(/([^\s=/"'>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) el.attrs[a[1]] = a[2] ?? a[3] ?? a[4] ?? '';
      if (RAW.has(open)) {
        const end = html.indexOf('</' + open, re.lastIndex);
        text(el, html.slice(re.lastIndex, end));
        re.lastIndex = end;
      } else if (!VOID.has(open) && !/\/\s*$/.test(rest)) at = el;
    } else if (!token.startsWith('<!')) text(at, token);
  }
  return root;
}

export function createDocument(html) {
  const doc = parse(html, new El('#document'));
  return Object.assign(doc, {
    readyState: 'complete',
    documentElement: doc.querySelector('html'),
    head: doc.querySelector('head'),
    body: doc.querySelector('body'),
    createElement: tag => new El(tag),
    getElementById: id => doc.querySelector('#' + id)
  });
}
