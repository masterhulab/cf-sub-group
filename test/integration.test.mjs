import worker from '../_worker.js';
import { b64Encode, b64Decode } from '../_worker.js';

let passed = 0, failed = 0;
function assert(cond, msg) {
  if (cond) { passed++; console.log('  ok - ' + msg); }
  else { failed++; console.error('  FAIL - ' + msg); }
}
function section(name) { console.log('\n== ' + name + ' =='); }

const UPSTREAM_URL = 'https://upstream.example.com/sub';
const UPSTREAM_BODY = [
  'vless://11111111-2222-3333-4444-555555555555@1.2.3.1:443#东京0.1倍-01',
  'vless://11111111-2222-3333-4444-555555555555@1.2.3.2:443#东京0.1倍-02',
  'vless://11111111-2222-3333-4444-555555555555@1.2.3.3:443#东京0.1倍-03',
  'vless://11111111-2222-3333-4444-555555555555@1.2.4.1:443#香港01',
  'vless://11111111-2222-3333-4444-555555555555@1.2.4.2:443#香港02',
  'vless://11111111-2222-3333-4444-555555555555@1.2.5.1:443#新加坡01',
].join('\n');

const env = {
  SUB_URLS: UPSTREAM_URL,
  SUB_TOKEN: 'subtok123',
  GROUP_MIN: '3',
  GROUP_SUB_MIN: '2',
};

let fetchCalls = 0;
const origFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  fetchCalls++;
  const u = typeof url === 'string' ? url : url.url;
  if (u === UPSTREAM_URL) {
    return new Response(UPSTREAM_BODY, { headers: { 'Content-Type': 'text/plain' } });
  }
  throw new Error('unexpected fetch: ' + u);
};

const cacheStore = new Map();
const cache = {
  match: async (k) => {
    const entry = cacheStore.get(k);
    return entry ? new Response(entry.body, { headers: entry.headers }) : null;
  },
  put: async (k, r) => {
    const body = await r.text();
    cacheStore.set(k, { body, headers: { 'Content-Type': r.headers.get('Content-Type') || 'text/plain; charset=utf-8' } });
  },
};
const ctx = { caches: cache, waitUntil: (p) => { p.then(() => {}, () => {}); } };

const API_BASE = 'https://subgroup.example.workers.dev';

async function call(path, opts = {}) {
  const url = API_BASE + path;
  const headers = new Headers(opts.headers || {});
  if (opts.token) headers.set('Authorization', 'Bearer ' + opts.token);
  const req = new Request(url, { method: opts.method || 'GET', headers, body: opts.body });
  return worker.fetch(req, env, ctx);
}

const ADMIN_PW = 'Adm1n!pass1';

function makeKv() {
  const m = new Map();
  return {
    get: async (k, t) => t === 'json' ? (m.has(k) ? JSON.parse(m.get(k)) : null) : (m.get(k) ?? null),
    put: async (k, v) => m.set(k, String(v)),
  };
}

function adminReq(path, opts = {}) {
  const headers = new Headers(opts.headers || {});
  if (opts.cookie) headers.set('Cookie', opts.cookie);
  return new Request(API_BASE + path, { method: opts.method || 'GET', headers, body: opts.body });
}

async function adminCookie(envX, password) {
  const pw = password || ADMIN_PW;
  let r = await worker.fetch(adminReq('/admin/api', { method: 'POST', body: JSON.stringify({ _action: 'admin-setup', password: pw, confirm: pw }) }), envX, ctx);
  if (r.status === 403) {
    r = await worker.fetch(adminReq('/admin/api', { method: 'POST', body: JSON.stringify({ _action: 'admin-login', password: pw }) }), envX, ctx);
  }
  if (r.status !== 200) throw new Error('admin auth failed: ' + r.status);
  const cookie = r.headers.get('Set-Cookie');
  return cookie ? cookie.split(';')[0] : '';
}

section('认证与安全');
{
  let r = await call('/');
  assert(r.status === 401, '无 token 订阅被拒绝(401)');
  assert((await r.text()).includes('SUB_TOKEN'), '401 提示 SUB_TOKEN');

  r = await call('/?token=wrong');
  assert(r.status === 401, '错误 token 拒绝');

  r = await call('/?token=subtok123');
  assert(r.status === 200, '正确 token 通过');

  r = await call('/', { token: 'subtok123' });
  assert(r.status === 200, 'Bearer header 通过');

  r = await call('/admin');
  assert(r.status === 200, '管理页无会话返回登录页(200)');
  assert((await r.text()).includes('管理员密码'), '登录页含密码输入框');

  // IS_SETUP 必须是可直接求值的布尔字面量。
  // 曾出过 `var IS_SETUP = true === "true"` 的 bug: 字符串比较恒为 false,
  // 导致 KV 为空时也渲染登录表单。这里断言"求值结果", 而不是断言子串。
  // 用独立 IP 隔离管理端限流计数, 避免影响后续用例。
  {
    const SIP = { 'CF-Connecting-IP': '203.0.113.201' };
    const areq = (path, opts = {}) => {
      const headers = new Headers({ ...SIP, ...(opts.headers || {}) });
      if (opts.body) headers.set('Content-Type', 'application/json');
      return new Request(API_BASE + path, { method: opts.method || 'GET', headers, body: opts.body });
    };
    const evalSetupFlag = (html) => {
      const m = html.match(/var IS_SETUP = ([^;]+);/);
      if (!m) return { found: false };
      return { found: true, value: Function('return (' + m[1] + ')')() };
    };

    const freshEnv = { ...env, CFSUB_KV: makeKv() };
    let h = await (await worker.fetch(areq('/admin'), freshEnv, ctx)).text();
    let f = evalSetupFlag(h);
    assert(f.found, '登录页含 IS_SETUP 声明');
    assert(f.value === true, 'KV 无密码时 IS_SETUP 求值为 true(渲染设置表单)');
    assert(h.includes('id="fSetup"') && (h.includes('继续') || h.includes('Continue')), '未初始化时页面含设置表单');

    // 设置密码后, 同一入口必须变成 false
    await worker.fetch(areq('/admin/api', {
      method: 'POST',
      body: JSON.stringify({ _action: 'admin-setup', password: ADMIN_PW, confirm: ADMIN_PW }),
    }), freshEnv, ctx);
    h = await (await worker.fetch(areq('/admin'), freshEnv, ctx)).text();
    f = evalSetupFlag(h);
    assert(f.value === false, '已设置密码后 IS_SETUP 求值为 false(渲染登录表单)');

    // 模板占位符不能残留
    assert(!h.includes('__SETUP__'), '__SETUP__ 占位符已被替换');
    assert(!h.includes('__VERSION__'), '__VERSION__ 占位符已被替换');
  }

  // 未初始化时 admin-setup 应可用, 设置后再次 setup 被拒
  const authEnv = { ...env, CFSUB_KV: makeKv() };
  r = await worker.fetch(adminReq('/admin/api', { method: 'POST', body: JSON.stringify({ _action: 'admin-setup', password: 'weak', confirm: 'weak' }) }), authEnv, ctx);
  assert(r.status === 400, '弱密码(不满足策略) setup 被拒(400)');
  r = await worker.fetch(adminReq('/admin/api', { method: 'POST', body: JSON.stringify({ _action: 'admin-setup', password: 'Adm1n!pass1', confirm: 'Adm1n!pass2' }) }), authEnv, ctx);
  assert(r.status === 400, '两次密码不一致被拒(400)');
  r = await worker.fetch(adminReq('/admin/api', { method: 'POST', body: JSON.stringify({ _action: 'admin-setup', password: ADMIN_PW, confirm: ADMIN_PW }) }), authEnv, ctx);
  assert(r.status === 200, '首次 setup 成功(200)');
  const sc = r.headers.get('Set-Cookie');
  assert(sc && sc.includes('HttpOnly') && sc.includes('SameSite=Strict'), 'setup 下发 HttpOnly/SameSite cookie');
  r = await worker.fetch(adminReq('/admin/api', { method: 'POST', body: JSON.stringify({ _action: 'admin-setup', password: 'Other1!pass', confirm: 'Other1!pass' }) }), authEnv, ctx);
  assert(r.status === 403, '已初始化后禁止再次 setup(防抢注 403)');

  r = await worker.fetch(adminReq('/admin', { cookie: sc.split(';')[0] }), authEnv, ctx);
  assert(r.status === 200, '带会话 cookie 访问管理页通过');
  assert((await r.text()).includes('SubGroup'), '管理页返回 HTML');

  r = await worker.fetch(adminReq('/admin/api', { method: 'POST', body: JSON.stringify({ _action: 'admin-login', password: 'Wrong1!pass' }) }), authEnv, ctx);
  assert(r.status === 401, '错误密码登录被拒(401)');
  r = await worker.fetch(adminReq('/admin/api', { method: 'POST', body: JSON.stringify({ _action: 'admin-login', password: ADMIN_PW }) }), authEnv, ctx);
  assert(r.status === 200 && r.headers.get('Set-Cookie'), '正确密码登录成功并下发会话');

  r = await worker.fetch(adminReq('/admin/api', { method: 'POST', body: JSON.stringify({ _action: 'share-list' }) }), authEnv, ctx);
  assert(r.status === 401, '无会话调用管理 API 被拒(401)');
  r = await worker.fetch(adminReq('/admin/api', { method: 'POST', body: JSON.stringify({ _action: 'admin-logout' }) }), authEnv, ctx);
  assert(r.status === 200, '登出成功(200)');
  assert(r.headers.get('Set-Cookie').includes('Max-Age=0'), '登出清除 cookie');
  r = await worker.fetch(adminReq('/admin/api', { method: 'GET' }), authEnv, ctx);
  assert(r.status === 401, '登出(浏览器清除 cookie)后无会话被拒(401)');
}

