/**
 * 端到端回归测试。
 *
 * 这里放的都是「真实调用 worker.fetch + 模拟 KV/Cache」的用例，覆盖几类
 * **Node 侧字符串断言抓不到、只有跑完整管道才会暴露**的缺陷：
 *   - 管理页保存的 include/exclude/rules 是否真的落盘并生效
 *   - 残缺节点是否被拦下（否则生成非法 Clash 配置，客户端拒绝加载整份订阅）
 *   - 分享令牌 uses 的 KV 写入节流（免费版 1000 写/天配额）
 *   - 响应头是否 latin-1 安全
 *
 * 用法: node test/regression.test.mjs
 */
import { default as worker } from '../_worker.js';

let passed = 0, failed = 0;
const ok = (cond, msg) => {
  if (cond) { passed++; console.log('  ok   - ' + msg); }
  else { failed++; console.error('  FAIL - ' + msg); }
};
const section = (n) => console.log('\n== ' + n + ' ==');

const BASE = 'https://subgroup.example.workers.dev';

/* ---------- 环境构造 ---------- */
function makeKv() {
  const store = new Map();
  const stats = { writes: 0 };
  return {
    store, stats,
    get: async (k, t) => t === 'json' ? (store.has(k) ? JSON.parse(store.get(k)) : null) : (store.get(k) ?? null),
    put: async (k, v) => { stats.writes++; store.set(k, String(v)); },
    delete: async (k) => { store.delete(k); },
    list: async () => ({ keys: [], list_complete: true }),
  };
}
function makeCtx() {
  const cacheStore = new Map();
  const pending = [];
  return {
    cacheStore, pending,
    caches: {
      match: async (k) => { const e = cacheStore.get(k); return e ? new Response(e.body, { headers: e.headers }) : null; },
      put: async (k, r) => cacheStore.set(k, { body: await r.text(), headers: { 'Content-Type': r.headers.get('Content-Type') || 'text/plain' } }),
    },
    waitUntil: (p) => { pending.push(Promise.resolve(p).catch(() => {})); },
    drain: async () => { while (pending.length) await pending.shift(); },
  };
}
const req = (path, init) => new Request(BASE + path, init);
const HTML = { Accept: 'text/html,application/xhtml+xml' };

async function setupAdmin(env, ctx) {
  const pw = 'Regress!pass123';
  const r = await worker.fetch(req('/admin/api', {
    method: 'POST', body: JSON.stringify({ _action: 'admin-setup', password: pw, confirm: pw }),
  }), env, ctx);
  return (r.headers.get('Set-Cookie') || '').split(';')[0];
}

/* ================= 1. include / exclude / rules 真实生效 ================= */
section('管理页 include / exclude / rules 落盘并生效');
{
  const kv = makeKv();
  const ctx = makeCtx();
  // 每地区 3 个，>= GROUP_MIN，保证能独立成组便于断言
  const nodes = [];
  for (const [region, tag] of [['香港', 'HK'], ['日本', 'JP'], ['美国', 'US']]) {
    for (let i = 1; i <= 3; i++) nodes.push('ss://YWVzLTI1Ni1nY206cHcx@1.1.1.' + (nodes.length + 1) + ':443#' + region + '节点' + tag + i);
  }
  const env = { SUB_URLS: '', MANUAL_NODES: nodes.join('\n'), SUB_TOKEN: 'tk', GROUP_MIN: '3', CFSUB_KV: kv };
  const cookie = await setupAdmin(env, ctx);

  const save = await worker.fetch(req('/admin/api', {
    method: 'POST', headers: { Cookie: cookie },
    body: JSON.stringify({ include: '香港\n日本', exclude: '日本', rules: 'GEOIP,CN,DIRECT\nMATCH,DIRECT' }),
  }), env, ctx);
  ok(save.status === 200, '保存成功');

  const stored = JSON.parse(kv.store.get('config'));
  ok(Array.isArray(stored.include), 'include 落盘为数组 → ' + JSON.stringify(stored.include));
  ok(Array.isArray(stored.exclude), 'exclude 落盘为数组 → ' + JSON.stringify(stored.exclude));
  ok(Array.isArray(stored.rules) && stored.rules.length === 2,
    'rules 未被逗号切碎 → ' + JSON.stringify(stored.rules));
  ok(stored.rules[0] === 'GEOIP,CN,DIRECT', '规则内容完整保留');

  const clash = await (await worker.fetch(req('/?token=tk&format=clash'), env, ctx)).text();
  ok(clash.includes('香港-01'), 'include 含香港 → 香港组保留');
  ok(!clash.includes('日本-'), 'exclude=日本 → 日本组被剔除');
  ok(!clash.includes('美国-'), 'include 未含美国 → 美国组被剔除');
  ok(clash.includes('GEOIP,CN,DIRECT') && clash.includes('MATCH,DIRECT'), '自定义分流规则生效');
  ok(!/^\s+- GEOIP$/m.test(clash), '未出现被逗号切碎的 "- GEOIP" 垃圾规则');
  ok(!clash.includes('MATCH,🚀 节点选择'), '默认规则已被替换');
}

