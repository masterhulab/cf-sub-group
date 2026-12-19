/* ============================================================
 * UI 冒烟测试：把管理台 / 登录页的内联脚本在真实 JS 引擎里跑一遍
 * ------------------------------------------------------------
 * 为什么需要它：
 *   check.mjs 用 new Function() 只做「编译」，抓不到运行时错误。而本项目最典型的
 *   翻车方式是——注释里一个反引号提前闭合模板字符串，语法依然合法，只在页面加载时
 *   抛 `xxx is not defined`。这类问题静态检查看不见，只有真的执行一次才会暴露。
 *
 * 做法：不引入任何浏览器依赖（离线环境装不了 jsdom）。从渲染好的页面里把 id 全部
 *   抠出来注册成桩元素，再用 node:vm 执行脚本。init() → fill() → 各渲染函数的
 *   调用链会真实跑完，只把 DOM 操作收进桩里。
 * ============================================================ */
import vm from 'node:vm';

let passed = 0;
let failed = 0;
function ok(cond, msg) {
  if (cond) { passed++; console.log('  ok   - ' + msg); }
  else { failed++; console.error('  FAIL - ' + msg); }
}
function section(title) { console.log('\n== ' + title + ' =='); }

/* ---------- 极简 DOM 桩件 ---------- */