section('格式切换');
{
  let r = await call('/?token=subtok123');
  let text = await r.text();
  assert(r.headers.get('Content-Type').includes('yaml'), '默认输出 clash YAML');
  assert(text.includes('proxies:'), 'clash 含 proxies');
  assert(text.includes('日本0.1倍'), 'clash 含 日本0.1倍 组');

  r = await call('/?token=subtok123&format=base64');
  assert(r.headers.get('Content-Type').includes('text/plain'), 'base64 输出 text/plain');
  const decoded = b64Decode(await r.text());
  assert(decoded.includes('vless://'), 'base64 解码含 vless 链接');

  r = await call('/?token=subtok123&format=singbox');
  assert(r.headers.get('Content-Type').includes('json'), 'singbox 输出 json');
  const sb = await r.json();
  assert(sb.outbounds && sb.outbounds.length >= 6, 'singbox 含 outbounds');

  r = await call('/?token=subtok123&format=raw');
  const rawText = await r.text();
  assert(rawText.split('\n').filter(l => l.trim()).length >= 6, 'raw 含 6 条链接');

  r = await call('/?token=subtok123&format=bogus');
  assert((await r.text()).includes('proxies:'), '未知 format 回退 clash');
}

section('UA 自适应');
{
  let r = await call('/?token=subtok123', { headers: { 'User-Agent': 'clash-verge/1.5' } });
  assert((await r.text()).includes('proxies:'), 'clash UA -> YAML');
  r = await call('/?token=subtok123', { headers: { 'User-Agent': 'v2rayNG/1.8' } });
  assert(r.headers.get('Content-Type').includes('text/plain'), 'v2rayN UA -> base64');
  r = await call('/?token=subtok123', { headers: { 'User-Agent': 'sing-box/1.9' } });
  assert(r.headers.get('Content-Type').includes('json'), 'sing-box UA -> singbox');
}

section('分组过滤');
{
  let r = await call('/?token=subtok123&format=base64&group=日本0.1倍');
  const dec = b64Decode(await r.text());
  assert(dec.split('\n').filter(l => l.trim()).length === 3, 'group=日本0.1倍 过滤出 3 条');
  assert(dec.includes(encodeURIComponent('日本0.1倍-')), '过滤组含日本0.1倍重命名节点');

  r = await call('/?token=subtok123&group=不存在');
  assert(r.status === 404, '不存在的组返回 404');
}

section('SSRF 防护');
{
  const badEnv = { ...env, SUB_URLS: 'http://127.0.0.1:8080/sub' };
  let r = await worker.fetch(new Request(API_BASE + '/?token=subtok123'), badEnv, ctx);
  assert(r.status === 400, '私网地址被拒绝');
  assert((await r.text()).includes('不安全的订阅地址'), '提示不安全地址');

  const badEnv2 = { ...env, SUB_URLS: 'file:///etc/passwd' };
  r = await worker.fetch(new Request(API_BASE + '/?token=subtok123'), badEnv2, ctx);
  assert(r.status === 400, 'file:// 协议被拒绝');

  const badEnv3 = { ...env, SUB_URLS: 'http://localhost/sub' };
  r = await worker.fetch(new Request(API_BASE + '/?token=subtok123'), badEnv3, ctx);
  assert(r.status === 400, 'localhost 被拒绝');
}

section('KV 管理 API');
{
  const adminEnv = { ...env, CFSUB_KV: makeKv() };
  const cookie = await adminCookie(adminEnv);
  let r = await worker.fetch(adminReq('/admin/api', { cookie, method: 'GET' }), adminEnv, ctx);
  assert(r.status === 200, 'admin api GET 通过');
  let j = await r.json();
  assert(j.subToken === 'subtok123', 'GET 返回有效配置(含 subToken)');
  assert(Array.isArray(j.sources) && j.sources[0] === UPSTREAM_URL, 'GET sources 为数组');

  r = await worker.fetch(adminReq('/admin/api', {
    cookie, method: 'POST', body: JSON.stringify({ sources: [UPSTREAM_URL, 'https://other.example.com/sub'], name: '新名字' }),
  }), adminEnv, ctx);
  assert(r.status === 200, 'admin api POST 通过');

  r = await worker.fetch(adminReq('/admin/api', { cookie, method: 'GET' }), adminEnv, ctx);
  j = await r.json();
  assert(j.sources.some(s => s.includes('other.example.com')), 'POST 后 KV 配置生效');
  assert(j.name === '新名字', 'POST name 生效');

  r = await worker.fetch(adminReq('/admin/api', {
    cookie, method: 'POST', body: JSON.stringify({ sources: ['http://127.0.0.1:9/x'], _test: true }),
  }), adminEnv, ctx);
  j = await r.json();
  assert(r.status === 400 && String(j.error).includes('不安全'), '入口校验拒绝不安全地址(400)');
}