/* ================= 2. 环境变量 RULES 不被逗号切分 ================= */
section('环境变量 RULES 不被逗号切分');
{
  const env = {
    SUB_URLS: '', MANUAL_NODES: 'ss://YWVzLTI1Ni1nY206cHcx@1.1.1.1:443#香港A',
    SUB_TOKEN: 'tk', RULES: 'GEOIP,CN,DIRECT\nMATCH,DIRECT', CFSUB_KV: makeKv(),
  };
  const ctx = makeCtx();
  const clash = await (await worker.fetch(req('/?token=tk&format=clash'), env, ctx)).text();
  ok(clash.includes('GEOIP,CN,DIRECT'), 'RULES 完整保留');
  ok(!/^\s+- GEOIP$/m.test(clash), 'RULES 未被切碎');
}

/* ================= 3. 残缺节点被拦截 ================= */
section('残缺节点拦截（防非法 Clash 配置拖垮整个订阅）');
{
  const kv = makeKv();
  const ctx = makeCtx();
  const nodes = [
    'ss://YWVzLTI1Ni1nY206cHcx@1.1.1.1:443#香港A',
    'ss://YWVzLTI1Ni1nY206cHcy@1.1.1.2:443#香港B',
    'ss://YWVzLTI1Ni1nY206cHcz@1.1.1.3:443#香港C',
    'ss://YWVzLTI1Ni1nY206@1.2.3.9:8388#坏节点-ss缺password',
    'vless://@1.2.3.10:443#坏节点-vless缺uuid',
  ];
  const env = { SUB_URLS: '', MANUAL_NODES: nodes.join('\n'), SUB_TOKEN: 'tk', GROUP_MIN: '3', CFSUB_KV: kv };
  const ctx2 = ctx;

  const clash = await (await worker.fetch(req('/?token=tk&format=clash'), env, ctx2)).text();
  const section_ = clash.slice(clash.indexOf('proxies:'), clash.indexOf('proxy-groups:'));
  const proxyCount = (section_.match(/^ {2}- name:/gm) || []).length;
  ok(proxyCount === 3, 'proxies 只剩 3 个合法节点（实际 ' + proxyCount + '）');
  ok(clash.includes('香港-01'), '合法节点保留');

  const r = await worker.fetch(req('/?token=tk&format=raw'), env, ctx2);
  const raw = await r.text();
  ok(!raw.includes('1.2.3.9') && !raw.includes('1.2.3.10'), 'raw 输出已剔除脏节点');
  ok(raw.trim().split('\n').filter(Boolean).length === 3, 'raw 输出恰好 3 行');

  const w = r.headers.get('x-fetch-warnings') || '';
  ok(w.length > 0, '响应头回显丢弃提示');
  ok(/^[\x20-\x7e]*$/.test(w), '响应头是纯 ASCII（非 ASCII 已 percent-encode，不会乱码）');
  ok(decodeURIComponent(w).includes('2'), '解码后可读到丢弃数量 2');
}

