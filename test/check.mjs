/**
 * Static integrity checks and inline script compilation verification.
 *
 * Usage: node test/check.mjs
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const WORKER = join(ROOT, '_worker.js');

let failed = 0;
const ok = (cond, msg) => {
  if (cond) console.log('  ok   - ' + msg);
  else { failed++; console.error('  FAIL - ' + msg); }
};

/* ---------- 1. Syntax & line endings ---------- */
console.log('\n== 语法与格式检查 ==');
{
  const r = spawnSync(process.execPath, ['--check', WORKER], { encoding: 'utf8' });
  if (!r.error) {
    ok(r.status === 0, 'node --check _worker.js' + (r.status === 0 ? '' : '\n' + (r.stderr || '')));
  } else {
    let okSyntax = false, msg = '';
    try {
      await import(pathToFileURL(WORKER).href);
      okSyntax = true;
    } catch (e) {
      msg = '\n' + (e && e.message ? e.message : String(e));
    }
    ok(okSyntax, '动态 import 语法校验 (' + r.error.code + ')' + msg);
  }
}

const source = readFileSync(WORKER, 'utf8');

{
  const raw = readFileSync(WORKER);
  const cr = (raw.toString('binary').match(/\r/g) || []).length;
  ok(cr === 0, '_worker.js 无 CR 字符 (LF)' + (cr ? ` (实得 ${cr})` : ''));
  const ga = readFileSync(join(ROOT, '.gitattributes'), 'utf8');
  ok(/eol=lf/.test(ga), '.gitattributes 声明 eol=lf');

  const gi = readFileSync(join(ROOT, '.gitignore'), 'utf8');
  ok(gi.length > 0, '.gitignore 非空');
  const inlineComments = gi.split(/\r?\n/).filter((l) => {
    const t = l.trim();
    return t && !t.startsWith('#') && t.includes('#');
  });
  ok(inlineComments.length === 0, '.gitignore 无无效行内 # 注释');
  for (const pat of ['.mf/', '/.tmp-*', 'test/.tmp-*', 'wrangler.toml', '.dev.vars']) {
    ok(gi.split(/\r?\n/).some((l) => l.trim() === pat), `.gitignore 包含独立行规则 ${pat}`);
  }
}