section('测试抓取端点');
{
  const testEnv = { ...env, CFSUB_KV: makeKv() };
  const cookie = await adminCookie(testEnv);
  let r = await worker.fetch(adminReq('/admin/api', {
    cookie, method: 'POST', body: JSON.stringify({ sources: [UPSTREAM_URL], _test: true }),
  }), testEnv, ctx);
  let j = await r.json();
  assert(r.status === 200 && j.ok === true, '测试抓取成功');
  assert(j.total === 6, '测试抓取节点总数 6');
  assert(Array.isArray(j.groups) && j.groups.some(g => g.label === '日本0.1倍' && g.count === 3), '测试抓取返回分组统计');
  assert(j.formats && j.formats.clash > 0 && j.formats.base64 > 0, '测试抓取返回各格式体积');

  // 测试无订阅源时运行测试不报错，返回空结果给前端友好提示
  r = await worker.fetch(adminReq('/admin/api', {
    cookie, method: 'POST', body: JSON.stringify({ sources: [], manualNodes: [], _test: true }),
  }), testEnv, ctx);
  j = await r.json();
  assert(r.status === 200 && j.ok === true && j.total === 0, '空订阅源测试抓取返回 total 0 不报错');

  // 测试 sources / manualNodes 作为字符串提交也能自动兼容解析
  r = await worker.fetch(adminReq('/admin/api', {
    cookie, method: 'POST', body: JSON.stringify({ sources: UPSTREAM_URL, _test: true }),
  }), testEnv, ctx);
  j = await r.json();
  assert(r.status === 200 && j.ok === true && j.total === 6, '字符串格式 sources 测试抓取自动转换通过');
}

section('缓存');
{
  fetchCalls = 0;
  cacheStore.clear();
  let r = await call('/?token=subtok123');
  await r.text();
  const callsAfterFirst = fetchCalls;
  r = await call('/?token=subtok123');
  await r.text();
  assert(fetchCalls === callsAfterFirst, '第二次请求命中缓存, 不再抓上游');
  assert(fetchCalls >= 1, '首次请求抓取上游');
}

section('高级配置(KV)');
{
  const kv3 = makeKv();
  const env3 = { SUB_URLS: UPSTREAM_URL, SUB_TOKEN: 'tok3', GROUP_MIN: '3', GROUP_SUB_MIN: '2', CFSUB_KV: kv3 };
  const cache3 = new Map();
  const ctx3 = { caches: { match: async (k) => { const e = cache3.get(k); return e ? new Response(e.body, { headers: e.headers }) : null; }, put: async (k, r) => { const b = await r.text(); cache3.set(k, { body: b, headers: { 'Content-Type': r.headers.get('Content-Type') || 'text/plain; charset=utf-8' } }); } } };
  const cookie = await adminCookie(env3);

  let r = await worker.fetch(adminReq('/admin/api', {
    cookie, method: 'POST', body: JSON.stringify({ regionTable: [{ name: '东京', keys: ['tokyo', '東'] }], allowLan: true, mode: 'global', mixedPort: 1234 }),
  }), env3, ctx3);
  assert(r.status === 200, '高级配置保存成功');

  r = await worker.fetch(adminReq('/admin/api', { cookie }), env3, ctx3);
  const j = await r.json();
  assert(j.allowLan === true && j.mode === 'global' && j.mixedPort === 1234, '高级配置回显');
  assert(Array.isArray(j.regionTable) && j.regionTable[0].name === '东京', 'regionTable 回显为数组');

  r = await worker.fetch(new Request(API_BASE + '/?token=tok3'), env3, ctx3);
  const t3 = await r.text();
  assert(t3.includes('mixed-port: 1234'), 'clash 应用 mixedPort');
  assert(t3.includes('mode: global'), 'clash 应用 mode');

  r = await worker.fetch(adminReq('/admin/api', {
    cookie, method: 'POST', body: JSON.stringify({ regionTable: [{ foo: 1 }] }),
  }), env3, ctx3);
  assert(r.status === 400, '非法 regionTable 被拒(400)');
}

section('配置指纹缓存失效');
{
  const kv4 = makeKv();
  const env4 = { SUB_URLS: UPSTREAM_URL, SUB_TOKEN: 'tok4', GROUP_MIN: '3', GROUP_SUB_MIN: '2', CFSUB_KV: kv4 };
  const cache4 = new Map();
  const ctx4 = { caches: { match: async (k) => { const e = cache4.get(k); return e ? new Response(e.body, { headers: e.headers }) : null; }, put: async (k, r) => { const b = await r.text(); cache4.set(k, { body: b, headers: { 'Content-Type': r.headers.get('Content-Type') || 'text/plain; charset=utf-8' } }); } } };
  const cookie = await adminCookie(env4);

  const subReq = () => new Request(API_BASE + '/?token=tok4');
  let r = await worker.fetch(subReq(), env4, ctx4);
  const first = await r.text();
  assert(first.includes('mixed-port: 7890'), '首次输出默认 mixedPort');

  r = await worker.fetch(subReq(), env4, ctx4);
  await r.text();

  r = await worker.fetch(adminReq('/admin/api', {
    cookie, method: 'POST', body: JSON.stringify({ mixedPort: 9999 }),
  }), env4, ctx4);
  assert(r.status === 200, '修改配置保存成功');

  r = await worker.fetch(subReq(), env4, ctx4);
  const after = await r.text();
  assert(after.includes('mixed-port: 9999'), '配置变更后指纹失效, 重新生成输出');
  assert(!after.includes('mixed-port: 7890'), '旧输出未再返回');

  const callsX = fetchCalls;
  r = await worker.fetch(subReq(), env4, ctx4);
  const again = await r.text();
  assert(fetchCalls === callsX && again.includes('mixed-port: 9999'), '新配置二次请求命中缓存');
}

section('分享令牌');
{
  // 准备带 KV 的环境, 创建一个分组白名单 share, 验证:
  // - 分享令牌能拉订阅
  // - group 白名单生效, 不允许的分组 403
  // - format 白名单生效
  // - 安全令牌 = SUB_TOKEN + share:xxx 彼此隔离
  const kvShare = new Map();
  const kvConfig2 = {
    get: async (k, t) => {
      if (k === 'shares') return (kvShare.has('shares') ? JSON.parse(kvShare.get('shares')) : []);
      return t === 'json' ? (kvShare.has(k) ? JSON.parse(kvShare.get(k)) : null) : (kvShare.get(k) ?? null);
    },
    put: async (k, v) => {
      kvShare.set(k, String(v));
      // 同步根级 config/share 容器
      if (k === 'config') kvShare.set('_hasConfig', '1');
    },
  };
  const envS = { SUB_URLS: UPSTREAM_URL, SUB_TOKEN: 'sts', GROUP_MIN: '3', GROUP_SUB_MIN: '2', CFSUB_KV: kvConfig2 };
  const cookie = await adminCookie(envS);

  // 先保存一份配置
  let r = await worker.fetch(adminReq('/admin/api', {
    cookie, method: 'POST', body: JSON.stringify({ sources: [UPSTREAM_URL] }),
  }), envS, ctx);
  assert(r.status === 200, '保存基础配置');

  // 创建分享令牌: 仅允许 日本0.1倍 组 + clash 格式
  r = await worker.fetch(adminReq('/admin/api', {
    cookie, method: 'POST',
    body: JSON.stringify({ _action: 'share-create', share: { label: '小明', groups: ['日本0.1倍'], formats: ['clash'] } }),
  }), envS, ctx);
  assert(r.status === 200, 'share-create 200');
  const created = await r.json();
  assert(created.ok && created.share && created.share.token.startsWith('share:'), 'share-create 返回 token');
  const shareToken = created.share.token;

  // 用 share 拉订阅, 应只包含日本0.1倍组
  r = await worker.fetch(new Request(API_BASE + '/?token=' + encodeURIComponent(shareToken) + '&format=clash'), envS, ctx);
  assert(r.status === 200, 'share 拉订阅通过(200)');
  const shareBody = await r.text();
  assert(shareBody.includes('日本0.1倍'), 'share 输出含日本0.1倍组');
  assert(!shareBody.includes('香港01'), 'share 输出不含白名单外分组(香港01)');

  // 用 share 拉不允许的 format (base64), 应 403
  r = await worker.fetch(new Request(API_BASE + '/?token=' + encodeURIComponent(shareToken) + '&format=base64'), envS, ctx);
  assert(r.status === 403, 'share format 白名单外格式拒绝(403)');

  // 用 share 拉 group=新加坡, 应 403
  r = await worker.fetch(new Request(API_BASE + '/?token=' + encodeURIComponent(shareToken) + '&group=新加坡01'), envS, ctx);
  assert(r.status === 403, 'share group 白名单外拒绝(403)');

  // 用 SUB_TOKEN 不应能访问 /admin(返回登录页), 更不能调 admin api
  r = await worker.fetch(new Request(API_BASE + '/admin?token=sts'), envS, ctx);
  assert(r.status === 200 && (await r.text()).includes('管理员密码'), 'SUB_TOKEN 访问 /admin 只得到登录页(200)');
  r = await worker.fetch(adminReq('/admin/api', { method: 'GET' }), envS, ctx);
  assert(r.status === 401, '无会话访问 admin api 被拒(401)');

  // 错误/禁用 share token 应 401
  r = await worker.fetch(new Request(API_BASE + '/?token=share:deadbeef:wrongsecret'), envS, ctx);
  assert(r.status === 401, '错误 share token 401');

  // 重新加载 shares 验证 uses 自增
  r = await worker.fetch(adminReq('/admin/api', {
    cookie, method: 'POST',
    body: JSON.stringify({ _action: 'share-list' }),
  }), envS, ctx);
  const sharesList = await r.json();
  assert(sharesList.shares && sharesList.shares.length === 1, '分享列表返回 1 条');
  assert((sharesList.shares[0].uses || 0) >= 1, 'share uses 至少自增 1 次(每次成功拉取都应自增)');
}