/* ================= 4. 分享令牌 uses 的 KV 写节流 ================= */
section('分享令牌 uses 的 KV 写节流');
{
  const kv = makeKv();
  const ctx = makeCtx();
  const env = {
    SUB_URLS: '',
    MANUAL_NODES: ['香港A', '香港B', '香港C'].map((n, i) => 'ss://YWVzLTI1Ni1nY206cHcx@1.1.1.' + (i + 1) + ':443#' + n).join('\n'),
    SUB_TOKEN: 'tk', GROUP_MIN: '3', CFSUB_KV: kv,
  };
  const cookie = await setupAdmin(env, ctx);

  const mk = async (share) => {
    const r = await worker.fetch(req('/admin/api', {
      method: 'POST', headers: { Cookie: cookie },
      body: JSON.stringify({ _action: 'share-create', share }),
    }), env, ctx);
    return (await r.json()).share.token;
  };

  const token = await mk({ label: '常规分享' });
  ok(!!token, '创建分享令牌成功');

  const before = kv.stats.writes;
  for (let i = 0; i < 10; i++) {
    const r = await worker.fetch(req('/?token=' + encodeURIComponent(token)), env, ctx);
    if (i === 0) ok(r.status === 200, '分享令牌首次拉取 200');
    await ctx.drain();
  }
  const writes = kv.stats.writes - before;
  ok(writes <= 2, '10 次拉取合并写入 KV ' + writes + ' 次（5 分钟窗口节流生效）');

  // maxUses 不能因为节流而失效
  const limited = await mk({ label: '限 3 次', maxUses: 3 });
  const codes = [];
  for (let i = 0; i < 5; i++) {
    const r = await worker.fetch(req('/?token=' + encodeURIComponent(limited)), env, ctx);
    codes.push(r.status);
    await ctx.drain();
  }
  ok(codes.slice(0, 3).every(c => c === 200), 'maxUses=3 前 3 次放行 → ' + JSON.stringify(codes));
  ok(codes.slice(3).every(c => c === 401), '超出 maxUses 后拒绝（节流不影响判定）');
}

/* ================= 5. 订阅响应头 ================= */
section('订阅响应头');
{
  const env = {
    SUB_URLS: '', MANUAL_NODES: 'ss://YWVzLTI1Ni1nY206cHcx@1.1.1.1:443#香港A',
    SUB_TOKEN: 'tk', CFSUB_KV: makeKv(),
  };
  const ctx = makeCtx();
  const r = await worker.fetch(req('/?token=tk'), env, ctx);
  ok((r.headers.get('Vary') || '').includes('User-Agent'), '声明 Vary: User-Agent → ' + JSON.stringify(r.headers.get('Vary')));
  ok(r.headers.get('X-Content-Type-Options') === 'nosniff', '含 X-Content-Type-Options: nosniff');
  const html = await worker.fetch(req('/?token=wrong', { headers: HTML }), env, ctx);
  ok(html.status === 401, '浏览器 UA 拿到 401 提示页');
  const plain = await worker.fetch(req('/?token=wrong', { headers: { 'User-Agent': 'clash-verge/v1.3.8', Accept: 'text/html' } }), env, ctx);
  ok(plain.headers.get('Content-Type').includes('text/plain'), '订阅客户端 UA 拿到纯文本（与 HTML 响应区分）');
}

/* ================= 6. 输出生成器边界 ================= */
section('Clash / YAML 输出边界');
{
  // 6.1 策略组不得遮蔽内置 DIRECT
  const env = {
    SUB_URLS: '', MANUAL_NODES: 'ss://YWVzLTI1Ni1nY206cHcx@1.1.1.1:443#香港A',
    SUB_TOKEN: 'tk', CFSUB_KV: makeKv(),
  };
  const ctx = makeCtx();
  const yaml = await (await worker.fetch(req('/?token=tk&format=clash'), env, ctx)).text();
  const gBlock = yaml.slice(yaml.indexOf('proxy-groups:'), yaml.indexOf('\nrules:'));
  ok(!/^\s*-\s*name:\s*"?DIRECT"?\s*$/m.test(gBlock),
    '未声明名为 DIRECT 的策略组（会遮蔽内置出站, 且 select 组只含自身 = 自引用）');
  ok(gBlock.includes('节点选择'), '仍生成「节点选择」组');
  ok(gBlock.includes('自动选择'), '仍生成「自动选择」组');
  ok(/^\s*-\s*name:.*节点选择/m.test(gBlock), '策略组 name 字段正常渲染');
}

{
  // 6.2 YAML 保留指示符开头的节点名必须加引号, 否则客户端把 `*HK` 当别名、`#` 当注释
  const names = ['*HK锚点', '&JP别名', '!tag节点', '%CN节点', '@SG节点', '?TW节点', '#KR节点', 'a: b'];
  const nodes = names.map((n, i) =>
    'ss://YWVzLTI1Ni1nY206cHcx@2.2.2.' + (i + 1) + ':443#' + encodeURIComponent(n));
  const env = {
    SUB_URLS: '', MANUAL_NODES: nodes.join('\n'), SUB_TOKEN: 'tk',
    RENAME: 'off', EMOJI: 'off', GROUP_MIN: '1', CFSUB_KV: makeKv(),
  };
  const ctx = makeCtx();
  const yaml = await (await worker.fetch(req('/?token=tk&format=clash'), env, ctx)).text();
  for (const n of names) {
    const esc = n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    ok(new RegExp('name: "' + esc + '"').test(yaml), 'YAML 指示符名称被引号包裹 → ' + n);
  }
}