function matchSimpleSel(el, sel) {
  if (!el || !sel) return false;
  const parts = sel.trim().split(/\s+/);
  const last = parts[parts.length - 1];
  const checkSingle = (node, token) => {
    if (!node || !node.tagName) return false;
    // Split compound selector like button.pbtn:not(.clear-btn) or input[data-cl-name]
    let rest = token;
    const notMatches = [...rest.matchAll(/:not\(([^)]+)\)/g)];
    for (const nm of notMatches) {
      if (checkSingle(node, nm[1])) return false;
    }
    rest = rest.replace(/:not\([^)]+\)/g, '');
    const attrMatches = [...rest.matchAll(/\[([^\]=]+)(?:=(?:"([^"]*)"|'([^']*)'|([^\]]*)))?\]/g)];
    rest = rest.replace(/\[[^\]]+\]/g, '');
    const clsMatches = [...rest.matchAll(/\.([a-zA-Z0-9_-]+)/g)];
    rest = rest.replace(/\.[a-zA-Z0-9_-]+/g, '');
    const idMatch = rest.match(/#([a-zA-Z0-9_-]+)/);
    rest = rest.replace(/#[a-zA-Z0-9_-]+/g, '');
    const tag = rest.trim().toUpperCase();
    if (tag && tag !== '*' && node.tagName !== tag) return false;
    if (idMatch && node.getAttribute('id') !== idMatch[1]) return false;
    for (const cm of clsMatches) {
      if (!node.classList.contains(cm[1])) return false;
    }
    for (const am of attrMatches) {
      const k = am[1];
      const v = am[2] !== undefined ? am[2] : (am[3] !== undefined ? am[3] : am[4]);
      if (v !== undefined) {
        if (node.getAttribute(k) !== v) return false;
      } else if (!node.hasAttribute(k)) {
        return false;
      }
    }
    return true;
  };
  if (!checkSingle(el, last)) return false;
  if (parts.length === 1) return true;
  let cur = el.parentNode;
  for (let i = parts.length - 2; i >= 0; i--) {
    while (cur && !checkSingle(cur, parts[i])) cur = cur.parentNode;
    if (!cur) return false;
    cur = cur.parentNode;
  }
  return true;
}

function parseMiniDom(html, makeElFn) {
  const roots = [];
  const stack = [];
  const selfClosing = new Set(['INPUT', 'BR', 'HR', 'IMG', 'PATH', 'CIRCLE', 'RECT', 'POLYGON', 'LINE']);
  const tokRe = /<\/?([a-zA-Z][\w-]*)([^>]*)>|([^<]+)/g;
  let m;
  while ((m = tokRe.exec(html)) !== null) {
    if (m[3] !== undefined) {
      if (stack.length && m[3].trim()) {
        const top = stack[stack.length - 1];
        top.textContent = (top.textContent || '') + m[3];
      }
      continue;
    }
    const raw = m[0];
    const tag = m[1].toUpperCase();
    if (raw.startsWith('</')) {
      for (let i = stack.length - 1; i >= 0; i--) {
        if (stack[i].tagName === tag) { stack.length = i; break; }
      }
      continue;
    }
    const el = makeElFn(tag);
    const attrs = m[2] || '';
    for (const am of attrs.matchAll(/([a-zA-Z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
      const k = am[1];
      const v = am[2] !== undefined ? am[2] : am[3];
      el.setAttribute(k, v);
      if (k === 'type') el.type = v;
      if (k === 'value') el.value = v;
      if (k === 'placeholder') el.placeholder = v;
    }
    const bareAttrs = attrs.replace(/([a-zA-Z_:][\w:.-]*)\s*=\s*(?:"[^"]*"|'[^']*')/g, ' ');
    for (const bm of bareAttrs.matchAll(/\b([a-zA-Z_][\w:.-]*)\b/g)) {
      if (!el.hasAttribute(bm[1])) el.setAttribute(bm[1], '');
    }
    if (/\bdisabled\b/.test(attrs)) el.disabled = true;
    if (/\bchecked\b/.test(attrs)) el.checked = true;
    if (stack.length) stack[stack.length - 1].appendChild(el);
    else roots.push(el);
    if (!selfClosing.has(tag) && !attrs.trim().endsWith('/')) {
      stack.push(el);
    }
  }
  return roots;
}

function makeEl(tag = 'div', ctxRef = null) {
  const el = {
    tagName: String(tag).toUpperCase(),
    _attrs: Object.create(null),
    _cls: new Set(),
    _children: [],
    _listeners: Object.create(null),
    _ctxRef: ctxRef,
    style: {},
    dataset: {},
    value: '',
    textContent: '',
    checked: false,
    disabled: false,
    hidden: false,
    type: '',
    href: '',
    title: '',
    placeholder: '',
    spellcheck: true,
    offsetWidth: 0,
    scrollTop: 0,
    children: [],
    firstChild: null,
    parentNode: null,
    classList: {
      add: (...c) => c.forEach((x) => el._cls.add(x)),
      remove: (...c) => c.forEach((x) => el._cls.delete(x)),
      toggle: (c, on) => {
        const next = on === undefined ? !el._cls.has(c) : !!on;
        if (next) el._cls.add(c); else el._cls.delete(c);
        return next;
      },
      contains: (c) => el._cls.has(c),
    },
    setAttribute(k, v) {
      el._attrs[k] = String(v);
      if (k === 'class') {
        el._cls = new Set(String(v).split(/\s+/).filter(Boolean));
      }
      if (k === 'id') el.id = String(v);
    },
    getAttribute(k) { return k in el._attrs ? el._attrs[k] : null; },
    removeAttribute(k) { delete el._attrs[k]; },
    hasAttribute(k) { return k in el._attrs; },
    addEventListener(t, fn) { (el._listeners[t] = el._listeners[t] || []).push(fn); },
    removeEventListener(t, fn) {
      if (el._listeners[t]) el._listeners[t] = el._listeners[t].filter((x) => x !== fn);
    },
    dispatchEvent(evt) {
      const e = evt && typeof evt === 'object' ? evt : { type: String(evt || '') };
      if (!e.target) e.target = el;
      if (!e.preventDefault) e.preventDefault = () => {};
      if (!e.stopPropagation) e.stopPropagation = () => {};
      const list = el._listeners[e.type] || [];
      for (const fn of list) fn.call(el, e);
      return true;
    },
    appendChild(c) {
      c.parentNode = el;
      el._children.push(c);
      el.children = el._children;
      el.firstChild = el._children[0] || null;
      return c;
    },
    insertBefore(c) {
      c.parentNode = el;
      el._children.unshift(c);
      el.children = el._children;
      el.firstChild = el._children[0] || null;
      return c;
    },
    removeChild(c) {
      el._children = el._children.filter((x) => x !== c);
      el.children = el._children;
      el.firstChild = el._children[0] || null;
      if (c) c.parentNode = null;
      return c;
    },
    replaceChildren() {
      el._children.forEach((c) => { c.parentNode = null; });
      el._children = [];
      el.children = el._children;
      el.firstChild = null;
    },
    querySelector(sel) {
      return el.querySelectorAll(sel)[0] || null;
    },
    querySelectorAll(sel) {
      const out = [];
      const sels = String(sel).split(',').map((s) => s.trim()).filter(Boolean);
      const walk = (node) => {
        for (const ch of node._children) {
          if (sels.some((s) => matchSimpleSel(ch, s))) out.push(ch);
          walk(ch);
        }
      };
      walk(el);
      return out;
    },
    closest(sel) {
      let cur = el;
      while (cur) {
        if (matchSimpleSel(cur, sel)) return cur;
        cur = cur.parentNode;
      }
      return null;
    },
    contains(other) {
      let cur = other;
      while (cur) {
        if (cur === el) return true;
        cur = cur.parentNode;
      }
      return false;
    },
    focus() { if (el._ctxRef) el._ctxRef.activeElement = el; },
    blur() {}, select() {},
    click() {
      let stopped = false;
      const evt = { type: 'click', target: el, preventDefault() {}, stopPropagation() { stopped = true; } };
      const oc = el.getAttribute('onclick');
      if (oc && el._ctxRef && el._ctxRef.vmCtx) {
        el._ctxRef.vmCtx.__tmpClickEl = el;
        el._ctxRef.vmCtx.__tmpClickEvt = evt;
        vm.runInContext('(function(event){' + oc + '}).call(__tmpClickEl, __tmpClickEvt)', el._ctxRef.vmCtx);
      }
      el.dispatchEvent(evt);
      if (!stopped && el._ctxRef && el._ctxRef.doc) el._ctxRef.doc.dispatchEvent(evt);
    },
    remove() { if (el.parentNode) el.parentNode.removeChild(el); },
    scrollIntoView() {},
    getBoundingClientRect() { return { top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 }; },
  };
  Object.defineProperty(el, 'className', {
    get: () => [...el._cls].join(' '),
    set: (v) => {
      el._cls = new Set(String(v).split(/\s+/).filter(Boolean));
      el._attrs.class = String(v);
    },
  });
  Object.defineProperty(el, 'innerHTML', {
    get: () => (el._html === undefined ? '' : el._html),
    set: (v) => {
      el._html = String(v);
      el._children = [];
      el.children = el._children;
      el.firstChild = null;
      if (el._html && el._html.includes('<')) {
        const parsed = parseMiniDom(el._html, (t) => makeEl(t, el._ctxRef));
        for (const ch of parsed) el.appendChild(ch);
      }
    },
  });
  return el;
}

/* 把页面里出现过的 id 和静态控件全部注册成桩元素。 */
function makeDocument(html) {
  const ctxRef = { vmCtx: null, activeElement: null };
  const registry = new Map();
  const docListeners = Object.create(null);
  const body = makeEl('body', ctxRef);
  const staticControls = [];

  const registerFromAttrs = (el, tagTxt) => {
    const attrPart = tagTxt.replace(/^<[a-zA-Z][\w-]*/, '');
    for (const am of attrPart.matchAll(/([a-zA-Z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
      const k = am[1];
      const v = am[2] !== undefined ? am[2] : am[3];
      el.setAttribute(k, v);
      if (k === 'type') el.type = v;
      if (k === 'value') el.value = v;
    }
    const styleAttr = el.getAttribute('style');
    if (styleAttr) {
      for (const dm of styleAttr.matchAll(/([a-zA-Z-]+)\s*:\s*([^;]+)/g)) {
        el.style[dm[1].replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = dm[2].trim();
      }
    }
    if (/\bopen\b/.test(tagTxt)) el.open = true;
    if (/\bchecked\b/.test(tagTxt)) el.checked = true;
  };

  for (const m of html.matchAll(/\sid="([^"]+)"/g)) {
    const id = m[1];
    if (registry.has(id)) continue;
    const lt = html.lastIndexOf('<', m.index);
    const gt = html.indexOf('>', m.index);
    const tagTxt = lt >= 0 && gt > lt ? html.slice(lt, gt) : '';
    const el = makeEl((tagTxt.match(/^<([a-zA-Z][\w-]*)/) || [])[1] || 'div', ctxRef);
    registerFromAttrs(el, tagTxt);
    registry.set(id, el);
    staticControls.push(el);
  }

  for (const m of html.matchAll(/<(button|div|a)\b([^>]*)>/g)) {
    const tag = m[1];
    const attrs = m[2];
    const idm = attrs.match(/\sid="([^"]+)"/);
    if (idm && registry.has(idm[1])) continue;
    if (tag === 'div' && !/\bclass="[^"]*(?:presets-bar|seg|pw-wrap|langpick|themepick)\b/.test(attrs)) continue;
    if (tag === 'a' && !/\bclass="[^"]*(?:cli-btn|fmt-open)\b/.test(attrs)) continue;
    const el = makeEl(tag, ctxRef);
    registerFromAttrs(el, '<' + tag + attrs);
    staticControls.push(el);
  }

  // Link static presets-bar/modeSeg/pw-wrap children so .closest() and descendant queries work
  const attrOf = (str, name) => {
    const m = str.match(new RegExp('\\b' + name + '="([^"]*)"'));
    return m ? m[1] : null;
  };
  for (const m of html.matchAll(/<div\b([^>]*class="[^"]*(presets-bar|seg|pw-wrap)[^"]*"[^>]*)>([\s\S]*?)<\/div>/g)) {
    const attrs = m[1];
    const kind = m[2];
    const inner = m[3];
    const barId = attrOf(attrs, 'id');
    const barFor = attrOf(attrs, 'data-for');
    let bar = barId ? registry.get(barId) : null;
    if (!bar && barFor) bar = staticControls.find((c) => c.getAttribute('data-for') === barFor);
    if (!bar && kind === 'pw-wrap') {
      const inpId = attrOf(inner, 'id');
      bar = staticControls.find((c) => c.classList.contains('pw-wrap') && c._children.length === 0);
      if (bar && inpId && registry.has(inpId)) bar.appendChild(registry.get(inpId));
    }
    if (!bar) continue;
    for (const bm of inner.matchAll(/<button\b([^>]*)>/g)) {
      const bAttrs = bm[1];
      const existing = staticControls.find((c) =>
        c.tagName === 'BUTTON' &&
        c.getAttribute('onclick') === attrOf(bAttrs, 'onclick') &&
        c.getAttribute('data-v') === attrOf(bAttrs, 'data-v') &&
        c.getAttribute('data-for') === attrOf(bAttrs, 'data-for') &&
        c.getAttribute('data-preset-val') === attrOf(bAttrs, 'data-preset-val') &&
        c.getAttribute('data-preset-rule') === attrOf(bAttrs, 'data-preset-rule') &&
        c.getAttribute('data-preset-region') === attrOf(bAttrs, 'data-preset-region')
      );
      if (existing) bar.appendChild(existing);
    }
  }
  for (const kind of ['langpick', 'themepick']) {
    const box = staticControls.find((c) => c.classList.contains(kind));
    if (!box) continue;
    for (const c of staticControls) {
      if (c !== box && (c.classList.contains(kind + '-btn') || c.classList.contains(kind + '-opt'))) {
        box.appendChild(c);
      }
    }
  }

  if (registry.has('panel-aff') && registry.has('affItemPanes')) {
    registry.get('panel-aff').appendChild(registry.get('affItemPanes'));
  }
  for (const bid of ['btnLogin', 'btnSetup']) {
    const b = registry.get(bid);
    if (b) {
      const sp = makeEl('span', ctxRef);
      sp.setAttribute('class', 'spin');
      b.appendChild(sp);
    }
  }

  const queryAll = (sel) => {
    const sels = String(sel).split(',').map((s) => s.trim()).filter(Boolean);
    const seen = new Set();
    const out = [];
    const push = (el) => { if (!seen.has(el)) { seen.add(el); out.push(el); } };
    for (const el of staticControls) {
      if (sels.some((s) => matchSimpleSel(el, s))) push(el);
    }
    const walk = (node) => {
      for (const ch of node._children) {
        if (sels.some((s) => matchSimpleSel(ch, s))) push(ch);
        walk(ch);
      }
    };
    for (const el of staticControls) walk(el);
    walk(body);
    return out;
  };

  const docObj = {
    documentElement: makeEl('html', ctxRef),
    body,
    head: makeEl('head', ctxRef),
    get activeElement() { return ctxRef.activeElement; },
    getElementById: (id) => registry.get(id) || null,
    querySelector: (sel) => queryAll(sel)[0] || null,
    querySelectorAll: queryAll,
    createElement: (t) => makeEl(t, ctxRef),
    createTextNode: () => makeEl('text', ctxRef),
    addEventListener(t, fn) { (docListeners[t] = docListeners[t] || []).push(fn); },
    removeEventListener(t, fn) {
      if (docListeners[t]) docListeners[t] = docListeners[t].filter((x) => x !== fn);
    },
    dispatchEvent(evt) {
      const e = evt && typeof evt === 'object' ? evt : { type: String(evt || '') };
      if (!e.preventDefault) e.preventDefault = () => {};
      if (!e.stopPropagation) e.stopPropagation = () => {};
      for (const fn of (docListeners[e.type] || [])) fn.call(this, e);
      return true;
    },
    _registry: registry,
    _staticControls: staticControls,
    _ctxRef: ctxRef,
  };
  ctxRef.doc = docObj;
  return docObj;
}

/* ---------- 在 vm 里执行整页脚本 ---------- */
async function runPage(html, { label, apiBody, fetchHandler, confirmVal = true, promptResult = '', pageUrl = 'https://subgroup.example.workers.dev/admin' }) {
  const doc = makeDocument(html);
  const errors = [];
  const apiCalls = [];
  const clipboardWrites = [];
  const downloads = [];
  const toastLogs = [];
  const openedUrls = [];
  let reloads = 0;

  const toastEl = doc.getElementById('toast');
  if (toastEl) {
    let curToast = '';
    Object.defineProperty(toastEl, 'textContent', {
      get: () => curToast,
      set: (v) => { curToast = String(v); toastLogs.push(curToast); },
    });
  }

  const sandbox = {
    document: doc,
    navigator: {
      language: 'zh-CN', userAgent: 'node-smoke',
      clipboard: { writeText: async (txt) => { clipboardWrites.push(String(txt)); } },
    },
    location: {
      origin: 'https://subgroup.example.workers.dev',
      href: pageUrl,
      search: '', hash: '', pathname: '/admin',
      reload() { reloads++; }, assign(u) { sandbox.location.href = String(u); }, replace(u) { sandbox.location.href = String(u); },
    },
    localStorage: (() => {
      const m = new Map();
      return {
        getItem: (k) => (m.has(k) ? m.get(k) : null),
        setItem: (k, v) => m.set(k, String(v)),
        removeItem: (k) => m.delete(k),
        clear: () => m.clear(),
      };
    })(),
    Blob: class MockBlob {
      constructor(parts, opts) { this.parts = parts; this.type = (opts && opts.type) || ''; }
    },
    URL: class MockURL extends URL {
      static createObjectURL(blob) {
        const u = 'blob:mock/' + downloads.length;
        downloads.push({ url: u, content: (blob.parts || []).join(''), type: blob.type });
        return u;
      }
      static revokeObjectURL() {}
    },
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }),
    alert() {}, confirm: () => confirmVal, prompt: () => promptResult,
    open(u) { openedUrls.push(String(u)); return null; },
    fetch: async (url, init) => {
      let bodyObj = null;
      if (init && init.body) {
        try { bodyObj = JSON.parse(init.body); } catch { bodyObj = init.body; }
      }
      apiCalls.push({ url: String(url), method: (init && init.method) || 'GET', body: bodyObj });
      if (fetchHandler) {
        const custom = await fetchHandler(String(url), init, bodyObj);
        if (custom) return custom;
      }
      if (bodyObj && bodyObj._action === 'share-list') {
        return new Response(JSON.stringify({ shares: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      return new Response(JSON.stringify(apiBody), { status: 200, headers: { 'Content-Type': 'application/json' } });
    },
    setTimeout, clearTimeout, setInterval, clearInterval,
    console, Response, Request, Headers, URLSearchParams,
    TextEncoder, TextDecoder, crypto: globalThis.crypto,
    btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
    atob: (s) => Buffer.from(s, 'base64').toString('binary'),
    addEventListener() {}, removeEventListener() {},
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.globalThis = sandbox;

  const ctx = vm.createContext(sandbox);
  doc._ctxRef.vmCtx = ctx;
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);

  const onRejection = (e) => errors.push('未处理的 Promise 拒绝: ' + (e && e.message ? e.message : String(e)));
  process.on('unhandledRejection', onRejection);
  for (let i = 0; i < scripts.length; i++) {
    try {
      vm.runInContext(scripts[i], ctx, { filename: `${label}#script${i + 1}`, timeout: 10000 });
    } catch (e) {
      errors.push(`第 ${i + 1} 段脚本执行抛错: ${e.message}`);
    }
  }
  // 等 init() 里的 await 链跑完
  await new Promise((r) => setTimeout(r, 250));
  process.off('unhandledRejection', onRejection);

  return {
    doc, errors, win: sandbox, apiCalls, clipboardWrites, downloads, toastLogs, openedUrls,
    getReloads: () => reloads,
    get: (id) => doc._registry.get(id) || null,
  };
}

/* init() 将 fill() 包在 try/catch 中失败时只弹 toast，
 * 因此需要显式断言页面加载后没有弹出异常提示。 */
function assertNoSwallowedError(page, label) {
  const toast = page.get('toast');
  const txt = toast ? String(toast.textContent || '') : '';
  const bad = /失败|错误|Error|not defined|undefined is not/.test(txt);
  ok(!bad, `${label}没有把异常吞进 toast` + (bad ? ' → toast 内容: ' + JSON.stringify(txt) : ''));
}

/* ---------- 准备两份渲染好的页面 ---------- */

const { default: worker } = await import('../_worker.js');
const kvStore = new Map();
const env = {
  SUB_URLS: 'https://upstream.example.com/sub',
  SUB_TOKEN: 'smoke-token',
  CFSUB_KV: {
    get: async (k, t) => (t === 'json' ? (kvStore.has(k) ? JSON.parse(kvStore.get(k)) : null) : (kvStore.get(k) ?? null)),
    put: async (k, v) => { kvStore.set(k, String(v)); },
  },
};
const workerCtx = { caches: { match: async () => null, put: async () => {} }, waitUntil() {} };
const BASE = 'https://subgroup.example.workers.dev';
const HTML_HEADERS = { Accept: 'text/html,application/xhtml+xml' };

const SAMPLE_ITEMS = [
  {
    name: '极速 IEPL 跨境专线', desc: '晚高峰千兆跑满', url: 'https://example.com/aff1',
    badge: '官方精选', tag: 'IEPL专线', price: '低至 ¥15/月',
    coupon: 'SUBGROUP88', discount: '限时 88 折', features: ['千兆跑满', '原生解锁'],
  },
  {
    name: '高速 BGP 智能加速', desc: '多线负载均衡', url: 'https://example.com/aff2',
    badge: '超低延迟', tag: 'BGP全互联', price: '低至 ¥12/月',
  },
];
const SAMPLE_CFG = {
  affConfig: {
    enabled: true, title: '精选网络与优质节点',
    sub: '专线直连 · 流媒体与 AI 全解锁',
    showOnLogin: true, showOnSidebar: true,
    items: SAMPLE_ITEMS,
  },
  socialConfig: { github: 'https://github.com/masterhulab', telegram: 'https://t.me/masterhux' },
};
await env.CFSUB_KV.put('config', JSON.stringify(SAMPLE_CFG));

const pw = 'Smoke!pass123';
const setup = await worker.fetch(new Request(BASE + '/admin/api', {
  method: 'POST', body: JSON.stringify({ _action: 'admin-setup', password: pw, confirm: pw }),
}), env, workerCtx);
const cookie = (setup.headers.get('Set-Cookie') || '').split(';')[0];

const loginHtml = await (await worker.fetch(new Request(BASE + '/admin', { headers: HTML_HEADERS }), env, workerCtx)).text();
const adminHtml = await (await worker.fetch(new Request(BASE + '/admin', { headers: { ...HTML_HEADERS, Cookie: cookie } }), env, workerCtx)).text();

const ADMIN_API_BODY = {
  ...SAMPLE_CFG,
  sources: [], manualNodes: [], name: 'SubGroup', cacheTtl: 600,
  groupMin: 3, groupSubMin: 2, mixedPort: 7890, mode: 'rule', subToken: 'smoke-token',
  include: [], exclude: [], rules: [], rename: true, emoji: true, keepName: false, allowLan: false,
};

/* ---------- 1. 管理控制台 ---------- */
section('管理控制台脚本运行');
{
  const page = await runPage(adminHtml, { label: 'admin', apiBody: ADMIN_API_BODY });
  ok(page.errors.length === 0, '管理台脚本无运行时错误' + (page.errors.length ? ' → ' + page.errors.join(' | ') : ''));
  assertNoSwallowedError(page, '管理台');

  // 编辑器函数必须真的挂在 window 上，否则 onclick 点了毫无反应且不报错
  for (const fn of ['affAddItem', 'affRemoveItem', 'affMoveItem', 'affRenderItems', 'loadDefaultAffTemplate', 'affGoTab', 'switchTab']) {
    ok(typeof page.win[fn] === 'function', `window.${fn} 可被内联处理器调用`);
  }

  /* ---- 内层页签: 展示设置 + 每个条目一个页签 + JSON ---- */
  const tabsHtml = (page.get('affSubtabs') || {}).innerHTML || '';
  ok(tabsHtml.length > 0, '内层页签栏渲染出了页签');
  const tabKeys = (tabsHtml.match(/data-subtab="([^"]*)"/g) || []).map((s) => s.slice(13, -1));
  ok(tabKeys[0] === 'set', '第一个页签是展示设置（默认落在这一页）');
  ok(tabKeys.includes('json'), '存在高级 JSON 页签');
  const itemTabCount = tabKeys.filter((k) => k.startsWith('item:')).length;
  ok(itemTabCount === SAMPLE_ITEMS.length,
    `每个推荐条目各一个页签（${itemTabCount} / ${SAMPLE_ITEMS.length}）`);
  // 这是本页签方案最容易踩的坑: switchTab() 用的是 document.querySelectorAll('.tab')
  // 与 ('.panel'), **不限定父容器** —— 内层复用这两个类名就会被它一起隐藏。
  ok(!/class="tab\b/.test(tabsHtml) && !/data-tab=/.test(tabsHtml),
    '内层页签不复用 .tab / data-tab（否则会被 switchTab() 一起隐藏）');
  ok(tabsHtml.includes('subtab-add'), '「+ 新增条目」是页签栏里的动作入口');
  // 页签文字取自条目「名称」—— 否则条目一多全是"条目 1 / 条目 2", 认不出哪个是哪个
  ok(tabsHtml.includes('极速 IEPL 跨境专线'), '条目页签文字取自条目的名称字段');

  /* ---- 每个条目一个 pane: 左配置 / 右预览 ---- */
  const panesHtml = (page.get('affItemPanes') || {}).innerHTML || '';
  const paneCount = (panesHtml.match(/class="subpane"/g) || []).length;
  ok(paneCount === SAMPLE_ITEMS.length,
    `每个条目一个 pane（${paneCount} / ${SAMPLE_ITEMS.length}）`);
  ok(!/class="panel\b/.test(panesHtml), '条目 pane 不复用 .panel 类名');
  ok(panesHtml.includes('data-subpane="item:0"'), '条目 pane 用 data-subpane 标识');

  const FIELDS = ['name', 'url', 'desc', 'badge', 'tag', 'price', 'coupon', 'discount', 'features'];
  const missing = FIELDS.filter((k) => !panesHtml.includes('data-aff-field="' + k + '"'));
  ok(missing.length === 0, '每个字段都有对应的输入框' + (missing.length ? ' → 缺失: ' + missing.join(', ') : ''));
  const cardCount = (panesHtml.match(/class="aff-ed-item"/g) || []).length;
  ok(cardCount === SAMPLE_ITEMS.length, `条目编辑器数量与配置一致（${cardCount} / ${SAMPLE_ITEMS.length}）`);
  ok(panesHtml.includes('SUBGROUP88'), '优惠码被填进输入框');
  ok(panesHtml.includes('千兆跑满'), '特性数组按行填入 textarea');
  ok(!panesHtml.includes('<script'), '拼出的字段 HTML 里没有脚本标签');
  // 字段是动态生成的，i18n 必须挂在 span 上；挂在 label 上会被 applyLang 连输入框一起抹掉
  ok(!/<label[^>]*data-i18n=/.test(panesHtml), 'data-i18n 挂在 span 上而不是 label 上');
  ok((panesHtml.match(/class="aff-split"/g) || []).length === SAMPLE_ITEMS.length,
    '每个条目页都是左配置 / 右预览两栏');

  /* ---- 预览与访客侧共用同一渲染器 ----
   * 预览直接调用访客侧的 affCompactHtml() 生成紧凑卡片，确保后台预览与访客所见一致。 */
  const pvSet = (page.get('affPvSet') || {}).innerHTML || '';
  ok(pvSet.includes('class="aff-wrap"'), '预览用访客侧的 .aff-wrap 容器');
  const pvCardCount = (pvSet.match(/class="aff-item"/g) || []).length;
  ok(pvCardCount === SAMPLE_ITEMS.length,
    `展示设置页预览全部条目（${pvCardCount} / ${SAMPLE_ITEMS.length}）`);
  ok(!pvSet.includes('aff-card-item'), '预览不再渲染管理台专属的长卡片（那个组件访客看不到）');
  ok(pvSet.includes('精选网络与优质节点'), '预览横幅回写板块标题');
  ok(pvSet.includes('专线直连 · 流媒体与 AI 全解锁'), '预览横幅回写板块副标题');
  ok(page.get('affSub') && page.get('affSub').value === '专线直连 · 流媒体与 AI 全解锁',
    '副标题输入框被 fill() 回填');
  ok(pvSet.includes('SUBGROUP88'), '预览卡片带优惠码（访客真的能看到）');
  ok(pvSet.includes('aff-price') && pvSet.includes('aff-badge') && pvSet.includes('aff-tag'),
    '预览卡片带价格 / 徽标 / 标签');

  // 条目页的预览只显示"这一条"—— 逐条编辑时看单张卡片才看得清文案换行、徽标会不会挤。
  // 内容由 affRenderPreviews() 写进动态生成的 affPvItem0, 桩件注册不到动态 id,
  // 所以这里验结构: 每个条目页各有一个 affPvItem<i> 预览栏。
  ok((panesHtml.match(/class="aff-pv"/g) || []).length === SAMPLE_ITEMS.length,
    '每个条目页各有一个预览栏');
  ok(panesHtml.includes('id="affPvItem0"') && panesHtml.includes('id="affPvItem1"'),
    '条目页的预览容器按条目序号命名（各自只显示本条目）');

  /* ---- 页签切换 ---- */
  ok(String((page.get('affPaneSet') || {}).style.display) !== 'none', '初始显示展示设置页');
  ok(String((page.get('affPaneJson') || {}).style.display) === 'none', '初始隐藏 JSON 页');

  page.win.affGoTab('json');
  ok(String((page.get('affPaneJson') || {}).style.display) !== 'none', '切到 JSON 页后可见');
  ok(String((page.get('affPaneSet') || {}).style.display) === 'none', '切到 JSON 页后展示设置页隐藏');
  const jsonVal = (page.get('affItemsJson') || {}).value || '';
  ok(Array.isArray(JSON.parse(jsonVal || 'null')), '切到 JSON 页时把表单序列化进 textarea');
  ok(/\bdata-subtab="json"/.test((page.get('affSubtabs') || {}).innerHTML || '')
     && /class="subtab[^"]*on[^"]*"[^>]*data-subtab="json"/.test((page.get('affSubtabs') || {}).innerHTML || ''),
    '切到 JSON 页后页签高亮跟着走');

  // JSON 写坏时不许切走 —— 否则用户以为改动生效了, 其实全丢了
  page.get('affItemsJson').value = '{ 坏掉的 json';
  page.win.affGoTab('set');
  ok(String((page.get('affPaneJson') || {}).style.display) !== 'none', 'JSON 非法时拒绝切走（停在 JSON 页）');

  page.get('affItemsJson').value = JSON.stringify(SAMPLE_ITEMS, null, 2);
  page.win.affGoTab('set');
  ok(String((page.get('affPaneSet') || {}).style.display) !== 'none', 'JSON 修好后可以切回展示设置');
  ok(String((page.get('affPaneJson') || {}).style.display) === 'none', '切走后 JSON 页隐藏');
  ok((page.get('affItemPanes') || {}).innerHTML.indexOf('SUBGROUP88') > 0,
    '从 JSON 切回时把条目重新渲染成条目页');

  // 概览页的推荐块已移除：它和「推荐机场」页重复，会把概览页的重点冲淡。
  ok(!page.get('ovAffBox'), '管理控制台不再有概览推荐块 ovAffBox');

  // 访客页面（登录页 / 提示页 / 门户）需完整呈现价格、优惠码、徽标与标签。
  for (const [label, url, wantStatus, listId, ghId] of [
    ['订阅提示页', BASE + '/?token=wrong-token', 401, 'n-aff-list', 'n-gh'],
    ['订阅者门户', BASE + '/?token=smoke-token', 200, 'p-aff-list', 'p-gh'],
  ]) {
    const r = await worker.fetch(new Request(url, { headers: HTML_HEADERS }), env, workerCtx);
    ok(r.status === wantStatus, `${label}返回 ${wantStatus}（实得 ${r.status}）`);
    const html = await r.text();
    const p = await runPage(html, { label, apiBody: ADMIN_API_BODY });
    ok(p.errors.length === 0, `${label}脚本无运行时错误` + (p.errors.length ? ' → ' + p.errors.join(' | ') : ''));
    assertNoSwallowedError(p, label);

    const list = p.get(listId);
    const inner = list ? list.innerHTML : '';
    ok(inner.length > 0, `${label}渲染出了推荐卡片`);
    ok(inner.includes('aff-price'), `${label}显示价格`);
    ok(inner.includes('aff-coupon-chip'), `${label}显示优惠码`);
    ok(inner.includes('aff-badge') && inner.includes('aff-tag'), `${label}显示徽标与标签`);
    ok(inner.includes('rel="noopener noreferrer"'), `${label}外链带 noopener`);
    ok(!/href="javascript:/i.test(inner), `${label}不存在 javascript: 伪协议链接`);

    // 对外链接：提示页与门户是访客唯一看得到的地方，必须真的回填而不是留个死链。
    // 两个胶囊在 HTML 里都是先 display:none 渲染的（静态渲染时不知道有没有配置），
    // 所以光回填 href 不够 —— 还得把 display 恢复成空串，否则链接存在但永远看不见。
    const gh = p.get(ghId);
    ok(gh && gh.href === 'https://github.com/masterhulab', `${label}回填了 GitHub 链接`);
    ok(gh && String(gh.style.display) === '', `${label}GitHub 胶囊可见（display:none 已被恢复）`);
    const socialRow = p.get(ghId.replace('-gh', '-social'));
    ok(socialRow && String(socialRow.style.display) === '', `${label}对外链接整行可见`);
  }

  // 保存/放弃按钮：干净状态下必须不可见
  const sa = page.get('saveActions');
  ok(!!sa && !sa.classList.contains('show'), '无改动时保存/放弃按钮处于隐藏状态');
  const dirty = page.get('dirty');
  ok(!!dirty && !dirty.classList.contains('show'), '无改动时不显示「未保存更改」提示');
}

/* ---------- 2. 登录页 ---------- */
section('登录页脚本运行');
{
  const page = await runPage(loginHtml, { label: 'login', apiBody: {} });
  ok(page.errors.length === 0, '登录页脚本无运行时错误' + (page.errors.length ? ' → ' + page.errors.join(' | ') : ''));
  assertNoSwallowedError(page, '登录页');
  const list = page.get('loginAffList');
  const html = list ? list.innerHTML : '';
  ok(html.length > 0, '登录页推荐块渲染出了内容');
  ok(html.includes('aff-price'), '登录页紧凑卡片显示价格');
  ok(html.includes('aff-coupon-chip'), '登录页紧凑卡片显示优惠码');
  ok(html.includes('aff-badge') && html.includes('aff-tag'), '登录页紧凑卡片显示徽标与标签');
  const cardCount = (html.match(/class="aff-item"/g) || []).length;
  ok(cardCount === SAMPLE_ITEMS.length, `登录页卡片数量与配置一致（${cardCount} / ${SAMPLE_ITEMS.length}）`);

  const peek = page.doc.querySelector('.peek');
  ok(!!peek && peek.getAttribute('aria-pressed') === 'false', '密码显隐按钮初始 aria-pressed=false');
  if (peek) {
    peek.dispatchEvent({ type: 'click', target: peek });
    ok(peek.getAttribute('aria-pressed') === 'true', '点击显隐按钮后 aria-pressed 更新为 true');
    ok(String(peek.getAttribute('aria-label') || '').includes('隐藏'), '显隐按钮切换后更新 aria-label');
  }
  const enOpt = page.doc.querySelectorAll('.langpick-opt').find((b) => b.getAttribute('data-lang') === 'en');
  if (enOpt) {
    enOpt.dispatchEvent({ type: 'click', target: enOpt });
    const enHtml = list ? list.innerHTML : '';
    ok(enHtml.includes('Copy'), '登录页切换英文后推荐卡片复制按钮同步为 Copy');
    ok(peek && peek.getAttribute('aria-label') === 'Hide password', '切换英文后显隐按钮 aria-label 同步更新');
  }
}

/* ---------- 登录页英文错误回显（401 / 429） ---------- */
section('登录页英文错误提示');
{
  let mode = 401;
  const page = await runPage(loginHtml, {
    label: 'login-en-err',
    apiBody: {},
    fetchHandler: async () => {
      if (mode === 401) {
        return new Response(JSON.stringify({ error: '密码错误', code: 'E_BAD_PW' }), {
          status: 401, headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ error: '密码尝试过于频繁，请一分钟后再试', code: 'E_RATE_LIMIT' }), {
        status: 429, headers: { 'Content-Type': 'application/json' },
      });
    },
  });
  const enOpt = page.doc.querySelectorAll('.langpick-opt').find((b) => b.getAttribute('data-lang') === 'en');
  enOpt.dispatchEvent({ type: 'click', target: enOpt });
  page.get('pw').value = 'wrong-pass';
  page.get('fLogin').dispatchEvent({ type: 'submit', preventDefault() {} });
  await new Promise((r) => setTimeout(r, 30));
  const err1 = String((page.get('errTxt') || {}).textContent || '');
  ok(err1.length > 0 && !/[\u4e00-\u9fa5]/.test(err1), `英文登录 401 显示英文错误: ${err1}`);

  mode = 429;
  page.get('fLogin').dispatchEvent({ type: 'submit', preventDefault() {} });
  await new Promise((r) => setTimeout(r, 30));
  const err2 = String((page.get('errTxt') || {}).textContent || '');
  ok(err2.length > 0 && !/[\u4e00-\u9fa5]/.test(err2), `英文登录 429 显示英文限流提示: ${err2}`);
}

/* ---------- 3. 空配置 / 关开关时的降级 ---------- */
section('推荐块关闭与空列表');
{
  const kv2 = new Map();
  const env2 = {
    ...env,
    CFSUB_KV: {
      get: async (k, t) => (t === 'json' ? (kv2.has(k) ? JSON.parse(kv2.get(k)) : null) : (kv2.get(k) ?? null)),
      put: async (k, v) => { kv2.set(k, String(v)); },
    },
  };
  await env2.CFSUB_KV.put('config', JSON.stringify({
    affConfig: { enabled: false, items: SAMPLE_ITEMS },
  }));
  const html = await (await worker.fetch(new Request(BASE + '/admin', { headers: HTML_HEADERS }), env2, workerCtx)).text();
  const page = await runPage(html, { label: 'login-off', apiBody: {} });
  ok(page.errors.length === 0, '关闭推荐开关时登录页脚本仍无错' + (page.errors.length ? ' → ' + page.errors.join(' | ') : ''));
  const box = page.get('loginAff');
  ok(!!box && box.style.display === 'none', '总开关关闭时整块容器被隐藏（而不是留个空壳标题）');

  // 控制台侧边栏：tab 隐藏时「推荐」分组标题必须一起隐藏，
  // 否则会留下一个小标题下面空无一物，看起来像加载失败。
  const setup2 = await worker.fetch(new Request(BASE + '/admin/api', {
    method: 'POST', body: JSON.stringify({ _action: 'admin-setup', password: pw, confirm: pw }),
  }), env2, workerCtx);
  const cookie2 = (setup2.headers.get('Set-Cookie') || '').split(';')[0];
  const adminOff = await (await worker.fetch(new Request(BASE + '/admin', { headers: { ...HTML_HEADERS, Cookie: cookie2 } }), env2, workerCtx)).text();
  const ap = await runPage(adminOff, { label: 'admin-off', apiBody: { affConfig: { enabled: false, items: SAMPLE_ITEMS }, sources: [], manualNodes: [] } });
  ok(ap.errors.length === 0, '关闭推荐开关时控制台脚本仍无错' + (ap.errors.length ? ' → ' + ap.errors.join(' | ') : ''));
  // 这一趟的 apiBody **没有 socialConfig**, 于是社交输入框是空的,
  // renderSocialPreview 会走到「无值」分支 —— 那条分支最容易藏裸标识符之类的错误。
  assertNoSwallowedError(ap, '空社交配置下的控制台');
  const tabAff = ap.get('tab-aff');
  const hdAff = ap.get('sideHdAff');
  ok(!!tabAff && tabAff.style.display === 'none', '总开关关闭时侧边栏推荐 tab 被隐藏');
  ok(!!hdAff && hdAff.style.display === 'none', '总开关关闭时「推荐」分组标题一起隐藏（不留空标题）');
}

/* ---------- 弱令牌告警条 ---------- */
section('弱令牌告警条');
{
  // 告警条仅在令牌为空或为示例占位值时触发，随机短串仅通过输入框旁强度提示提醒。
  const cases = [
    ['令牌为空', '', true],
    ['仍是模板默认值', 'CHANGE_ME_SUB_TOKEN', true],
    ['13 位随机串', 'aB3xY9zQ2wE5', false],
    ['令牌足够强', 'aB3!xY9zQ2wE5rT8uI0o', false],
  ];
  for (const [label, token, wantShown] of cases) {
    const page = await runPage(adminHtml, {
      label: 'admin-' + token,
      apiBody: { ...ADMIN_API_BODY, subToken: token },
    });
    const box = page.get('tokenWarn');
    const shown = !!box && box.style.display !== 'none';
    ok(shown === wantShown, `${label} → 告警${wantShown ? '显示' : '隐藏'}（实得 ${shown ? '显示' : '隐藏'}）`);

    // 告警条不该再出现 warn 档 —— 只剩红灯。留着黄色样式就是死代码。
    if (shown) {
      const cls = String(box.className);
      ok(!cls.includes('warn'), `${label} → 告警不带 warn 档（只剩红灯）`);
      const title = page.get('tokenWarnTitle');
      const desc = page.get('tokenWarnDesc');
      ok(!!title && String(title.textContent).length > 0, `${label} → 有标题文案`);
      ok(!!desc && String(desc.textContent).length > 0, `${label} → 有说明文案`);
    }

    // 同一页里「安全与运行状态」的令牌行必须跟着变 ——
    // 顶部红条说"没设防"、下面绿点说"已就绪"是自相矛盾, 且绿点更容易被信。
    const rows = page.get('statusList') && page.get('statusList')._children;
    const first = rows && rows[0];
    ok(!!first && String(first.innerHTML).includes(wantShown ? 'stat-dot warn' : 'stat-dot ok'),
      `${label} → 运行状态里令牌一行标为 ${wantShown ? 'warn' : 'ok'}`);
  }
}

/* ---------- 令牌强度提示（输入辅助，不是告警） ---------- */
section('令牌强度提示');
{
  // 这是「低熵令牌」风险的接手方。它和告警条的分工必须清晰:
  //   告警条 = 确定性判据 + 每页显示 + 要求行动;
  //   强度提示 = 启发式判据 + 只在编辑令牌时可见 + 只做描述。
  // 所以这里验的是"描述对不对"和"生成按钮什么时候出现", 而不是"是否报警"。
  const hintCases = [
    // [label, token, 期望档位, 生成按钮是否可见, 文案里必须出现的关键词]
    ['空', '', 'bad', true, '令牌'],
    ['占位值', 'change_me_sub_token', 'bad', true, '示例'],
    ['又短又单一', 'aaaaaaaa', 'weak', false, '单一'],
    ['够长但单一', 'aaaaaaaaaaaaaaaaaaaaaa', 'weak', false, '种类'],
    ['偏短但够杂', 'aB3!xY9z', 'weak', false, '短'],
    ['13 位随机（应判为足够安全）', 'aB3xY9zQ2wE5', 'ok', false, '安全'],
    ['长随机串', 'aB3!xY9zQ2wE5rT8uI0o', 'ok', false, '安全'],
  ];
  for (const [label, token, wantCls, wantGen, keyword] of hintCases) {
    const page = await runPage(adminHtml, {
      label: 'hint-' + (token || 'empty'),
      apiBody: { ...ADMIN_API_BODY, subToken: token },
    });
    const box = page.get('tokHint');
    const cls = box ? String(box.className) : '';
    ok(cls.includes(wantCls), `${label} → 强度档位为 ${wantCls}（实得 ${cls || '无'}）`);
    const tx = page.get('tokHintTx');
    const txt = tx ? String(tx.textContent) : '';
    ok(txt.length > 0 && !/undefined|NaN|\{n\}|\{k\}/.test(txt),
      `${label} → 文案已填充且占位符已替换` + (/undefined|NaN|\{n\}|\{k\}/.test(txt) ? ` → ${txt}` : ''));
    ok(txt.includes(keyword), `${label} → 文案提到「${keyword}」`);

    // 生成按钮只在"还没有可用令牌"时出现。
    // 有令牌时替换会让所有已分发的订阅链接立刻失效, 得逐个通知用户 ——
    // 这种高破坏性操作不该做成一个顺手就能点的按钮。
    const gen = page.get('tokGenBtn');
    const genShown = !!gen && gen.style.display !== 'none';
    ok(genShown === wantGen, `${label} → 生成按钮${wantGen ? '可见' : '隐藏'}`);
  }

  // 生成按钮点下去要真的填进去, 而且要填得够强
  const page = await runPage(adminHtml, {
    label: 'gen-token',
    apiBody: { ...ADMIN_API_BODY, subToken: '' },
  });
  const before = String(page.get('subToken').value || '');
  page.win.genSubToken();
  const after = String(page.get('subToken').value || '');
  ok(after.length === 24, `生成的令牌为 24 位（实得 ${after.length}）`);
  ok(after !== before && /^[a-zA-Z0-9]+$/.test(after), '生成的令牌是新的字母数字串');
  ok(!/[lIO01]/.test(after), '生成的令牌不含形近字符 l/I/O/0/1');
  // 填完必须立刻重算强度提示, 否则输入框旁边还挂着"还没有令牌"
  const clsAfter = String(page.get('tokHint').className);
  ok(clsAfter.includes('ok'), `生成后强度提示立刻变绿（实得 ${clsAfter}）`);
  ok(String(page.get('tokenWarn').style.display) === 'none', '生成后顶部红灯立刻消失');
  ok(String(page.get('tokGenBtn').style.display) === 'none',
    '生成后按钮自动收起（已有可用令牌，不该再提供一键替换）');
}

/* ---------- 全部按钮与交互路径覆盖 ---------- */
section('管理台全部按钮与交互路径');
{
  const flush = () => new Promise((r) => setTimeout(r, 30));
  let curShareList = [{
    id: 'shr00001', token: 'share:shr00001:secret123456', label: '测试分享',
    groups: ['日本'], formats: ['clash'], expiresAt: 0, maxUses: 10, uses: 1,
    disabled: false, createdAt: Date.now(), lastUsedAt: 0,
  }];
  let curCfg = {
    ...ADMIN_API_BODY,
    sources: ['https://upstream.example.com/sub'],
    manualNodes: ['ss://YWVzLTI1Ni1nY206cHcx@1.1.1.1:443#HK01'],
  };
  const page = await runPage(adminHtml, {
    label: 'admin-buttons',
    apiBody: curCfg,
    fetchHandler: async (url, init, body) => {
      const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'Content-Type': 'application/json' } });
      if (!init || init.method === 'GET') return json(curCfg);
      if (body && body._action === 'share-list') return json({ shares: curShareList });
      if (body && body._action === 'share-create') {
        const s = {
          id: 'shr00002', token: 'share:shr00002:newsecret999',
          ...body.share, uses: 0, createdAt: Date.now(), lastUsedAt: 0,
        };
        curShareList.push(s);
        return json({ ok: true, share: s });
      }
      if (body && body._action === 'share-update') {
        curShareList = curShareList.map((x) => (x.id === body.id ? { ...x, ...body.share } : x));
        return json({ ok: true });
      }
      if (body && body._action === 'share-regen-secret') {
        curShareList = curShareList.map((x) => (x.id === body.id ? { ...x, token: 'share:' + x.id + ':rotated777' } : x));
        return json({ ok: true });
      }
      if (body && body._action === 'share-delete') {
        curShareList = curShareList.filter((x) => x.id !== body.id);
        return json({ ok: true });
      }
      if (body && body._action === 'admin-change-password') return json({ ok: true });
      if (body && body._action === 'admin-logout') return json({ ok: true });
      if (body && body._action === 'import-config') {
        curCfg = { ...curCfg, ...body.config };
        return json({ ok: true });
      }
      if (body && body._test) {
        return json({
          ok: true, total: 3, nodesTotal: 3, elapsedMs: 42,
          droppedCount: 1, droppedSample: [{ name: 'BadNode', type: 'vless', missing: 'uuid' }],
          groups: [{ label: '日本', count: 2 }, { label: '香港', count: 1 }],
          nodes: [
            { name: 'JP-01', orig: '日本01', group: '日本', type: 'trojan', server: 'jp1.example.com', port: 443 },
            { name: 'JP-02', orig: '日本02', group: '日本', type: 'vless', server: 'jp2.example.com', port: 443 },
            { name: 'HK-01', orig: '香港01', group: '香港', type: 'ss', server: 'hk1.example.com', port: 8388 },
          ],
          userInfo: 'upload=1024; download=2048; total=102400; expire=1893456000',
          fetchErrors: [{ url: 'https://bad.example.com', error: 'HTTP 502' }],
          formats: { clash: 512, base64: 128, singbox: 640, raw: 110 },
          previews: {
            clash: 'proxies:\n  - name: JP-01\n',
            singbox: '{"outbounds":[{"tag":"JP-01"}]}',
            base64: 'dHJvamFuOi8v',
            raw: 'trojan://pw@jp1.example.com:443#JP-01',
          },
          previewTruncated: { clash: false, singbox: false, base64: false, raw: false },
        });
      }
      if (body && !body._action) {
        curCfg = { ...curCfg, ...body };
        return json({ ok: true });
      }
      return json({ ok: true });
    },
  });
  ok(page.errors.length === 0, '交互压测页初始无报错');

  // 1. 8 个侧栏页签全部点击切换
  const tabs = ['overview', 'sources', 'group', 'share', 'advanced', 'backup', 'aff', 'test'];
  for (const t of tabs) {
    const btn = page.get('tab-' + t);
    ok(!!btn, `存在侧栏页签 #tab-${t}`);
    btn.click();
    await flush();
    ok(btn.getAttribute('aria-selected') === 'true' && page.get('panel-' + t).style.display !== 'none',
      `点击 #tab-${t} 后激活且面板显示`);
  }

  // 2. 4 个 KPI 卡片与弱令牌修复按钮点击跳转
  page.get('tab-overview').click();
  const kpis = page.doc.querySelectorAll('.kpi');
  ok(kpis.length === 4, `概览页包含 4 个 KPI 卡片（实得 ${kpis.length}）`);
  kpis[0].click();
  ok(page.get('tab-sources').classList.contains('on'), '点击第 1 张 KPI 跳转来源页');
  kpis[2].click();
  await flush();
  ok(page.get('tab-share').classList.contains('on'), '点击第 3 张 KPI 跳转分享页');
  kpis[3].click();
  ok(page.get('tab-group').classList.contains('on'), '点击第 4 张 KPI 跳转分组页');
  page.win.gotoTokenFix();
  ok(page.get('tab-advanced').classList.contains('on'), '点击告警条修复按钮跳转高级选项');

  // 3. 主订阅 5 个复制按钮（有效令牌复制 URL / 弱令牌跳转）
  page.get('tab-overview').click();
  const chipBtns = page.get('chips').querySelectorAll('button.chip');
  ok(chipBtns.length === 5, `概览页渲染出 5 个订阅格式复制按钮（实得 ${chipBtns.length}）`);
  const beforeClip = page.clipboardWrites.length;
  for (const cb of chipBtns) cb.click();
  await flush();
  ok(page.clipboardWrites.length - beforeClip === 5, '5 个主订阅复制按钮全部成功写入剪贴板');
  ok(page.clipboardWrites[beforeClip + 1].includes('format=clash') && page.clipboardWrites[beforeClip + 4].includes('format=raw'),
    '各复制按钮生成对应 format 查询参数');

  // 4. 英文模式点击全部预设按钮与运行模式（验证单触发 + 零中文泄漏）
  const enBtn = page.doc.querySelectorAll('.langpick-opt').find((b) => b.getAttribute('data-lang') === 'en');
  enBtn.click();
  await flush();
  page.get('tab-sources').click();
  const incBtns = page.doc.querySelectorAll('.presets-bar[data-for="include"] .pbtn');
  const excBtns = page.doc.querySelectorAll('.presets-bar[data-for="exclude"] .pbtn');
  ok(incBtns.length === 3 && excBtns.length === 3, '来源页包含 6 个保留/排除预设按钮');
  for (const b of [...incBtns, ...excBtns]) {
    const tBefore = page.toastLogs.length;
    b.click();
    const added = page.toastLogs.slice(tBefore);
    ok(added.length === 1, '预设按钮点击仅触发 1 次 Toast（无重复委托）');
    ok(!/[\u4e00-\u9fa5]/.test(added[0] || ''), `英文下预设 Toast 无中文泄漏 → ${added[0]}`);
  }

  page.get('tab-backup').click();
  const ruleBtns = page.doc.querySelectorAll('.presets-bar[data-for="rules"] .pbtn');
  const regBtns = page.doc.querySelectorAll('.presets-bar[data-for="regionTable"] .pbtn');
  ok(ruleBtns.length === 5 && regBtns.length === 2, '规则与备份页包含 5 个分流预设 + 2 个地区预设');
  for (const b of [...ruleBtns, ...regBtns]) {
    const tBefore = page.toastLogs.length;
    b.click();
    ok(page.toastLogs.length - tBefore === 1, '分流/地区预设按钮点击仅触发 1 次 Toast');
  }

  page.get('tab-advanced').click();
  const modeBtns = page.doc.querySelectorAll('#modeSeg button');
  ok(modeBtns.length === 3, '高级选项包含 3 个运行模式按钮');
  modeBtns[1].click();
  ok(modeBtns[1].classList.contains('on') && page.win.segVal('modeSeg') === 'global', '点击 global 切换运行模式');
  page.get('keepName').checked = true;
  page.get('keepName').dispatchEvent({ type: 'change', target: page.get('keepName') });
  const sumHtml = page.get('summary')._children.map((c) => c.innerHTML).join('');
  ok(sumHtml.includes(page.win.T('grp.keepNameTitle')) && sumHtml.includes(page.win.T('ov.enabled')),
    '切换 keepName 实时刷新概览摘要');

  // cacheTtl=0 保留测试
  page.get('cacheTtl').value = '0';
  page.get('btnSave').click();
  await flush();
  const lastSaveCall = page.apiCalls.filter((c) => c.method === 'POST' && c.body && !c.body._action).slice(-1)[0];
  ok(lastSaveCall && lastSaveCall.body.cacheTtl === 0, 'cacheTtl=0 保存时保留 0 而不是回退 600');

  // 5. regionTable 非法 JSON 拦截保存 & 合法保存 & 放弃重载
  page.get('regionTable').value = '{ invalid json';
  const callsBeforeBadSave = page.apiCalls.length;
  page.get('btnSave').click();
  await flush();
  ok(page.apiCalls.length === callsBeforeBadSave, 'regionTable 为非法 JSON 时阻断保存请求');
  page.get('regionTable').value = '';
  page.get('btnSave').click();
  await flush();
  ok(page.apiCalls.some((c) => c.method === 'POST' && c.body && !c.body._action), '合法修改后点击 #btnSave 成功发起保存');
  page.get('name').value = 'ChangedTmp';
  page.get('name').dispatchEvent({ type: 'input', target: page.get('name') });
  page.get('btnReload').click();
  await flush();
  ok(page.get('name').value === 'SubGroup', '点击 #btnReload 确认后重新加载并还原表单');

  // 6. 修改管理员密码卡片（3 个显隐按钮 + 校验 + 提交）
  const pwPeeks = page.doc.querySelectorAll('.pw-wrap .peek');
  ok(pwPeeks.length === 3, `修改密码卡片包含 3 个显隐按钮（实得 ${pwPeeks.length}）`);
  pwPeeks[0].click();
  ok(page.get('pwOld').type === 'text' && pwPeeks[0].getAttribute('aria-pressed') === 'true',
    '点击管理页 .peek 切换密码可见性并同步 aria-pressed');
  page.get('pwOld').value = 'Old!Pass1';
  page.get('pwNew').value = 'New!Pass2';
  page.get('pwConfirm').value = 'Mismatch!2';
  const pwCallsBefore = page.apiCalls.filter((c) => c.body && c.body._action === 'admin-change-password').length;
  page.get('btnChangePw').click();
  await flush();
  ok(page.apiCalls.filter((c) => c.body && c.body._action === 'admin-change-password').length === pwCallsBefore,
    '新密码两次不一致时阻断提交');
  page.get('pwNew').value = '123';
  page.get('pwConfirm').value = '123';
  page.get('btnChangePw').click();
  await flush();
  ok(page.apiCalls.filter((c) => c.body && c.body._action === 'admin-change-password').length === pwCallsBefore,
    '新密码不符合策略时阻断提交');
  page.get('pwNew').value = 'New!Strong9';
  page.get('pwConfirm').value = 'New!Strong9';
  page.get('btnChangePw').click();
  await flush();
  ok(page.apiCalls.filter((c) => c.body && c.body._action === 'admin-change-password').length === pwCallsBefore + 1,
    '合法密码点击 #btnChangePw 成功发起 admin-change-password');
  ok(page.get('pwOld').value === '' && page.get('pwNew').value === '' && page.get('pwConfirm').value === '',
    '改密成功后自动清空三个密码输入框');

  // 7. 分享令牌：编辑器（格式校验 + sing-box 归一）+ 行内全部 5 按钮 + 自定义链接
  page.get('tab-share').click();
  await flush();
  page.get('btnShareNew').click();
  const ed = page.get('shareEditor');
  const edInputs = ed.querySelectorAll('input');
  const edTextareas = ed.querySelectorAll('textarea');
  const edBtns = ed.querySelectorAll('button');
  ok(edInputs.length >= 3 && edTextareas.length === 2 && edBtns.length === 2, '分享编辑器渲染出全部输入控件与保存/取消按钮');
  edInputs[0].value = '好友分享';
  edTextareas[1].value = 'invalid_fmt';
  const createBefore = page.apiCalls.filter((c) => c.body && c.body._action === 'share-create').length;
  edBtns[1].click();
  await flush();
  ok(page.apiCalls.filter((c) => c.body && c.body._action === 'share-create').length === createBefore,
    '分享编辑器拦截非法格式白名单');
  edTextareas[1].value = 'sing-box';
  edBtns[1].click();
  await flush();
  const createdCall = page.apiCalls.filter((c) => c.body && c.body._action === 'share-create').slice(-1)[0];
  ok(createdCall && JSON.stringify(createdCall.body.share.formats) === '["singbox"]',
    '分享编辑器将 sing-box 自动归一为 singbox 并创建成功');

  const rowCopy = page.get('shareList').querySelector('[data-act="copy"]');
  const rowEdit = page.get('shareList').querySelector('[data-act="edit"]');
  const rowDisable = page.get('shareList').querySelector('[data-act="disable"]');
  const rowRegen = page.get('shareList').querySelector('[data-act="regen"]');
  const rowDel = page.get('shareList').querySelector('[data-act="del"]');
  ok(!!(rowCopy && rowEdit && rowDisable && rowRegen && rowDel), '分享列表行内 5 个操作按钮全部存在');
  const rowQr = page.get('shareList').querySelector('[data-act="qr"]');
  const rowPortal = page.get('shareList').querySelector('[data-act="portal"]');
  ok(!!(rowQr && rowPortal), '分享列表行内包含二维码与门户按钮');
  rowQr.click();
  const shareQrModal = page.doc.querySelector('.modal');
  ok(!!shareQrModal && shareQrModal.querySelector('.qr-frame').innerHTML.includes('<svg'),
    '点击分享行二维码按钮弹出 SVG 二维码');
  page.doc.dispatchEvent({ type: 'keydown', key: 'Escape' });
  const openBeforeShare = page.openedUrls.length;
  rowPortal.click();
  ok(page.openedUrls.length === openBeforeShare + 1 && page.openedUrls[openBeforeShare].includes('/?token=share%3A'),
    '点击分享行门户按钮打开对应分享令牌门户');
  const clipBeforeRow = page.clipboardWrites.length;
  rowCopy.click();
  await flush();
  ok(page.clipboardWrites.length === clipBeforeRow + 1, '行内复制按钮写入分享链接');
  rowEdit.click();
  ok(page.get('shareEditor').style.display !== 'none', '点击行内编辑打开编辑器');
  page.get('shareEditor').querySelectorAll('button')[0].click();
  ok(page.get('shareEditor').style.display === 'none', '点击分享编辑器取消按钮收起');
  rowDisable.click();
  await flush();
  ok(curShareList[0].disabled === true, '点击禁用按钮成功禁用令牌');
  const rowEnable = page.get('shareList').querySelector('[data-act="enable"]');
  ok(!!rowEnable, '禁用后行内按钮切换为启用');
  rowEnable.click();
  await flush();
  ok(curShareList[0].disabled === false, '点击启用按钮成功恢复令牌');
  rowRegen.click();
  await flush();
  ok(curShareList[0].token.includes('rotated777'), '点击重置密钥按钮更新密钥');
  rowDel.click();
  await flush();
  ok(curShareList.length === 1, '点击删除按钮移除对应分享令牌');

  // 自定义链接添加与删除
  const addLinkBtn = page.get('btnAddLink');
  const clBefore = page.get('customLinks').querySelectorAll('[data-cl]').length;
  addLinkBtn.click();
  ok(page.get('customLinks').querySelectorAll('[data-cl]').length === clBefore + 1, '点击 #btnAddLink 新增一条自定义链接行');
  const delLinkBtn = page.get('customLinks').querySelector('button');
  if (delLinkBtn) delLinkBtn.click();
  ok(page.get('customLinks').querySelectorAll('[data-cl]').length === clBefore, '点击自定义链接删除按钮移除行');

  // 8. 导出与导入配置弹窗
  page.get('btnExport').click();
  await flush();
  ok(page.downloads.length >= 1 && page.downloads[0].content.includes('"SubGroup"'), '点击 #btnExport 生成配置 JSON 下载');

  page.get('btnImport').click();
  const modal = page.doc.querySelector('.modal');
  ok(!!modal && modal.getAttribute('role') === 'dialog', '点击 #btnImport 打开导入配置弹窗');
  const mBtns = modal.querySelectorAll('button');
  const mTa = modal.querySelector('textarea');
  const impCallsBefore = page.apiCalls.filter((c) => c.body && c.body._action === 'import-config').length;
  mBtns[1].click();
  await flush();
  ok(page.apiCalls.filter((c) => c.body && c.body._action === 'import-config').length === impCallsBefore,
    '导入弹窗空内容时阻断提交');
  mTa.value = '{"name":"ModalImported"}';
  mBtns[1].click();
  await flush();
  ok(page.apiCalls.filter((c) => c.body && c.body._action === 'import-config').length === impCallsBefore + 1,
    '导入弹窗合法 JSON 提交 import-config 并自动关闭');
  ok(!page.doc.querySelector('.modal'), '导入完成后弹窗已从 DOM 移除');
  page.get('btnImport').click();
  page.doc.dispatchEvent({ type: 'keydown', key: 'Escape' });
  ok(!page.doc.querySelector('.modal'), '按 Escape 键可关闭导入弹窗');

  // 9. 推荐管理：新增 / 上移 / 下移 / 删除 / 示例模版
  page.get('tab-aff').click();
  const countPanes = () => page.get('affItemPanes').querySelectorAll('.aff-ed-item').length;
  const itemsBefore = countPanes();
  page.win.affAddItem();
  ok(countPanes() === itemsBefore + 1, 'affAddItem 新增 1 条推荐项');
  page.win.affMoveItem(itemsBefore, -1);
  ok(countPanes() === itemsBefore + 1, 'affMoveItem 调序后条目总数保持一致');
  page.win.affRemoveItem(itemsBefore);
  ok(countPanes() === itemsBefore, 'affRemoveItem 删除条目成功');
  page.win.loadDefaultAffTemplate();
  ok(countPanes() >= 2, 'loadDefaultAffTemplate 成功载入示例条目');

  // 10. 抓取测试工作台
  page.get('tab-test').click();
  page.get('btnTest').click();
  await flush();
  const testHtml = page.get('testResult').innerHTML;
  ok(testHtml.includes('bars-wrap') && testHtml.includes('err-list'),
    '点击 #btnTest 后渲染分组柱状图、输出体积与失败来源明细');
  ok(testHtml.includes('42 ms') && testHtml.includes('ti-grid') && testHtml.includes('drop-list'),
    '测试结果展示耗时、结构化流量信息与丢弃残缺节点明细');
  const gcopyBtn = page.get('testResult').querySelector('.gcopy');
  ok(!!gcopyBtn, '分组柱状行包含单组复制按钮 .gcopy');
  const clipBeforeGrp = page.clipboardWrites.length;
  gcopyBtn.click();
  await flush();
  ok(page.clipboardWrites.length === clipBeforeGrp + 1 && page.clipboardWrites[clipBeforeGrp].includes('group='),
    '点击 .gcopy 复制含 group 参数的订阅链接');
  // 10a. 节点明细搜索筛选 & 配置预览复制/下载
  const nodeRowsInit = page.get('testResult').querySelectorAll('.node-row');
  ok(nodeRowsInit.length === 3, '测试工作台默认渲染 3 条节点明细（实得 ' + nodeRowsInit.length + '）');
  const nodeSearch = page.get('testResult').querySelector('#testNodeSearch');
  nodeSearch.value = 'hk1';
  nodeSearch.dispatchEvent({ type: 'input', target: nodeSearch });
  ok(page.get('testResult').querySelectorAll('.node-row').length === 1, '按服务器关键词搜索筛选出 1 条匹配节点');
  nodeSearch.value = 'NO_MATCH_XYZ';
  nodeSearch.dispatchEvent({ type: 'input', target: nodeSearch });
  ok(page.get('testResult').querySelectorAll('.node-row').length === 0
    && page.get('testResult').querySelector('#testNodeList').innerHTML.includes('node-empty'),
    '无匹配节点时展示空状态提示');
  nodeSearch.value = '';
  nodeSearch.dispatchEvent({ type: 'input', target: nodeSearch });
  const nodeGrpSel = page.get('testResult').querySelector('#testNodeGroup');
  nodeGrpSel.value = '日本';
  nodeGrpSel.dispatchEvent({ type: 'change', target: nodeGrpSel });
  ok(page.get('testResult').querySelectorAll('.node-row').length === 2, '按分组筛选出 2 条日本节点');
  const previewTabBtn = page.get('testResult').querySelectorAll('[data-insp]').find((b) => b.getAttribute('data-insp') === 'preview');
  previewTabBtn.click();
  const cfgPreEl = page.get('testResult').querySelector('#testCfgPre');
  ok(String(cfgPreEl.textContent).includes('proxies:'), '切换配置预览默认展示 Clash YAML');
  const sbFmtBtn = page.get('testResult').querySelectorAll('[data-cfg-fmt]').find((b) => b.getAttribute('data-cfg-fmt') === 'singbox');
  sbFmtBtn.click();
  ok(String(cfgPreEl.textContent).includes('outbounds'), '切换配置格式可预览 Sing-box JSON');
  const clipBeforeCfg = page.clipboardWrites.length;
  page.get('testResult').querySelector('#btnTestCopyCfg').click();
  await flush();
  ok(page.clipboardWrites.length === clipBeforeCfg + 1 && page.clipboardWrites[clipBeforeCfg].includes('outbounds'),
    '点击 #btnTestCopyCfg 复制当前格式配置');
  const dlBeforeCfg = page.downloads.length;
  page.get('testResult').querySelector('#btnTestDlCfg').click();
  ok(page.downloads.length === dlBeforeCfg + 1
    && page.downloads[dlBeforeCfg].content.includes('outbounds')
    && page.downloads[dlBeforeCfg].type.includes('json'),
    '点击 #btnTestDlCfg 触发对应格式文件下载');
  page.get('sources').value = '';
  page.get('manualNodes').value = '';
  page.get('btnTest').click();
  ok(page.get('tab-sources').classList.contains('on'), '无订阅来源时点击 #btnTest 提醒并跳转来源页');

  // 10b. 主题切换、语言菜单点击开合与互斥、概览 10 项摘要与门户/二维码快捷按钮
  const themeBox = page.doc.querySelector('.themepick');
  const themeBtn = page.doc.querySelector('.themepick-btn');
  const langBox = page.doc.querySelector('.langpick');
  const langBtn = page.doc.querySelector('.langpick-btn');
  const langOptEn = page.doc.querySelectorAll('.langpick-opt').find((b) => b.getAttribute('data-lang') === 'en');
  const langOptZh = page.doc.querySelectorAll('.langpick-opt').find((b) => b.getAttribute('data-lang') === 'zh');
  const themeDark = page.doc.querySelectorAll('.themepick-opt').find((b) => b.getAttribute('data-theme-opt') === 'dark');
  const themeLight = page.doc.querySelectorAll('.themepick-opt').find((b) => b.getAttribute('data-theme-opt') === 'light');
  const themeAuto = page.doc.querySelectorAll('.themepick-opt').find((b) => b.getAttribute('data-theme-opt') === 'auto');
  ok(!!(themeDark && themeLight && themeAuto), '管理台包含 auto/light/dark 三个主题选项');
  themeBtn.click();
  ok(themeBox.classList.contains('open') && themeBtn.getAttribute('aria-expanded') === 'true',
    '点击主题按钮展开菜单并同步 aria-expanded=true');
  themeBtn.click();
  ok(!themeBox.classList.contains('open') && themeBtn.getAttribute('aria-expanded') === 'false',
    '再次点击主题按钮收起菜单并同步 aria-expanded=false');
  themeBtn.click();
  langBtn.click();
  ok(!themeBox.classList.contains('open') && langBox.classList.contains('open')
    && themeBtn.getAttribute('aria-expanded') === 'false' && langBtn.getAttribute('aria-expanded') === 'true',
    '展开语言菜单时自动收起主题菜单（互斥）');
  langOptEn.click();
  ok(!langBox.classList.contains('open') && langBtn.getAttribute('aria-expanded') === 'false',
    '点击语言选项后立即收起菜单');
  langOptZh.click();
  themeBtn.click();
  page.doc.dispatchEvent({ type: 'keydown', key: 'Escape' });
  ok(!themeBox.classList.contains('open') && themeBtn.getAttribute('aria-expanded') === 'false',
    '按 Escape 键可关闭已展开的主题菜单');
  themeBtn.click();
  themeDark.click();
  ok(!themeBox.classList.contains('open')
    && page.doc.documentElement.getAttribute('data-theme') === 'dark'
    && page.win.localStorage.getItem('subgroup_theme') === 'dark',
    '选择深色主题后自动收起并同步 data-theme 与 localStorage');
  themeAuto.click();
  ok(page.doc.documentElement.getAttribute('data-theme') === null
    && page.win.localStorage.getItem('subgroup_theme') === null,
    '切换回跟随系统清除 data-theme 与 localStorage');

  page.get('tab-overview').click();
  ok(page.get('summary')._children.length === 10, '概览摘要网格精确渲染 10 项对称卡片');
  const openBefore = page.openedUrls.length;
  page.get('btnOpenPortal').click();
  ok(page.openedUrls.length === openBefore + 1 && page.openedUrls[openBefore].includes('/?token='),
    '点击 #btnOpenPortal 打开订阅者门户链接');
  page.get('btnOvQr').click();
  const qrModal = page.doc.querySelector('.modal');
  ok(!!qrModal && qrModal.querySelector('.qr-frame').innerHTML.includes('<svg'),
    '点击 #btnOvQr 打开二维码弹窗并生成 SVG');
  page.doc.dispatchEvent({ type: 'keydown', key: 'Escape' });
  ok(!page.doc.querySelector('.modal'), '按 Escape 键可关闭二维码弹窗');

  // 10c. 来源实时计数、正则校验、主令牌显隐复制、地区表 JSON 实时校验与文件导入
  page.get('tab-sources').click();
  page.get('sources').value = 'https://a.example.com/sub\nhttps://b.example.com/sub';
  page.get('sources').dispatchEvent({ type: 'input', target: page.get('sources') });
  ok(String(page.get('cntSources').textContent) === '2', '来源计数 #cntSources 实时更新为 2');
  page.get('include').value = '[unclosed';
  page.get('include').dispatchEvent({ type: 'input', target: page.get('include') });
  ok(String(page.get('incStatus').className).includes('err'), '非法包含正则在 #incStatus 实时标红提示');
  page.get('include').value = 'HK|JP';
  page.get('include').dispatchEvent({ type: 'input', target: page.get('include') });
  ok(String(page.get('incStatus').className).includes('ok'), '合法包含正则在 #incStatus 实时转绿提示');
  page.get('include').value = 'HK\\d{1,3}';
  page.get('include').dispatchEvent({ type: 'input', target: page.get('include') });
  ok(String(page.get('incStatus').className).includes('ok'), '含逗号量词的合法正则 HK\\d{1,3} 不被误判报错');

  page.get('tab-advanced').click();
  page.get('btnPeekSubToken').click();
  ok(page.get('subToken').type === 'password' && page.get('btnPeekSubToken').getAttribute('aria-pressed') === 'false',
    '点击 #btnPeekSubToken 可隐藏主订阅令牌');
  page.get('btnPeekSubToken').click();
  const clipBeforeTok = page.clipboardWrites.length;
  page.get('btnCopySubToken').click();
  await flush();
  ok(page.clipboardWrites.length === clipBeforeTok + 1 && page.clipboardWrites[clipBeforeTok] === 'smoke-token',
    '点击 #btnCopySubToken 复制主订阅令牌');

  page.get('tab-backup').click();
  page.get('regionTable').value = '{bad';
  page.get('regionTable').dispatchEvent({ type: 'input', target: page.get('regionTable') });
  ok(String(page.get('regStatus').className).includes('err'), '#regionTable 非法 JSON 实时标红提示');
  page.get('regionTable').value = '[{"name":"东京","keys":["jp"]}]';
  page.get('regionTable').dispatchEvent({ type: 'input', target: page.get('regionTable') });
  ok(String(page.get('regStatus').className).includes('ok'), '#regionTable 合法 JSON 实时显示规则数');

  page.get('btnImport').click();
  const impModal2 = page.doc.querySelector('.modal');
  const fileInp = impModal2.querySelector('#impFileInput');
  ok(!!fileInp && fileInp.type === 'file', '导入弹窗包含本地 .json 文件选择控件');
  fileInp.files = [{ name: 'backup.json', text: async () => '{"name":"FromFile"}' }];
  fileInp.dispatchEvent({ type: 'change', target: fileInp });
  await flush();
  ok(impModal2.querySelector('textarea').value === '{"name":"FromFile"}',
    '选择 .json 文件后自动填入导入弹窗文本框');
  page.doc.dispatchEvent({ type: 'keydown', key: 'Escape' });

  // 11. 退出登录按钮
  page.get('btnLogout').click();
  await flush();
  ok(page.apiCalls.some((c) => c.body && c.body._action === 'admin-logout'), '点击 #btnLogout 调用 admin-logout');
}

/* ---------- 访客页按钮与双语切换 ---------- */
section('访客门户与提示页按钮');
{
  const portalRes = await worker.fetch(new Request(BASE + '/?token=smoke-token', { headers: HTML_HEADERS }), env, workerCtx);
  const portalPage = await runPage(await portalRes.text(), { label: 'portal-btn', apiBody: {}, pageUrl: BASE + '/?token=smoke-token' });
  portalPage.get('p-copy').click();
  await new Promise((r) => setTimeout(r, 20));
  ok(portalPage.clipboardWrites.length === 1 && portalPage.clipboardWrites[0].includes('smoke-token'),
    '门户页点击 #p-copy 复制当前订阅链接');

  const clashCli = portalPage.doc.querySelector('.cli-btn[data-client="clash"]');
  const sbCli = portalPage.doc.querySelector('.cli-btn[data-client="singbox"]');
  const srCli = portalPage.doc.querySelector('.cli-btn[data-client="base64"]');
  ok(clashCli && clashCli.href.startsWith('clash://install-config?url='), '门户页 Clash 一键导入协议正确');
  ok(sbCli && sbCli.href.startsWith('sing-box://import-remote-profile?url='), '门户页 Sing-box 一键导入协议正确');
  ok(srCli && srCli.href.startsWith('shadowrocket://add/sub://'), '门户页 Shadowrocket 一键导入协议正确');

  const fmtCopyClash = portalPage.doc.querySelector('.fmt-copy[data-fmt="clash"]');
  const clipBeforeFmt = portalPage.clipboardWrites.length;
  fmtCopyClash.click();
  await new Promise((r) => setTimeout(r, 20));
  ok(portalPage.clipboardWrites.length === clipBeforeFmt + 1 && portalPage.clipboardWrites[clipBeforeFmt].includes('format=clash'),
    '门户页点击单格式复制按钮写入对应 format 链接');

  portalPage.get('p-qr-btn').click();
  ok(portalPage.get('p-qr-panel').style.display !== 'none'
    && portalPage.get('p-qr-box').innerHTML.includes('<svg'),
    '门户页点击 #p-qr-btn 展开并渲染 SVG 二维码');
  const pEnOpt = portalPage.doc.querySelectorAll('.langpick-opt').find((b) => b.getAttribute('data-lang') === 'en');
  pEnOpt.click();
  ok(portalPage.get('p-qr-tx').textContent === 'Hide QR', '门户页切换英文同步二维码按钮文案');
  portalPage.doc.querySelectorAll('.themepick-opt').find((b) => b.getAttribute('data-theme-opt') === 'dark').click();
  ok(portalPage.doc.documentElement.getAttribute('data-theme') === 'dark', '门户页支持手动切换深色主题');

  const noticeRes = await worker.fetch(new Request(BASE + '/?token=bad', { headers: HTML_HEADERS }), env, workerCtx);
  const noticePageObj = await runPage(await noticeRes.text(), { label: 'notice-btn', apiBody: {} });
  noticePageObj.get('n-retry').click();
  ok(noticePageObj.getReloads() === 1, '提示页点击 #n-retry 触发页面刷新');
  const nEnOpt = noticePageObj.doc.querySelectorAll('.langpick-opt').find((b) => b.getAttribute('data-lang') === 'en');
  nEnOpt.click();
  ok(noticePageObj.doc.documentElement.lang === 'en' && noticePageObj.get('n-retry').textContent === 'Retry',
    '提示页切换英文同步 document.lang 与按钮文案');
  noticePageObj.doc.querySelectorAll('.themepick-opt').find((b) => b.getAttribute('data-theme-opt') === 'light').click();
  ok(noticePageObj.doc.documentElement.getAttribute('data-theme') === 'light', '提示页支持手动切换浅色主题');
}

console.log('\n' + '='.repeat(46));
console.log('通过: ' + passed + ', 失败: ' + failed);
if (failed > 0) process.exit(1);