section('流量信息回传');
{
  cacheStore.clear();
  const envF = { SUB_URLS: UPSTREAM_URL, SUB_TOKEN: 'ft', GROUP_MIN: '3', GROUP_SUB_MIN: '2', CFSUB_KV: {
    get: async (k, t) => t === 'json' ? null : null,
    put: async (k, v) => {},
  }};
  // mock fetch 返回带 subscription-userinfo 头的上游
  const origFetch2 = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (typeof url === 'string' && url === UPSTREAM_URL) {
      return new Response(UPSTREAM_BODY, { headers: { 'Content-Type': 'text/plain', 'subscription-userinfo': 'upload=1000; download=2000; total=1048576; expire=1900000000' } });
    }
    throw new Error('unexpected: ' + url);
  };
  try {
    const r = await worker.fetch(new Request(API_BASE + '/?token=ft&format=clash'), envF, ctx);
    assert(r.status === 200, 'Clash 订阅 200');
    const ui = r.headers.get('subscription-userinfo');
    assert(ui && ui.includes('upload=1000') && ui.includes('total=1048576') && ui.includes('expire=1900000000'), '响应头回传 subscription-userinfo');
  } finally { globalThis.fetch = origFetch2; }
}

section('提示页内容协商');
{
  const BROWSER = { Accept: 'text/html,application/xhtml+xml', 'User-Agent': 'Mozilla/5.0 Chrome/120' };
  const CLASH_UA = { Accept: '*/*', 'User-Agent': 'clash-verge/1.5.0' };

  // 浏览器: 401 得到美化 HTML 页, 但仍保留 SUB_TOKEN 关键词
  let r = await worker.fetch(new Request(API_BASE + '/', { headers: new Headers(BROWSER) }), env, ctx);
  let body = await r.text();
  assert(r.status === 401 && r.headers.get('Content-Type').includes('text/html'), '浏览器 401 返回 HTML 提示页');
  assert(body.includes('SUB_TOKEN'), 'HTML 提示页保留 SUB_TOKEN 关键词');
  assert(body.includes('data-lang="en"'), 'HTML 提示页含中英切换');

  // 订阅客户端: 保持纯文本, 不污染配置解析
  r = await worker.fetch(new Request(API_BASE + '/', { headers: new Headers(CLASH_UA) }), env, ctx);
  body = await r.text();
  assert(r.status === 401 && r.headers.get('Content-Type').includes('text/plain'), 'Clash UA 401 仍返回纯文本');
  assert(body.includes('SUB_TOKEN'), '纯文本 401 保留 SUB_TOKEN 关键词');

  // 405: 双形态
  r = await worker.fetch(new Request(API_BASE + '/', { method: 'POST', headers: new Headers(BROWSER) }), env, ctx);
  assert(r.status === 405 && (await r.text()).includes('不支持的请求方法'), '浏览器 405 返回 HTML 提示页');
  r = await worker.fetch(new Request(API_BASE + '/', { method: 'POST', headers: new Headers(CLASH_UA) }), env, ctx);
  assert(r.status === 405 && (await r.text()) === 'Method Not Allowed', 'Clash UA 405 仍为纯文本');

  // 分享令牌 403 的 HTML 形态
  const kvN = makeKv();
  const envN = { ...env, SUB_TOKEN: 'sts', CFSUB_KV: kvN };
  await kvN.put('shares', JSON.stringify([{
    id: 'ab12cd34', label: 'x', token: 'share:ab12cd34:sec',
    groups: ['日本0.1倍'], formats: ['clash'], expiresAt: 0, maxUses: 0, uses: 0, disabled: false,
  }]));
  const st = encodeURIComponent('share:ab12cd34:sec');
  r = await worker.fetch(new Request(API_BASE + '/?token=' + st + '&format=base64', { headers: new Headers(BROWSER) }), envN, ctx);
  assert(r.status === 403 && r.headers.get('Content-Type').includes('text/html'), '浏览器 share 403 返回 HTML 提示页');
  r = await worker.fetch(new Request(API_BASE + '/?token=' + st + '&format=base64', { headers: new Headers(CLASH_UA) }), envN, ctx);
  assert(r.status === 403 && r.headers.get('Content-Type').includes('text/plain'), 'Clash UA share 403 仍为纯文本');

  // 管理页不应再残留 ADMIN_TOKEN 文案(用独立 IP 规避管理端限流)
  const IP = { 'CF-Connecting-IP': '203.0.113.77' };
  r = await worker.fetch(new Request(API_BASE + '/admin', { headers: new Headers({ ...BROWSER, ...IP }) }), envN, ctx);
  assert(!(await r.text()).includes('ADMIN_TOKEN'), '登录页无 ADMIN_TOKEN 残留文案');
  r = await worker.fetch(new Request(API_BASE + '/admin/api', {
    method: 'POST', headers: new Headers({ 'Content-Type': 'application/json', ...IP }),
    body: JSON.stringify({ _action: 'admin-setup', password: ADMIN_PW, confirm: ADMIN_PW }),
  }), envN, ctx);
  const ck = (r.headers.get('Set-Cookie') || '').split(';')[0];
  assert(r.status === 200 && !!ck, '提示页用例内可完成 admin-setup');
  r = await worker.fetch(new Request(API_BASE + '/admin', { headers: new Headers({ ...BROWSER, ...IP, Cookie: ck }) }), envN, ctx);
  const adminBody = await r.text();
  assert(!adminBody.includes('ADMIN_TOKEN'), '管理页无 ADMIN_TOKEN 残留文案');
  assert(!/=== TOKEN/.test(adminBody), '管理页无已删除的 TOKEN 变量引用(否则保存按钮崩溃)');
}