{
  // 6.3 名称里的裸 % 不能导致节点被整条丢弃（bare decodeURIComponent 会抛 URIError）
  const env = {
    SUB_URLS: '',
    MANUAL_NODES: [
      'anytls://pw@3.3.3.1:443#%50%OFF专线',   // %OF 不是合法转义 → bare decode 抛错
      'socks5://u:p@3.3.3.2:1080#80%流量',     // 同上
    ].join('\n'),
    SUB_TOKEN: 'tk', RENAME: 'off', EMOJI: 'off', CFSUB_KV: makeKv(),
  };
  const ctx = makeCtx();
  const raw = await (await worker.fetch(req('/?token=tk&format=raw'), env, ctx)).text();
  const lines = raw.trim().split('\n').filter(Boolean);
  ok(lines.length === 2, '含裸 % 的节点名不再导致节点被丢弃 → 实得 ' + lines.length + ' 条');
  ok(lines.some(l => l.startsWith('anytls://')), 'anytls 节点保留');
  ok(lines.some(l => l.startsWith('socks5://')), 'socks5 节点保留');
}

{
  // 6.4 分享缓存键必须包含配置指纹：修改配置后同一分享令牌立刻拿到最新节点
  const kv = makeKv();
  const env = {
    SUB_URLS: '', SUB_TOKEN: 'tk', RENAME: 'off', EMOJI: 'off',
    CFSUB_KV: kv, DEV_NO_AUTH: '1',
  };
  const ctx = makeCtx();
  const localReq = (path, init) => new Request('http://localhost' + path, init);
  const saveCfg = (manualNodes) => worker.fetch(localReq('/admin/api', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ manualNodes }),
  }), env, ctx);

  await saveCfg(['ss://YWVzLTI1Ni1nY206cHcx@4.4.4.1:443#香港01']);
  const cr = await worker.fetch(localReq('/admin/api', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ _action: 'share-create', share: { label: 'cache-test' } }),
  }), env, ctx);
  const token = (await cr.json()).share.token;

  const r1 = await (await worker.fetch(req('/?token=' + encodeURIComponent(token) + '&format=raw'), env, ctx)).text();
  ok(r1.includes('4.4.4.1'), '分享缓存测试：首次拉取命中旧配置节点');

  // 更新配置后再次拉取同一分享链接
  await saveCfg(['ss://YWVzLTI1Ni1nY206cHcx@5.5.5.5:443#日本01']);
  const r2 = await (await worker.fetch(req('/?token=' + encodeURIComponent(token) + '&format=raw'), env, ctx)).text();
  ok(r2.includes('5.5.5.5') && !r2.includes('4.4.4.1'), '分享缓存键随配置指纹变化立即刷新');
}

{
  // 6.5 上游抓取失败时 x-fetch-warnings 脱敏，不能把含 token 的上游 URL 回传给订阅者
  // 6.6 超过 6 个上游时并发池全部抓取成功且不丢源
  const origFetch = globalThis.fetch;
  let active = 0, maxActive = 0;
  globalThis.fetch = async (u) => {
    const s = String(u);
    active++;
    if (active > maxActive) maxActive = active;
    try {
      await new Promise(r => setTimeout(r, 5));
      if (s.includes('bad-upstream')) {
        return new Response('err', { status: 502 });
      }
      const m = s.match(/src=(\d+)/);
      const idx = m ? m[1] : '1';
      return new Response('ss://YWVzLTI1Ni1nY206cHcx@6.6.6.' + idx + ':443#JP' + idx, { status: 200 });
    } finally {
      active--;
    }
  };
  try {
    const sources = Array.from({ length: 8 }, (_, i) => 'https://sub.example.com/feed?src=' + (i + 1));
    sources.push('https://bad-upstream.example.com/sub?token=super_secret_token');
    const env = {
      SUB_URLS: sources.join('\n'), MANUAL_NODES: '', SUB_TOKEN: 'tk',
      RENAME: 'off', EMOJI: 'off', GROUP_MIN: '1', CFSUB_KV: makeKv(),
    };
    const ctx = makeCtx();
    const res = await worker.fetch(req('/?token=tk&format=raw'), env, ctx);
    const body = await res.text();
    const warn = decodeURIComponent(res.headers.get('x-fetch-warnings') || '');
    ok(maxActive <= 6, '上游抓取并发受控 (maxActive=' + maxActive + ' <= 6)');
    ok(body.trim().split('\n').length === 8, '8 个健康上游全部抓取成功且无遗漏');
    ok(warn.includes('1') && !warn.includes('super_secret_token') && !warn.includes('bad-upstream.example.com'),
      'x-fetch-warnings 仅提示失败数，不泄露上游 URL 与 token');
  } finally {
    globalThis.fetch = origFetch;
  }
}

