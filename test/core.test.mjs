import {
  parseNodeLink, detectRegion, detectMultiplier, groupNodes,
  buildClashYaml, buildBase64, buildRaw, buildSingBox, singboxOutbound, yamlQuote, b64Encode, b64Decode,
  parseSubscriptionText, uaDetectFormat, isIpAddr, fmtMult, isSafeUrl,
  safeEqual, aggregateUserInfo, parseClashProxyToNode, extractClashProxies,
  resolveSubToken, normalizeShareInput, makeShareToken,
  newShareId, newShareSecret, REGION_EMOJI,
  passwordPolicyError, hashPassword, verifyPassword,
  makeSessionCookie, verifySessionCookie, sessionTtlMs,
  pickVisitorLang, PORTAL_I18N,
  normalizeSocialLinks,
  nodeToRawUri, nonNegIntOr, parseBool, mergeConfig,
  encodeQrMatrix, qrSvgFromText,
} from '../_worker.js';

let passed = 0, failed = 0;
function assert(cond, msg) {
  if (cond) { passed++; console.log('  ok - ' + msg); }
  else { failed++; console.error('  FAIL - ' + msg); }
}
function section(name) { console.log('\n== ' + name + ' =='); }

/* ---------- 协议解析 ---------- */
section('协议解析');

const vless = parseNodeLink('vless://11111111-2222-3333-4444-555555555555@1.2.3.4:443?type=ws&security=tls&sni=cdn.example.com&fp=chrome#东京0.1倍');
assert(vless && vless.type === 'vless', 'vless 解析');
assert(vless.server === '1.2.3.4' && vless.port === 443, 'vless server/port');
assert(vless.uuid === '11111111-2222-3333-4444-555555555555', 'vless uuid');
assert(vless.name === '东京0.1倍', 'vless name 含倍率');
assert(vless.network === 'ws' && vless.security === 'tls', 'vless network/security');