section('本地开发免密(DEV_NO_AUTH)');
{
  const devEnv = { ...env, CFSUB_KV: makeKv(), DEV_NO_AUTH: '1' };
  // 本地 miniflare 不带 CF-Connecting-IP; 这里显式给回环 IP 以隔离管理端限流计数
  const LOOP = { 'CF-Connecting-IP': '127.0.0.1' };

  // localhost + 开关开 => 直接进管理页, 无需密码
  let r = await worker.fetch(new Request('http://localhost:8787/admin', { headers: new Headers(LOOP) }), devEnv, ctx);
  let body = await r.text();
  assert(r.status === 200 && body.includes('新建令牌'), 'DEV_NO_AUTH: localhost 直接进管理页');
  // 断言登录/设置表单本身不存在(而不是搜"管理员密码"字样 ——
  // 控制台概览面板也会把它作为安全状态标签正常显示)
  assert(!/id="fLogin"|id="fSetup"/.test(body), 'DEV_NO_AUTH: 不再渲染登录/设置表单');

  r = await worker.fetch(new Request('http://127.0.0.1:8787/admin/api', { headers: new Headers(LOOP) }), devEnv, ctx);
  assert(r.status === 200, 'DEV_NO_AUTH: 127.0.0.1 可直接调管理 API');

  // 公网域名 => 即使开关开也必须登录(防止误部署)
  r = await worker.fetch(new Request(API_BASE + '/admin/api', { headers: new Headers({ 'CF-Connecting-IP': '198.51.100.11' }) }), devEnv, ctx);
  assert(r.status === 401, 'DEV_NO_AUTH: 公网域名仍要求登录');

  // localhost 但带真实边缘 IP 头 => 拒绝放行
  r = await worker.fetch(new Request('http://localhost:8787/admin/api', { headers: new Headers({ 'CF-Connecting-IP': '198.51.100.12' }) }), devEnv, ctx);
  assert(r.status === 401, 'DEV_NO_AUTH: 带非回环 CF-Connecting-IP 时不放行');

  // 开关关 => 恢复正常鉴权
  const offEnv = { ...env, CFSUB_KV: makeKv(), DEV_NO_AUTH: '0' };
  r = await worker.fetch(new Request('http://localhost:8787/admin/api', { headers: new Headers({ 'CF-Connecting-IP': '198.51.100.13' }) }), offEnv, ctx);
  assert(r.status === 401, 'DEV_NO_AUTH=0: localhost 也要求登录');

  // 未设置该变量 => 默认要求鉴权
  const bareEnv = { ...env, CFSUB_KV: makeKv() };
  r = await worker.fetch(new Request('http://localhost:8787/admin/api', { headers: new Headers({ 'CF-Connecting-IP': '198.51.100.14' }) }), bareEnv, ctx);
  assert(r.status === 401, '未设置 DEV_NO_AUTH 时默认要求登录');
}

section('管理端限流(只拦认证尝试)');
{
  // 回归: 限流曾对所有 /admin 请求计数, 导致开发时反复刷新管理页把配额耗尽,
  // 表现为"密码正确却登录失败(429)"。限流必须只统计认证尝试。
  const loginEnv = { ...env, CFSUB_KV: makeKv() };
  const IPA = { 'CF-Connecting-IP': '198.51.100.31' };
  const post = (action, extra = {}) => worker.fetch(new Request(API_BASE + '/admin/api', {
    method: 'POST',
    headers: new Headers({ 'Content-Type': 'application/json', ...IPA }),
    body: JSON.stringify({ _action: action, ...extra }),
  }), loginEnv, ctx);

  // 先建密码
  let r = await post('admin-setup', { password: ADMIN_PW, confirm: ADMIN_PW });
  assert(r.status === 200, '限流用例: 初始化密码成功');

  // 疯狂刷页面 60 次(远超阈值)不应影响后续登录
  for (let i = 0; i < 60; i++) {
    r = await worker.fetch(new Request(API_BASE + '/admin', { headers: new Headers(IPA) }), loginEnv, ctx);
    if (r.status !== 200) break;
  }
  assert(r.status === 200, '刷 60 次管理页不会被限流');

  r = await post('admin-login', { password: ADMIN_PW });
  assert(r.status === 200, '刷大量页面后, 正确密码仍能登录(核心回归)');

  // 错误密码连续尝试才应触发限流
  const IPB = { 'CF-Connecting-IP': '198.51.100.32' };
  let got429 = 0;
  for (let i = 0; i < 15; i++) {
    const rr = await worker.fetch(new Request(API_BASE + '/admin/api', {
      method: 'POST',
      headers: new Headers({ 'Content-Type': 'application/json', ...IPB }),
      body: JSON.stringify({ _action: 'admin-login', password: 'wrong-pw-9!x' }),
    }), loginEnv, ctx);
    if (rr.status === 429) got429++;
  }
  assert(got429 > 0, '连续错误密码尝试会触发 429');

  // 登录成功应清空该 IP 计数, 避免输错几次把自己锁死
  const IPC = { 'CF-Connecting-IP': '198.51.100.33' };
  const postC = (pw) => worker.fetch(new Request(API_BASE + '/admin/api', {
    method: 'POST',
    headers: new Headers({ 'Content-Type': 'application/json', ...IPC }),
    body: JSON.stringify({ _action: 'admin-login', password: pw }),
  }), loginEnv, ctx);
  for (let i = 0; i < 5; i++) await postC('wrong-pw-9!x');
  r = await postC(ADMIN_PW);
  assert(r.status === 200, '输错几次后仍可用正确密码登录');
  for (let i = 0; i < 8; i++) {
    r = await postC(ADMIN_PW);
    if (r.status !== 200) break;
  }
  assert(r.status === 200, '登录成功已重置计数(不会被自己锁死)');
}

section('边缘缓存 Cache-Control 与配额优化');
{
  const testEnv = { ...env, SUB_TOKEN: 'subtok123' };
  const r = await worker.fetch(new Request(API_BASE + '/?token=subtok123&format=clash'), testEnv, ctx);
  assert(r.status === 200, 'Clash 订阅 200');
  const cc = r.headers.get('Cache-Control');
  assert(cc && cc.includes('max-age=600'), '响应头包含 Cache-Control: max-age=600 以便 Cloudflare 边缘缓存存储');
}