/* ================= 7. Clash 上游还原、缓存 0、参数范围与 403 双语 ================= */
section('Clash 上游还原、CACHE_TTL=0 与边界加固');
{
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response([
    'proxies:',
    '  - name: "日本节点A"',
    '    type: vless',
    '    server: 1.1.1.1',
    '    port: 443',
    '    uuid: 11111111-2222-3333-4444-555555555555',
    '    tls: true',
    '    reality-opts:',
    '      public-key: PKTEST',
    '      short-id: abcd',
    '  - name: "香港节点B"',
    '    type: trojan',
    '    server: 1.1.1.2',
    '    port: 443',
    '    password: passw',
  ].join('\n'), { status: 200 });
  try {
    const env = {
      SUB_URLS: 'https://clash.example.com/sub.yaml', MANUAL_NODES: '', SUB_TOKEN: 'tk',
      GROUP_MIN: '1', KEEP_NAME: 'on', CACHE_TTL: '0', CFSUB_KV: makeKv(),
    };
    const ctx = makeCtx();
    const rawRes = await worker.fetch(req('/?token=tk&format=raw'), env, ctx);
    const rawTxt = await rawRes.text();
    ok(rawTxt.includes('vless://') && rawTxt.includes('security=reality') && rawTxt.includes('trojan://'),
      'Clash YAML 上游在 raw 输出中还原出全部协议与 Reality 参数');
    ok(rawTxt.includes(encodeURIComponent('日本节点A')) && rawTxt.includes(encodeURIComponent('香港节点B')),
      'KEEP_NAME=on 环境变量生效，重命名追加原节点名');
    ok((rawRes.headers.get('cache-control') || '') === 'no-store',
      'CACHE_TTL=0 下发 Cache-Control: no-store');
    ok(ctx.cacheStore.size === 0, 'CACHE_TTL=0 时不写入边缘缓存');

    const b64Res = await worker.fetch(req('/?token=tk&format=base64'), env, ctx);
    const b64Dec = Buffer.from((await b64Res.text()).trim(), 'base64').toString('utf8');
    ok(b64Dec.includes('vless://') && b64Dec.includes('trojan://'),
      'Clash YAML 上游在 base64 输出中完整还原');
  } finally {
    globalThis.fetch = origFetch;
  }
}

{
  // KV 保存 cacheTtl=0 与 regionTable=[] 清空环境变量 REGION_TABLE
  const kv = makeKv();
  const env = {
    SUB_URLS: '', MANUAL_NODES: 'ss://YWVzLTI1Ni1nY206cHcx@7.7.7.7:443#香港01',
    SUB_TOKEN: 'tk', CACHE_TTL: '600', GROUP_MIN: '1',
    REGION_TABLE: JSON.stringify([{ name: '自定义港', keys: ['香港'] }]),
    CFSUB_KV: kv, DEV_NO_AUTH: '1',
  };
  const ctx = makeCtx();
  const save = (body) => worker.fetch(new Request('http://localhost/admin/api', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }), env, ctx);

  await save({ cacheTtl: 0, regionTable: [] });
  const r1 = await worker.fetch(req('/?token=tk&format=clash'), env, ctx);
  const y1 = await r1.text();
  ok((r1.headers.get('cache-control') || '') === 'no-store', 'KV 保存 cacheTtl=0 覆盖环境变量 600');
  ok(!y1.includes('自定义港') && y1.includes('香港'), 'KV 保存 regionTable=[] 恢复内置地区表');

  // 非法参数范围校验
  ok((await save({ mixedPort: 70000 })).status === 400, '非法 mixedPort=70000 返回 400');
  ok((await save({ cacheTtl: -1 })).status === 400, '负数 cacheTtl=-1 返回 400');
  ok((await save({ groupMin: 0 })).status === 400, '非法 groupMin=0 返回 400');
  ok((await save({ mode: 'bogus' })).status === 400, '非法 mode 返回 400');
}