/* ---------- 2. Template literals & Worker exports ---------- */
console.log('\n== 模板与导出约束 ==');
{
  const ranges = [];
  let inT = false, start = 0;
  for (let i = 0; i < source.length; i++) {
    if (source[i] === '`' && source[i - 1] !== '\\') {
      if (!inT) { inT = true; start = i; } else { inT = false; ranges.push([start, i]); }
    }
  }
  ok(!inT, '所有模板字符串均已闭合' + (inT ? ` (起始于第 ${source.slice(0, start).split('\n').length} 行)` : ''));

  const offenders = [];
  for (const [a, b] of ranges) {
    const seg = source.slice(a, b);
    for (const m of seg.matchAll(/\/\*[\s\S]*?\*\//g)) {
      if (m[0].includes('`')) offenders.push(source.slice(0, a + m.index).split('\n').length);
    }
  }
  ok(offenders.length === 0, '模板字符串注释不含反引号');

  const defaultCount = (source.match(/^[ \t]*export[ \t]+default\b/gm) || []).length;
  ok(defaultCount === 1, `源码恰好有 1 个 export default (实际 ${defaultCount})`);
  const declNamed = source.match(/^[ \t]*export[ \t]+(?:async[ \t]+)?(?:function|class|const|let|var)\b/gm) || [];
  ok(declNamed.length === 0, '无声明式具名导出');
}

/* ---------- 3. Rendered HTML scripts, security & layout ---------- */
console.log('\n== 页面脚本编译与安全回显 ==');

function makeKv() {
  const m = new Map();
  return {
    get: async (k, t) => (t === 'json' ? (m.has(k) ? JSON.parse(m.get(k)) : null) : (m.get(k) ?? null)),
    put: async (k, v) => { m.set(k, String(v)); },
  };
}

const { default: worker } = await import('../_worker.js');
const env = {
  SUB_URLS: 'https://upstream.example.com/sub',
  SUB_TOKEN: 'check-token',
  CFSUB_KV: makeKv(),
};
const cacheStore = new Map();
const ctx = {
  caches: {
    match: async (k) => { const e = cacheStore.get(k); return e ? new Response(e.body, { headers: e.headers }) : null; },
    put: async (k, r) => cacheStore.set(k, { body: await r.text(), headers: { 'Content-Type': r.headers.get('Content-Type') || 'text/plain' } }),
  },
  waitUntil: (p) => { if (p && p.catch) p.catch(() => {}); },
};
const BASE = 'https://subgroup.example.workers.dev';
const HTML_HEADERS = { Accept: 'text/html,application/xhtml+xml' };

function checkInlineScripts(html, label) {
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  ok(scripts.length > 0, `${label}: 包含内联脚本`);
  scripts.forEach((code, i) => {
    let err = '';
    try { new Function(code); } catch (e) { err = e.message; }
    ok(!err, `${label}: 第 ${i + 1}/${scripts.length} 段脚本可编译` + (err ? ` (${err})` : ''));
  });
}

const loginRes = await worker.fetch(new Request(BASE + '/admin', { headers: HTML_HEADERS }), env, ctx);
const loginHtml = await loginRes.text();
checkInlineScripts(loginHtml, '登录页');
ok(!/__[A-Z0-9_]+__/.test(loginHtml), '登录页无未替换占位符');

const pw = 'Check!pass123';
const setup = await worker.fetch(new Request(BASE + '/admin/api', {
  method: 'POST', body: JSON.stringify({ _action: 'admin-setup', password: pw, confirm: pw }),
}), env, ctx);
const cookie = (setup.headers.get('Set-Cookie') || '').split(';')[0];
ok(!!cookie, '初始化管理员会话成功');

const adminRes = await worker.fetch(new Request(BASE + '/admin', { headers: { ...HTML_HEADERS, Cookie: cookie } }), env, ctx);
const adminHtml = await adminRes.text();
checkInlineScripts(adminHtml, '管理控制台');
ok(!/__[A-Z0-9_]+__/.test(adminHtml), '管理页无未替换占位符');
const divOpen = (adminHtml.match(/<div\b/g) || []).length;
const divClose = (adminHtml.match(/<\/div>/g) || []).length;
ok(divOpen === divClose, `管理页 <div> 标签配对 (${divOpen} / ${divClose})`);

const noticeRes = await worker.fetch(new Request(BASE + '/?token=wrong', { headers: HTML_HEADERS }), env, ctx);
const noticeHtml = await noticeRes.text();
ok(noticeRes.status === 401, '错误令牌访问提示页返回 401');
ok(!!noticeRes.headers.get('Content-Security-Policy'), '提示页响应包含 CSP 头');
checkInlineScripts(noticeHtml, '订阅提示页');

const portalRes = await worker.fetch(new Request(BASE + '/?token=check-token', { headers: HTML_HEADERS }), env, ctx);
const portalHtml = await portalRes.text();
ok(portalRes.status === 200, '有效令牌访问订阅门户返回 200');
ok(!!portalRes.headers.get('Content-Security-Policy'), '门户页响应包含 CSP 头');
checkInlineScripts(portalHtml, '订阅者门户');

// Malicious config injection safety: </script> and $& must not break inline JSON
{
  const xssEnv = { CFSUB_KV: makeKv() };
  await xssEnv.CFSUB_KV.put('config', JSON.stringify({
    affConfig: {
      enabled: true,
      title: 'T</script><script>alert(1)</script>',
      sub: 'S$&$$',
      showOnLogin: true,
      showOnSidebar: true,
      items: [{ name: 'N</script>', url: 'https://example.com/a', desc: 'D$&' }],
    },
    socialConfig: { github: 'https://github.com/masterhulab', telegram: 'https://t.me/masterhux' },
  }));
  const xssHtml = await (await worker.fetch(new Request(BASE + '/admin', { headers: HTML_HEADERS }), xssEnv, ctx)).text();
  ok(!xssHtml.includes('T</script><script>'), '恶意 </script> 已转义，未逃逸脚本块');
  ok(xssHtml.includes('\\u003c/script\\u003e'), '恶意 < 字符已转义为 \\u003c');
  ok(!xssHtml.includes('__AFF_CONFIG__'), '含 $& 字段不会被 replace 模式污染');
  checkInlineScripts(xssHtml, '注入载荷登录页');
}

/* ---------- 4. CSS, I18N & config consistency ---------- */
console.log('\n== 样式、I18N 与配置一致性 ==');
{
  ok(/\*,\*::before,\*::after\{box-sizing:border-box/.test(adminHtml), '管理页包含有效全局 box-sizing reset');
  ok(/\.chip svg\{[^}]*flex-shrink:0/.test(adminHtml), '.chip svg 设置 flex-shrink:0 防止图标挤压');
  ok(/\.modal\{/.test(adminHtml) && /\.modal-card\{/.test(adminHtml), '管理页包含导入弹窗 .modal/.modal-card 样式');
  ok((adminHtml.match(/\.chip\.copied\{/g) || []).length === 1 && !/\.chip\.copied\{[^}]*!important/.test(adminHtml),
    '.chip.copied 样式仅定义一次且不使用 !important');
  ok(/body\{padding-top:62px\}/.test(loginHtml) && /body\{padding-top:62px\}/.test(noticeHtml),
    '登录页与提示页窄屏包含语言切换器顶部避让间距');
  ok(/disabled:\s*isEdit\s*\?\s*!!existing\.disabled\s*:\s*false/.test(source),
    '编辑分享令牌时保留原有 disabled 状态');
  const defVars = new Set([...source.matchAll(/(--[a-zA-Z0-9_-]+)\s*:/g)].map((m) => m[1]));
  const undefVars = [...new Set([...source.matchAll(/var\((--[a-zA-Z0-9_-]+)/g)].map((m) => m[1]))]
    .filter((v) => !defVars.has(v));
  ok(undefVars.length === 0, 'CSS 无未定义变量' + (undefVars.length ? ` (${undefVars.join(', ')})` : ''));

  ok(/const GEOIP_ENDPOINT = 'http:\/\/ip-api\.com/.test(source), 'GeoIP 使用 ip-api 免费 HTTP 端点');
  ok(!/https:\/\/ip-api\.com/.test(source), '源码不含付费专属的 https://ip-api.com');

  const ls = source.split('\n');
  const base = ls.findIndex((l) => /^var I18N = \{$/.test(l.trim()));
  const zhAt = ls.findIndex((l, i) => i > base && /^\s{2}zh: \{$/.test(l));
  const enAt = ls.findIndex((l, i) => i > zhAt && /^\s{2}en: \{$/.test(l));
  const endAt = ls.findIndex((l, i) => i > enAt && /^\};/.test(l));
  const grab = (from, to) => {
    const map = new Map();
    const dups = [];
    for (const l of ls.slice(from + 1, to)) {
      const m = l.match(/^\s{4}"([a-zA-Z][\w.]*)":\s*(.+)/);
      if (m) {
        if (map.has(m[1])) dups.push(m[1]);
        map.set(m[1], m[2]);
      }
    }
    return { map, dups };
  };
  const zh = grab(zhAt, enAt);
  const en = grab(enAt, endAt);
  ok(zh.dups.length === 0 && en.dups.length === 0, 'I18N zh/en 字典均无重复键');
  ok(zh.map.size > 200 && zh.map.size === en.map.size, `I18N 中英键数量一致 (${zh.map.size} vs ${en.map.size})`);
  const missEn = [...zh.map.keys()].filter((k) => !en.map.has(k));
  const missZh = [...en.map.keys()].filter((k) => !zh.map.has(k));
  ok(missEn.length === 0 && missZh.length === 0, 'I18N 中英键名集合完全对称');
  const zhInEn = [...en.map].filter(([, v]) => /[\u4e00-\u9fa5]/.test(v));
  ok(zhInEn.length === 0, '英文 I18N 字典无残留中文');

  const staticI18n = [...adminHtml.matchAll(/data-i18n(?:-ph|-al|-title)?="([a-zA-Z][a-zA-Z0-9._-]*)"/g)].map((m) => m[1]);
  const missingStatic = staticI18n.filter((k) => !zh.map.has(k));
  ok(missingStatic.length === 0, '管理页静态 data-i18n 键均已定义');

  const collectAt = source.indexOf('function collect(');
  const collectBody = source.slice(collectAt, source.indexOf('\nfunction ', collectAt + 1));
  const objPart = (collectBody.match(/Object\.assign\(\{([\s\S]*?)\},\s*extra/) || [])[1] || '';
  const snapAt = source.indexOf('function getSnapshot()');
  const snapBody = source.slice(snapAt, source.indexOf('\nfunction ', snapAt + 1));
  const collectKeys = [...objPart.replace(/\(function\(\)[\s\S]*?\)\(\)/g, 'null').matchAll(/\b([a-zA-Z0-9_]+)\s*:/g)]
    .map((m) => m[1]);
  const missingTrack = collectKeys.filter((k) => !new RegExp(`\\b${k}\\b`).test(snapBody));
  ok(collectKeys.length >= 15 && missingTrack.length === 0,
    `collect() 提交字段 (${collectKeys.length}) 均受 getSnapshot() 追踪`);

  const tomlExample = readFileSync(join(ROOT, 'wrangler.toml.example'), 'utf8');
  ok(/^\s*SUB_TOKEN\s*=\s*""/m.test(tomlExample), 'wrangler.toml.example 默认 SUB_TOKEN 留空');

  ok(!/document\.addEventListener\('click',\s*function\(e\)\{\s*var segBtn/.test(source),
    '无重复 #modeSeg 全局 click 委托');
  ok(!/document\.addEventListener\('click',\s*function\(e\)\{\s*var btn\s*=.*closest\('\.pbtn'\)/.test(source),
    '无重复 .pbtn 全局 click 委托');
  ok(!/onclick="setPreset\('include'[^"]*'保留规则'"/.test(adminHtml)
    && !/onclick="setPreset\('exclude'[^"]*'排除规则'"/.test(adminHtml),
    '来源筛选预设按钮不再硬编码中文 Toast 标签');
  ok(adminHtml.includes('id="btnChangePw"') && adminHtml.includes('id="pwOld"')
    && adminHtml.includes('id="pwNew"') && adminHtml.includes('id="pwConfirm"'),
    '管理页包含修改管理员密码表单与提交按钮');
  ok(source.includes('desc: ok.errorEn || ok.error'), '403 提示页英文回显使用 errorEn');

  const missingI18nAttrs = [];
  for (const m of adminHtml.matchAll(/<(input|textarea|button|a|div|span|section|nav)\b([^>]*)>/g)) {
    const attrs = m[2];
    if (/placeholder="[^"]*[\u4e00-\u9fa5]/.test(attrs) && !/data-i18n-ph=/.test(attrs)) {
      missingI18nAttrs.push('ph:' + attrs.slice(0, 60));
    }
    if (/title="[^"]*[\u4e00-\u9fa5]/.test(attrs) && !/data-i18n-title=/.test(attrs) && !/class="(?:langpick-|themepick-)/.test(attrs)) {
      missingI18nAttrs.push('title:' + attrs.slice(0, 60));
    }
    if (/aria-label="[^"]*[\u4e00-\u9fa5]/.test(attrs) && !/data-i18n-al=/.test(attrs) && !/class="(?:peek|langpick-|themepick-)/.test(attrs)) {
      missingI18nAttrs.push('al:' + attrs.slice(0, 60));
    }
  }
  ok(missingI18nAttrs.length === 0,
    '管理页含中文的 placeholder/title/aria-label 均有 data-i18n-* 绑定' +
    (missingI18nAttrs.length ? ` (${missingI18nAttrs.join(', ')})` : ''));
  ok(loginHtml.includes('"err.E_BAD_PW"') && loginHtml.includes('"err.E_RATE_LIMIT"'),
    '登录页 I18N 覆盖密码错误与限流双语键');

  for (const [label, html] of [['登录页', loginHtml], ['管理页', adminHtml], ['提示页', noticeHtml], ['门户页', portalHtml]]) {
    ok(html.includes('subgroup_theme') && html.includes('themepick-opt'),
      `${label} 包含主题防闪脚本与明暗切换控件`);
  }
  ok(adminHtml.includes(':root[data-theme="dark"]') && adminHtml.includes(':root:not([data-theme="light"])'),
    'BASE_CSS 同时支持手动 data-theme 与系统 prefers-color-scheme');
  ok(portalHtml.includes('p-qr-btn') && portalHtml.includes('data-client="clash"')
    && portalHtml.includes('fmt-copy') && portalHtml.includes('id="p-guide"'),
    '门户页包含扫码按钮、客户端一键导入、单格式复制与接入指引');
  ok(adminHtml.includes('id="btnOpenPortal"') && adminHtml.includes('id="btnOvQr"')
    && adminHtml.includes('id="btnCopySubToken"') && adminHtml.includes('id="btnPeekSubToken"')
    && adminHtml.includes('id="incStatus"') && adminHtml.includes('id="excStatus"')
    && adminHtml.includes('id="regStatus"'),
    '管理页包含门户/二维码快捷按钮、主令牌复制显隐及实时校验状态栏');
  const summaryCount = (adminHtml.match(/<div class="sm-item">/g) || []).length;
  ok(summaryCount === 10, `概览初始摘要卡片为 10 项对称网格 (实际 ${summaryCount})`);
  ok(!/const QR_SVG_JS\s*=[\s\S]{0,120}\.toString\(/.test(source)
    && !adminHtml.includes('__name(') && !portalHtml.includes('__name('),
    '内联 QR 脚本为静态字面量，不含 esbuild __name() 注入');
  ok(adminHtml.includes('.langpick.open .langpick-pop') && adminHtml.includes('.themepick.open .themepick-pop')
    && !adminHtml.includes('dismissed') && adminHtml.includes('.brand:focus-visible + .brand-pop'),
    '主题/语言菜单使用点击 .open 状态且品牌浮层不因点击常驻');
}

console.log('\n' + '='.repeat(40));
if (failed === 0) {
  console.log('静态检查全部通过。');
} else {
  console.error(`检查失败: ${failed} 项。`);
  process.exit(1);
}