section('推荐机场与项目社交 (Airports Showcase & Social Links)');
{
  const affEnv = { ...env, CFSUB_KV: makeKv() };
  const cookie = await adminCookie(affEnv);

  // 1. GET 默认返回推荐生态
  let r = await worker.fetch(adminReq('/admin/api', { cookie, method: 'GET' }), affEnv, ctx);
  let j = await r.json();
  // 开源默认关闭: 示例条目指向 example.com, 默认展示会让新部署看起来像在给
  // 不存在的机场打广告。管理员填入真实链接后再手动打开。
  assert(j.affConfig && j.affConfig.enabled === false, '默认 affConfig 为关闭状态');
  assert(Array.isArray(j.affConfig.items) && j.affConfig.items.length >= 2, '包含示例推荐列表（供管理员参考格式）');

  // 2. 保存自定义推荐生态
  const customAff = {
    enabled: true,
    showOnLogin: true,
    title: '我的精选节点推荐',
    items: [
      { name: '测试专线 01', desc: '测试低延迟', url: 'https://aff.example.com/item1', badge: '精选', tag: 'IEPL' }
    ]
  };
  r = await worker.fetch(adminReq('/admin/api', {
    cookie, method: 'POST', body: JSON.stringify({ affConfig: customAff })
  }), affEnv, ctx);
  assert(r.status === 200, '保存 affConfig 成功');

  r = await worker.fetch(adminReq('/admin/api', { cookie, method: 'GET' }), affEnv, ctx);
  j = await r.json();
  assert(j.affConfig.title === '我的精选节点推荐', '回显自定义推荐标题成功');
  assert(j.affConfig.items[0].name === '测试专线 01', '回显自定义推荐项成功');

  // 3. 拒绝不合规的推荐外链（防 SSRF）
  r = await worker.fetch(adminReq('/admin/api', {
    cookie, method: 'POST', body: JSON.stringify({
      affConfig: {
        enabled: true,
        items: [{ name: '恶意内网', url: 'http://127.0.0.1/bad' }]
      }
    })
  }), affEnv, ctx);
  assert(r.status === 400, '拒绝内网等不安全推荐外链(400)');

  // 4. 登录页渲染包含推荐卡片
  r = await worker.fetch(new Request(API_BASE + '/admin'), affEnv, ctx);
  const html = await r.text();
  assert(html.includes('loginAff'), '未登录访问管理页包含推荐展示容器');
  assert(html.includes('我的精选节点推荐'), '登录页脚本包含当前生效推荐数据');

  // 5. 社交媒体与 GitHub/TG 配置
  r = await worker.fetch(adminReq('/admin/api', { cookie, method: 'GET' }), affEnv, ctx);
  j = await r.json();
  assert(j.socialConfig && j.socialConfig.github, '默认包含 socialConfig 配置');

  // 保存自定义社交地址
  r = await worker.fetch(adminReq('/admin/api', {
    cookie, method: 'POST', body: JSON.stringify({
      socialConfig: {
        github: 'https://github.com/customuser/myrepo',
        telegram: 'https://t.me/customuser'
      },
      affConfig: {
        enabled: true,
        showOnLogin: true,
        showOnOverview: true,
        showOnSidebar: true,
        showOnTopNav: true,
        title: '全生态节点',
        items: []
      }
    })
  }), affEnv, ctx);
  assert(r.status === 200, '保存自定义 socialConfig 与多位置 affConfig 成功');

  r = await worker.fetch(adminReq('/admin/api', { cookie, method: 'GET' }), affEnv, ctx);
  j = await r.json();
  assert(j.socialConfig.github === 'https://github.com/customuser/myrepo', '回显自定义 GitHub 成功');
  assert(j.socialConfig.telegram === 'https://t.me/customuser', '回显自定义 Telegram 成功');
  assert(j.affConfig.showOnTopNav === true, '回显 showOnTopNav 成功');

  // 6. 用户名自动补全测试 (masterhulab -> https://github.com/masterhulab)
  r = await worker.fetch(adminReq('/admin/api', {
    cookie, method: 'POST', body: JSON.stringify({
      socialConfig: {
        github: 'masterhulab',
        telegram: '@masterhux'
      }
    })
  }), affEnv, ctx);
  assert(r.status === 200, '提交简写用户名保存成功(200)');

  r = await worker.fetch(adminReq('/admin/api', { cookie, method: 'GET' }), affEnv, ctx);
  j = await r.json();
  assert(j.socialConfig.github === 'https://github.com/masterhulab', 'GitHub 用户名自动补全为完整链接');
  assert(j.socialConfig.telegram === 'https://t.me/masterhux', 'Telegram 用户名自动补全为完整链接');

  // 7. 管理控制台 UI 结构校验
  //    「项目与社交」「推荐配置」两个独立 tab 已合并进「分享与展示」——
  //    同一个"对外展示"心智下的东西散在三个 tab 里, 用户得来回跳着改。
  //    合并后只剩一个入口, 同时删掉顶栏那个与侧边栏重复的推荐按钮。
  r = await worker.fetch(new Request(API_BASE + '/admin', {
    headers: { 'Cookie': cookie }
  }), affEnv, ctx);
  const adminHtml = await r.text();
  assert(adminHtml.includes('id="tab-share"'), '侧边栏保留「分享与展示」选项卡 (tab-share)');
  assert(adminHtml.includes('id="panel-share"'), '页面包含「分享与展示」面板 (panel-share)');
  assert(!adminHtml.includes('id="tab-social"'), '独立的「项目与社交」选项卡已并入分享与展示');
  assert(!adminHtml.includes('id="panel-social"'), '独立的「项目与社交」面板已并入分享与展示');
  assert(!adminHtml.includes('id="tab-aff-config"'), '独立的「推荐配置」选项卡已并入分享与展示');
  assert(!adminHtml.includes('id="panel-aff-config"'), '独立的「推荐配置」面板已并入分享与展示');
  assert(!adminHtml.includes('id="topAffBtn"'), '顶栏不再重复提供「推荐机场」入口');
  assert(adminHtml.includes('id="socialGithub"') && adminHtml.includes('id="affItemPanes"'),
    '分享与展示面板同时包含社交链接与推荐条目编辑器');
  assert(adminHtml.includes('id="affItemPanes"') && adminHtml.includes('id="affItemsJson"'),
    '推荐条目同时提供结构化表单（每个条目一个页签）与高级 JSON 两种编辑方式');
  assert(adminHtml.includes('id="sideHdAff"'),
    '「推荐」分组标题有独立 id（关掉开关时需与 tab 一起隐藏, 否则会留下空标题）');
  // 对外社交入口仅保留在访客页面，管理台顶栏与侧栏不放置对外链接。
  assert(!adminHtml.includes('id="topGhBtn"') && !adminHtml.includes('id="topTgBtn"'),
    '管理台顶栏不放对外链接');
  assert(!adminHtml.includes('class="side-social-dock"'),
    '侧栏底部不放对外链接胶囊');
  assert(adminHtml.includes('id="previewLoginGh"') && adminHtml.includes('id="previewPillGh"'),
    '分享页的预览改指访客三处（登录页 / 门户 / 提示页）');
  assert(adminHtml.includes('id="affSubtabs"'), '推荐机场面板包含内层页签栏 (affSubtabs)');
  assert(adminHtml.includes('id="affPvSet"') && adminHtml.includes('id="affPvJson"'),
    '每个页签都有预览容器（配置与预览同屏）');
  assert(adminHtml.includes('class="aff-split"'), '页签内容采用左配置 / 右预览分栏');
  assert(!adminHtml.includes('id="affConfigFold"'), '推荐配置采用内层分页切换');
  assert(adminHtml.includes('推荐机场'), '文案统一为「推荐机场」');
}