{
  // 超长 token 拒止、HTTPS logout Secure 属性、403 英文提示页无中文
  const kv = makeKv();
  const env = { SUB_URLS: '', MANUAL_NODES: '', SUB_TOKEN: '', CFSUB_KV: kv, DEV_NO_AUTH: '1' };
  const ctx = makeCtx();
  const longTokRes = await worker.fetch(req('/?token=' + 'a'.repeat(600) + '&format=raw'), env, ctx);
  ok(longTokRes.status === 401, '超长 token (>512 字节) 即使未设 SUB_TOKEN 也拒绝返回 401');

  const logoutRes = await worker.fetch(new Request(BASE + '/admin/api', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ _action: 'admin-logout' }),
  }), env, ctx);
  const setCookie = logoutRes.headers.get('set-cookie') || '';
  ok(setCookie.includes('Max-Age=0') && setCookie.includes('Secure'),
    'HTTPS 退出登录清除 Cookie 保留 Secure 属性');

  const cr = await worker.fetch(new Request('http://localhost/admin/api', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ _action: 'share-create', share: { label: 'only-clash', formats: ['clash'] } }),
  }), env, ctx);
  const shareTok = (await cr.json()).share.token;
  const res403 = await worker.fetch(new Request(BASE + '/?token=' + encodeURIComponent(shareTok) + '&format=raw', {
    headers: { Accept: 'text/html', 'Accept-Language': 'en-US,en;q=0.9' },
  }), env, ctx);
  const html403 = await res403.text();
  const titleMatch = (html403.match(/id="n-title">([^<]*)</) || [])[1] || '';
  const descMatch = (html403.match(/id="n-desc">([^<]*)</) || [])[1] || '';
  const hintMatch = (html403.match(/id="n-hint">([^<]*)</) || [])[1] || '';
  ok(res403.status === 403, '分享格式受限时返回 403');
  ok(!/[\u4e00-\u9fa5]/.test(titleMatch + descMatch + hintMatch),
    '英文访问 403 提示页标题、描述与提示均无中文残留');

  // Restricted share portal disables unauthorized formats and client deep-links
  const pRes = await worker.fetch(new Request(BASE + '/?token=' + encodeURIComponent(shareTok), {
    headers: { Accept: 'text/html', 'Accept-Language': 'en-US,en;q=0.9' },
  }), env, ctx);
  const pHtml = await pRes.text();
  ok(pRes.status === 200, '受限分享令牌访问门户页返回 200');
  ok(/<a class="cli-btn" data-client="clash"/.test(pHtml)
    && /<span class="cli-btn off" data-client="singbox" aria-disabled="true"/.test(pHtml)
    && /<span class="cli-btn off" data-client="base64" aria-disabled="true"/.test(pHtml),
    '受限门户仅开放授权的 Clash 一键导入，禁用未授权客户端');
  ok(/data-fmt="clash"/.test(pHtml) && !/data-fmt="raw"/.test(pHtml) && !/data-fmt="singbox"/.test(pHtml),
    '受限门户仅渲染允许格式的复制按钮');

  // _test build diagnostics: elapsedMs + droppedCount + droppedSample
  const testRes = await worker.fetch(new Request('http://localhost/admin/api', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      _test: true,
      sources: [],
      manualNodes: [
        'vless://11111111-2222-3333-4444-555555555555@1.1.1.1:443#HK01',
        'vless://@2.2.2.2:443#BrokenNoUuid',
      ],
    }),
  }), env, ctx);
  const testJson = await testRes.json();
  ok(testJson.ok === true && typeof testJson.elapsedMs === 'number' && testJson.elapsedMs >= 0,
    'runTestBuild 返回非负耗时 elapsedMs');
  ok(testJson.total === 1 && testJson.droppedCount === 1
    && Array.isArray(testJson.droppedSample) && testJson.droppedSample[0].missing === 'uuid',
    'runTestBuild 返回丢弃残缺节点数 droppedCount 与缺失字段样本');
}

console.log('\n' + '='.repeat(46));
console.log('通过: ' + passed + ', 失败: ' + failed);
process.exit(failed ? 1 : 0);