const vmess = parseNodeLink('vmess://' + b64Encode(JSON.stringify({ v: '2', ps: '香港01', add: 'hk.example.com', port: '443', id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee', aid: '0', net: 'ws', type: 'none', host: 'hk.example.com', path: '/', tls: 'tls' })));
assert(vmess && vmess.type === 'vmess', 'vmess 解析');
assert(vmess.name === '香港01' && vmess.server === 'hk.example.com', 'vmess name/server(JSON ps/add)');
assert(vmess.tls === true && vmess.network === 'ws', 'vmess tls/network');

const ss = parseNodeLink('ss://YWVzLTI1Ni1nY206cGFzc3dvcmQ@hk.example.com:8388#新加坡0.6倍率');
assert(ss && ss.type === 'ss', 'ss SIP002 解析');
assert(ss.method === 'aes-256-gcm' && ss.password === 'password', 'ss method/password');
assert(ss.name === '新加坡0.6倍率', 'ss name');

const ssLegacy = parseNodeLink('ss://' + b64Encode('aes-256-gcm:password@1.2.3.4:8388') + '#美国');
assert(ssLegacy && ssLegacy.type === 'ss' && ssLegacy.server === '1.2.3.4', 'ss legacy 解析');

const ssr = parseNodeLink('ssr://' + b64Encode('1.2.3.4:8080:auth_aes128_md5:chacha20-ietf:obfs_tls5:' + b64Encode('password') + '/?remarks=' + b64Encode('韩国01')));
assert(ssr && ssr.type === 'ssr', 'ssr 解析');
assert(ssr.server === '1.2.3.4' && ssr.port === 8080, 'ssr server/port');
assert(ssr.name === '韩国01', 'ssr remarks 解码');

const trojan = parseNodeLink('trojan://password123@us.example.com:443?security=tls&sni=us.example.com&type=ws&path=%2F#洛杉矶01');
assert(trojan && trojan.type === 'trojan', 'trojan 解析');
assert(trojan.password === 'password123' && trojan.name === '洛杉矶01', 'trojan password/name');

const hy2 = parseNodeLink('hysteria2://pass@jp.example.com:8443?insecure=1&obfs=salamander&obfs-password=x#东京02');
assert(hy2 && hy2.type === 'hysteria2', 'hysteria2 解析');
assert(hy2.insecure === true && hy2.obfs === 'salamander', 'hysteria2 params');

const hy2short = parseNodeLink('hy2://pass@sg.example.com:443#新加坡');
assert(hy2short && hy2short.type === 'hysteria2', 'hy2 简写解析');

const hyst = parseNodeLink('hysteria://1.2.3.4:443?auth=abc&up=50&down=100&insecure=1#日本01');
assert(hyst && hyst.type === 'hysteria', 'hysteria 解析');
assert(hyst.auth === 'abc' && hyst.up === '50', 'hysteria auth/up');

const tuic = parseNodeLink('tuic://uuid:pass@de.example.com:443?sni=de.example.com&congestion_control=bbr#德国');
assert(tuic && tuic.type === 'tuic', 'tuic 解析');
assert(tuic.uuid === 'uuid' && tuic.password === 'pass', 'tuic creds');

const anytls = parseNodeLink('anytls://pass@nl.example.com:443?sni=nl.example.com&insecure=1#荷兰');
assert(anytls && anytls.type === 'anytls', 'anytls 解析');

const socks = parseNodeLink('socks5://user:pass@1.2.3.4:1080#代理');
assert(socks && socks.type === 'socks5', 'socks5 解析');

assert(parseNodeLink('# 注释行') === null, '注释行忽略');
assert(parseNodeLink('random garbage') === null, '无效行忽略');

/* ---------- 地区识别 ---------- */
section('地区识别');
assert(detectRegion({ name: '东京0.1倍', server: '1.2.3.4' }) === '日本', '东京 -> 日本');
assert(detectRegion({ name: 'JP-01 0.6x', server: '1.2.3.4' }) === '日本', 'JP 代码 -> 日本');
assert(detectRegion({ name: '香港01', server: 'hk.example.com' }) === '香港', '香港 -> 香港');
assert(detectRegion({ name: 'HKG 专用', server: '1.2.3.4' }) === '香港', 'HKG -> 香港');
assert(detectRegion({ name: '洛杉矶 01', server: '1.2.3.4' }) === '美国', '洛杉矶 -> 美国');
assert(detectRegion({ name: 'SG 高速', server: 'sg.example.com' }) === '新加坡', 'SG -> 新加坡');
assert(detectRegion({ name: '法兰克福', server: 'de.example.com' }) === '德国', '法兰克福 -> 德国');
assert(detectRegion({ name: 'US-01', server: 'us.example.com' }) === '美国', 'US 代码 -> 美国');
assert(detectRegion({ name: '未知名称', server: 'unknown.example.com' }) === null, '未知地区返回 null');

/* ---------- 倍率识别 ---------- */
section('倍率识别');
assert(detectMultiplier({ name: '东京0.1倍' }) === 0.1, '0.1倍');
assert(detectMultiplier({ name: '东京0.6倍率' }) === 0.6, '0.6倍率');
assert(detectMultiplier({ name: 'SG 2x' }) === 2, '2x');
assert(detectMultiplier({ name: '美国01' }) === 1, '无倍率默认 1');
assert(detectMultiplier({ name: '香港 1倍' }) === 1, '1倍');

/* ---------- 分组引擎 ---------- */
section('分组引擎');

function mk(name, server, port) {
  return { type: 'vless', uuid: '11111111-2222-3333-4444-555555555555', name, server, port: port || 443, region: detectRegion({ name, server }), multiplier: detectMultiplier({ name }), raw: 'vless://11111111-2222-3333-4444-555555555555@' + server + ':' + (port || 443) + '#名' };
}

let nodes = [];
// 东京 0.1 三个 + 东京 0.6 两个 + 新加坡一个 + 英国三个
for (let i = 0; i < 3; i++) nodes.push(mk('东京0.1倍-' + i, '1.2.3.' + i));
for (let i = 0; i < 2; i++) nodes.push(mk('东京0.6倍-' + i, '1.2.4.' + i));
nodes.push(mk('新加坡-01', '1.2.5.1'));
for (let i = 0; i < 3; i++) nodes.push(mk('英国1倍-' + i, '1.2.6.' + i));

let grouped = groupNodes(nodes, { groupMin: 3, groupSubMin: 2 });
let labels = grouped.groups.map(g => g.label);
console.log('  分组结果: ' + JSON.stringify(labels));
assert(labels.includes('日本0.1倍'), '东京0.1倍 独立成组(3>=2)');
assert(labels.includes('日本0.6倍'), '东京0.6倍 独立成组(2>=2)');
assert(labels.includes('英国'), '英国3个节点成组');
assert(labels.includes('其他'), '新加坡仅1个并入其他');

const jp01 = grouped.groups.find(g => g.label === '日本0.1倍');
assert(jp01 && jp01.nodes.length === 3, '日本0.1倍含3节点');
assert(jp01.nodes[0].outName.startsWith('日本0.1倍-'), '自动重命名带组前缀');

// rename 关闭
const noRename = groupNodes(nodes, { rename: false, groupMin: 3, groupSubMin: 2 });
assert(noRename.groups.flatMap(g => g.nodes).every(n => n.outName === n.name), 'rename=false 保留原名');

// 防自我合并回归: 基础组(倍率1)数量少时不得自我复制
section('分组引擎-防自我合并');
function mkR(region, mult, i) {
  return { type: 'vless', name: region + 'x' + mult + '-' + i, server: '9.9.9.' + i, port: 443, region, multiplier: mult, raw: 'x' };
}
let dupNodes = [mkR('日本', 1, 'a')];
for (let i = 0; i < 3; i++) dupNodes.push(mkR('日本', 3, i));
let dg = groupNodes(dupNodes, { groupMin: 3, groupSubMin: 2 });
let dgTotal = dg.groups.reduce((s, g) => s + g.nodes.length, 0);
assert(dgTotal === 4, '基础组不再自我合并(总计4节点)');
const dgBase = dg.groups.find(g => g.label === '日本');
assert(dgBase && dgBase.nodes.length === 1, '1倍基础组保持 1 节点');
assert(dg.groups.some(g => g.label === '日本3倍' && g.nodes.length === 3), '3倍子组独立成组');

assert(detectMultiplier({ name: 'SG 1.5x' }) === 1.5, '1.5x 倍率');

/* ---------- 输出渲染 ---------- */
section('输出渲染');

const clash = buildClashYaml(grouped, { name: '测试', groupMin: 3 });
assert(clash.includes('proxies:') && clash.includes('proxy-groups:'), 'clash 含 proxies/proxy-groups');
assert(clash.includes('🚀 节点选择'), 'clash 含节点选择组');
assert(clash.includes('type: vless'), 'clash 含 vless 代理');
assert(clash.includes('- name:'), 'YAML 数组项内联 - name: 格式');
const b64 = buildBase64(grouped);
const decoded = b64Decode(b64);
assert(decoded.includes(encodeURIComponent('日本0.1倍-')), 'base64 输出含重命名节点');
assert(decoded.includes('vless://') || decoded.includes('ss://') || decoded.includes('trojan://'), 'base64 输出含协议链接');
const raw = buildRaw(grouped);
assert(raw.includes('#') && raw.includes('://'), 'raw 输出含链接');

// sing-box 应能成功构建(不抛错)
try {
  buildSingBox(grouped, { name: '测试' });
  passed++;
  console.log('  ok - sing-box 构建成功');
} catch (e) {
  failed++;
  console.error('  FAIL - sing-box 构建失败: ' + e.message);
}

/* ---------- 订阅文本解析 ---------- */
section('订阅文本解析');
const subText = [
  'vless://11111111-2222-3333-4444-555555555555@1.2.3.4:443?type=ws&security=tls#香港01',
  'ss://YWVzLTI1Ni1nY206cGFzc3dvcmQ@1.2.3.5:8388#台湾0.1倍',
].join('\n');
const encoded = b64Encode(subText);
const parsed = parseSubscriptionText(encoded);
assert(parsed.length === 2, 'base64 订阅文本解析出 2 个节点');
const parsed2 = parseSubscriptionText(subText);
assert(parsed2.length === 2, '明文订阅文本解析出 2 个节点');

/* ---------- 其他工具 ---------- */
section('工具函数');
assert(isIpAddr('1.2.3.4') === true && isIpAddr('example.com') === false, 'isIpAddr');
assert(fmtMult(0.1) === '0.1倍' && fmtMult(1) === '', 'fmtMult');
assert(uaDetectFormat('ClashforWindows') === 'clash', 'UA clash');
assert(uaDetectFormat('sing-box/1.8') === 'singbox', 'UA sing-box');
assert(uaDetectFormat('v2rayN/6.0') === 'base64', 'UA v2rayN');

section('URL 安全(防 SSRF)');
assert(isSafeUrl('https://example.com/sub') === true, '公网域名允许');
assert(isSafeUrl('http://127.0.0.1/x') === false, '127.0.0.1 拒绝');
assert(isSafeUrl('http://169.254.169.254/meta') === false, '云元数据地址拒绝');
assert(isSafeUrl('http://192.168.1.1/x') === false, '私网段拒绝');
assert(isSafeUrl('http://10.0.0.1/x') === false, '10 网段拒绝');
assert(isSafeUrl('http://localhost/x') === false, 'localhost 拒绝');
assert(isSafeUrl('http://foo.internal/x') === false, 'internal 后缀拒绝');
assert(isSafeUrl('http://bar.local/x') === false, 'local 后缀拒绝');
assert(isSafeUrl('file:///etc/passwd') === false, '非 http 协议拒绝');
assert(isSafeUrl('ftp://example.com/x') === false, 'ftp 协议拒绝');
assert(isSafeUrl('http://[::1]/x') === false, 'IPv6 回环拒绝');
assert(isSafeUrl('http://[::ffff:127.0.0.1]/x') === false, 'IPv4-mapped 回环拒绝');
assert(isSafeUrl('http://[::ffff:169.254.169.254]/meta') === false, 'IPv4-mapped 云元数据拒绝');
assert(isSafeUrl('http://[::ffff:10.0.0.1]/x') === false, 'IPv4-mapped 私网段拒绝');
assert(isSafeUrl('http://intranet/x') === false, '无点主机名拒绝');

/* ---------- 汇总 ---------- */
section('URL 安全(防 SSRF) - 扩展 IPv6');
assert(isSafeUrl('http://[2002:db8::1]/x') === false, '6to4 前缀拒绝');
assert(isSafeUrl('http://[64:ff9b::1.2.3.4]/x') === false, 'NAT64 拒绝');
assert(isSafeUrl('http://[100::1]/x') === false, 'discard 前缀拒绝');
assert(isSafeUrl('http://[2001:4860:4860::8888]/x') === true, '公网 IPv6 允许');
assert(isSafeUrl('http://[fc00::1]/x') === false, 'ULA fc:: 拒绝');
assert(isSafeUrl('http://[fd12:3456::1]/x') === false, 'ULA fd:: 拒绝');
assert(isSafeUrl('http://[ff01::1]/x') === false, '组播拒绝');

section('safeEqual 常量时间');
assert(safeEqual('', '') === true, '空串相等');
assert(safeEqual('abc', 'abc') === true, '等长相同通过');
assert(safeEqual('abc', 'abcd') === false, '不同长度拒绝');
assert(safeEqual('abc', 'abd') === false, '内容不同拒绝');
assert(safeEqual(null, '') === true, 'null 处理不抛错(null→空串, 空串相等)');
assert(safeEqual('full-token', 'full-token') === true, '同主令牌通过');
assert(safeEqual('full-token', 'wrong-token') === false, '错误令牌拒绝');

section('aggregateUserInfo 流量聚合');
const ui = aggregateUserInfo([
  { get: (k) => k === 'subscription-userinfo' ? 'upload=100; download=200; total=10240; expire=1900000000' : null },
  { get: (k) => k === 'subscription-userinfo' ? 'upload=50; download=250; total=5120' : null },
]);
assert(ui && ui.includes('upload=150'), 'upload 求和正确');
assert(ui.includes('download=450'), 'download 求和正确');
assert(ui.includes('total=15360'), 'total 求和正确');
assert(ui.includes('expire=1900000000'), 'expire 取最早一个');
assert(aggregateUserInfo([{}, { 'get': () => null }]) === null, '无匹配返回 null');

section('Clash YAML reality 解析');
const clashYaml = ['proxies:',
  '  - name: "现实01"', '    type: vless', '    server: example.com', '    port: 443',
  '    uuid: 11111111-2222-3333-4444-555555555555', '    network: tcp', '    tls: true',
  '    servername: example.com', '    client-fingerprint: chrome', '    flow: xtls-rprx-vision',
  '    reality-opts:',
  '      public-key: ABCDEFGH', '      short-id: 1234abcd',
  '  - name: 美国01', '    type: hysteria2', '    server: us.example.com', '    port: 8443',
  '    password: pwd', '    sni: us.example.com', '    skip-cert-verify: true',
  '    obfs: salamander', '    obfs-password: key', '    alpn:', '      - h3', '      - http/1.1',
].join('\n');
const proxies = extractClashProxies(clashYaml);
assert(proxies.length === 2, '提取 2 条 proxy');
const vlessNode = parseClashProxyToNode(proxies[0]);
assert(vlessNode && vlessNode.type === 'vless', 'vless 解析');
assert(vlessNode.pbk === 'ABCDEFGH' && vlessNode.sid === '1234abcd', 'reality public-key/short-id 保留');
assert(vlessNode.fp === 'chrome' && vlessNode.flow === 'xtls-rprx-vision', 'fp/flow 保留');
const hy2Node = parseClashProxyToNode(proxies[1]);
assert(hy2Node && hy2Node.type === 'hysteria2', 'hysteria2 解析');
assert(hy2Node.obfs === 'salamander' && hy2Node.obfsPassword === 'key', 'hysteria2 obfs 保留');
assert(hy2Node.alpn === 'h3,http/1.1', 'hysteria2 alpn 数组转字符串');

section('分享令牌');
const id = newShareId();
const secret = newShareSecret();
assert(id.length === 8, 'share id 长度 8');
assert(secret.length === 20, 'share secret 长度 20');
const token = makeShareToken(id, secret);
assert(token.startsWith('share:') && token.includes(id) && token.includes(secret), 'token 格式正确');
const cfg = { subToken: 'full-token' };
const shares = [{ id, token, label: 'test', uses: 0, disabled: false, maxUses: 0, expiresAt: 0 }];
assert(resolveSubToken(cfg, 'full-token', shares).kind === 'full', '主令牌通过 = full');
assert(resolveSubToken(cfg, token, shares).kind === 'share', '分享令牌通过 = share');
assert(!resolveSubToken(cfg, 'share:' + id + ':wrongsecret', shares), '错误 secret 拒绝');
assert(!resolveSubToken(cfg, 'share:unknown:abc', shares), '未知 id 拒绝');
shares[0].disabled = true;
assert(!resolveSubToken(cfg, token, shares), '禁用令牌拒绝');
shares[0].disabled = false; shares[0].expiresAt = Date.now() - 1000;
assert(!resolveSubToken(cfg, token, shares), '过期令牌拒绝');
shares[0].expiresAt = 0; shares[0].maxUses = 1; shares[0].uses = 1;
assert(!resolveSubToken(cfg, token, shares), '达到 maxUses 拒绝');
shares[0].maxUses = 0; shares[0].uses = 0;
// 输入规范化
const nr = normalizeShareInput({ label: '  小明 ', groups: ['东京'], formats: ['CLASH','base64'], maxUses: '10', expiresAt: '' });
assert(nr.ok && nr.value.label === '小明', 'label trim');
assert(nr.value.groups && nr.value.groups[0] === '东京', 'groups 保留');
assert(nr.value.formats.length === 2 && nr.value.formats.includes('clash'), 'formats 小写规范化');
assert(nr.value.maxUses === 10, 'maxUses 转为数字');
assert(nr.value.expiresAt === 0, '空 expiresAt 归零');
assert(!normalizeShareInput({}).ok, '空 label 必填');
assert(!normalizeShareInput({ label: 'x', formats: ['clash','bogus'] }).value.formats.includes('bogus'), '未知 format 过滤掉');

section('节点名 emoji 输出');
const grpOut = groupNodes([
  { type: 'vless', name: '香港01', server: '1.2.3.1', port: 443, region: '香港', multiplier: 1, raw: 'vless://a@1.2.3.1:443#x' },
  { type: 'vless', name: '香港02', server: '1.2.3.2', port: 443, region: '香港', multiplier: 1, raw: 'vless://a@1.2.3.2:443#x' },
  { type: 'vless', name: '香港03', server: '1.2.3.3', port: 443, region: '香港', multiplier: 1, raw: 'vless://a@1.2.3.3:443#x' },
], { groupMin: 1, groupSubMin: 1, emoji: true, rename: true });
assert(grpOut.groups[0].nodes[0].outName.startsWith('🇭🇰 '), 'emoji 默认开启带前缀');

/* ---------- 管理密码 & 会话 ---------- */
section('管理密码 & 会话');

assert(passwordPolicyError('short') === '密码至少需要 8 位', '密码过短被拒');
assert(passwordPolicyError('abcdefgh') === '密码需包含数字', '缺数字被拒');
assert(passwordPolicyError('abcdefg1') === '密码需包含特殊字符', '缺特殊字符被拒');
assert(passwordPolicyError('12345678') === '密码需包含字母', '缺字母被拒');
assert(passwordPolicyError('abcdefg1!') === null, '合法密码通过(8位+字母数字特殊)');
assert(passwordPolicyError('Ab1!cdef2!x') === null, '强密码通过');

{
  const h = await hashPassword('Ab1!cdef2!x');
  assert(h && h.hash && h.salt && h.iterations === 150000 && h.algo === 'PBKDF2-SHA256', 'hashPassword 返回完整结构');
  assert(h.hash.length === 64, 'PBKDF2 输出 256bit hex');
  assert(await verifyPassword(h, 'Ab1!cdef2!x') === true, '正确密码校验通过');
  assert(await verifyPassword(h, 'WrongPass1!') === false, '错误密码校验失败');
  const h2 = await hashPassword('Ab1!cdef2!x');
  assert(h.hash !== h2.hash && h.salt !== h2.salt, '同密码两次哈希盐不同(加盐)');
}

{
  const kvMap = new Map();
  const env = { SESSION_SECRET: 'test-secret', SESSION_TTL: '1' };
  const cookie = await makeSessionCookie(env, sessionTtlMs(env), 'https://x.example/');
  assert(cookie.startsWith('subgroup_admin=v1.'), 'cookie 版本前缀');
  assert(cookie.includes('HttpOnly') && cookie.includes('SameSite=Strict') && cookie.includes('Secure'), 'cookie 含 HttpOnly/SameSite/Secure');
  assert(await verifySessionCookie(cookie, env) === true, '有效会话校验通过');

  const forged = cookie.replace(/v1\.\d+\./, 'v1.9999999999999999.');
  assert(await verifySessionCookie(forged, env) === false, '篡改签名被拒');

  const diffSecret = { ...env, SESSION_SECRET: 'other-secret' };
  assert(await verifySessionCookie(cookie, diffSecret) === false, '密钥不同校验失败');

  const expired = cookie.replace(/(v1\.)(\d+)/, (m, a, b) => a + (Number(b) - 3 * 3600 * 1000));
  assert(await verifySessionCookie(expired, env) === false, '过期会话被拒');

  const noSecure = await makeSessionCookie(env, sessionTtlMs(env), 'http://x.example/');
  assert(!noSecure.includes('Secure') && noSecure.includes('HttpOnly'), 'http 下不加 Secure(本地测试)');

  const clear = await makeSessionCookie(env, -1, 'https://x.example/');
  assert(await verifySessionCookie(clear, env) === false, 'Max-Age 过期(Max-Age=0)会话无效');
}

/* ---------- 新增协议与安全扩展测试 ---------- */
section('协议容错与安全解码 (safeDecode)');
{
  const vless50 = parseNodeLink('vless://11111111-2222-3333-4444-555555555555@1.2.3.4:443?type=ws#香港[50%OFF]');
  assert(vless50 && vless50.name === '香港[50%OFF]', 'vless 安全解码 50%OFF 非法百分号');

  const ss80 = parseNodeLink('ss://YWVzLTI1Ni1nY206cGFzc3dvcmQ@1.2.3.4:8388#日本 [80%流量]');
  assert(ss80 && ss80.name === '日本 [80%流量]', 'ss 安全解码 [80%流量]');

  const trojanPercent = parseNodeLink('trojan://password123@1.2.3.4:443#美国 99%折扣');
  assert(trojanPercent && trojanPercent.name === '美国 99%折扣', 'trojan 安全解码 99%折扣');
}

section('Clash 别名与 Reality 容错解析');
{
  const p1 = parseClashProxyToNode({
    name: 'ss-node',
    type: 'shadowsocks',
    server: '1.2.3.4',
    port: 8388,
    cipher: 'aes-128-gcm',
    password: 'pass',
    plugin: 'v2ray-plugin',
    'plugin-opts': { mode: 'websocket', host: 'example.com', tls: true }
  });
  assert(p1 && p1.type === 'ss' && p1.method === 'aes-128-gcm', 'Clash type shadowsocks 别名映射为 ss');
  assert(p1.plugin.includes('mode=websocket'), 'Clash plugin-opts 分解注入');

  const p2 = parseClashProxyToNode({
    name: 'hy2-node',
    type: 'hy2',
    server: '1.2.3.4',
    port: 8443,
    password: 'pass',
    'skip-cert-verify': true,
    alpn: ['h3']
  });
  assert(p2 && p2.type === 'hysteria2' && p2.insecure === true, 'Clash type hy2 别名映射为 hysteria2');
  assert(p2.alpn === 'h3', 'alpn 数组规范化为字符串');

  const p3 = parseClashProxyToNode({
    name: 'reality-node',
    type: 'vless',
    server: '1.2.3.4',
    port: 443,
    uuid: '11111111-2222-3333-4444-555555555555',
    tls: true,
    'reality-opts': { publicKey: 'pbk123', shortId: 'sid123' }
  });
  assert(p3 && p3.pbk === 'pbk123' && p3.sid === 'sid123', 'Reality publicKey/shortId 别名容错解析');
}

section('Sing-box 输出参数完整性');
{
  const testNode = {
    type: 'hysteria2',
    outName: 'HY2-01',
    server: 'hy2.example.com',
    port: 8443,
    password: 'pass',
    insecure: true,
    obfs: 'salamander',
    obfsPassword: 'pass',
    alpn: 'h3',
    up: '100',
    down: '200'
  };
  const ob = singboxOutbound(testNode);
  assert(ob && ob.type === 'hysteria2', 'singbox hysteria2 outbound 生成');
  assert(ob.tls && ob.tls.insecure === true && Array.isArray(ob.tls.alpn) && ob.tls.alpn[0] === 'h3', 'singbox hysteria2 tls/alpn 结构完整');
  assert(ob.obfs && ob.obfs.type === 'salamander' && ob.obfs.password === 'pass', 'singbox hysteria2 obfs 结构完整');
  assert(ob.up_mbps === 100 && ob.down_mbps === 200, 'singbox hysteria2 up/down 结构完整');

  const ssNode = {
    type: 'ss',
    outName: 'SS-01',
    server: 'ss.example.com',
    port: 8388,
    method: 'aes-256-gcm',
    password: 'pass',
    plugin: 'obfs-local;obfs=http;obfs-host=example.com'
  };
  const obSS = singboxOutbound(ssNode);
  assert(obSS && obSS.plugin === 'obfs-local' && obSS.plugin_opts === 'obfs=http;obfs-host=example.com', 'singbox ss plugin 与 plugin_opts 正确拆分');

  const vlessNode = {
    type: 'vless',
    outName: 'VLESS-01',
    server: '1.2.3.4',
    port: 443,
    uuid: '11111111-2222-3333-4444-555555555555',
    security: 'tls'
  };
  const obVless = singboxOutbound(vlessNode);
  assert(obVless && obVless.packet_encoding === 'xudp', 'singbox vless packet_encoding 包含 xudp');
}

section('自定义地区表优先级与节点重名防护');
{
  const customTable = { '东京特别区': ['tokyo', '东京'] };
  const r = detectRegion({ name: 'Tokyo-01', server: '1.2.3.4' }, customTable);
  assert(r === '东京特别区', '自定义地区表优先于内置地区表匹配');

  const dupNodes = [
    { type: 'vless', name: '重复节点', server: '1.2.3.1', port: 443, region: '香港', multiplier: 1, raw: 'vless://a@1.2.3.1:443#x' },
    { type: 'vless', name: '重复节点', server: '1.2.3.2', port: 443, region: '香港', multiplier: 1, raw: 'vless://a@1.2.3.2:443#x' },
    { type: 'vless', name: '重复节点', server: '1.2.3.3', port: 443, region: '香港', multiplier: 1, raw: 'vless://a@1.2.3.3:443#x' },
  ];
  const gNoRename = groupNodes(dupNodes, { groupMin: 1, groupSubMin: 1, rename: false, emoji: false });
  const names = gNoRename.items.map(i => i.node.outName);
  assert(names[0] === '重复节点' && names[1] === '重复节点 (1)' && names[2] === '重复节点 (2)', 'rename=false 时重名自动追加递增后缀防止客户端冲突');
}

/* ---------- 分组引擎: 节点数守恒 ---------- */
section('分组引擎节点数守恒（防「其他」组重复收录）');
{
  // 回归用例: 未识别地区的节点会被赋成 region='其他'。当这类节点数 >= groupMin 时,
  // 兜底组“其他”不与真实地区组冲突，保证各地区与未识别节点分布准确且不重复。
  // 导致每个节点输出两遍(9 个节点 → 14 个)。
  const mk = (region, name, mult = 1) => ({
    type: 'ss', name, region, multiplier: mult,
    server: '1.2.3.4', port: 443, method: 'aes-256-gcm', password: 'p', raw: 'x',
  });
  const cases = [
    ['未识别地区 5 个 (>=groupMin)', [
      mk('', 'A'), mk('', 'B'), mk('', 'C'), mk('', 'D'), mk('', 'E'),
      mk('香港', 'HK1'), mk('香港', 'HK2'), mk('香港', 'HK3'), mk('香港', 'HK4'),
    ]],
    ['未识别地区 3 个 (=groupMin)', [
      mk('', 'A'), mk('', 'B'), mk('', 'C'),
      mk('日本', 'JP1'), mk('日本', 'JP2'), mk('日本', 'JP3'),
    ]],
    ['未识别地区 2 个 (<groupMin)', [
      mk('', 'A'), mk('', 'B'),
      mk('美国', 'US1'), mk('美国', 'US2'), mk('美国', 'US3'),
    ]],
    ['全部未识别地区', [mk('', 'A'), mk('', 'B'), mk('', 'C'), mk('', 'D'), mk('', 'E'), mk('', 'F')]],
    ['多倍率 + 未识别地区混合', [
      mk('新加坡', 'S1', 1), mk('新加坡', 'S2', 0.1), mk('新加坡', 'S3', 0.1), mk('新加坡', 'S4', 1),
      mk('', 'A'), mk('', 'B'), mk('', 'C'), mk('', 'D'),
    ]],
  ];
  for (const [label, nodes] of cases) {
    const res = groupNodes(nodes, { rename: true, emoji: true, groupMin: 3, groupSubMin: 2 });
    const flat = res.items.map(i => i.node);
    const names = flat.map(n => n.outName);
    const dup = names.filter((v, i) => names.indexOf(v) !== i);
    assert(flat.length === nodes.length, label + ': 输出节点数守恒 (' + flat.length + '/' + nodes.length + ')');
    assert(dup.length === 0, label + ': 无重名节点');
  }
}

/* ---------- sing-box 空订阅兜底 ---------- */
section('sing-box 空订阅');
{
  const empty = { groups: [] };
  const cfg = JSON.parse(buildSingBox(empty, { name: 'T' }));
  const obs = cfg.outbounds || [];
  const hasEmptyUrltest = obs.some(o => o.type === 'urltest' && (!o.outbounds || o.outbounds.length === 0));
  assert(!hasEmptyUrltest, '空订阅不生成 outbounds 为空的 urltest（会被 sing-box 拒绝）');
  assert(obs.some(o => o.type === 'direct'), '空订阅仍含 direct 出站');
  const tags = new Set(obs.map(o => o.tag));
  const dangling = obs.flatMap(o => (o.outbounds || [])).filter(t => !tags.has(t));
  assert(dangling.length === 0, '所有 outbounds 引用都能解析到已定义的 tag');
  assert(cfg.route && tags.has(cfg.route.final), 'route.final 指向已定义的出站');
}

/* ---------- 访客页语言探测 ---------- */
{
  const req = (al) => ({ headers: { get: (k) => (k.toLowerCase() === 'accept-language' ? al : null) } });
  const url = (q) => ({ searchParams: { get: (k) => (k === 'lang' ? q : null) } });

  // ?lang= 优先于 Accept-Language
  assert(pickVisitorLang(req('zh-CN'), url('en')) === 'en', '?lang=en 覆盖浏览器的中文偏好');
  assert(pickVisitorLang(req('en-US'), url('zh')) === 'zh', '?lang=zh 覆盖浏览器的英文偏好');
  assert(pickVisitorLang(req('zh-CN'), url('EN')) === 'en', '?lang 大小写不敏感');

  // 没有 ?lang= 时看 Accept-Language
  assert(pickVisitorLang(req('en-US,en;q=0.9'), url('')) === 'en', '纯英文 Accept-Language → en');
  assert(pickVisitorLang(req('zh-CN,zh;q=0.9'), url('')) === 'zh', '纯中文 Accept-Language → zh');

  /* 关键用例: 句中出现 en 但 q 值更低 —— 简单的 includes('en') 会误判成英文。
   * 必须按 q 值排序后再挑。 */
  assert(pickVisitorLang(req('zh-CN,zh;q=0.9,en;q=0.8'), url('')) === 'zh',
    '中文 q 值更高时不被句中出现的 en 误导');
  assert(pickVisitorLang(req('en;q=0.9,zh;q=0.5'), url('')) === 'en',
    '英文 q 值更高时选英文');
  assert(pickVisitorLang(req('en;q=0.3,zh;q=0.9'), url('')) === 'zh',
    '排序真的按 q 值, 不是按出现顺序');

  // 兜底
  assert(pickVisitorLang(req(''), url('')) === 'zh', '没有 Accept-Language 时默认中文');
  assert(pickVisitorLang(req('fr-FR,de;q=0.8'), url('')) === 'zh', '不认识的语种 → 默认中文');
  assert(pickVisitorLang(req('ja,en;q=0.5'), url('')) === 'en', '跳过不认识的语种, 继续找下一个');
  assert(pickVisitorLang(null, null) === 'zh', '连 request/url 都没有也不炸');

  // 中英两份文案的键必须完全一致 —— 少一个键会让某个元素在切语言后变成 key 本身
  const zhKeys = Object.keys(PORTAL_I18N.zh).sort();
  const enKeys = Object.keys(PORTAL_I18N.en).sort();
  assert(zhKeys.length > 0, `门户页文案表非空（${zhKeys.length} 条）`);
  assert(zhKeys.join(',') === enKeys.join(','),
    '中英两份文案的键完全一致' + (zhKeys.join(',') === enKeys.join(',') ? '' :
      ' → 差异: ' + zhKeys.filter(k => !enKeys.includes(k)).concat(enKeys.filter(k => !zhKeys.includes(k))).join(', ')));
  assert(zhKeys.every(k => PORTAL_I18N.zh[k] && PORTAL_I18N.en[k]),
    '没有空文案（空串会让元素在切语言后变成空白）');
}

/* ---------- 自定义链接的归一化 ---------- */
{
  /* 这是"用户可控字符串进 href"的那道闸门, 也是"KV 被手工改过"时的兜底。
   * 四个拒绝条件都要单独钉住 —— 少一个就是一个 XSS 或一条死链。 */
  assert(normalizeSocialLinks([{ name: '博客', url: 'https://blog.example.com' }]).length === 1,
    '正常一条通过');
  assert(normalizeSocialLinks([{ name: '', url: 'https://a.com' }]).length === 0, '缺名称 → 丢弃');
  assert(normalizeSocialLinks([{ name: 'X', url: '' }]).length === 0, '缺 URL → 丢弃');
  assert(normalizeSocialLinks([{ name: 'X', url: 'javascript:alert(1)' }]).length === 0,
    'javascript: 伪协议 → 丢弃（这是进 href 的东西）');
  assert(normalizeSocialLinks([{ name: 'X', url: 'data:text/html,x' }]).length === 0, 'data: 伪协议 → 丢弃');
  assert(normalizeSocialLinks([{ name: 'X', url: 'http://127.0.0.1/x' }]).length === 0, '回环地址 → 丢弃');
  assert(normalizeSocialLinks([{ name: 'X', url: 'http://192.168.1.1/' }]).length === 0, '私有网段 → 丢弃');
  assert(normalizeSocialLinks([{ name: 'X', url: 'http://foo.internal/' }]).length === 0, '内部后缀域名 → 丢弃');
  /* 上限写死成字面量而不是引用服务端的常量 —— 这里断言的是**对外契约**(最多 6 条),
   * 常量改了测试就该失败。顺带: 那个常量不能导出, 见文件顶部注释。 */
  assert(normalizeSocialLinks(Array.from({ length: 9 }, (_, i) => ({ name: 'n' + i, url: 'https://a' + i + '.com' }))).length === 6,
    '超过 6 条 → 截断');
  assert(normalizeSocialLinks([{ name: 'x'.repeat(80), url: 'https://ok.com' }])[0].name.length === 24,
    '超长名称 → 截断到 24 字');
  assert(normalizeSocialLinks([null, 0, 'x', {}, [] ]).length === 0, '非对象项 → 丢弃');
  assert(normalizeSocialLinks('not-array').length === 0, '非数组 → 空');
  assert(normalizeSocialLinks(null).length === 0, 'null → 空');
  // 顺序要保留（用户排的先后就是展示顺序）
  const ordered = normalizeSocialLinks([{ name: 'A', url: 'https://a.com' }, { name: 'B', url: 'https://b.com' }]);
  assert(ordered.map(x => x.name).join('') === 'AB', '顺序按用户填写的先后保留');
}

/* ---------- nodeToRawUri 全协议还原与往返 ---------- */
section('nodeToRawUri 全协议还原');
{
  const cases = [
    ['vless-reality', {
      type: 'vless', name: 'HK', server: '2001:db8::1', port: 443, uuid: '11111111-2222-3333-4444-555555555555',
      network: 'tcp', security: 'reality', sni: 'www.apple.com', fp: 'chrome', pbk: 'PUBKEY123', sid: 'ab12', flow: 'xtls-rprx-vision',
    }],
    ['vmess', {
      type: 'vmess', name: 'JP', server: '1.1.1.1', port: 443, uuid: '11111111-2222-3333-4444-555555555555',
      alterId: 0, security: 'auto', network: 'ws', headerType: 'none', host: 'cdn.example.com', path: '/ws', tls: true, sni: 'cdn.example.com',
    }],
    ['ss', { type: 'ss', name: 'SG', server: '1.1.1.2', port: 8388, method: 'aes-256-gcm', password: 'secret', plugin: '' }],
    ['ssr', {
      type: 'ssr', name: 'TW', server: '1.1.1.3', port: 8389, protocol: 'auth_aes128_md5',
      method: 'aes-256-cfb', obfs: 'tls1.2_ticket_auth', password: 'pw', obfsparam: 'a.com', protoparam: '',
    }],
    ['trojan', {
      type: 'trojan', name: 'US', server: '1.1.1.4', port: 443, password: 'pw',
      network: 'tcp', security: 'tls', sni: 'us.example.com', alpn: 'h2,http/1.1',
    }],
    ['hysteria2', {
      type: 'hysteria2', name: 'DE', server: '1.1.1.5', port: 443, password: 'pw',
      sni: 'de.example.com', obfs: 'salamander', obfsPassword: 'opw', insecure: true,
    }],
    ['hysteria', {
      type: 'hysteria', name: 'UK', server: '1.1.1.6', port: 443, auth: 'auth123',
      up: '50', down: '200', obfs: 'xplus', alpn: 'h3', sni: 'uk.example.com', protocol: 'udp',
    }],
    ['tuic', {
      type: 'tuic', name: 'KR', server: '1.1.1.7', port: 443, uuid: 'u1', password: 'p1',
      sni: 'kr.example.com', congestion: 'bbr', udpRelayMode: 'native', alpn: 'h3',
    }],
    ['anytls', {
      type: 'anytls', name: 'FR', server: '1.1.1.8', port: 443, password: 'pw',
      sni: 'fr.example.com', alpn: 'h2',
    }],
    ['socks5', { type: 'socks5', name: 'NL', server: '1.1.1.9', port: 1080, username: 'u', password: 'p' }],
    ['http', { type: 'http', name: 'CA', server: '1.1.1.10', port: 8080, username: '', password: '' }],
  ];
  for (const [label, node] of cases) {
    const uri = nodeToRawUri(node, '重命名#' + label);
    assert(typeof uri === 'string' && uri.includes('://'), `${label} 还原出协议 URI`);
    const reparsed = parseNodeLink(uri);
    assert(reparsed && reparsed.server === node.server && reparsed.port === node.port,
      `${label} 还原 URI 可被 parseNodeLink 无损再解析`);
    assert(reparsed && reparsed.name === '重命名#' + label, `${label} 还原 URI 保留输出名称`);
  }
  const ipv6Uri = nodeToRawUri(cases[0][1], 'V6');
  assert(ipv6Uri.includes('[2001:db8::1]:443'), 'nodeToRawUri 自动为 IPv6 地址加方括号');
}

/* ---------- parseClashProxyToNode 细节修复 & 配置解析边界 ---------- */
section('Clash 代理转换与配置解析边界');
{
  const vr = parseClashProxyToNode({
    name: 'Reality节点', type: 'vless', server: '1.2.3.4', port: 443, uuid: 'u1',
    tls: true, 'reality-opts': { 'public-key': 'PK123', 'short-id': 'SID1' },
  });
  assert(vr && vr.security === 'reality' && vr.pbk === 'PK123' && vr.sid === 'SID1',
    'Clash VLESS Reality 保持 security=reality');

  const vm = parseClashProxyToNode({
    name: 'VMess节点', type: 'vmess', server: '1.2.3.5', port: 443, uuid: 'u2',
    network: 'ws', 'ws-opts': { path: '/ws', type: 'http' },
  });
  assert(vm && vm.headerType !== 'vmess' && vm.headerType === 'http',
    'Clash VMess headerType 不再误用 p.type');

  const tjDef = parseClashProxyToNode({ name: 'TJ默认', type: 'trojan', server: '1.2.3.6', port: 443, password: 'pw' });
  const tjNoTls = parseClashProxyToNode({ name: 'TJ关TLS', type: 'trojan', server: '1.2.3.6', port: 443, password: 'pw', tls: false });
  assert(tjDef && tjDef.security === 'tls', 'Clash Trojan 缺省 tls 视为 tls');
  assert(tjNoTls && tjNoTls.security === 'none', 'Clash Trojan 显式 tls=false 为 none');

  assert(parseBool('on', false) === true && parseBool('ON', false) === true && parseBool('yes', false) === true,
    'parseBool 正确识别 on / yes');
  assert(parseBool('off', true) === false, 'parseBool 正确识别 off');
  assert(nonNegIntOr('0', 600) === 0 && nonNegIntOr(0, 600) === 0 && nonNegIntOr('', 600) === 600,
    'nonNegIntOr 允许 0 且空串回退默认值');

  const cfg = mergeConfig({
    MANUAL_NODES: 'vless://u@1.1.1.1:443?alpn=h2,http/1.1#HK\nvless://u@2.2.2.2:443#JP',
    CACHE_TTL: '0',
    KEEP_NAME: 'on',
  });
  assert(cfg.manualNodes.length === 2 && cfg.manualNodes[0].includes('alpn=h2,http/1.1'),
    'MANUAL_NODES 环境变量不按逗号拆碎含 alpn 参数的链接');
  assert(cfg.cacheTtl === 0, 'CACHE_TTL=0 环境变量不被覆盖为 600');
  assert(cfg.keepName === true, 'KEEP_NAME=on 环境变量正确开启');

  const nrZero = normalizeShareInput({ label: '永不过期', expiresAt: 0, maxUses: 0 });
  assert(nrZero.ok && nrZero.value.expiresAt === 0 && nrZero.value.maxUses === 0,
    'normalizeShareInput 允许 expiresAt=0 与 maxUses=0（表单默认值）');
  const nrNeg = normalizeShareInput({ label: '负数过期', expiresAt: -1 });
  assert(!nrNeg.ok, 'normalizeShareInput 拒绝负数 expiresAt');
}

/* ---------- 纯 JS SVG 二维码编码 ---------- */
section('纯 JS SVG 二维码编码');
{
  const checkFinder = (mat, r0, c0) => {
    for (let dr = 0; dr < 7; dr++) {
      for (let dc = 0; dc < 7; dc++) {
        const want = (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4)) ? 1 : 0;
        if (mat[r0 + dr][c0 + dc] !== want) return false;
      }
    }
    return true;
  };
  const cases = [
    ['V1 短文本', 'HELLO WORLD', 21],
    ['V4 订阅链接', 'https://subgroup.example.workers.dev/?token=aB3xY9zQ2wE5rT8uI0oP2kL4', 33],
    ['V7 长令牌(含版本信息)', 'https://sub.example.com/?token=' + 'a'.repeat(110), 45],
    ['V10 上限(271 字节)', 'b'.repeat(271), 57],
    ['UTF-8 中文分组', 'https://example.com/?group=香港&token=abc', 29],
  ];
  for (const [label, txt, wantSize] of cases) {
    const mat = encodeQrMatrix(txt);
    assert(Array.isArray(mat) && mat.length === wantSize && mat[0].length === wantSize,
      `${label} 矩阵尺寸为 ${wantSize}x${wantSize}`);
    assert(checkFinder(mat, 0, 0) && checkFinder(mat, 0, wantSize - 7) && checkFinder(mat, wantSize - 7, 0),
      `${label} 三个角落寻像图形完整`);
    assert(mat[wantSize - 8][8] === 1, `${label} 固定暗模块存在`);
    let timingOk = true;
    for (let t = 8; t < wantSize - 8; t++) {
      if (mat[6][t] !== (t % 2 === 0 ? 1 : 0) || mat[t][6] !== (t % 2 === 0 ? 1 : 0)) timingOk = false;
    }
    assert(timingOk, `${label} 时序线交替正确`);
    // BCH(15,5) format check
    let c1 = 0, c2 = 0;
    for (let i = 0; i <= 5; i++) c1 = (c1 << 1) | mat[8][i];
    c1 = (c1 << 1) | mat[8][7];
    c1 = (c1 << 1) | mat[8][8];
    c1 = (c1 << 1) | mat[7][8];
    for (let i = 5; i >= 0; i--) c1 = (c1 << 1) | mat[i][8];
    for (let i = 0; i <= 6; i++) c2 = (c2 << 1) | mat[wantSize - 1 - i][8];
    for (let i = 0; i <= 7; i++) c2 = (c2 << 1) | mat[8][wantSize - 8 + i];
    let rem = c1 ^ 0x5412;
    for (let bit = 14; bit >= 10; bit--) if ((rem >> bit) & 1) rem ^= 0x537 << (bit - 10);
    assert(c1 === c2 && rem === 0, `${label} 两份 BCH(15,5) 格式信息一致且校验通过`);
    if (wantSize >= 45) {
      const ver = (wantSize - 17) / 4;
      let vbits = 0;
      for (let i = 17; i >= 0; i--) vbits = (vbits << 1) | mat[Math.floor(i / 3)][(i % 3) + wantSize - 11];
      let vrem = vbits;
      for (let bit = 17; bit >= 12; bit--) if ((vrem >> bit) & 1) vrem ^= 0x1f25 << (bit - 12);
      assert(vrem === 0 && (vbits >> 12) === ver, `${label} BCH(18,6) 版本信息校验通过`);
    }
    const svg = qrSvgFromText(txt);
    assert(svg.startsWith('<svg ') && svg.includes(`viewBox="0 0 ${wantSize + 8} ${wantSize + 8}"`)
      && svg.includes('fill="#ffffff"') && svg.includes('fill="#0f172a"') && svg.includes('shape-rendering="crispEdges"'),
      `${label} 生成白底深色锐利 SVG`);
  }
  assert(encodeQrMatrix('') === null && qrSvgFromText('') === '', '空输入返回空结果');
  assert(encodeQrMatrix('x'.repeat(272)) === null && qrSvgFromText('x'.repeat(272)) === '', '超过 271 字节优雅降级返回空');
}

section('异常输入与边界容错');
{
  const brokenLinks = [
    '',
    '   ',
    'vless://',
    'vmess://not-valid-base64!!!',
    'ss://bad',
    'hy2://',
    'socks5://',
    'http://',
  ];
  for (const bl of brokenLinks) {
    assert(parseSubscriptionText(bl).length === 0, '残缺/异常节点链接安全过滤: ' + JSON.stringify(bl));
  }
  const badTrojan = parseSubscriptionText('trojan://@:notaport');
  const badTrojanYaml = buildClashYaml(groupNodes(badTrojan, { groupMin: 1, groupSubMin: 1 }), { name: 'Bad', mixedPort: 7890 });
  assert(!badTrojanYaml.includes(':notaport'), '无密码且端口畸形的 trojan 在 Clash 输出中被拦截');

  // 非法 include/exclude 正则不崩溃
  const sampleNodes = [
    parseNodeLink('trojan://pw1@1.1.1.1:443#香港01'),
    parseNodeLink('trojan://pw2@2.2.2.2:443#日本01'),
  ].filter(Boolean);
  let regexThrew = false;
  let rg = null;
  try {
    rg = groupNodes(sampleNodes, { include: ['[unclosed'], exclude: ['(bad'], groupMin: 1, groupSubMin: 1, rename: true, emoji: true });
  } catch { regexThrew = true; }
  assert(!regexThrew && rg && Array.isArray(rg.groups), '非法正则过滤不抛出未捕获异常');

  // 节点名含特殊字符（引号/冒号/换行/非法%）时输出合法 Sing-box JSON 与单行 Clash YAML
  const weirdNode = parseNodeLink('trojan://pw3@3.3.3.3:443#HK%20%22quote%22%3A%20test%2050%OFF%0Aevil');
  assert(!!weirdNode, '含特殊字符节点仍可解析');
  const weirdGrp = groupNodes([weirdNode], { groupMin: 1, groupSubMin: 1, rename: true, emoji: true, keepName: true });
  let sbParsed = null;
  try { sbParsed = JSON.parse(buildSingBox(weirdGrp, { name: 'Test"Sub', mixedPort: 7890 })); } catch {}
  assert(sbParsed && Array.isArray(sbParsed.outbounds) && sbParsed.outbounds.length >= 1,
    '特殊字符节点名生成的 Sing-box JSON 可正常解析');
  const weirdYaml = buildClashYaml(weirdGrp, { name: 'Test"Sub', mixedPort: 7890 });
  assert(!weirdYaml.includes('\nevil') && weirdYaml.includes('proxies:'),
    '特殊字符节点名生成的 Clash YAML 未注入裸换行');

  // 重复节点去重（订阅 + 手动节点池合并）
  const dupText = [
    'trojan://dup@5.5.5.5:443#香港01',
    'trojan://dup@5.5.5.5:443#香港01',
    'trojan://dup@5.5.5.5:443#香港02',
  ].join('\n');
  const parsedDup = parseSubscriptionText(dupText);
  const dupGrp = groupNodes(parsedDup, { groupMin: 1, groupSubMin: 1, rename: true, emoji: true });
  const outNames = dupGrp.groups.flatMap((g) => g.nodes.map((n) => n.outName));
  assert(new Set(outNames).size === outNames.length, '合并去重后 Clash 节点输出名严格不重复');
}

console.log('\n==========');
console.log('通过: ' + passed + ', 失败: ' + failed);
process.exit(failed ? 1 : 0);