/* ---------- 自定义链接: 保存校验 + 访客页面渲染 ---------- */
section('自定义链接');
{
  const envX = { ...env, CFSUB_KV: makeKv(), SESSION_SECRET: 'x'.repeat(32) };
  const cookie = await adminCookie(envX, ADMIN_PW);
  const save = (socialConfig) => worker.fetch(adminReq('/admin/api', {
    method: 'POST', cookie,
    body: JSON.stringify({ _action: 'admin-save', subToken: 'subtok123', sources: [UPSTREAM_URL], socialConfig }),
  }), envX, ctx);

  // 逐条报错 —— 静默丢弃最糟: 用户会以为保存成功了
  let r = await save({ links: [{ name: '博客', url: 'javascript:alert(1)' }] });
  let j = await r.json();
  assert(r.status === 400 && /不安全/.test(j.error || ''), '伪协议被拒并说明原因: ' + j.error);
  r = await save({ links: [{ name: '', url: 'https://a.com' }] });
  j = await r.json();
  assert(r.status === 400 && /缺少名称/.test(j.error || ''), '缺名称被拒并说明原因: ' + j.error);
  r = await save({ links: Array.from({ length: 7 }, (_, i) => ({ name: 'x' + i, url: 'https://a' + i + '.com' })) });
  j = await r.json();
  assert(r.status === 400 && /最多/.test(j.error || ''), '超过上限被拒: ' + j.error);
  r = await save({ links: 'not-array' });
  j = await r.json();
  assert(r.status === 400 && /数组/.test(j.error || ''), '非数组被拒: ' + j.error);
  // 空行(名称与 URL 都空)要忽略, 不能因此报错
  r = await save({ links: [{ name: '我的博客', url: 'https://blog.example.com' }, { name: '', url: '' }] });
  assert(r.status === 200, '合法的保存成功（空行被忽略）: ' + r.status);

  // 访客页面
  const vis = (path) => worker.fetch(new Request(API_BASE + path, { headers: { Accept: 'text/html' } }), envX, ctx);
  const portalHtml = await (await vis('/?token=subtok123')).text();
  assert(/<span>我的博客<\/span>/.test(portalHtml), '门户页渲染出自定义链接的名称');
  assert(portalHtml.includes('href="https://blog.example.com"'), '门户页链接指向正确地址');
  assert((portalHtml.match(/class="social-pill"/g) || []).length === 3,
    '门户页胶囊数 = GitHub + Telegram + 1 条自定义');

  const noticeHtml = await (await vis('/?token=bad')).text();
  assert(/<span>我的博客<\/span>/.test(noticeHtml), '提示页也渲染出自定义链接');

  // 登录页要另换一份 env: DEV_NO_AUTH 会让 /admin 直接返回管理台而不是登录页
  const loginEnv = { ...envX };
  delete loginEnv.DEV_NO_AUTH;
  const loginHtml = await (await worker.fetch(new Request(API_BASE + '/admin', { headers: { Accept: 'text/html' } }), loginEnv, ctx)).text();
  assert(/title="我的博客"/.test(loginHtml), '登录页页脚渲染出自定义链接（图标 + title）');
  assert(!/__CUSTOM_LINKS__/.test(loginHtml), '登录页的占位符已被替换');

  // 只有自定义链接、没配 GH/TG 时, 社交行也必须显示
  await save({ github: '', telegram: '', links: [{ name: '只有我', url: 'https://only.example.com' }] });
  const onlyHtml = await (await vis('/?token=subtok123')).text();
  assert(!/id="p-social" style="display:none"/.test(onlyHtml),
    '只有自定义链接时社交行仍然显示（显隐由服务端算, 不能只看 GH/TG）');
  assert(/<span>只有我<\/span>/.test(onlyHtml), '该条也被渲染');
}

section('管理员修改密码与配置导入 API');
{
  const envX = { ...env, CFSUB_KV: makeKv(), SESSION_SECRET: 'y'.repeat(32) };
  // 未登录调用 admin-change-password 应返回 401
  const unauthRes = await worker.fetch(adminReq('/admin/api', {
    method: 'POST',
    body: JSON.stringify({ _action: 'admin-change-password', oldPassword: ADMIN_PW, newPassword: 'New!Password9' }),
  }), envX, ctx);
  assert(unauthRes.status === 401, '未登录修改密码返回 401');

  const cookie = await adminCookie(envX, ADMIN_PW);
  const badOld = await worker.fetch(adminReq('/admin/api', {
    method: 'POST', cookie,
    body: JSON.stringify({ _action: 'admin-change-password', oldPassword: 'Wrong!Password1', newPassword: 'New!Password9' }),
  }), envX, ctx);
  const badOldJson = await badOld.json();
  assert(badOld.status === 401 && badOldJson.code === 'E_OLD_PW', '旧密码错误返回 401 + E_OLD_PW');

  const weakNew = await worker.fetch(adminReq('/admin/api', {
    method: 'POST', cookie,
    body: JSON.stringify({ _action: 'admin-change-password', oldPassword: ADMIN_PW, newPassword: '123' }),
  }), envX, ctx);
  assert(weakNew.status === 400, '弱新密码返回 400');

  const okChg = await worker.fetch(adminReq('/admin/api', {
    method: 'POST', cookie,
    body: JSON.stringify({ _action: 'admin-change-password', oldPassword: ADMIN_PW, newPassword: 'New!Password9' }),
  }), envX, ctx);
  assert(okChg.status === 200, '修改密码成功返回 200');

  const oldLogin = await worker.fetch(adminReq('/admin/api', {
    method: 'POST',
    body: JSON.stringify({ _action: 'admin-login', password: ADMIN_PW }),
  }), envX, ctx);
  assert(oldLogin.status === 401, '改密后旧密码登录被拒');

  const newLogin = await worker.fetch(adminReq('/admin/api', {
    method: 'POST',
    body: JSON.stringify({ _action: 'admin-login', password: 'New!Password9' }),
  }), envX, ctx);
  assert(newLogin.status === 200, '改密后新密码登录成功');

  const badImport = await worker.fetch(adminReq('/admin/api', {
    method: 'POST', cookie,
    body: JSON.stringify({ _action: 'import-config', config: { sources: ['http://127.0.0.1/bad'] } }),
  }), envX, ctx);
  assert(badImport.status === 400, 'import-config 拦截内网 SSRF 地址');

  const goodImport = await worker.fetch(adminReq('/admin/api', {
    method: 'POST', cookie,
    body: JSON.stringify({ _action: 'import-config', config: { name: 'ImportedSub', cacheTtl: 120, mixedPort: 7899 } }),
  }), envX, ctx);
  assert(goodImport.status === 200, 'import-config 合法 JSON 导入成功');

  const afterCfg = await (await worker.fetch(adminReq('/admin/api', { cookie }), envX, ctx)).json();
  assert(afterCfg.name === 'ImportedSub' && afterCfg.cacheTtl === 120 && afterCfg.mixedPort === 7899,
    'import-config 导入后 GET 返回新配置');

  const testDiagRes = await worker.fetch(adminReq('/admin/api', {
    method: 'POST', cookie,
    body: JSON.stringify({
      _test: true,
      sources: [],
      manualNodes: [
        'trojan://secretpass@3.3.3.3:443#JP01',
        'trojan://@4.4.4.4:443#BadTrojan',
      ],
    }),
  }), envX, ctx);
  const testDiag = await testDiagRes.json();
  assert(testDiagRes.status === 200 && testDiag.ok && typeof testDiag.elapsedMs === 'number'
    && testDiag.droppedCount === 1 && testDiag.droppedSample[0].type === 'trojan',
    '/admin/api _test 返回耗时 elapsedMs 与丢弃残缺节点诊断');
  assert(testDiag.nodesTotal === 1 && Array.isArray(testDiag.nodes) && testDiag.nodes.length === 1
    && testDiag.nodes[0].type === 'trojan' && testDiag.nodes[0].server === '3.3.3.3' && testDiag.nodes[0].port === 443,
    '/admin/api _test 返回 nodesTotal 与节点明细');
  assert(!('password' in testDiag.nodes[0]) && !('uuid' in testDiag.nodes[0]) && !('raw' in testDiag.nodes[0]),
    '/admin/api _test nodes 明细严格脱敏（不含 password/uuid/raw）');
  let sbPreview = null;
  try { sbPreview = JSON.parse(testDiag.previews.singbox); } catch {}
  assert(testDiag.previews && testDiag.previews.clash.includes('proxies:') && sbPreview && Array.isArray(sbPreview.outbounds)
    && testDiag.previews.base64.length > 0 && testDiag.previews.raw.includes('trojan://'),
    '/admin/api _test 返回合法四格式 previews');
  assert(testDiag.previewTruncated && testDiag.previewTruncated.clash === false && testDiag.previewTruncated.singbox === false,
    '/admin/api _test 返回 previewTruncated 标记');
  const emptyTestRes = await (await worker.fetch(adminReq('/admin/api', {
    method: 'POST', cookie,
    body: JSON.stringify({ _test: true, sources: [], manualNodes: [] }),
  }), envX, ctx)).json();
  assert(emptyTestRes.nodesTotal === 0 && Array.isArray(emptyTestRes.nodes) && emptyTestRes.nodes.length === 0
    && emptyTestRes.previews && Object.keys(emptyTestRes.previews).length === 0,
    '/admin/api _test 空来源返回空 nodes 与空 previews');

  const enPortal = await (await worker.fetch(new Request(API_BASE + '/?token=' + encodeURIComponent(envX.SUB_TOKEN || 'sub-tok') + '&lang=en', {
    headers: { Accept: 'text/html' },
  }), { ...envX, SUB_TOKEN: envX.SUB_TOKEN || 'sub-tok' }, ctx)).text();
  assert(enPortal.includes('Quick Client Import') && enPortal.includes('QR Code') && enPortal.includes('Quick Setup Guide'),
    '英文订阅者门户正确渲染一键导入、二维码与指引文案');
}

section('异常流程、重定向 SSRF 与容错降级');
{
  const kvE = makeKv();
  const envE = { CFSUB_KV: kvE, SUB_TOKEN: 'err-tok', CACHE_TTL: '0', SESSION_SECRET: 'z'.repeat(32) };
  const cookie = await adminCookie(envE, ADMIN_PW);

  // 1. 畸形请求体 / 非对象 JSON / 非字符串或未知 _action / 篡改 Cookie
  const badJsonRes = await worker.fetch(adminReq('/admin/api', { method: 'POST', cookie, body: '{broken' }), envE, ctx);
  assert(badJsonRes.status === 400, '/admin/api 非法 JSON 返回 400 而非 500');

  const nullBodyRes = await worker.fetch(adminReq('/admin/api', { method: 'POST', cookie, body: 'null' }), envE, ctx);
  assert(nullBodyRes.status === 400, '/admin/api null 请求体返回 400 而非 500');

  const arrBodyRes = await worker.fetch(adminReq('/admin/api', { method: 'POST', cookie, body: '[]' }), envE, ctx);
  assert(arrBodyRes.status === 400, '/admin/api 数组请求体返回 400 而非 500');

  const numActRes = await worker.fetch(adminReq('/admin/api', { method: 'POST', cookie, body: JSON.stringify({ _action: 123 }) }), envE, ctx);
  assert(numActRes.status === 400, '/admin/api 非字符串 _action 返回 400 而非 500');

  const arrCfgRes = await worker.fetch(adminReq('/admin/api', { method: 'POST', cookie, body: JSON.stringify({ _action: 'import-config', config: [] }) }), envE, ctx);
  assert(arrCfgRes.status === 400, 'import-config 数组 config 返回 400');

  await worker.fetch(adminReq('/admin/api', { method: 'POST', cookie, body: JSON.stringify({ name: 'KeepMe', sources: [], manualNodes: ['trojan://pw@8.8.8.8:443#US01'] }) }), envE, ctx);
  const unkActRes = await worker.fetch(adminReq('/admin/api', { method: 'POST', cookie, body: JSON.stringify({ _action: 'no-such-action' }) }), envE, ctx);
  assert(unkActRes.status === 400, '/admin/api 未知 _action 返回 400');
  const afterUnk = await (await worker.fetch(adminReq('/admin/api', { cookie }), envE, ctx)).json();
  assert(afterUnk.name === 'KeepMe', '未知 _action 未静默覆盖既有 KV 配置');

  const badCookieRes = await worker.fetch(adminReq('/admin/api', { cookie: 'subgroup_session=fake.sig' }), envE, ctx);
  assert(badCookieRes.status === 401, '伪造会话 Cookie 返回 401');

  for (const act of ['share-update', 'share-delete', 'share-regen-secret']) {
    const missRes = await worker.fetch(adminReq('/admin/api', {
      method: 'POST', cookie,
      body: JSON.stringify({ _action: act, id: 'nonexistent', share: { label: 'x' } }),
    }), envE, ctx);
    assert(missRes.status === 404, `${act} 不存在的 ID 返回 404`);
  }

  // 2. 未知 format 参数优雅处理（不抛 500）
  const weirdFmtRes = await worker.fetch(new Request(API_BASE + '/?token=err-tok&format=weirdfmt', {
    headers: { 'User-Agent': 'curl/8.0' },
  }), envE, ctx);
  assert(weirdFmtRes.status < 500, '未知 format 参数不抛出 500');

  // 3. 上游 500 部分失败、全挂、垃圾 HTML 与 302 跳转 SSRF 拦截
  let internalHit = false;
  const savedFetch = globalThis.fetch;
  globalThis.fetch = async (u) => {
    const s = String(u);
    if (s.includes('169.254.169.254') || s.includes('127.0.0.1')) {
      internalHit = true;
      return new Response('SECRET', { status: 200 });
    }
    if (s.includes('good.example.com')) {
      return new Response('trojan://okpw@9.9.9.9:443#JP01\n', { status: 200 });
    }
    if (s.includes('bad500.example.com')) {
      return new Response('Internal Error', { status: 500 });
    }
    if (s.includes('html.example.com')) {
      return new Response('<html><body>Cloudflare error</body></html>', { status: 200, headers: { 'Content-Type': 'text/html' } });
    }
    if (s.includes('redir-ssrf.example.com')) {
      return new Response('', { status: 302, headers: { Location: 'http://169.254.169.254/latest/meta-data/' } });
    }
    return new Response('not found', { status: 404 });
  };
  try {
    const partialRes = await worker.fetch(adminReq('/admin/api', {
      method: 'POST', cookie,
      body: JSON.stringify({
        _test: true,
        sources: ['https://good.example.com/sub', 'https://bad500.example.com/sub', 'https://redir-ssrf.example.com/sub'],
        manualNodes: [],
      }),
    }), envE, ctx);
    const partial = await partialRes.json();
    assert(partialRes.status === 200 && partial.ok && partial.total === 1 && partial.fetchErrors.length === 2,
      '上游部分失败与 302 SSRF 时保留存活节点并如实记录 2 条失败');
    assert(!internalHit, '302 跳转至云元数据 IP 被拦截且从未真正发起内网请求');

    const totalFailRes = await worker.fetch(adminReq('/admin/api', {
      method: 'POST', cookie,
      body: JSON.stringify({
        _test: true,
        sources: ['https://bad500.example.com/sub', 'https://html.example.com/sub'],
        manualNodes: [],
      }),
    }), envE, ctx);
    const totalFail = await totalFailRes.json();
    assert(totalFailRes.status === 200 && totalFail.total === 0,
      '上游全挂或返回 HTML 垃圾页时优雅返回 0 节点不崩溃');
  } finally {
    globalThis.fetch = savedFetch;
  }

  // 4. KV 未绑定与损坏 JSON 容错
  const noKvAdmin = await worker.fetch(new Request(API_BASE + '/admin', { headers: { Accept: 'text/html' } }), { SUB_TOKEN: 't' }, ctx);
  assert(noKvAdmin.status < 500, 'KV 未绑定时访问 /admin 不抛 500');
  const noKvSub = await worker.fetch(new Request(API_BASE + '/?token=t', { headers: { 'User-Agent': 'curl/8.0' } }), { SUB_TOKEN: 't', MANUAL_NODES: 'trojan://pw@8.8.8.8:443#US01' }, ctx);
  assert(noKvSub.status === 200, 'KV 未绑定但配置环境变量时仍可拉取订阅');

  const corruptKv = makeKv();
  await corruptKv.put('config', '{corrupt json');
  await corruptKv.put('shares', '[corrupt');
  const corruptSub = await worker.fetch(new Request(API_BASE + '/?token=c-tok', { headers: { 'User-Agent': 'curl/8.0' } }), {
    CFSUB_KV: corruptKv, SUB_TOKEN: 'c-tok', MANUAL_NODES: 'trojan://pw@8.8.8.8:443#US01',
  }, ctx);
  assert(corruptSub.status === 200, 'KV 存有损坏 JSON 时优雅回退不抛 500');
}

console.log('\n==========\n通过: ' + passed + ', 失败: ' + failed);

globalThis.fetch = origFetch;
if (failed > 0) process.exit(1);
