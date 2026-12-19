/* SubGroup - Cloudflare Workers subscription merge / format / group tool. */

const WORKER_VERSION = '1.0.0';
const COPY_YEAR = (() => { const y = new Date().getFullYear(); return y > 2026 ? '2026~' + y : '2026'; })();

/* ======================= Credits & links =======================
 * The only place these are defined; everything else references them.
 */
const AUTHOR_NAME = 'masterhulab';
const AUTHOR_EMAIL = 'masterhulab@gmail.com';
const GITHUB_PROFILE = 'https://github.com/masterhulab';
const REPO_URL = GITHUB_PROFILE;
/* Author homepage. The footer credit points here — more informative than a mailto,
 * and visitors can see who wrote this instead of opening a mail client. */
const HOMEPAGE_URL = 'https://masterhu.com.cn';
/* Telegram usernames are case-insensitive (t.me/MasterHux and t.me/masterhux are the
 * same account), but the URL convention is lowercase. */
const TELEGRAM_URL = 'https://t.me/masterhux';
/* Static pages (login / notice) cannot be edited live, so this constant decides whether
 * the Telegram entry is rendered at all. In the console the entry starts hidden and
 * renderSocialPreview() decides from the current input. */
const HAS_TELEGRAM = /^https?:/i.test(TELEGRAM_URL);

/* ======================= favicon =======================
 * Solid background + white glyph: legible on light and dark tab bars.
 */
const FAVICON_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">' +
  '<rect width="32" height="32" rx="7.5" fill="#18181b"/>' +
  '<g fill="none" stroke="#fff" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round">' +
  '<path d="M16 6.5 6.5 11.6l9.5 5.1 9.5-5.1z"/>' +
  '<path d="M6.5 17.2l9.5 5.1 9.5-5.1"/>' +
  '</g></svg>';
const FAVICON_HREF = 'data:image/svg+xml,' + encodeURIComponent(FAVICON_SVG);
/* Shared head meta across login, notice, portal and admin pages. */
const HEAD_ICONS = '<link rel="icon" type="image/svg+xml" href="' + FAVICON_HREF + '">' +
  '<link rel="apple-touch-icon" href="/favicon.svg">' +
  '<meta name="theme-color" content="#fafafa" media="(prefers-color-scheme: light)">' +
  '<meta name="theme-color" content="#09090b" media="(prefers-color-scheme: dark)">';

/* Language switcher, shared by all four pages. A function rather than a constant: the
 * server may already know the visitor's language and must render the check mark correctly.
 * Language names stay in their own language. */
function langPicker(active) {
  const cur = active === 'en' ? 'en' : 'zh';
  const opt = (code, label) =>
    '<button type="button" class="langpick-opt" role="menuitemradio" data-lang="' + code + '"' +
    ' aria-checked="' + (code === cur ? 'true' : 'false') + '">' +
    '<svg class="ck" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M20 6.5L9.5 17 4 11.5"/></svg><span>' + label + '</span></button>';
  return '<div class="langpick">' +
    '<button type="button" class="langpick-btn" aria-haspopup="true" aria-expanded="false"' +
      ' aria-label="语言 / Language" title="语言 / Language">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
      '<circle cx="12" cy="12" r="10"/><path d="M2 12h20"/>' +
      '<path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>' +
    '</button>' +
    '<div class="langpick-pop" role="menu" aria-label="语言 / Language">' +
      opt('zh', '中文') + opt('en', 'English') +
    '</div>' +
  '</div>';
}

/* Anti-FOUC theme bootstrap placed in <head> before <style> on all four pages. */
const THEME_HEAD_JS = '<script>(function(){try{var t=localStorage.getItem("subgroup_theme");if(t==="light"||t==="dark"){document.documentElement.setAttribute("data-theme",t);var m=document.querySelector("meta[name=color-scheme]");if(m)m.setAttribute("content",t);}}catch(e){}})();</script>';

/* Theme switcher (auto / light / dark), paired visually with langPicker(). */
function themePicker(active) {
  const cur = active === 'en' ? 'en' : 'zh';
  const labels = cur === 'en'
    ? { auto: 'System', light: 'Light', dark: 'Dark' }
    : { auto: '跟随系统', light: '浅色', dark: '深色' };
  const opt = (code) =>
    '<button type="button" class="themepick-opt" role="menuitemradio" data-theme-opt="' + code + '"' +
    ' aria-checked="' + (code === 'auto' ? 'true' : 'false') + '">' +
    '<svg class="ck" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M20 6.5L9.5 17 4 11.5"/></svg><span data-theme-lb="' + code + '">' + labels[code] + '</span></button>';
  return '<div class="themepick">' +
    '<button type="button" class="themepick-btn" aria-haspopup="true" aria-expanded="false"' +
      ' aria-label="主题 / Theme" title="主题 / Theme">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
      '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>' +
    '</button>' +
    '<div class="themepick-pop" role="menu" aria-label="主题 / Theme">' +
      opt('auto') + opt('light') + opt('dark') +
    '</div>' +
  '</div>';
}

/* Inline theme controller shared by all four pages. */
const THEME_CTRL_JS = `
var THEME_ICONS = {
  auto: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>',
  light: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>',
  dark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>'
};
function getThemePref(){
  try {
    var t = localStorage.getItem('subgroup_theme');
    if (t === 'light' || t === 'dark' || t === 'auto') return t;
  } catch(e){}
  return 'auto';
}
function applyTheme(mode, save){
  var m = (mode === 'light' || mode === 'dark') ? mode : 'auto';
  if (save !== false){
    try {
      if (m === 'auto') localStorage.removeItem('subgroup_theme');
      else localStorage.setItem('subgroup_theme', m);
    } catch(e){}
  }
  var root = document.documentElement;
  if (m === 'auto') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', m);
  var meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) meta.setAttribute('content', m === 'auto' ? 'light dark' : m);
  document.querySelectorAll('.themepick-btn').forEach(function(b){
    b.innerHTML = THEME_ICONS[m];
  });
  document.querySelectorAll('.themepick-opt').forEach(function(b){
    b.setAttribute('aria-checked', b.getAttribute('data-theme-opt') === m ? 'true' : 'false');
  });
}
function syncThemeLang(lang){
  var en = lang === 'en';
  var map = en
    ? { auto: 'System', light: 'Light', dark: 'Dark' }
    : { auto: '跟随系统', light: '浅色', dark: '深色' };
  document.querySelectorAll('[data-theme-lb]').forEach(function(el){
    var k = el.getAttribute('data-theme-lb');
    if (map[k]) el.textContent = map[k];
  });
  var aria = en ? 'Theme' : '主题';
  document.querySelectorAll('.themepick-btn').forEach(function(b){
    b.setAttribute('aria-label', aria);
    b.title = aria;
  });
  document.querySelectorAll('.themepick-pop').forEach(function(p){
    p.setAttribute('aria-label', aria);
  });
}
(function bindPickers(){
  applyTheme(getThemePref(), false);
  function setPickerOpen(box, open){
    if (!box) return;
    if (box.classList) box.classList.toggle('open', !!open);
    var btn = box.querySelector ? (box.querySelector('.themepick-btn') || box.querySelector('.langpick-btn')) : null;
    if (btn && btn.setAttribute) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  }
  function allPickerBoxes(){
    var out = [];
    document.querySelectorAll('.themepick').forEach(function(el){ out.push(el); });
    document.querySelectorAll('.langpick').forEach(function(el){ out.push(el); });
    return out;
  }
  function closeAllPickers(except){
    allPickerBoxes().forEach(function(box){
      if (box !== except) setPickerOpen(box, false);
    });
  }
  function findPickerBox(el){
    if (!el || !el.closest) return null;
    return el.closest('.themepick') || el.closest('.langpick');
  }
  function bindToggle(sel){
    document.querySelectorAll(sel).forEach(function(btn){
      btn.addEventListener('click', function(e){
        if (e && e.stopPropagation) e.stopPropagation();
        var box = findPickerBox(btn);
        var willOpen = !(box && box.classList && box.classList.contains('open'));
        closeAllPickers(willOpen ? box : null);
        setPickerOpen(box, willOpen);
      });
    });
  }
  bindToggle('.themepick-btn');
  bindToggle('.langpick-btn');
  document.querySelectorAll('.themepick-opt').forEach(function(b){
    b.addEventListener('click', function(e){
      if (e && e.stopPropagation) e.stopPropagation();
      applyTheme(b.getAttribute('data-theme-opt'), true);
      closeAllPickers(null);
      if (b.blur) b.blur();
    });
  });
  document.querySelectorAll('.langpick-opt').forEach(function(b){
    b.addEventListener('click', function(){
      closeAllPickers(null);
      if (b.blur) b.blur();
    });
  });
  if (!window._pickerDocBound){
    window._pickerDocBound = true;
    document.addEventListener('click', function(e){
      if (!findPickerBox(e && e.target)) closeAllPickers(null);
    });
    document.addEventListener('keydown', function(e){
      if (!e || e.key !== 'Escape') return;
      var boxes = allPickerBoxes();
      for (var i = 0; i < boxes.length; i++){
        var box = boxes[i];
        if (box.classList && box.classList.contains('open')){
          setPickerOpen(box, false);
          var btn = box.querySelector ? (box.querySelector('.themepick-btn') || box.querySelector('.langpick-btn')) : null;
          if (btn && btn.focus) btn.focus();
        }
      }
    });
  }
})();
`;

/* Pure-JS ISO/IEC 18004 QR encoder (Byte mode, EC Level L, Versions 1-10, max 271 UTF-8 bytes).
 * Shared directly between Worker exports (for unit tests) and inline page scripts via toString(). */
function encodeQrMatrix(text) {
  var s = String(text == null ? '' : text);
  if (!s) return null;
  var bytes = [];
  for (var i = 0; i < s.length; i++) {
    var c = s.charCodeAt(i);
    if (c < 0x80) bytes.push(c);
    else if (c < 0x800) {
      bytes.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
    } else if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
      var c2 = s.charCodeAt(++i);
      var cp = 0x10000 + (((c & 0x3ff) << 10) | (c2 & 0x3ff));
      bytes.push(
        0xf0 | (cp >> 18),
        0x80 | ((cp >> 12) & 0x3f),
        0x80 | ((cp >> 6) & 0x3f),
        0x80 | (cp & 0x3f)
      );
    } else {
      bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
  }
  var SPECS = [
    null,
    [19, 7, 1, 19, 0, 0, [], 0],
    [34, 10, 1, 34, 0, 0, [6, 18], 7],
    [55, 15, 1, 55, 0, 0, [6, 22], 7],
    [80, 20, 1, 80, 0, 0, [6, 26], 7],
    [108, 26, 1, 108, 0, 0, [6, 30], 7],
    [136, 18, 2, 68, 0, 0, [6, 34], 7],
    [156, 20, 2, 78, 0, 0, [6, 22, 38], 0],
    [194, 24, 2, 97, 0, 0, [6, 24, 42], 0],
    [232, 30, 2, 116, 0, 0, [6, 26, 46], 0],
    [274, 18, 2, 68, 2, 69, [6, 28, 50], 0]
  ];
  var ver = 0;
  for (var v = 1; v < SPECS.length; v++) {
    var lenBits = v >= 10 ? 16 : 8;
    var needed = Math.ceil((4 + lenBits + bytes.length * 8) / 8);
    if (needed <= SPECS[v][0]) { ver = v; break; }
  }
  if (!ver) return null;
  var sp = SPECS[ver];
  var totalData = sp[0], ecLen = sp[1], g1B = sp[2], g1D = sp[3], g2B = sp[4], g2D = sp[5], align = sp[6], remBits = sp[7];
  var bits = [];
  var pushBits = function (val, n) {
    for (var k = n - 1; k >= 0; k--) bits.push((val >> k) & 1);
  };
  pushBits(4, 4);
  pushBits(bytes.length, ver >= 10 ? 16 : 8);
  for (var bi = 0; bi < bytes.length; bi++) pushBits(bytes[bi], 8);
  var maxBits = totalData * 8;
  var term = Math.min(4, maxBits - bits.length);
  pushBits(0, term);
  while (bits.length % 8 !== 0) bits.push(0);
  var data = [];
  for (var di = 0; di < bits.length; di += 8) {
    var bv = 0;
    for (var bj = 0; bj < 8; bj++) bv = (bv << 1) | bits[di + bj];
    data.push(bv);
  }
  var padToggle = 0;
  while (data.length < totalData) {
    data.push(padToggle ? 0x11 : 0xec);
    padToggle ^= 1;
  }
  var EXP = new Array(512), LOG = new Array(256);
  var x = 1;
  for (var gi = 0; gi < 255; gi++) {
    EXP[gi] = x;
    EXP[gi + 255] = x;
    LOG[x] = gi;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  var gfMul = function (a, b) {
    return (a && b) ? EXP[LOG[a] + LOG[b]] : 0;
  };
  var rsGen = function (deg) {
    var poly = [1];
    for (var pi = 0; pi < deg; pi++) {
      var next = new Array(poly.length + 1);
      for (var ni = 0; ni < next.length; ni++) next[ni] = 0;
      var root = EXP[pi];
      for (var pj = 0; pj < poly.length; pj++) {
        next[pj] ^= poly[pj];
        next[pj + 1] ^= gfMul(poly[pj], root);
      }
      poly = next;
    }
    return poly;
  };
  var rsEncode = function (block, nEc) {
    var gen = rsGen(nEc);
    var rem = new Array(nEc);
    for (var ri = 0; ri < nEc; ri++) rem[ri] = 0;
    for (var idx = 0; idx < block.length; idx++) {
      var factor = block[idx] ^ rem[0];
      rem.shift();
      rem.push(0);
      if (factor) {
        for (var gj = 0; gj < nEc; gj++) rem[gj] ^= gfMul(gen[gj + 1], factor);
      }
    }
    return rem;
  };
  var dataBlocks = [], ecBlocks = [], off = 0;
  for (var b1 = 0; b1 < g1B; b1++) {
    var blk1 = data.slice(off, off + g1D);
    off += g1D;
    dataBlocks.push(blk1);
    ecBlocks.push(rsEncode(blk1, ecLen));
  }
  for (var b2 = 0; b2 < g2B; b2++) {
    var blk2 = data.slice(off, off + g2D);
    off += g2D;
    dataBlocks.push(blk2);
    ecBlocks.push(rsEncode(blk2, ecLen));
  }
  var stream = [];
  var maxD = Math.max(g1D, g2D);
  for (var col = 0; col < maxD; col++) {
    for (var rb = 0; rb < dataBlocks.length; rb++) {
      if (col < dataBlocks[rb].length) stream.push(dataBlocks[rb][col]);
    }
  }
  for (var ec = 0; ec < ecLen; ec++) {
    for (var eb = 0; eb < ecBlocks.length; eb++) stream.push(ecBlocks[eb][ec]);
  }
  var finalBits = [];
  for (var si = 0; si < stream.length; si++) {
    for (var sb = 7; sb >= 0; sb--) finalBits.push((stream[si] >> sb) & 1);
  }
  for (var rbi = 0; rbi < remBits; rbi++) finalBits.push(0);
  var size = ver * 4 + 17;
  var mat = new Array(size), isFunc = new Array(size);
  for (var r = 0; r < size; r++) {
    mat[r] = new Array(size);
    isFunc[r] = new Array(size);
    for (var cc = 0; cc < size; cc++) { mat[r][cc] = 0; isFunc[r][cc] = false; }
  }
  var setFunc = function (r0, c0, val) {
    if (r0 < 0 || c0 < 0 || r0 >= size || c0 >= size) return;
    mat[r0][c0] = val ? 1 : 0;
    isFunc[r0][c0] = true;
  };
  var placeFinder = function (r0, c0) {
    for (var dr = -1; dr <= 7; dr++) {
      for (var dc = -1; dc <= 7; dc++) {
        var dark = (dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6) &&
          (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
        setFunc(r0 + dr, c0 + dc, dark);
      }
    }
  };
  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);
  for (var t = 8; t < size - 8; t++) {
    setFunc(6, t, t % 2 === 0);
    setFunc(t, 6, t % 2 === 0);
  }
  for (var ai = 0; ai < align.length; ai++) {
    for (var aj = 0; aj < align.length; aj++) {
      var ar = align[ai], ac = align[aj];
      if (isFunc[ar][ac]) continue;
      for (var adr = -2; adr <= 2; adr++) {
        for (var adc = -2; adc <= 2; adc++) {
          setFunc(ar + adr, ac + adc, Math.max(Math.abs(adr), Math.abs(adc)) !== 1);
        }
      }
    }
  }
  setFunc(4 * ver + 9, 8, 1);
  for (var fi = 0; fi <= 8; fi++) {
    if (fi !== 6) {
      setFunc(8, fi, 0);
      setFunc(fi, 8, 0);
    }
  }
  for (var fj = 0; fj < 8; fj++) setFunc(8, size - 1 - fj, 0);
  for (var fk = 0; fk < 7; fk++) setFunc(size - 1 - fk, 8, 0);
  if (ver >= 7) {
    var vrem = ver;
    for (var vi = 0; vi < 12; vi++) vrem = (vrem << 1) ^ (((vrem >> 11) & 1) ? 0x1f25 : 0);
    var vbits = (ver << 12) | vrem;
    for (var vidx = 0; vidx < 18; vidx++) {
      var vbit = (vbits >> vidx) & 1;
      var vr = Math.floor(vidx / 3);
      var vc = (vidx % 3) + size - 11;
      setFunc(vr, vc, vbit);
      setFunc(vc, vr, vbit);
    }
  }
  var bitPos = 0, upward = true;
  for (var colR = size - 1; colR >= 1; colR -= 2) {
    if (colR === 6) colR = 5;
    for (var step = 0; step < size; step++) {
      var rr = upward ? (size - 1 - step) : step;
      for (var dx = 0; dx < 2; dx++) {
        var cc2 = colR - dx;
        if (!isFunc[rr][cc2]) {
          mat[rr][cc2] = bitPos < finalBits.length ? finalBits[bitPos++] : 0;
        }
      }
    }
    upward = !upward;
  }
  var maskFn = function (m, rr2, cc3) {
    if (m === 0) return (rr2 + cc3) % 2 === 0;
    if (m === 1) return rr2 % 2 === 0;
    if (m === 2) return cc3 % 3 === 0;
    if (m === 3) return (rr2 + cc3) % 3 === 0;
    if (m === 4) return (Math.floor(rr2 / 2) + Math.floor(cc3 / 3)) % 2 === 0;
    if (m === 5) return ((rr2 * cc3) % 2) + ((rr2 * cc3) % 3) === 0;
    if (m === 6) return (((rr2 * cc3) % 2) + ((rr2 * cc3) % 3)) % 2 === 0;
    return (((rr2 + cc3) % 2) + ((rr2 * cc3) % 3)) % 2 === 0;
  };
  var writeFormat = function (grid, m) {
    var fmtData = (1 << 3) | m;
    var rem = fmtData;
    for (var k = 0; k < 10; k++) rem = (rem << 1) ^ (((rem >> 9) & 1) ? 0x537 : 0);
    var fbits = ((fmtData << 10) | rem) ^ 0x5412;
    for (var i1 = 0; i1 <= 5; i1++) grid[8][i1] = (fbits >> (14 - i1)) & 1;
    grid[8][7] = (fbits >> 8) & 1;
    grid[8][8] = (fbits >> 7) & 1;
    grid[7][8] = (fbits >> 6) & 1;
    for (var i2 = 0; i2 <= 5; i2++) grid[5 - i2][8] = (fbits >> (5 - i2)) & 1;
    for (var i3 = 0; i3 <= 6; i3++) grid[size - 1 - i3][8] = (fbits >> (14 - i3)) & 1;
    for (var i4 = 0; i4 <= 7; i4++) grid[8][size - 8 + i4] = (fbits >> (7 - i4)) & 1;
    grid[4 * ver + 9][8] = 1;
  };
  var penalty = function (grid) {
    var score = 0;
    var linePenalty = function (len) { return len >= 5 ? (len - 2) : 0; };
    for (var r1 = 0; r1 < size; r1++) {
      var runR = 1, runC = 1;
      for (var c1 = 1; c1 < size; c1++) {
        if (grid[r1][c1] === grid[r1][c1 - 1]) runR++;
        else { score += linePenalty(runR); runR = 1; }
        if (grid[c1][r1] === grid[c1 - 1][r1]) runC++;
        else { score += linePenalty(runC); runC = 1; }
      }
      score += linePenalty(runR) + linePenalty(runC);
    }
    for (var r2 = 0; r2 < size - 1; r2++) {
      for (var c2 = 0; c2 < size - 1; c2++) {
        var sum = grid[r2][c2] + grid[r2][c2 + 1] + grid[r2 + 1][c2] + grid[r2 + 1][c2 + 1];
        if (sum === 0 || sum === 4) score += 3;
      }
    }
    var p1 = '10111010000', p2 = '00001011101';
    for (var r3 = 0; r3 < size; r3++) {
      var sr = '', sc = '';
      for (var c3 = 0; c3 < size; c3++) { sr += grid[r3][c3]; sc += grid[c3][r3]; }
      for (var idx = 0; idx <= size - 11; idx++) {
        var subR = sr.slice(idx, idx + 11), subC = sc.slice(idx, idx + 11);
        if (subR === p1 || subR === p2) score += 40;
        if (subC === p1 || subC === p2) score += 40;
      }
    }
    var darkCount = 0;
    for (var r4 = 0; r4 < size; r4++) {
      for (var c4 = 0; c4 < size; c4++) darkCount += grid[r4][c4];
    }
    var pct = (darkCount * 100) / (size * size);
    score += Math.floor(Math.abs(pct - 50) / 5) * 10;
    return score;
  };
  var bestMat = null, bestScore = 1e9;
  for (var m = 0; m < 8; m++) {
    var cand = new Array(size);
    for (var mr = 0; mr < size; mr++) {
      cand[mr] = new Array(size);
      for (var mc = 0; mc < size; mc++) {
        cand[mr][mc] = isFunc[mr][mc] ? mat[mr][mc] : (mat[mr][mc] ^ (maskFn(m, mr, mc) ? 1 : 0));
      }
    }
    writeFormat(cand, m);
    var sc2 = penalty(cand);
    if (sc2 < bestScore) { bestScore = sc2; bestMat = cand; }
  }
  return bestMat;
}

function qrMatrixToSvg(mat) {
  if (!mat || !mat.length) return '';
  var q = 4, n = mat.length, total = n + q * 2, d = '';
  for (var r = 0; r < n; r++) {
    var row = mat[r], c = 0;
    while (c < n) {
      if (row[c]) {
        var start = c;
        while (c < n && row[c]) c++;
        d += 'M' + (start + q) + ' ' + (r + q) + 'h' + (c - start) + 'v1h-' + (c - start) + 'z';
      } else c++;
    }
  }
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + total + ' ' + total + '" shape-rendering="crispEdges" role="img" aria-label="QR Code">' +
    '<rect width="' + total + '" height="' + total + '" fill="#ffffff"/>' +
    '<path fill="#0f172a" d="' + d + '"/></svg>';
}

function qrSvgFromText(text) {
  return qrMatrixToSvg(encodeQrMatrix(text));
}

/* Static inline QR script (must stay a string literal — never use fn.toString(),
 * because Wrangler/esbuild keepNames injects __name() calls that do not exist in browsers). */
const QR_SVG_JS = `
function encodeQrMatrix(text){
  var s = String(text == null ? '' : text);
  if (!s) return null;
  var bytes = [];
  for (var i = 0; i < s.length; i++) {
    var c = s.charCodeAt(i);
    if (c < 0x80) bytes.push(c);
    else if (c < 0x800) { bytes.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f)); }
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
      var c2 = s.charCodeAt(++i);
      var cp = 0x10000 + (((c & 0x3ff) << 10) | (c2 & 0x3ff));
      bytes.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    } else { bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f)); }
  }
  var SPECS = [
    null,
    [19, 7, 1, 19, 0, 0, [], 0],
    [34, 10, 1, 34, 0, 0, [6, 18], 7],
    [55, 15, 1, 55, 0, 0, [6, 22], 7],
    [80, 20, 1, 80, 0, 0, [6, 26], 7],
    [108, 26, 1, 108, 0, 0, [6, 30], 7],
    [136, 18, 2, 68, 0, 0, [6, 34], 7],
    [156, 20, 2, 78, 0, 0, [6, 22, 38], 0],
    [194, 24, 2, 97, 0, 0, [6, 24, 42], 0],
    [232, 30, 2, 116, 0, 0, [6, 26, 46], 0],
    [274, 18, 2, 68, 2, 69, [6, 28, 50], 0]
  ];
  var ver = 0;
  for (var v = 1; v < SPECS.length; v++) {
    var lenBits = v >= 10 ? 16 : 8;
    if (Math.ceil((4 + lenBits + bytes.length * 8) / 8) <= SPECS[v][0]) { ver = v; break; }
  }
  if (!ver) return null;
  var sp = SPECS[ver];
  var totalData = sp[0], ecLen = sp[1], g1B = sp[2], g1D = sp[3], g2B = sp[4], g2D = sp[5], align = sp[6], remBits = sp[7];
  var bits = [];
  function pushBits(val, n){ for (var k = n - 1; k >= 0; k--) bits.push((val >> k) & 1); }
  pushBits(4, 4);
  pushBits(bytes.length, ver >= 10 ? 16 : 8);
  for (var bi = 0; bi < bytes.length; bi++) pushBits(bytes[bi], 8);
  pushBits(0, Math.min(4, totalData * 8 - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);
  var data = [];
  for (var di = 0; di < bits.length; di += 8) {
    var bv = 0;
    for (var bj = 0; bj < 8; bj++) bv = (bv << 1) | bits[di + bj];
    data.push(bv);
  }
  var padToggle = 0;
  while (data.length < totalData) { data.push(padToggle ? 0x11 : 0xec); padToggle ^= 1; }
  var EXP = new Array(512), LOG = new Array(256), x = 1;
  for (var gi = 0; gi < 255; gi++) { EXP[gi] = x; EXP[gi + 255] = x; LOG[x] = gi; x <<= 1; if (x & 0x100) x ^= 0x11d; }
  function gfMul(a, b){ return (a && b) ? EXP[LOG[a] + LOG[b]] : 0; }
  function rsGen(deg){
    var poly = [1];
    for (var pi = 0; pi < deg; pi++) {
      var next = new Array(poly.length + 1);
      for (var ni = 0; ni < next.length; ni++) next[ni] = 0;
      for (var pj = 0; pj < poly.length; pj++) { next[pj] ^= poly[pj]; next[pj + 1] ^= gfMul(poly[pj], EXP[pi]); }
      poly = next;
    }
    return poly;
  }
  function rsEncode(block, nEc){
    var gen = rsGen(nEc), rem = new Array(nEc);
    for (var ri = 0; ri < nEc; ri++) rem[ri] = 0;
    for (var idx = 0; idx < block.length; idx++) {
      var factor = block[idx] ^ rem[0];
      rem.shift(); rem.push(0);
      if (factor) { for (var gj = 0; gj < nEc; gj++) rem[gj] ^= gfMul(gen[gj + 1], factor); }
    }
    return rem;
  }
  var dataBlocks = [], ecBlocks = [], off = 0;
  for (var b1 = 0; b1 < g1B; b1++) { var blk1 = data.slice(off, off + g1D); off += g1D; dataBlocks.push(blk1); ecBlocks.push(rsEncode(blk1, ecLen)); }
  for (var b2 = 0; b2 < g2B; b2++) { var blk2 = data.slice(off, off + g2D); off += g2D; dataBlocks.push(blk2); ecBlocks.push(rsEncode(blk2, ecLen)); }
  var stream = [], maxD = Math.max(g1D, g2D);
  for (var col = 0; col < maxD; col++) { for (var rb = 0; rb < dataBlocks.length; rb++) { if (col < dataBlocks[rb].length) stream.push(dataBlocks[rb][col]); } }
  for (var ec = 0; ec < ecLen; ec++) { for (var eb = 0; eb < ecBlocks.length; eb++) stream.push(ecBlocks[eb][ec]); }
  var finalBits = [];
  for (var si = 0; si < stream.length; si++) { for (var sb = 7; sb >= 0; sb--) finalBits.push((stream[si] >> sb) & 1); }
  for (var rbi = 0; rbi < remBits; rbi++) finalBits.push(0);
  var size = ver * 4 + 17, mat = new Array(size), isFunc = new Array(size);
  for (var r = 0; r < size; r++) {
    mat[r] = new Array(size); isFunc[r] = new Array(size);
    for (var cc = 0; cc < size; cc++) { mat[r][cc] = 0; isFunc[r][cc] = false; }
  }
  function setFunc(r0, c0, val){ if (r0 < 0 || c0 < 0 || r0 >= size || c0 >= size) return; mat[r0][c0] = val ? 1 : 0; isFunc[r0][c0] = true; }
  function placeFinder(r0, c0){
    for (var dr = -1; dr <= 7; dr++) {
      for (var dc = -1; dc <= 7; dc++) {
        setFunc(r0 + dr, c0 + dc, (dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6) && (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4)));
      }
    }
  }
  placeFinder(0, 0); placeFinder(0, size - 7); placeFinder(size - 7, 0);
  for (var t = 8; t < size - 8; t++) { setFunc(6, t, t % 2 === 0); setFunc(t, 6, t % 2 === 0); }
  for (var ai = 0; ai < align.length; ai++) {
    for (var aj = 0; aj < align.length; aj++) {
      var ar = align[ai], ac = align[aj];
      if (isFunc[ar][ac]) continue;
      for (var adr = -2; adr <= 2; adr++) { for (var adc = -2; adc <= 2; adc++) setFunc(ar + adr, ac + adc, Math.max(Math.abs(adr), Math.abs(adc)) !== 1); }
    }
  }
  setFunc(4 * ver + 9, 8, 1);
  for (var fi = 0; fi <= 8; fi++) { if (fi !== 6) { setFunc(8, fi, 0); setFunc(fi, 8, 0); } }
  for (var fj = 0; fj < 8; fj++) setFunc(8, size - 1 - fj, 0);
  for (var fk = 0; fk < 7; fk++) setFunc(size - 1 - fk, 8, 0);
  if (ver >= 7) {
    var vrem = ver;
    for (var vi = 0; vi < 12; vi++) vrem = (vrem << 1) ^ (((vrem >> 11) & 1) ? 0x1f25 : 0);
    var vbits = (ver << 12) | vrem;
    for (var vidx = 0; vidx < 18; vidx++) {
      var vbit = (vbits >> vidx) & 1, vr = Math.floor(vidx / 3), vc = (vidx % 3) + size - 11;
      setFunc(vr, vc, vbit); setFunc(vc, vr, vbit);
    }
  }
  var bitPos = 0, upward = true;
  for (var colR = size - 1; colR >= 1; colR -= 2) {
    if (colR === 6) colR = 5;
    for (var step = 0; step < size; step++) {
      var rr = upward ? (size - 1 - step) : step;
      for (var dx = 0; dx < 2; dx++) {
        var cc2 = colR - dx;
        if (!isFunc[rr][cc2]) mat[rr][cc2] = bitPos < finalBits.length ? finalBits[bitPos++] : 0;
      }
    }
    upward = !upward;
  }
  function maskFn(m, rr2, cc3){
    if (m === 0) return (rr2 + cc3) % 2 === 0;
    if (m === 1) return rr2 % 2 === 0;
    if (m === 2) return cc3 % 3 === 0;
    if (m === 3) return (rr2 + cc3) % 3 === 0;
    if (m === 4) return (Math.floor(rr2 / 2) + Math.floor(cc3 / 3)) % 2 === 0;
    if (m === 5) return ((rr2 * cc3) % 2) + ((rr2 * cc3) % 3) === 0;
    if (m === 6) return (((rr2 * cc3) % 2) + ((rr2 * cc3) % 3)) % 2 === 0;
    return (((rr2 + cc3) % 2) + ((rr2 * cc3) % 3)) % 2 === 0;
  }
  function writeFormat(grid, m){
    var fmtData = (1 << 3) | m, rem = fmtData;
    for (var k = 0; k < 10; k++) rem = (rem << 1) ^ (((rem >> 9) & 1) ? 0x537 : 0);
    var fbits = ((fmtData << 10) | rem) ^ 0x5412;
    for (var i1 = 0; i1 <= 5; i1++) grid[8][i1] = (fbits >> (14 - i1)) & 1;
    grid[8][7] = (fbits >> 8) & 1; grid[8][8] = (fbits >> 7) & 1; grid[7][8] = (fbits >> 6) & 1;
    for (var i2 = 0; i2 <= 5; i2++) grid[5 - i2][8] = (fbits >> (5 - i2)) & 1;
    for (var i3 = 0; i3 <= 6; i3++) grid[size - 1 - i3][8] = (fbits >> (14 - i3)) & 1;
    for (var i4 = 0; i4 <= 7; i4++) grid[8][size - 8 + i4] = (fbits >> (7 - i4)) & 1;
    grid[4 * ver + 9][8] = 1;
  }
  function penalty(grid){
    var score = 0;
    function lineP(len){ return len >= 5 ? (len - 2) : 0; }
    for (var r1 = 0; r1 < size; r1++) {
      var runR = 1, runC = 1;
      for (var c1 = 1; c1 < size; c1++) {
        if (grid[r1][c1] === grid[r1][c1 - 1]) runR++; else { score += lineP(runR); runR = 1; }
        if (grid[c1][r1] === grid[c1 - 1][r1]) runC++; else { score += lineP(runC); runC = 1; }
      }
      score += lineP(runR) + lineP(runC);
    }
    for (var r2 = 0; r2 < size - 1; r2++) {
      for (var c2 = 0; c2 < size - 1; c2++) {
        var sum = grid[r2][c2] + grid[r2][c2 + 1] + grid[r2 + 1][c2] + grid[r2 + 1][c2 + 1];
        if (sum === 0 || sum === 4) score += 3;
      }
    }
    var p1 = '10111010000', p2 = '00001011101';
    for (var r3 = 0; r3 < size; r3++) {
      var sr = '', sc = '';
      for (var c3 = 0; c3 < size; c3++) { sr += grid[r3][c3]; sc += grid[c3][r3]; }
      for (var idx = 0; idx <= size - 11; idx++) {
        var subR = sr.slice(idx, idx + 11), subC = sc.slice(idx, idx + 11);
        if (subR === p1 || subR === p2) score += 40;
        if (subC === p1 || subC === p2) score += 40;
      }
    }
    var darkCount = 0;
    for (var r4 = 0; r4 < size; r4++) { for (var c4 = 0; c4 < size; c4++) darkCount += grid[r4][c4]; }
    score += Math.floor(Math.abs((darkCount * 100) / (size * size) - 50) / 5) * 10;
    return score;
  }
  var bestMat = null, bestScore = 1e9;
  for (var m = 0; m < 8; m++) {
    var cand = new Array(size);
    for (var mr = 0; mr < size; mr++) {
      cand[mr] = new Array(size);
      for (var mc = 0; mc < size; mc++) cand[mr][mc] = isFunc[mr][mc] ? mat[mr][mc] : (mat[mr][mc] ^ (maskFn(m, mr, mc) ? 1 : 0));
    }
    writeFormat(cand, m);
    var sc2 = penalty(cand);
    if (sc2 < bestScore) { bestScore = sc2; bestMat = cand; }
  }
  return bestMat;
}
function qrMatrixToSvg(mat){
  if (!mat || !mat.length) return '';
  var q = 4, n = mat.length, total = n + q * 2, d = '';
  for (var r = 0; r < n; r++) {
    var row = mat[r], c = 0;
    while (c < n) {
      if (row[c]) {
        var start = c;
        while (c < n && row[c]) c++;
        d += 'M' + (start + q) + ' ' + (r + q) + 'h' + (c - start) + 'v1h-' + (c - start) + 'z';
      } else c++;
    }
  }
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + total + ' ' + total + '" shape-rendering="crispEdges" role="img" aria-label="QR Code"><rect width="' + total + '" height="' + total + '" fill="#ffffff"/><path fill="#0f172a" d="' + d + '"/></svg>';
}
function renderQrSvg(t){ return qrMatrixToSvg(encodeQrMatrix(t)); }
`;

/* ======================= Shared utilities ======================= */

function bytesToB64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function b64ToBytes(b64) {
  let s = b64.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4 !== 0) s += '=';
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function b64Encode(str) {
  return bytesToB64(new TextEncoder().encode(str));
}

function b64Decode(str) {
  try {
    return new TextDecoder().decode(b64ToBytes(str));
  } catch (e) {
    return null;
  }
}

/* Safe URI-component decode: tolerates non-standard percent signs (e.g. "50%off",
 * "100%off"), so a URIError cannot drop the whole node. */
function safeDecode(s) {
  if (!s) return '';
  try {
    return decodeURIComponent(s);
  } catch (e) {
    try {
      return decodeURIComponent(s.replace(/%(?![0-9A-Fa-f]{2})/g, '%25'));
    } catch (e2) {
      return s;
    }
  }
}

function splitHostPort(hp) {
  hp = (hp || '').trim();
  if (!hp) return ['', 0];
  let server = hp, port = 0;
  if (hp.startsWith('[')) {
    const m = hp.match(/^\[([^\]]+)\](?::(\d+))?$/);
    if (m) { server = m[1]; port = m[2] ? Number(m[2]) : 0; }
  } else {
    const i = hp.lastIndexOf(':');
    if (i === 0) return ['', 0];
    if (i > 0) { server = hp.slice(0, i); port = Number(hp.slice(i + 1)) || 0; }
  }
  return [server, port];
}

function parseQuery(q) {
  const out = {};
  if (!q) return out;
  for (const part of q.split('&')) {
    if (!part) continue;
    const i = part.indexOf('=');
    if (i === -1) out[safeDecode(part)] = '';
    else out[safeDecode(part.slice(0, i))] = safeDecode(part.slice(i + 1));
  }
  return out;
}

function isCJK(s) { return /[\u4e00-\u9fff]/.test(s); }

function escapeRegExp(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

/* FNV-1a hash: used for cache keys / fingerprints so sensitive values never appear
 * in plain text inside a cache key. */
function hashStr(s) {
  let h = 2166136261;
  const str = String(s);
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h.toString(36);
}

/* Private / reserved IPv4 check, used by URL safety validation. */
function isPrivateIpv4(ip) {
  const p = ip.split('.').map(Number);
  if (p.length !== 4 || p.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  return p[0] === 0 || p[0] === 10 || p[0] === 127 ||
    (p[0] === 100 && p[1] >= 64 && p[1] <= 127) ||
    (p[0] === 169 && p[1] === 254) ||
    (p[0] === 172 && p[1] >= 16 && p[1] <= 31) ||
    (p[0] === 192 && p[1] === 168) ||
    (p[0] === 192 && p[1] === 0 && (p[2] === 0 || p[2] === 2)) ||
    (p[0] === 198 && (p[1] === 18 || p[1] === 19)) || // 198.18.0.0/15 benchmark
    (p[0] === 198 && p[1] === 51 && p[2] === 100) || // TEST-NET-2
    (p[0] === 203 && p[1] === 0 && p[2] === 113) || // TEST-NET-3
    p[0] === 255 || p[0] >= 224; // 广播 + 组播
}

/* Cache handle: prefer ctx.caches when tests inject it, otherwise fall back to the
 * Cloudflare default cache. The Workers ExecutionContext has no .caches, which is why
 * caching never actually took effect in production before. */
const CACHE_KEY_BASE = 'https://c.invalid/';
function getCache(ctx) {
  if (ctx && ctx.caches) return ctx.caches;
  if (typeof caches !== 'undefined' && caches.default) {
    return {
      match: async (k) => caches.default.match(new Request(CACHE_KEY_BASE + encodeURIComponent(k))),
      put: async (k, resp) => { await caches.default.put(new Request(CACHE_KEY_BASE + encodeURIComponent(k)), resp); },
    };
  }
  return null;
}

/* ======================= Region table ======================= */
/* Keywords commonly found in node names. Latin keywords use word-boundary matching so
 * numeric suffixes such as jp2 / us1 still match. */

const REGION_TABLE = [
  { name: '香港', keys: ['香港', 'hong kong', 'hongkong', 'hkg', 'hk'] },
  { name: '台湾', keys: ['台湾', '臺湾', '台北', '台中', '高雄', '新北', 'taiwan', 'taipei', 'tw'] },
  { name: '日本', keys: ['东京', '東京', '大阪', '名古屋', '冲绳', '沖縄', '日本', 'tokyo', 'osaka', 'nagoya', 'japan', 'jp'] },
  { name: '新加坡', keys: ['新加坡', '星加坡', 'singapore', 'singpore', 'sg'] },
  { name: '美国', keys: ['洛杉矶', '聖何塞', '圣何塞', '西雅图', '硅谷', '纽约', '圣克拉拉', '达拉斯', '芝加哥', '丹佛', '迈阿密', '凤凰城', '美国', 'los angeles', 'san jose', 'seattle', 'silicon', 'new york', 'dallas', 'chicago', 'denver', 'miami', 'united states', 'usa', 'us'] },
  { name: '韩国', keys: ['首尔', '首爾', '韩国', '韓國', '南韩', 'seoul', 'korea', 'kr'] },
  { name: '英国', keys: ['伦敦', '倫敦', '英国', '英國', 'london', 'united kingdom', 'uk', 'gb'] },
  { name: '德国', keys: ['法兰克福', '法蘭克福', '德国', '德國', 'frankfurt', 'germany', 'de'] },
  { name: '法国', keys: ['巴黎', '法国', '法國', 'paris', 'france', 'fr'] },
  { name: '荷兰', keys: ['阿姆斯特丹', '荷兰', '荷蘭', 'amsterdam', 'netherlands', 'nl'] },
  { name: '俄罗斯', keys: ['莫斯科', '俄罗斯', '俄羅斯', '俄国', '俄國', 'moscow', 'russia', 'ru'] },
  { name: '加拿大', keys: ['温哥华', '溫哥華', '多伦多', '多倫多', '加拿大', 'vancouver', 'toronto', 'canada', 'ca'] },
  { name: '澳大利亚', keys: ['悉尼', '雪梨', '墨尔本', '墨爾本', '澳洲', '澳大利亚', '澳大利亞', 'sydney', 'melbourne', 'australia', 'au'] },
  { name: '马来西亚', keys: ['吉隆坡', '马来西亚', '馬來西亞', '马来', '馬來', 'kuala lumpur', 'malaysia', 'my'] },
  { name: '泰国', keys: ['曼谷', '泰国', '泰國', 'bangkok', 'thailand', 'th'] },
  { name: '越南', keys: ['河内', '河內', '胡志明', '越南', 'hanoi', 'ho chi minh', 'vietnam', 'vn'] },
  { name: '印度', keys: ['孟买', '孟買', '印度', 'mumbai', 'india', 'in'] },
  { name: '印尼', keys: ['印度尼西亚', '印度尼西亞', '印尼', 'indonesia', 'id'] },
  { name: '菲律宾', keys: ['马尼拉', '馬尼拉', '菲律宾', '菲律賓', 'manila', 'philippines', 'ph'] },
  { name: '土耳其', keys: ['伊斯坦布尔', '伊斯坦布爾', '土耳其', 'istanbul', 'turkey', 'tr'] },
  { name: '阿联酋', keys: ['迪拜', '阿联酋', '阿聯酋', 'dubai', 'uae', 'ae'] },
  { name: '巴西', keys: ['圣保罗', '聖保羅', '巴西', 'sao paulo', 'brazil', 'br'] },
  { name: '瑞典', keys: ['斯德哥尔摩', '斯德哥爾摩', '瑞典', 'stockholm', 'sweden', 'se'] },
  { name: '芬兰', keys: ['赫尔辛基', '赫爾辛基', '芬兰', '芬蘭', 'helsinki', 'finland', 'fi'] },
  { name: '波兰', keys: ['华沙', '華沙', '波兰', '波蘭', 'warsaw', 'poland', 'pl'] },
  { name: '意大利', keys: ['米兰', '米蘭', '意大利', '義大利', 'milan', 'italy', 'it'] },
  { name: '西班牙', keys: ['马德里', '西班牙', 'madrid', 'spain', 'es'] },
  { name: '乌克兰', keys: ['基辅', '基輔', '乌克兰', '烏克蘭', 'kyiv', 'kiev', 'ukraine', 'ua'] },
  { name: '南非', keys: ['约翰内斯堡', '南非', 'johannesburg', 'south africa', 'za'] },
];

const REGION_PRIORITY = ['香港', '台湾', '日本', '新加坡', '美国', '韩国', '英国', '其他'];

/* Region -> flag emoji, used as a node-name prefix (can be disabled). */
const REGION_EMOJI = {
  '香港': '🇭🇰', '台湾': '🇹🇼', '日本': '🇯🇵', '新加坡': '🇸🇬',
  '美国': '🇺🇸', '韩国': '🇰🇷', '英国': '🇬🇧', '德国': '🇩🇪',
  '法国': '🇫🇷', '荷兰': '🇳🇱', '俄罗斯': '🇷🇺', '加拿大': '🇨🇦',
  '澳大利亚': '🇦🇺', '马来西亚': '🇲🇾', '泰国': '🇹🇭', '越南': '🇻🇳',
  '印度': '🇮🇳', '印尼': '🇮🇩', '菲律宾': '🇵🇭', '土耳其': '🇹🇷',
  '阿联酋': '🇦🇪', '巴西': '🇧🇷', '瑞典': '🇸🇪', '芬兰': '🇫🇮',
  '波兰': '🇵🇱', '意大利': '🇮🇹', '西班牙': '🇪🇸', '乌克兰': '🇺🇦',
  '南非': '🇿🇦', '其他': '🌐',
};

/* ======================= Protocol parsing ======================= */

function parseVless(line) {
  const rest = line.slice('vless://'.length);
  const hash = rest.indexOf('#');
  const name = hash >= 0 ? safeDecode(rest.slice(hash + 1)) : '';
  const auth = hash >= 0 ? rest.slice(0, hash) : rest;
  const qIdx = auth.indexOf('?');
  const params = parseQuery(qIdx >= 0 ? auth.slice(qIdx + 1) : '');
  const base = qIdx >= 0 ? auth.slice(0, qIdx) : auth;
  const at = base.lastIndexOf('@');
  const uuid = at >= 0 ? base.slice(0, at) : '';
  const [server, port] = splitHostPort(at >= 0 ? base.slice(at + 1) : base);
  return {
    type: 'vless', name, server, port: port || 443, uuid,
    network: params.type || 'tcp', security: params.security || 'none',
    sni: params.sni || '', fp: params.fp || '', flow: params.flow || '',
    host: params.host || '', path: params.path || '', headerType: params.headerType || '',
    serviceName: params.serviceName || '', pbk: params.pbk || params.publickey || params.publicKey || '', sid: params.sid || params.shortid || params.shortId || '',
    alpn: params.alpn || '', allowInsecure: params.allowInsecure === '1' || params.allowInsecure === 'true',
    encryption: params.encryption || 'none', raw: line,
  };
}

function parseVmess(line) {
  const payload = line.slice('vmess://'.length);
  const jsonStr = b64Decode(payload);
  if (!jsonStr) return null;
  let o;
  try { o = JSON.parse(jsonStr); } catch (e) { return null; }
  return {
    type: 'vmess', name: o.ps || '', server: o.add || '', port: Number(o.port) || 0,
    uuid: o.id || '', alterId: o.aid ?? 0, security: o.scy || o.security || 'auto',
    network: o.net || 'tcp', headerType: o.type || 'none', host: o.host || '',
    path: o.path || '', tls: o.tls === 'tls' || o.tls === true || o.tls === '1' || o.tls === 'true', sni: o.sni || '',
    alpn: o.alpn || '', fp: o.fp || '', flow: o.flow || '', raw: line,
  };
}

function parseSS(line) {
  let rest = line.slice('ss://'.length);
  const hash = rest.indexOf('#');
  const name = hash >= 0 ? safeDecode(rest.slice(hash + 1)) : '';
  rest = hash >= 0 ? rest.slice(0, hash) : rest;
  let plugin = '';
  const qIdx = rest.indexOf('?');
  if (qIdx >= 0) {
    const qs = parseQuery(rest.slice(qIdx + 1));
    plugin = qs.plugin || '';
    rest = rest.slice(0, qIdx);
  }
  const at = rest.lastIndexOf('@');
  if (at >= 0) {
    const [server, port] = splitHostPort(rest.slice(at + 1));
    const dec = b64Decode(rest.slice(0, at)) || '';
    const c = dec.includes(':') ? dec.split(':') : [dec, ''];
    return { type: 'ss', name, server, port: port || 0, method: c[0] || '', password: c.slice(1).join(':'), plugin, raw: line };
  }
  const dec = b64Decode(rest);
  if (!dec) return null;
  const at2 = dec.lastIndexOf('@');
  const userinfo = at2 >= 0 ? dec.slice(0, at2) : dec;
  const [server, port] = at2 >= 0 ? splitHostPort(dec.slice(at2 + 1)) : ['', 0];
  const c = userinfo.split(':');
  return { type: 'ss', name, server, port, method: c[0] || '', password: c.slice(1).join(':'), plugin, raw: line };
}

function parseSSR(line) {
  const payload = line.slice('ssr://'.length);
  const dec = b64Decode(payload);
  if (!dec) return null;
  let core = dec, name = '';
  const hash = dec.indexOf('#');
  if (hash >= 0) { name = safeDecode(dec.slice(hash + 1)); core = dec.slice(0, hash); }
  const qIdx = core.indexOf('/?');
  const params = qIdx >= 0 ? parseQuery(core.slice(qIdx + 2)) : {};
  core = qIdx >= 0 ? core.slice(0, qIdx) : core;
  const parts = core.split(':');
  const [server, port, protocol, method, obfs, pwB64] = parts;
  let password = pwB64 ? (b64Decode(pwB64) || pwB64) : '';
  const remarks = params.remarks ? (b64Decode(params.remarks) || params.remarks) : name;
  return {
    type: 'ssr', name: remarks, server: server || '', port: Number(port) || 0,
    protocol: protocol || '', method: method || '', obfs: obfs || '', password,
    obfsparam: params.obfsparam ? (b64Decode(params.obfsparam) || params.obfsparam) : '',
    protoparam: params.protoparam ? (b64Decode(params.protoparam) || params.protoparam) : '',
    raw: line,
  };
}

function parseTrojan(line) {
  const rest = line.slice('trojan://'.length);
  const hash = rest.indexOf('#');
  const name = hash >= 0 ? safeDecode(rest.slice(hash + 1)) : '';
  const auth = hash >= 0 ? rest.slice(0, hash) : rest;
  const qIdx = auth.indexOf('?');
  const params = parseQuery(qIdx >= 0 ? auth.slice(qIdx + 1) : '');
  const base = qIdx >= 0 ? auth.slice(0, qIdx) : auth;
  const at = base.lastIndexOf('@');
  const password = at >= 0 ? base.slice(0, at) : '';
  const [server, port] = splitHostPort(at >= 0 ? base.slice(at + 1) : base);
  return {
    type: 'trojan', name, server, port: port || 443, password,
    network: params.type || 'tcp', sni: params.sni || '', allowInsecure: params.allowInsecure === '1' || params.allowInsecure === 'true',
    host: params.host || '', path: params.path || '', fp: params.fp || '', flow: params.flow || '',
    alpn: params.alpn || '', serviceName: params.serviceName || '', pbk: params.pbk || params.publickey || params.publicKey || '', sid: params.sid || params.shortid || params.shortId || '',
    security: params.security || 'tls', raw: line,
  };
}

function parseHysteria2(line) {
  let rest = line;
  if (rest.startsWith('hy2://')) rest = rest.slice('hy2://'.length);
  else if (rest.startsWith('hysteria2://')) rest = rest.slice('hysteria2://'.length);
  const hash = rest.indexOf('#');
  const name = hash >= 0 ? safeDecode(rest.slice(hash + 1)) : '';
  const auth = hash >= 0 ? rest.slice(0, hash) : rest;
  const qIdx = auth.indexOf('?');
  const params = parseQuery(qIdx >= 0 ? auth.slice(qIdx + 1) : '');
  const base = qIdx >= 0 ? auth.slice(0, qIdx) : auth;
  const at = base.lastIndexOf('@');
  const password = at >= 0 ? base.slice(0, at) : '';
  const [server, port] = splitHostPort(at >= 0 ? base.slice(at + 1) : base);
  return {
    type: 'hysteria2', name, server, port: port || 443, password,
    sni: params.sni || '', insecure: params.insecure === '1' || params.insecure === 'true',
    obfs: params.obfs || '', obfsPassword: params['obfs-password'] || params.obfsPassword || '',
    alpn: params.alpn || '', pinSHA256: params.pinSHA256 || params.pinSha256 || '',
    fingerprint: params.fingerprint || '', up: params.up || '', down: params.down || '', raw: line,
  };
}

function parseHysteria(line) {
  const rest = line.slice('hysteria://'.length);
  const hash = rest.indexOf('#');
  const name = hash >= 0 ? safeDecode(rest.slice(hash + 1)) : '';
  const auth = hash >= 0 ? rest.slice(0, hash) : rest;
  const qIdx = auth.indexOf('?');
  const params = parseQuery(qIdx >= 0 ? auth.slice(qIdx + 1) : '');
  const base = qIdx >= 0 ? auth.slice(0, qIdx) : auth;
  const at = base.lastIndexOf('@');
  let server, port;
  if (at >= 0) {
    [server, port] = splitHostPort(base.slice(at + 1));
  } else {
    [server, port] = splitHostPort(base);
    if (params.port) port = Number(params.port) || 0;
  }
  const authStr = at >= 0 ? base.slice(0, at) : (params.auth || params.auth_str || '');
  return {
    type: 'hysteria', name, server, port: port || 443, auth: authStr,
    up: params.up || '', down: params.down || '', obfs: params.obfs || '',
    alpn: params.alpn || '', sni: params.sni || '', insecure: params.insecure === '1' || params.insecure === 'true',
    protocol: params.protocol || 'udp', raw: line,
  };
}

function parseTuic(line) {
  const rest = line.slice('tuic://'.length);
  const hash = rest.indexOf('#');
  const name = hash >= 0 ? safeDecode(rest.slice(hash + 1)) : '';
  const auth = hash >= 0 ? rest.slice(0, hash) : rest;
  const qIdx = auth.indexOf('?');
  const params = parseQuery(qIdx >= 0 ? auth.slice(qIdx + 1) : '');
  const base = qIdx >= 0 ? auth.slice(0, qIdx) : auth;
  const at = base.lastIndexOf('@');
  const userinfo = at >= 0 ? base.slice(0, at) : '';
  const [server, port] = splitHostPort(at >= 0 ? base.slice(at + 1) : base);
  const c = userinfo.split(':');
  return {
    type: 'tuic', name, server, port: port || 443, uuid: c[0] || '', password: c.slice(1).join(':') || '',
    sni: params.sni || '', alpn: params.alpn || '', congestion: params.congestion_control || params.congestionControl || 'bbr',
    udpRelayMode: params.udp_relay_mode || params.udpRelayMode || 'native',
    insecure: params.allow_insecure === '1' || params.insecure === '1', raw: line,
  };
}

function parseAnyTLS(line) {
  const rest = line.slice('anytls://'.length);
  const hash = rest.indexOf('#');
  const name = hash >= 0 ? safeDecode(rest.slice(hash + 1)) : '';
  const auth = hash >= 0 ? rest.slice(0, hash) : rest;
  const qIdx = auth.indexOf('?');
  const params = parseQuery(qIdx >= 0 ? auth.slice(qIdx + 1) : '');
  const base = qIdx >= 0 ? auth.slice(0, qIdx) : auth;
  const at = base.lastIndexOf('@');
  const password = at >= 0 ? base.slice(0, at) : '';
  const [server, port] = splitHostPort(at >= 0 ? base.slice(at + 1) : base);
  return {
    type: 'anytls', name, server, port: port || 443, password,
    sni: params.sni || '', insecure: params.insecure === '1' || params.allowInsecure === '1',
    alpn: params.alpn || '', idle: params.idle || '', raw: line,
  };
}

function parseSimple(line) {
  const m = line.match(/^(socks5|socks|http):\/\/([^@]*)@([^#]+)#?(.*)$/);
  if (!m) return null;
  const [, scheme, userinfo, hostport, name] = m;
  const [server, port] = splitHostPort(hostport);
  const c = userinfo.split(':');
  return { type: scheme, name: safeDecode(name || ''), server, port, username: c[0] || '', password: c.slice(1).join(':'), raw: line };
}

function parseNodeLink(line) {
  if (!line) return null;
  line = line.trim();
  if (!line || line.startsWith('#') || line.startsWith('//')) return null;
  const scheme = line.split(':')[0].toLowerCase();
  try {
    switch (scheme) {
      case 'vless': return parseVless(line);
      case 'vmess': return parseVmess(line);
      case 'ss': return parseSS(line);
      case 'ssr': return parseSSR(line);
      case 'trojan': return parseTrojan(line);
      case 'hysteria2': return parseHysteria2(line);
      case 'hy2': return parseHysteria2(line);
      case 'hysteria': return parseHysteria(line);
      case 'tuic': return parseTuic(line);
      case 'anytls': return parseAnyTLS(line);
      case 'socks': case 'socks5': case 'http': return parseSimple(line);
      default: return null;
    }
  } catch (e) {
    return null;
  }
}

/* ======================= Node renaming (for output) ======================= */

function encodeName(s) { return encodeURIComponent(s); }

function setNameInRaw(node, newName) {
  if (!node || !node.raw) return node ? node.raw : '';
  const type = node.type;
  if (type === 'vmess') {
    try {
      const o = JSON.parse(b64Decode(node.raw.slice('vmess://'.length)) || '{}');
      o.ps = newName;
      return 'vmess://' + b64Encode(JSON.stringify(o));
    } catch (e) { return node.raw; }
  }
  const hash = node.raw.indexOf('#');
  const base = hash >= 0 ? node.raw.slice(0, hash) : node.raw;
  return base + '#' + encodeName(newName);
}

/* ======================= Region & multiplier detection ======================= */

function isIpAddr(s) {
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(s) || /^[0-9a-f:]+$/i.test(s);
}

function detectRegion(node, customTable) {
  let region = detectRegionFromText(node.name, customTable);
  if (region) return region;
  if (node.host && isIpAddr(node.host)) {
    // Domain/IP fallback: try the host field first (e.g. an "hk" prefix); plain
    // server values are handled further down
    region = detectRegionFromText(node.host, customTable);
    if (region) return region;
  }
  region = detectRegionFromText(node.server, customTable);
  return region;
}

/* Pre-compiled region regexes: per-node x per-keyword compilation cost 81ms per 1000
 * nodes, 7ms after (the Free plan caps CPU at 10ms/request). */
function compileRegionEntry(name, keys) {
  const list = Array.isArray(keys) ? keys : [];
  return {
    name,
    cjk: list.filter(k => isCJK(k)).map(k => String(k).toLowerCase()),
    re: list.filter(k => !isCJK(k))
      .map(k => new RegExp('(^|[^a-z0-9])' + escapeRegExp(String(k).toLowerCase()) + '(\\d*)([^a-z0-9]|$)', 'i')),
  };
}

const COMPILED_REGION_TABLE = REGION_TABLE.map(r => compileRegionEntry(r.name, r.keys));

/* Cache compiled custom region tables by content (each config compiles once per isolate).
 * Capped at 32 entries; clearing on overflow keeps a flood of distinct configs from
 * blowing up memory. */
const CUSTOM_REGION_CACHE = new Map();
const CUSTOM_REGION_CACHE_MAX = 32;

function compiledCustomRegions(customTable) {
  if (!customTable || typeof customTable !== 'object') return [];
  let sig;
  try { sig = JSON.stringify(customTable); } catch (e) { return []; }
  if (!sig || sig === '{}') return [];
  const hit = CUSTOM_REGION_CACHE.get(sig);
  if (hit) return hit;
  const compiled = Object.entries(customTable)
    .map(([name, keys]) => compileRegionEntry(name, keys));
  if (CUSTOM_REGION_CACHE.size >= CUSTOM_REGION_CACHE_MAX) CUSTOM_REGION_CACHE.clear();
  CUSTOM_REGION_CACHE.set(sig, compiled);
  return compiled;
}

function detectRegionFromText(text, customTable) {
  const lower = (text || '').toLowerCase();
  if (!lower) return null;
  // Custom rules take precedence over the built-in table
  const custom = compiledCustomRegions(customTable);
  for (let i = 0; i < custom.length; i++) {
    const r = custom[i];
    for (let j = 0; j < r.cjk.length; j++) if (lower.includes(r.cjk[j])) return r.name;
    for (let j = 0; j < r.re.length; j++) if (r.re[j].test(lower)) return r.name;
  }
  for (let i = 0; i < COMPILED_REGION_TABLE.length; i++) {
    const r = COMPILED_REGION_TABLE[i];
    for (let j = 0; j < r.cjk.length; j++) if (lower.includes(r.cjk[j])) return r.name;
    for (let j = 0; j < r.re.length; j++) if (r.re[j].test(lower)) return r.name;
  }
  return null;
}

function detectMultiplier(node) {
  const m = (node.name || '').match(/(\d+(?:\.\d+)?)\s*(?:倍率|倍|(?<![a-zA-Z])x(?![a-zA-Z]))/i);
  if (m) {
    const v = Number(m[1]);
    return v > 0 ? v : 1;
  }
  return 1;
}

/* ======================= Grouping engine ======================= */

function fmtMult(m) {
  if (!m || m === 1) return '';
  return String(m) + '倍';
}

function makeGroupLabel(region, mult) {
  const mm = fmtMult(mult);
  return mm ? region + mm : region;
}

function groupNodes(nodes, opts = {}) {
  const groupMin = opts.groupMin || 3;
  const groupSubMin = opts.groupSubMin || 2;

  const regionCounts = {};
  const bucketMap = {}; // "region|mult" -> nodes[]
  /* region -> multipliers seen there, used to decide whether to split sub-groups.
   * Collected in the same pass; the old code re-scanned all nodes once per region. */
  const multsByRegion = {};

  nodes = nodes.map(n => ({ ...n }));
  for (const n of nodes) {
    n.region = n.region || '其他';
    n.multiplier = n.multiplier || 1;
    regionCounts[n.region] = (regionCounts[n.region] || 0) + 1;
    const key = n.region + '|' + n.multiplier;
    (bucketMap[key] = bucketMap[key] || []).push(n);
    (multsByRegion[n.region] = multsByRegion[n.region] || new Set()).add(n.multiplier);
  }

  const realRegions = new Set();
  for (const [r, c] of Object.entries(regionCounts)) {
    if (c >= groupMin) realRegions.add(r);
  }

  const regions = Object.keys(regionCounts).sort((a, b) => {
    const ia = REGION_PRIORITY.indexOf(a), ib = REGION_PRIORITY.indexOf(b);
    const pa = ia === -1 ? 99 : ia, pb = ib === -1 ? 99 : ib;
    return pa - pb || a.localeCompare(b, 'zh-Hans-CN');
  });

  const groups = []; // { label, nodes: [] }

  for (const region of regions) {
    const mults = [...(multsByRegion[region] || [])].sort((a, b) => a - b);
    // Regions below groupMin do not get their own group; the "Other" bucket catches them
    if (!realRegions.has(region)) continue;
    if (mults.length === 1) {
      const label = makeGroupLabel(region, mults[0]);
      groups.push({ label, nodes: bucketMap[region + '|' + mults[0]] || [] });
      continue;
    }
    // Multiple multipliers: each one >= groupSubMin becomes its own group, otherwise it
    // joins the base group (multiplier 1)
    for (const m of mults) {
      const list = bucketMap[region + '|' + m] || [];
      const label = makeGroupLabel(region, m);
      // The multiplier-1 base group stays separate even when small, so it never merges
      // into itself and duplicates nodes
      if (list.length >= groupSubMin || m === 1) {
        groups.push({ label, nodes: list });
      } else {
        const baseList = bucketMap[region + '|1'];
        if (baseList) baseList.push(...list);   // 并入基础组(同一批对象引用, 不新建组)
        else groups.push({ label, nodes: list });
      }
    }
  }

  // "Other" collects only unclaimed nodes. Do not test region === 'Other' instead: that
  // bucket is a real region once it reaches groupMin, and the check would add the same
  // nodes twice. Claim tracking makes it structural.
  const claimed = new Set();
  for (const g of groups) for (const n of g.nodes) claimed.add(n);
  const otherNodes = nodes.filter(n => !claimed.has(n));
  if (otherNodes.length > 0) {
    const existing = groups.find(g => g.label === '其他');
    if (existing) existing.nodes.push(...otherNodes);
    else groups.push({ label: '其他', nodes: otherNodes });
  }

  const result = [];
  const nameCount = {};
  const usedNames = new Map();
  const useEmoji = opts.emoji === true;
  const keepName = opts.keepName === true;
  for (const g of groups) {
    let idx = 0;
    const regionBase = regionOfLabel(g.label);
    const emoji = useEmoji ? (REGION_EMOJI[regionBase] || REGION_EMOJI[g.label] || '') : '';
    for (const n of g.nodes) {
      let rawOutName = '';
      if (opts.rename !== false) {
        idx++;
        const base = g.label;
        const cnt = (nameCount[base] || 0) + 1;
        nameCount[base] = cnt;
        let prefix = emoji ? emoji + ' ' : '';
        let suffix = keepName && n.name ? ' · ' + n.name : '';
        rawOutName = prefix + base + suffix + '-' + String(cnt).padStart(2, '0');
      } else {
        let prefix = emoji ? emoji + ' ' : '';
        rawOutName = prefix + (n.name || 'Node');
      }
      const count = usedNames.get(rawOutName) || 0;
      usedNames.set(rawOutName, count + 1);
      n.outName = count === 0 ? rawOutName : rawOutName + ' (' + count + ')';
      result.push({ group: g.label, node: n });
    }
  }
  return { groups, items: result, regions };
}

/* Extract the base region from a group label (strips multiplier suffixes such as
 * "0.1x" / "3x"), for the emoji lookup. */
function regionOfLabel(label) {
  if (!label) return label;
  return String(label).replace(/\d+(?:\.\d+)?倍$/, '').trim() || label;
}

/* ======================= Clash / mihomo output ======================= */

function yamlQuote(s) {
  if (s === null || s === undefined) return '""';
  const str = String(s);
  if (str === '') return '""';
  // YAML reserved indicators, leading/trailing space, control chars, and scalars that
  // would parse as bool/number/null. \u0060 (backtick) stays escaped.
  const unsafe = /^\s|\s$/.test(str)
    || /[\t\r\n]/.test(str)
    || /[,{}[\]&*!|>'"%@\u0060\\]/.test(str)
    || /: |:$/.test(str) || /(^|\s)#/.test(str)
    || /^[-?:]/.test(str)
    || /^(true|false|yes|no|on|off|null|~|[-+]?\d+(\.\d+)?([eE][-+]?\d+)?)$/i.test(str);
  if (unsafe) {
    return '"' + str.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
      .replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t') + '"';
  }
  return str;
}

function clashProxy(node) {
  const n = node;
  const base = { name: n.outName, type: n.type, server: n.server, port: n.port, udp: true };
  switch (n.type) {
    case 'vless': {
      base.uuid = n.uuid;
      if (n.security && n.security !== 'none') base.tls = true;
      if (n.security === 'reality') { base['client-fingerprint'] = n.fp || 'chrome'; base['reality-opts'] = { 'public-key': n.pbk, 'short-id': n.sid }; base.servername = n.sni || n.host; }
      else if (n.security && n.security !== 'none') { base.servername = n.sni || n.host; if (n.fp) base['client-fingerprint'] = n.fp; }
      if (n.flow) base.flow = n.flow;
      if (n.network === 'ws') { base.network = 'ws'; base['ws-opts'] = { path: n.path || '/', headers: n.host ? { Host: n.host } : {} }; }
      else if (n.network === 'grpc') { base.network = 'grpc'; base['grpc-opts'] = { 'grpc-service-name': n.serviceName || '' }; }
      else if (n.network === 'h2') { base.network = 'h2'; base['h2-opts'] = { host: n.host ? [n.host] : [], path: n.path || '/' }; }
      else base.network = 'tcp';
      break;
    }
    case 'vmess': {
      base.uuid = n.uuid; base.alterId = n.alterId || 0; base.cipher = 'auto';
      if (n.tls) { base.tls = true; base.servername = n.sni || n.host; if (n.fp) base['client-fingerprint'] = n.fp; }
      if (n.network === 'ws') { base.network = 'ws'; base['ws-opts'] = { path: n.path || '/', headers: n.host ? { Host: n.host } : {} }; }
      else if (n.network === 'grpc') { base.network = 'grpc'; base['grpc-opts'] = { 'grpc-service-name': n.serviceName || '' }; }
      else if (n.network === 'h2') { base.network = 'h2'; base['h2-opts'] = { host: n.host ? [n.host] : [], path: n.path || '/' }; }
      else base.network = 'tcp';
      break;
    }
    case 'ss': {
      base.cipher = n.method; base.password = n.password;
      if (n.plugin) {
        const pm = n.plugin.match(/^(v2ray-plugin|obfs-local)(?:;(.*))?$/);
        if (pm) {
          base.plugin = pm[1];
          const args = {};
          for (const kv of (pm[2] || '').split(';')) { const i = kv.indexOf('='); if (i > 0) args[kv.slice(0, i)] = kv.slice(i + 1); }
          const po = { mode: args.obfs === 'websocket' ? 'websocket' : 'http', host: args['obfs-host'] || '' };
          if (args.path) po.path = args.path;
          if (args.tls === '1' || args.tls === 'true') po.tls = true;
          if (args.mux === '1') po.mux = true;
          base['plugin-opts'] = po;
        }
      }
      break;
    }
    case 'ssr': {
      base.cipher = n.method; base.password = n.password; base.protocol = n.protocol;
      base['protocol-param'] = n.protoparam; base.obfs = n.obfs; base['obfs-param'] = n.obfsparam;
      break;
    }
    case 'trojan': {
      base.password = n.password;
      if (n.security && n.security !== 'none') { base.tls = true; base.servername = n.sni || n.host; if (n.fp) base['client-fingerprint'] = n.fp; }
      if (n.security === 'reality') { base.tls = true; base['reality-opts'] = { 'public-key': n.pbk, 'short-id': n.sid }; base.servername = n.sni || n.host; }
      if (n.network === 'ws') { base.network = 'ws'; base['ws-opts'] = { path: n.path || '/', headers: n.host ? { Host: n.host } : {} }; }
      else if (n.network === 'grpc') { base.network = 'grpc'; base['grpc-opts'] = { 'grpc-service-name': n.serviceName || '' }; }
      break;
    }
    case 'hysteria2': {
      base.password = n.password;
      if (n.up) base.up = n.up + ' Mbps';
      if (n.down) base.down = n.down + ' Mbps';
      base.sni = n.sni || n.server; base['skip-cert-verify'] = !!n.insecure;
      if (n.obfs) base.obfs = n.obfs;
      if (n.obfsPassword) base['obfs-password'] = n.obfsPassword;
      if (n.alpn) base.alpn = n.alpn.split(',').filter(Boolean);
      break;
    }
    case 'hysteria': {
      base.auth_str = n.auth;
      if (n.up) base.up = n.up + ' Mbps';
      if (n.down) base.down = n.down + ' Mbps';
      base.protocol = n.protocol || 'udp';
      base.sni = n.sni || n.server; base['skip-cert-verify'] = !!n.insecure;
      if (n.alpn) base.alpn = n.alpn;
      if (n.obfs) base.obfs = n.obfs;
      break;
    }
    case 'tuic': {
      base.uuid = n.uuid; base.password = n.password;
      base['congestion-controller'] = n.congestion || 'bbr';
      base['udp-relay-mode'] = n.udpRelayMode || 'native';
      if (n.alpn) base.alpn = n.alpn.split(',').filter(Boolean);
      base.sni = n.sni || n.server; base['skip-cert-verify'] = !!n.insecure;
      break;
    }
    case 'anytls': {
      base.password = n.password; base.sni = n.sni || n.server; base['skip-cert-verify'] = !!n.insecure;
      if (n.alpn) base.alpn = n.alpn.split(',').filter(Boolean);
      if (n.idle) base['idle-session-check-interval'] = Number(n.idle);
      break;
    }
    case 'socks': case 'socks5': case 'http': {
      base.username = n.username; base.password = n.password; base.tls = false;
      break;
    }
  }
  return cleanValue(base) || {};
}

function toYaml(obj, indent, out) {
  out = out || [];
  indent = indent || 0;
  const pad = ' '.repeat(indent);
  const render = (k, v, p) => {
    if (Array.isArray(v)) {
      if (v.length === 0) { out.push(p + k + ': []'); return; }
      out.push(p + k + ':');
      for (const item of v) {
        if (item && typeof item === 'object') {
          const entries = Object.entries(item);
          const dash = ' '.repeat(p.length + 2) + '-';
          if (!entries.length) { out.push(dash + ' {}'); continue; }
          if (!Array.isArray(entries[0][1]) && (entries[0][1] === null || typeof entries[0][1] !== 'object')) {
            out.push(dash + ' ' + entries[0][0] + ': ' + yamlScalar(entries[0][1]));
            for (let i = 1; i < entries.length; i++) render(entries[i][0], entries[i][1], ' '.repeat(p.length + 4));
          } else {
            out.push(dash);
            for (const [ek, ev] of entries) render(ek, ev, ' '.repeat(p.length + 4));
          }
        } else {
          out.push(' '.repeat(p.length + 2) + '- ' + yamlQuote(item));
        }
      }
    } else if (v && typeof v === 'object') {
      if (Object.keys(v).length === 0) { out.push(p + k + ': {}'); return; }
      out.push(p + k + ':');
      for (const [ck, cv] of Object.entries(v)) render(ck, cv, p + '  ');
    } else {
      out.push(p + k + ': ' + yamlScalar(v));
    }
  };
  for (const [k, v] of Object.entries(obj)) render(k, v, pad);
  return out.join('\n');
}

function yamlScalar(v) {
  return typeof v === 'string' ? yamlQuote(v) : String(v);
}

/* Recursively drop empty values (undefined/null/""/{}/[]), keeping 0 and false. */
function cleanValue(v) {
  if (v === undefined || v === null || v === '') return undefined;
  if (typeof v === 'boolean' || typeof v === 'number') return v;
  if (Array.isArray(v)) {
    const a = [];
    for (const x of v) { const c = cleanValue(x); if (c !== undefined) a.push(c); }
    return a.length ? a : undefined;
  }
  if (typeof v === 'object') {
    const o = {};
    for (const [k, x] of Object.entries(v)) { const c = cleanValue(x); if (c !== undefined) o[k] = c; }
    return Object.keys(o).length ? o : undefined;
  }
  return v;
}

const TEST_URL = 'https://www.gstatic.com/generate_204';

function buildClashYaml(data, opts = {}) {
  const name = opts.name || 'SubGroup';
  const groups = data.groups;
  const allNames = groups.flatMap(g => g.nodes.map(n => n.outName));

  const fallbackProxies = allNames.length ? allNames : ['DIRECT'];
  const proxyGroups = [
    { name: '🚀 节点选择', type: 'select', proxies: [...groups.map(g => g.label), '♻️ 自动选择', 'DIRECT'] },
    { name: '♻️ 自动选择', type: 'url-test', url: TEST_URL, interval: 300, proxies: fallbackProxies },
  ];
  for (const g of groups) {
    const gProxies = g.nodes.map(n => n.outName);
    proxyGroups.push({ name: g.label, type: 'url-test', url: TEST_URL, interval: 300, proxies: gProxies.length ? gProxies : ['DIRECT'] });
  }
  // Do NOT declare a proxy group named DIRECT. DIRECT is Clash/Mihomo's built-in
  // outbound; a group with the same name shadows it, and a select group containing only
  // 'DIRECT' is self-referential, which makes the client refuse to load the config.

  const rules = opts.rules && opts.rules.length
    ? opts.rules
    : ['GEOIP,CN,DIRECT', 'MATCH,🚀 节点选择'];

  const config = {
    'mixed-port': opts.mixedPort || 7890,
    allow_lan: opts.allowLan ?? false,
    mode: opts.mode || 'rule',
    log_level: 'info',
    'find-process-mode': 'strict',
    proxies: groups.flatMap(g => g.nodes.map(n => clashProxy(n))),
    'proxy-groups': proxyGroups,
    rules,
  };
  const body = `# ${name}\n# generated by SubGroup v${WORKER_VERSION}\n\n` + toYaml(config, 0) + '\n';
  return body;
}

/* ======================= base64 / raw output ======================= */

function nodeToRawUri(node, outName) {
  if (!node || !node.server || !node.port) return null;
  const name = outName || node.name || '';
  const server = String(node.server);
  const hp = (server.includes(':') && !server.startsWith('['))
    ? '[' + server + ']:' + node.port
    : server + ':' + node.port;
  const addParam = (q, k, v) => {
    if (v !== undefined && v !== null && String(v) !== '') q.set(k, String(v));
  };
  switch (node.type) {
    case 'vless': {
      const q = new URLSearchParams();
      q.set('type', node.network || 'tcp');
      q.set('security', node.security || (node.pbk ? 'reality' : 'none'));
      addParam(q, 'sni', node.sni);
      addParam(q, 'fp', node.fp);
      addParam(q, 'flow', node.flow);
      addParam(q, 'host', node.host);
      addParam(q, 'path', node.path);
      addParam(q, 'headerType', node.headerType);
      addParam(q, 'serviceName', node.serviceName);
      addParam(q, 'pbk', node.pbk);
      addParam(q, 'sid', node.sid);
      addParam(q, 'alpn', node.alpn);
      if (node.allowInsecure) q.set('allowInsecure', '1');
      if (node.encryption && node.encryption !== 'none') q.set('encryption', node.encryption);
      return 'vless://' + encodeURIComponent(node.uuid || '') + '@' + hp + '?' + q.toString() + '#' + encodeName(name);
    }
    case 'vmess': {
      const o = {
        v: '2',
        ps: name,
        add: server,
        port: String(node.port),
        id: node.uuid || '',
        aid: String(node.alterId ?? 0),
        scy: node.security || 'auto',
        net: node.network || 'tcp',
        type: node.headerType || 'none',
        host: node.host || '',
        path: node.path || '',
        tls: node.tls ? 'tls' : '',
        sni: node.sni || '',
        alpn: node.alpn || '',
        fp: node.fp || '',
        flow: node.flow || '',
      };
      return 'vmess://' + b64Encode(JSON.stringify(o));
    }
    case 'ss': {
      const cred = b64Encode((node.method || '') + ':' + (node.password || ''));
      const qs = node.plugin ? '/?plugin=' + encodeURIComponent(node.plugin) : '';
      return 'ss://' + cred + '@' + hp + qs + '#' + encodeName(name);
    }
    case 'ssr': {
      const toB64Url = (s) => b64Encode(String(s || '')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      const core = [
        server, node.port, node.protocol || 'origin',
        node.method || '', node.obfs || 'plain', toB64Url(node.password || ''),
      ].join(':');
      const params = ['remarks=' + toB64Url(name)];
      if (node.obfsparam) params.push('obfsparam=' + toB64Url(node.obfsparam));
      if (node.protoparam) params.push('protoparam=' + toB64Url(node.protoparam));
      return 'ssr://' + toB64Url(core + '/?' + params.join('&'));
    }
    case 'trojan': {
      const q = new URLSearchParams();
      q.set('security', node.security || 'tls');
      q.set('type', node.network || 'tcp');
      addParam(q, 'sni', node.sni);
      addParam(q, 'host', node.host);
      addParam(q, 'path', node.path);
      addParam(q, 'fp', node.fp);
      addParam(q, 'flow', node.flow);
      addParam(q, 'alpn', node.alpn);
      addParam(q, 'serviceName', node.serviceName);
      addParam(q, 'pbk', node.pbk);
      addParam(q, 'sid', node.sid);
      if (node.allowInsecure) q.set('allowInsecure', '1');
      return 'trojan://' + encodeURIComponent(node.password || '') + '@' + hp + '?' + q.toString() + '#' + encodeName(name);
    }
    case 'hysteria2': {
      const q = new URLSearchParams();
      addParam(q, 'sni', node.sni);
      if (node.insecure) q.set('insecure', '1');
      addParam(q, 'obfs', node.obfs);
      addParam(q, 'obfs-password', node.obfsPassword);
      addParam(q, 'alpn', node.alpn);
      addParam(q, 'pinSHA256', node.pinSHA256);
      addParam(q, 'fingerprint', node.fingerprint);
      addParam(q, 'up', node.up);
      addParam(q, 'down', node.down);
      const qs = q.toString();
      return 'hysteria2://' + encodeURIComponent(node.password || '') + '@' + hp + (qs ? '?' + qs : '') + '#' + encodeName(name);
    }
    case 'hysteria': {
      const q = new URLSearchParams();
      addParam(q, 'up', node.up);
      addParam(q, 'down', node.down);
      addParam(q, 'obfs', node.obfs);
      addParam(q, 'alpn', node.alpn);
      addParam(q, 'sni', node.sni);
      if (node.insecure) q.set('insecure', '1');
      addParam(q, 'protocol', node.protocol);
      const qs = q.toString();
      return 'hysteria://' + encodeURIComponent(node.auth || '') + '@' + hp + (qs ? '?' + qs : '') + '#' + encodeName(name);
    }
    case 'tuic': {
      const q = new URLSearchParams();
      addParam(q, 'sni', node.sni);
      addParam(q, 'alpn', node.alpn);
      addParam(q, 'congestion_control', node.congestion);
      addParam(q, 'udp_relay_mode', node.udpRelayMode);
      if (node.insecure) q.set('allow_insecure', '1');
      const qs = q.toString();
      return 'tuic://' + encodeURIComponent(node.uuid || '') + ':' + encodeURIComponent(node.password || '') + '@' + hp + (qs ? '?' + qs : '') + '#' + encodeName(name);
    }
    case 'anytls': {
      const q = new URLSearchParams();
      addParam(q, 'sni', node.sni);
      if (node.insecure) q.set('insecure', '1');
      addParam(q, 'alpn', node.alpn);
      addParam(q, 'idle', node.idle);
      const qs = q.toString();
      return 'anytls://' + encodeURIComponent(node.password || '') + '@' + hp + (qs ? '?' + qs : '') + '#' + encodeName(name);
    }
    case 'socks5': case 'socks': case 'http': {
      const scheme = node.type === 'socks' ? 'socks5' : node.type;
      return scheme + '://' + encodeURIComponent(node.username || '') + ':' + encodeURIComponent(node.password || '') + '@' + hp + '#' + encodeName(name);
    }
    default:
      return null;
  }
}

function buildBase64(data) {
  const links = data.groups.flatMap(g => g.nodes.map(n => n.raw ? setNameInRaw(n, n.outName) : nodeToRawUri(n, n.outName))).filter(Boolean);
  return b64Encode(links.join('\n'));
}

function buildRaw(data) {
  return data.groups.flatMap(g => g.nodes.map(n => n.raw ? setNameInRaw(n, n.outName) : nodeToRawUri(n, n.outName))).filter(Boolean).join('\n') + '\n';
}

/* ======================= sing-box output ======================= */

function singboxOutbound(node) {
  const n = node;
  const tag = n.outName;
  switch (n.type) {
    case 'vless': {
      const ob = { type: 'vless', tag, server: n.server, server_port: n.port, uuid: n.uuid, tls: { enabled: !!(n.security && n.security !== 'none'), server_name: n.sni || n.host }, packet_encoding: 'xudp' };
      if (n.security === 'reality') { ob.tls.reality = { enabled: true, public_key: n.pbk, short_id: n.sid }; ob.tls.utls = { enabled: true, fingerprint: n.fp || 'chrome' }; }
      else if (n.fp && n.security !== 'none') ob.tls.utls = { enabled: true, fingerprint: n.fp };
      if (n.flow) ob.flow = n.flow;
      if (n.network === 'ws') ob.transport = { type: 'ws', path: n.path || '/', headers: n.host ? { Host: n.host } : {} };
      else if (n.network === 'grpc') ob.transport = { type: 'grpc', service_name: n.serviceName || '' };
      else if (n.network === 'h2' || n.network === 'http') ob.transport = { type: 'http', host: n.host ? [n.host] : [], path: n.path || '/' };
      return ob;
    }
    case 'vmess': {
      const ob = { type: 'vmess', tag, server: n.server, server_port: n.port, uuid: n.uuid, security: n.security || 'auto', alter_id: n.alterId || 0, packet_encoding: 'xudp' };
      if (n.tls) ob.tls = { enabled: true, server_name: n.sni || n.host };
      if (n.network === 'ws') ob.transport = { type: 'ws', path: n.path || '/', headers: n.host ? { Host: n.host } : {} };
      else if (n.network === 'grpc') ob.transport = { type: 'grpc', service_name: n.serviceName || '' };
      return ob;
    }
    case 'ss': {
      const ob = { type: 'shadowsocks', tag, server: n.server, server_port: n.port, method: n.method, password: n.password };
      if (n.plugin) {
        const pm = n.plugin.match(/^([^;]+)(?:;(.*))?$/);
        if (pm) {
          ob.plugin = pm[1];
          if (pm[2]) ob.plugin_opts = pm[2];
        } else {
          ob.plugin = n.plugin;
        }
      }
      return ob;
    }
    case 'ssr':
      return { type: 'shadowsocksr', tag, server: n.server, server_port: n.port, method: n.method, password: n.password, obfs: n.obfs, obfs_param: n.obfsparam, protocol: n.protocol, protocol_param: n.protoparam };
    case 'trojan': {
      const ob = { type: 'trojan', tag, server: n.server, server_port: n.port, password: n.password, tls: { enabled: true, server_name: n.sni || n.host } };
      if (n.security === 'reality') { ob.tls.reality = { enabled: true, public_key: n.pbk, short_id: n.sid }; ob.tls.utls = { enabled: true, fingerprint: n.fp || 'chrome' }; }
      if (n.network === 'ws') ob.transport = { type: 'ws', path: n.path || '/', headers: n.host ? { Host: n.host } : {} };
      else if (n.network === 'grpc') ob.transport = { type: 'grpc', service_name: n.serviceName || '' };
      return ob;
    }
    case 'hysteria2': {
      const ob = {
        type: 'hysteria2', tag, server: n.server, server_port: n.port, password: n.password,
        tls: { enabled: true, server_name: n.sni || n.server, insecure: !!n.insecure }
      };
      if (n.alpn) ob.tls.alpn = n.alpn.split(',').map(s => s.trim()).filter(Boolean);
      if (n.obfs) ob.obfs = { type: n.obfs, password: n.obfsPassword || '' };
      if (n.up) ob.up_mbps = Number(n.up) || 0;
      if (n.down) ob.down_mbps = Number(n.down) || 0;
      return ob;
    }
    case 'hysteria':
      return { type: 'hysteria', tag, server: n.server, server_port: n.port, auth: n.auth, up_mbps: Number(n.up) || 0, down_mbps: Number(n.down) || 0 };
    case 'tuic': {
      const ob = {
        type: 'tuic', tag, server: n.server, server_port: n.port, uuid: n.uuid, password: n.password,
        congestion_control: n.congestion || 'bbr', udp_relay_mode: n.udpRelayMode || 'native',
        tls: { enabled: true, server_name: n.sni || n.server, insecure: !!n.insecure }
      };
      if (n.alpn) ob.tls.alpn = n.alpn.split(',').map(s => s.trim()).filter(Boolean);
      return ob;
    }
    case 'anytls':
      return { type: 'anytls', tag, server: n.server, server_port: n.port, password: n.password, tls: { enabled: true, server_name: n.sni || n.server, insecure: !!n.insecure } };
    case 'socks': case 'socks5':
      return { type: 'socks', tag, server: n.server, server_port: n.port, username: n.username, password: n.password };
    case 'http':
      return { type: 'http', tag, server: n.server, server_port: n.port, username: n.username, password: n.password };
    default:
      return null;
  }
}

function buildSingBox(data, opts = {}) {
  const name = opts.name || 'SubGroup';
  const groups = data.groups;

  // Compute the outbounds that actually get emitted first, then reference only tags that
  // really exist in groups and selectors. Otherwise sing-box rejects the whole config
  // because an outbound references a missing tag.
  const nodeOutbounds = [];
  const okTags = new Set();
  for (const g of groups) {
    for (const n of g.nodes) {
      const ob = singboxOutbound(n);
      if (ob && ob.tag) { nodeOutbounds.push(ob); okTags.add(ob.tag); }
    }
  }

  const outbounds = [];
  const selectorTags = [];
  const allTags = [];
  for (const g of groups) {
    const tags = g.nodes.map(n => n.outName).filter(t => okTags.has(t));
    // An empty group must not emit a urltest: sing-box rejects an empty outbounds array
    if (!tags.length) continue;
    allTags.push(...tags);
    const tag = '🔄 ' + g.label;
    selectorTags.push(tag);
    outbounds.push({ type: 'urltest', tag, outbounds: tags });
  }
  outbounds.push(...nodeOutbounds);

  const selectTag = '🚀 节点选择';
  const selectOutbounds = allTags.length ? [...selectorTags, 'auto', 'direct'] : ['direct'];
  outbounds.push({ type: 'selector', tag: selectTag, outbounds: selectOutbounds });
  // Skip "auto" when there are no usable nodes — sing-box rejects a urltest with empty
  // outbounds
  if (allTags.length) outbounds.push({ type: 'urltest', tag: 'auto', outbounds: allTags });
  outbounds.push({ type: 'direct', tag: 'direct' });
  outbounds.push({ type: 'block', tag: 'block' });

  const config = {
    log: { level: 'info' },
    dns: {
      servers: [{ tag: 'dns_proxy', address: 'https://8.8.8.8/dns-query', detour: selectTag }, { tag: 'dns_direct', address: 'https://223.5.5.5/dns-query', detour: 'direct' }],
      strategy: 'ipv4_only',
      independent_cache: true,
    },
    inbounds: [{ type: 'tun', tag: 'tun-in', interface_name: 'utun4', mtu: 9000, auto_route: true, strict_route: false, stack: 'system' }],
    outbounds,
    route: {
      rules: [
        { protocol: 'dns', outbound: 'dns-out' },
        { ip_is_private: true, outbound: 'direct' },
      ],
      final: selectTag,
      auto_detect_interface: true,
    },
    experimental: { cache_file: { enabled: true, path: 'cache.db' } },
  };
  config.outbounds.push({ type: 'dns', tag: 'dns-out' });

  return JSON.stringify({ ...config }, null, 2) + '\n';
}

/* ======================= Config parsing ======================= */

/* Split multi-line text. splitComma only for one-URL-per-line inputs (sources /
 * manualNodes) — include / exclude / rules must never split on commas, or a Clash rule
 * like "GEOIP,CN,DIRECT" shatters into five. */
function splitLines(v, splitComma) {
  if (!v) return [];
  if (Array.isArray(v)) return v.map(s => String(s).trim()).filter(Boolean);
  return String(v).split(splitComma ? /\r?\n|,/ : /\r?\n/).map(s => s.trim()).filter(Boolean);
}

function parseBool(v, def) {
  if (v === undefined || v === null || v === '') return def;
  const s = String(v).trim().toLowerCase();
  return s === 'true' || s === '1' || s === 'yes' || s === 'on';
}

function numOr(v, def) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : def;
}

function nonNegIntOr(v, def) {
  if (v === undefined || v === null || String(v).trim() === '') return def;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : def;
}

function parseCustomRegionTable(jsonStr) {
  if (!jsonStr) return null;
  try {
    const arr = JSON.parse(jsonStr);
    if (Array.isArray(arr)) {
      const map = {};
      for (const item of arr) {
        if (item && item.name && Array.isArray(item.keys)) map[item.name] = item.keys;
      }
      return map;
    }
  } catch (e) { /* ignore */ }
  return null;
}

function mergeConfig(env) {
  const custom = parseCustomRegionTable(env.REGION_TABLE);
  const cfg = {
    sources: splitLines(env.SUB_URLS || env.SOURCES, true),
    manualNodes: splitLines(env.MANUAL_NODES || env.NODES, false),
    name: env.SUB_NAME || env.SUBNAME || 'SubGroup',
    subToken: env.SUB_TOKEN || env.TOKEN || '',
    groupMin: numOr(env.GROUP_MIN, 3),
    groupSubMin: numOr(env.GROUP_SUB_MIN, 2),
    ua: env.UA || 'clash-verge/v1.3.8',
    cacheTtl: nonNegIntOr(env.CACHE_TTL, 600),
    geoip: String(env.GEOIP || '').toLowerCase(),
    rename: env.RENAME === 'off' ? false : true,
    emoji: env.EMOJI === 'off' ? false : (env.EMOJI === 'on' || parseBool(env.EMOJI, true)),
    keepName: parseBool(env.KEEP_NAME, false),
    include: splitLines(env.INCLUDE),
    exclude: splitLines(env.EXCLUDE),
    rules: splitLines(env.RULES),
    mixedPort: numOr(env.MIXED_PORT, 7890),
    allowLan: parseBool(env.ALLOW_LAN, false),
    mode: env.MODE || 'rule',
    regionTable: custom,
    affConfig: DEFAULT_AFF_CONFIG,
    socialConfig: DEFAULT_SOCIAL_CONFIG,
  };
  return cfg;
}

function applyKVConfig(cfg, kvCfg) {
  if (!kvCfg || typeof kvCfg !== 'object') return cfg;
  if (Array.isArray(kvCfg.sources)) cfg.sources = kvCfg.sources.map(s => String(s).trim()).filter(Boolean);
  if (Array.isArray(kvCfg.manualNodes)) cfg.manualNodes = kvCfg.manualNodes.map(s => String(s).trim()).filter(Boolean);
  if (kvCfg.name) cfg.name = kvCfg.name;
  if (kvCfg.groupMin) cfg.groupMin = numOr(kvCfg.groupMin, cfg.groupMin);
  if (kvCfg.groupSubMin) cfg.groupSubMin = numOr(kvCfg.groupSubMin, cfg.groupSubMin);
  // Defensive: even if KV still holds a string left by an older version (instead of an array), it must still take effect.
  if (kvCfg.include !== undefined) cfg.include = splitLines(kvCfg.include, false);
  if (kvCfg.exclude !== undefined) cfg.exclude = splitLines(kvCfg.exclude, false);
  if (kvCfg.rules !== undefined) cfg.rules = splitLines(kvCfg.rules, false);
  if (kvCfg.ua) cfg.ua = kvCfg.ua;
  if (kvCfg.cacheTtl !== undefined && kvCfg.cacheTtl !== null && String(kvCfg.cacheTtl).trim() !== '') {
    cfg.cacheTtl = nonNegIntOr(kvCfg.cacheTtl, cfg.cacheTtl);
  }
  if (kvCfg.geoip !== undefined) cfg.geoip = String(kvCfg.geoip).toLowerCase();
  if (kvCfg.rename !== undefined) cfg.rename = !!kvCfg.rename;
  if (kvCfg.emoji !== undefined) cfg.emoji = !!kvCfg.emoji;
  if (kvCfg.keepName !== undefined) cfg.keepName = !!kvCfg.keepName;
  if (kvCfg.mixedPort) cfg.mixedPort = numOr(kvCfg.mixedPort, cfg.mixedPort);
  if (kvCfg.allowLan !== undefined) cfg.allowLan = !!kvCfg.allowLan;
  if (kvCfg.mode) cfg.mode = String(kvCfg.mode);
  // Allow the admin page to change SUB_TOKEN (empty means the subscription is open)
  if (kvCfg.subToken !== undefined) {
    const next = String(kvCfg.subToken || '').trim();
    if (next) cfg.subToken = next;
  }
  if (kvCfg.regionTable !== undefined) {
    if (kvCfg.regionTable === null || (Array.isArray(kvCfg.regionTable) && kvCfg.regionTable.length === 0)) {
      cfg.regionTable = null;
    } else {
      const t = parseCustomRegionTable(JSON.stringify(kvCfg.regionTable));
      if (t) cfg.regionTable = t;
    }
  }
  if (kvCfg.socialConfig !== undefined && typeof kvCfg.socialConfig === 'object') {
    const sc = Object.assign({}, DEFAULT_SOCIAL_CONFIG, kvCfg.socialConfig);
    sc.github = normalizeSocialUrl(sc.github, 'github') || DEFAULT_SOCIAL_CONFIG.github;
    sc.telegram = normalizeSocialUrl(sc.telegram, 'telegram') || DEFAULT_SOCIAL_CONFIG.telegram;
    /* Normalise again here: KV can be edited directly (dashboard, API), so validation at
     * save time is not enough — otherwise a hand-injected javascript: link would be
     * rendered verbatim into a visitor page's href. */
    sc.links = normalizeSocialLinks(sc.links);
    cfg.socialConfig = sc;
  } else if (!cfg.socialConfig) {
    cfg.socialConfig = DEFAULT_SOCIAL_CONFIG;
  }
  if (kvCfg.affConfig !== undefined && typeof kvCfg.affConfig === 'object') {
    cfg.affConfig = kvCfg.affConfig;
  } else if (!cfg.affConfig) {
    cfg.affConfig = DEFAULT_AFF_CONFIG;
  }
  return cfg;
}

/* Config fingerprint for the subscription cache key. */
function headerSafe(v) {
  const s = String(v == null ? '' : v);
  return /^[\x20-\x7e]*$/.test(s) ? s : encodeURIComponent(s);
}

function cfgFingerprint(cfg) {
  return hashStr([
    JSON.stringify(cfg.sources), JSON.stringify(cfg.manualNodes),
    String(cfg.groupMin), String(cfg.groupSubMin), cfg.name,
    JSON.stringify(cfg.include), JSON.stringify(cfg.exclude), JSON.stringify(cfg.rules),
    String(cfg.geoip), String(cfg.rename), String(cfg.emoji), String(cfg.keepName),
    JSON.stringify(cfg.regionTable || null),
    String(cfg.mixedPort), String(cfg.allowLan), cfg.mode, cfg.ua,
  ].join('|'));
}

/* Validate the config submitted by the admin page; returns an error message or null. */
function validateAdminBody(body) {
  if (body.sources !== undefined) {
    if (typeof body.sources === 'string') {
      body.sources = body.sources.split(/[\r\n,]+/).map(s => s.trim()).filter(Boolean);
    }
    if (!Array.isArray(body.sources)) return 'sources 必须是数组';
    for (const s of body.sources) {
      if (s && !isSafeUrl(String(s))) return '不安全的订阅地址: ' + s;
    }
  }
  if (body.manualNodes !== undefined) {
    if (typeof body.manualNodes === 'string') {
      body.manualNodes = body.manualNodes.split(/[\r\n]+/).map(s => s.trim()).filter(Boolean);
    }
    if (!Array.isArray(body.manualNodes)) return 'manualNodes 必须是数组';
    for (const n of body.manualNodes) {
      if (n && !parseNodeLink(String(n))) return '无法解析的节点: ' + n;
    }
  }
  // include / exclude / rules: the admin page submits multi-line strings, normalised to
  // arrays before persisting. These three split on newlines ONLY (both Clash rules and
  // regexes may contain commas) — see the splitLines comment.
  for (const key of ['include', 'exclude', 'rules']) {
    if (body[key] === undefined) continue;
    if (typeof body[key] !== 'string' && !Array.isArray(body[key])) {
      return key + ' 必须是数组或多行字符串';
    }
    body[key] = splitLines(body[key], false);
  }
  if (body.groupMin !== undefined) {
    const n = Number(body.groupMin);
    if (!Number.isInteger(n) || n < 1 || n > 1000) return 'groupMin 必须是 1~1000 之间的整数';
    body.groupMin = n;
  }
  if (body.groupSubMin !== undefined) {
    const n = Number(body.groupSubMin);
    if (!Number.isInteger(n) || n < 1 || n > 1000) return 'groupSubMin 必须是 1~1000 之间的整数';
    body.groupSubMin = n;
  }
  if (body.cacheTtl !== undefined) {
    const n = Number(body.cacheTtl);
    if (!Number.isInteger(n) || n < 0 || n > 86400) return 'cacheTtl 必须是 0~86400 之间的整数';
    body.cacheTtl = n;
  }
  if (body.mixedPort !== undefined) {
    const n = Number(body.mixedPort);
    if (!Number.isInteger(n) || n < 1 || n > 65535) return 'mixedPort 必须是 1~65535 之间的整数';
    body.mixedPort = n;
  }
  if (body.mode !== undefined) {
    const m = String(body.mode);
    if (!['rule', 'global', 'direct'].includes(m)) return 'mode 必须是 rule / global / direct';
    body.mode = m;
  }
  if (body.regionTable !== undefined && body.regionTable !== null) {
    if (!Array.isArray(body.regionTable)) return 'REGION_TABLE 必须是数组';
    for (const it of body.regionTable) {
      if (!it || typeof it.name !== 'string' || !it.name || !Array.isArray(it.keys)) return '地区表每项须含 name 与 keys 数组';
    }
  }
  if (body.socialConfig !== undefined && body.socialConfig !== null) {
    if (typeof body.socialConfig !== 'object') return 'socialConfig 必须是对象';
    if (body.socialConfig.github) {
      body.socialConfig.github = normalizeSocialUrl(String(body.socialConfig.github), 'github');
      if (!isSafeUrl(body.socialConfig.github)) {
        return '不安全的 GitHub 链接';
      }
    }
    if (body.socialConfig.telegram) {
      body.socialConfig.telegram = normalizeSocialUrl(String(body.socialConfig.telegram), 'telegram');
      if (!isSafeUrl(body.socialConfig.telegram)) {
        return '不安全的 Telegram 链接';
      }
    }
    if (body.socialConfig.links !== undefined) {
      if (!Array.isArray(body.socialConfig.links)) return 'socialConfig.links 必须是数组';
      const raw = body.socialConfig.links;
      if (raw.length > SOCIAL_LINK_MAX) return '自定义链接最多 ' + SOCIAL_LINK_MAX + ' 条';
      /* Report a specific error per entry. Silently dropping one link is the worst
       * outcome — the user believes the save worked until a visitor says "that link you
       * gave me does not open". */
      for (const it of raw) {
        if (!it || typeof it !== 'object') return '自定义链接的每一项必须是对象';
        const nm = String(it.name == null ? '' : it.name).trim();
        const u = String(it.url == null ? '' : it.url).trim();
        if (!nm && !u) continue;                       // 完全空的一行直接忽略
        if (!nm) return '自定义链接缺少名称';
        if (!u) return '自定义链接「' + nm + '」缺少 URL';
        if (!/^https?:\/\//i.test(u) || !isSafeUrl(u)) {
          return '自定义链接「' + nm + '」的地址不安全（必须是 http/https，且不能指向内网）';
        }
      }
      body.socialConfig.links = normalizeSocialLinks(raw);
    }
  }
  if (body.affConfig !== undefined && body.affConfig !== null) {
    if (typeof body.affConfig !== 'object') return 'affConfig 必须是对象';
    if (body.affConfig.title !== undefined) {
      const t = String(body.affConfig.title).trim();
      if (t.length > 60) return 'affConfig.title 过长(最多 60 字)';
      body.affConfig.title = t;
    }
    if (body.affConfig.sub !== undefined) {
      const s = String(body.affConfig.sub).trim();
      if (s.length > 200) return 'affConfig.sub 过长(最多 200 字)';
      body.affConfig.sub = s;
    }
    if (body.affConfig.items && !Array.isArray(body.affConfig.items)) return 'affConfig.items 必须是数组';
    if (body.affConfig.items) {
      if (body.affConfig.items.length > 20) return '推荐项最多 20 条';
      for (const it of body.affConfig.items) {
        if (!it || typeof it !== 'object') return '推荐项必须是对象';
        if (!it.name || !it.url) return '推荐项需包含名称和链接';
        if (String(it.name).length > 60) return '推荐项名称过长(最多 60 字)';
        if (!isSafeUrl(it.url)) return '不安全的推荐链接: ' + it.url;
        for (const f of ['desc', 'badge', 'tag', 'price', 'coupon', 'discount']) {
          if (it[f] !== undefined && String(it[f]).length > 200) return '推荐项 ' + f + ' 过长(最多 200 字)';
        }
      }
    }
  }
  return null;
}

/* Region-table map -> [{name, keys}] array, for echoing back in the admin page. */
function regionTableToArray(map) {
  if (!map || typeof map !== 'object') return [];
  return Object.entries(map).map(([name, keys]) => ({ name, keys: Array.isArray(keys) ? keys : [] }));
}

/* ======================= Upstream fetch + parse ======================= */

async function fetchText(url, cfg) {
  return _fetchTextWithFollow(url, cfg, 0, new Set());
}

async function _fetchTextWithFollow(url, cfg, depth, visited) {
  if (depth > 4) throw new Error('跳转次数过多');
  if (visited.has(url)) throw new Error('检测到跳转循环');
  visited.add(url);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { 'User-Agent': cfg.ua, Accept: 'text/plain,*/*' },
      redirect: 'manual',
    });
    // Redirect: validate the target URL before following
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) throw new Error('跳转但未给出 location');
      const next = new URL(loc, url).href;
      if (!isSafeUrl(next)) throw new Error('不安全的跳转目标: ' + next);
      return _fetchTextWithFollow(next, cfg, depth + 1, visited);
    }
    if (!res.ok) throw new Error('HTTP ' + res.status);
    // Size pre-check plus a streaming read cap, so a response without content-length
    // cannot be slurped whole
    const cl = Number(res.headers.get('content-length') || 0);
    if (cl && cl > 8 * 1024 * 1024) throw new Error('body too large');
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let text = '';
    let total = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > 8 * 1024 * 1024) {
        try { reader.cancel(); } catch (e) { /* ignore */ }
        throw new Error('body too large');
      }
      text += dec.decode(value, { stream: true });
    }
    text += dec.decode();
    // Also return headers so the caller can extract traffic info
    return { text, headers: res.headers };
  } finally {
    clearTimeout(timer);
  }
}

function looksLikeBase64(text) {
  const t = text.trim();
  if (!t) return false;
  // base64 subscription: most lines contain no ://, so try decoding
  return t.length > 8 && !t.includes('://') && /^[A-Za-z0-9+/=\s]+$/.test(t) && t.length % 4 !== 1;
}

function extractClashProxies(text) {
    // Try JSON parsing first
  try {
    const j = JSON.parse(text);
    if (Array.isArray(j)) return j;
    if (j && Array.isArray(j.proxies)) return j.proxies;
  } catch (e) { /* 不是 JSON, 继续 YAML 解析 */ }
  // Full YAML proxies parser: indent-aware, handles nested objects/arrays/scalars
  const lines = text.split(/\r?\n/);
  let i = 0;
  while (i < lines.length) {
    if (/^proxies:\s*(#.*)?$/.test(lines[i])) break;
    i++;
  }
  if (i >= lines.length) return [];
  i++;
  const proxies = [];
  let cur = null;
  function ind(s) { let n = 0; while (s[n] === ' ') n++; return n; }
  function parseScalar(s) {
    s = s.trim();
    if (!s) return '';
    if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) return s.slice(1, -1);
    if (s === 'true') return true;
    if (s === 'false') return false;
    if (s === 'null' || s === '~') return null;
    if (/^-?\d+$/.test(s)) return Number(s);
    if (/^-?\d+\.\d+$/.test(s)) return Number(s);
    return s;
  }
  function parseInlineEntry(s) {
    s = s.trim();
    if (!s) return null;
    const k = s.indexOf(':');
    if (k <= 0) return null;
    const key = s.slice(0, k).trim();
    let v = s.slice(k + 1).trim();
    if (v) {
      if (v.startsWith('[') && v.endsWith(']')) {
        const arr = v.slice(1, -1).split(',').map(x => parseScalar(x.trim())).filter(x => x !== '');
        return { [key]: arr };
      }
      if (v.startsWith('{') && v.endsWith('}')) {
        const obj = {};
        for (const kv of v.slice(1, -1).split(',')) {
          const ci = kv.indexOf(':');
          if (ci > 0) obj[kv.slice(0, ci).trim()] = parseScalar(kv.slice(ci + 1).trim());
        }
        return { [key]: obj };
      }
      return { [key]: parseScalar(v) };
    }
    return { [key]: '__BLOCK__' };
  }
  function parseBlock(lines, i, minIndent) {
    const obj = {};
    let arr = null;
    let isArray = false;
    while (i < lines.length) {
      const r2 = lines[i];
      if (!r2.trim() || r2.trim().startsWith('#')) { i++; continue; }
      const ind2 = ind(r2);
      if (ind2 < minIndent) break;
      const t = r2.trim();
      if (t.startsWith('- ')) {
        if (!isArray) { isArray = true; arr = []; }
        const first = t.slice(2).trim();
        if (first) { arr.push(parseScalar(first)); i++; continue; }
        const itemIndent = ind2 + 2;
        const { value, next } = parseBlock(lines, i + 1, itemIndent);
        arr.push(value);
        i = next;
        continue;
      }
      const parsed = parseInlineEntry(t);
      if (parsed) {
        for (const [k, v] of Object.entries(parsed)) {
          if (v === '__BLOCK__') {
            const { value, next } = parseBlock(lines, i + 1, ind2 + 1);
            obj[k] = value; i = next;
          } else { obj[k] = v; i++; }
        }
      } else i++;
    }
    return { value: isArray ? arr : obj, next: i };
  }
  function pushItem(obj) { if (obj && Object.keys(obj).length) proxies.push(obj); }
  while (i < lines.length) {
    const raw = lines[i];
    if (!raw.trim() || raw.trim().startsWith('#')) { i++; continue; }
    const indent = ind(raw);
    if (indent <= 0) break;
    const t = raw.trim();
    if (t.startsWith('- ')) {
      pushItem(cur);
      cur = {};
      const first = t.slice(2);
      const ci = parseInlineEntry(first);
      if (ci) Object.assign(cur, ci);
      i++;
      const itemIndent = indent + 2;
      while (i < lines.length) {
        const r2 = lines[i];
        if (!r2.trim() || r2.trim().startsWith('#')) { i++; continue; }
        const ind2 = ind(r2);
        if (ind2 < itemIndent) break;
        if (ind2 === itemIndent && r2.trim().startsWith('- ')) {
          pushItem(cur); cur = null; break;
        }
        const parsed = parseInlineEntry(r2.trim());
        if (parsed) {
          for (const [k, v] of Object.entries(parsed)) {
            if (v === '__BLOCK__') {
              const { value, next } = parseBlock(lines, i + 1, ind2 + 1);
              cur[k] = value; i = next;
            } else { cur[k] = v; i++; }
          }
        } else i++;
      }
      continue;
    }
    i++;
  }
  pushItem(cur);
  return proxies;
}

function parseClashProxyToNode(p) {
  if (!p || typeof p !== 'object') return null;
  const name = p.name || '';
  const server = p.server || '';
  const port = Number(p.port) || 0;
  let type = (p.type || '').toLowerCase();
  if (type === 'shadowsocks') type = 'ss';
  if (type === 'shadowsocksr') type = 'ssr';
  if (type === 'hy2') type = 'hysteria2';
  if (!server) return null;
  const common = { name, server, port, raw: '' };
  const ws = p['ws-opts'] || {};
  const grpc = p['grpc-opts'] || {};
  const ro = p['reality-opts'] || {};
  const hosts = ws.headers || {};
  const alpnStr = (a) => Array.isArray(a) ? a.join(',') : (a || '');
  switch (type) {
    case 'vless': {
      const pbk = ro['public-key'] || ro.publicKey || p.publicKey || p.pbk || '';
      const security = pbk ? 'reality' : ((p.tls || p.security === 'tls') ? 'tls' : (p.security || 'none'));
      return { ...common, type, uuid: p.uuid || '', alterId: p.alterId || 0,
        network: p.network || 'tcp', security, sni: p.servername || p.sni || '',
        fp: p['client-fingerprint'] || p.fingerprint || '', flow: p.flow || '',
        host: hosts.Host || p.host || '', path: ws.path || p.path || '', headerType: ws.type || '',
        serviceName: grpc['grpc-service-name'] || p['service-name'] || '',
        pbk, sid: ro['short-id'] || ro.shortId || p.shortId || p.sid || '',
        alpn: alpnStr(p.alpn), allowInsecure: !!(p['skip-cert-verify'] || p.allowInsecure), encryption: p.encryption || 'none' };
    }
    case 'vmess':
      return { ...common, type, uuid: p.uuid || '', alterId: p.alterId || 0,
        security: p.cipher || 'auto', network: p.network || 'tcp', headerType: ws.type || p['header-type'] || 'none',
        tls: !!p.tls, sni: p.servername || p.sni || '', host: hosts.Host || p.host || '', path: ws.path || p.path || '',
        alpn: alpnStr(p.alpn), fp: p['client-fingerprint'] || p.fingerprint || '', flow: p.flow || '' };
    case 'ss':
      return { ...common, type, method: p.cipher || p.method || '', password: p.password || '',
        plugin: p.plugin ? (p['plugin-opts'] && Object.keys(p['plugin-opts']).length ? p.plugin + ';' + Object.entries(p['plugin-opts']).map(([k,v]) => k + '=' + v).join(';') : p.plugin) : (p['plugin-opts'] && Object.keys(p['plugin-opts']).length ? Object.entries(p['plugin-opts']).map(([k,v]) => k + '=' + v).join(';') : '') };
    case 'ssr':
      return { ...common, type, method: p.cipher || '', password: p.password || '',
        protocol: p.protocol || '', obfs: p.obfs || '',
        obfsparam: p['obfs-param'] || '', protoparam: p['protocol-param'] || '' };
    case 'trojan':
      return { ...common, type, password: p.password || '',
        network: p.network || 'tcp', sni: p.servername || '',
        host: hosts.Host || '', path: ws.path || '',
        fp: p['client-fingerprint'] || '', flow: p.flow || '',
        alpn: alpnStr(p.alpn), pbk: ro['public-key'] || '', sid: ro['short-id'] || '',
        serviceName: grpc['grpc-service-name'] || '', security: p.tls === false ? 'none' : 'tls' };
    case 'hysteria2':
      return { ...common, type, password: p.password || '', sni: p.servername || p.sni || '',
        insecure: !!p['skip-cert-verify'], obfs: p.obfs || '',
        obfsPassword: p['obfs-password'] || '', alpn: alpnStr(p.alpn),
        fingerprint: p.fingerprint || '', pinSHA256: p.pinSHA256 || '' };
    case 'hysteria':
      return { ...common, type, auth: p.auth_str || p.auth || '',
        up: String(p.up || '').replace(/[^0-9.]/g, ''),
        down: String(p.down || '').replace(/[^0-9.]/g, ''),
        sni: p.servername || p.sni || '', insecure: !!p['skip-cert-verify'],
        alpn: alpnStr(p.alpn), obfs: p.obfs || '', protocol: p.protocol || 'udp' };
    case 'tuic':
      return { ...common, type, uuid: p.uuid || '', password: p.password || '',
        congestion: p['congestion-controller'] || p.congestion_control || 'bbr',
        udpRelayMode: p['udp-relay-mode'] || p.udp_relay_mode || 'native',
        sni: p.servername || p.sni || '', insecure: !!p['skip-cert-verify'] || !!p.insecure,
        alpn: alpnStr(p.alpn) };
    case 'anytls':
      return { ...common, type, password: p.password || '',
        sni: p.servername || p.sni || '', insecure: !!p['skip-cert-verify'] || !!p.insecure,
        alpn: alpnStr(p.alpn), idle: p['idle-session-check-interval'] || p.idle || '' };
    case 'socks5': case 'socks':
      return { ...common, type, username: p.username || '', password: p.password || '' };
    case 'http':
      return { ...common, type, username: p.username || '', password: p.password || '',
        tls: !!p.tls, sni: p.servername || '' };
    default:
      return null;
  }
}

async function fetchAllNodes(cfg, ctx) {
  const all = [];
  const cache = cfg.cacheTtl > 0 ? getCache(ctx) : null;
  // Fetch upstreams with bounded concurrency to avoid hitting Workers subrequest limits
  const results = new Array(cfg.sources.length);
  const workerCount = Math.min(6, cfg.sources.length);
  let nextIdx = 0;
  await Promise.all(Array.from({ length: workerCount }, async () => {
    while (nextIdx < cfg.sources.length) {
      const idx = nextIdx++;
      const url = cfg.sources[idx];
      const rawKey = 'raw:' + hashStr(cfg.ua) + ':' + url;
      let text = null, headers = null;
      if (cache) {
        const cached = await cache.match(rawKey);
        if (cached && cached.ok) {
          const t = await cached.text();
          if (t) { text = t; headers = cached.headers; }
        }
      }
      if (text === null) {
        try {
          const r = await fetchText(url, cfg);
          text = r.text;
          headers = r.headers;
          if (text && cache) {
            // Cache the raw headers too, so subscription-userinfo can be read next time
            const cacheHeaders = { 'Cache-Control': 'max-age=' + cfg.cacheTtl, 'Content-Type': 'text/plain' };
            if (headers.get('subscription-userinfo')) cacheHeaders['subscription-userinfo'] = headers.get('subscription-userinfo');
            await cache.put(rawKey, new Response(text, { headers: cacheHeaders }));
          }
        } catch (e) {
          results[idx] = { nodes: [], error: e.message, url };
          continue;
        }
      }
      let nodes = [];
      if (text) {
        try { nodes = parseSubscriptionText(text); }
        catch (e) { /* ignore parse errors */ }
      }
      results[idx] = { nodes, headers, error: null, url };
    }
  }));
  const errors = [];
  for (const r of results) {
    if (r.error) errors.push({ url: r.url, error: r.error });
    if (r.nodes && r.nodes.length) all.push(...r.nodes);
  }
  // Extract traffic fields from the first valid header (aggregated later)
  const collectedHeaders = results.map(r => r.headers);
  // Manual nodes
  for (const link of cfg.manualNodes) {
    try {
      const n = parseNodeLink(link);
      if (n) all.push(n);
    } catch (e) { /* ignore */ }
  }
  return { nodes: all, errors, rawHeaders: collectedHeaders };
}

function parseSubscriptionText(text) {
  const nodes = [];
  let content = text;
  if (looksLikeBase64(content)) {
    const dec = b64Decode(content);
    if (dec) content = dec;
  }
  const lines = content.split(/\r?\n/);
  for (const line of lines) {
    const n = parseNodeLink(line);
    if (n) nodes.push(n);
  }
  // Even with a few links parsed, try the Clash proxies block for extra fields
  if (/^proxies:\s/m.test(content) || /\nproxies:\s/m.test(content)) {
    const proxies = extractClashProxies(content);
    for (const p of proxies) {
      const n = parseClashProxyToNode(p);
      if (n && !nodes.some(x => x.server === n.server && x.port === n.port && x.type === n.type)) {
        nodes.push(n);
      }
    }
  }
  return nodes.filter(n => n && n.server);
}

/* Aggregate upstream subscription-userinfo: sum upload/download, take the earliest
 * expiry. Returns a standard header value or null. */
function aggregateUserInfo(headersList) {
  let up = 0, down = 0, total = 0, expire = 0, hasAny = false, earliestExpire = 0;
  for (const h of headersList) {
    if (!h) continue;
    const v = h.get ? h.get('subscription-userinfo') : (h['subscription-userinfo'] || h['Subscription-Userinfo']);
    if (!v) continue;
    hasAny = true;
    const m = {
      upload: /upload\s*=\s*(\d+)/i.exec(v) ? Number(/upload\s*=\s*(\d+)/i.exec(v)[1]) : 0,
      download: /download\s*=\s*(\d+)/i.exec(v) ? Number(/download\s*=\s*(\d+)/i.exec(v)[1]) : 0,
      total: /total\s*=\s*(\d+)/i.exec(v) ? Number(/total\s*=\s*(\d+)/i.exec(v)[1]) : 0,
      expire: /expire\s*=\s*(\d+)/i.exec(v) ? Number(/expire\s*=\s*(\d+)/i.exec(v)[1]) : 0,
    };
    up += m.upload || 0;
    down += m.download || 0;
    total += m.total || 0;
    if (m.expire) {
      if (earliestExpire === 0 || m.expire < earliestExpire) earliestExpire = m.expire;
    }
    if (m.expire) expire = m.expire;
  }
  if (!hasAny) return null;
  const parts = [];
  if (up || down || total) {
    parts.push('upload=' + up, 'download=' + down, 'total=' + total);
  } else {
    parts.push('upload=0', 'download=0', 'total=0');
  }
  if (earliestExpire || expire) parts.push('expire=' + (earliestExpire || expire));
  return parts.join('; ');
}

/* Required fields per protocol. A node that parses but lacks its credential makes an
 * invalid proxy, and Clash rejects the WHOLE config over one. Unknown protocols pass. */
const NODE_REQUIRED = {
  vless:     ['uuid', 'server', 'port'],
  vmess:     ['uuid', 'server', 'port'],
  ss:        ['method', 'password', 'server', 'port'],
  ssr:       ['method', 'password', 'server', 'port'],
  trojan:    ['password', 'server', 'port'],
  hysteria2: ['password', 'server', 'port'],
  hysteria:  ['auth', 'server', 'port'],
  tuic:      ['uuid', 'password', 'server', 'port'],
  anytls:    ['password', 'server', 'port'],
  socks:     ['server', 'port'],
  socks5:    ['server', 'port'],
  http:      ['server', 'port'],
};

/* First missing required field name, or null when valid. */
function nodeMissingField(n) {
  const req = NODE_REQUIRED[n && n.type];
  if (!req) return null;
  for (const f of req) {
    const v = n[f];
    if (v === undefined || v === null || v === '' || (typeof v === 'number' && !Number.isFinite(v))) return f;
  }
  return null;
}

function applyFilters(nodes, cfg) {
  let out = nodes;
  // Ignore invalid regexes instead of 500ing the whole site on a bad config
  const compile = (arr) => arr.map(s => { try { return new RegExp(s, 'i'); } catch (e) { return null; } }).filter(Boolean);
  if (cfg.include && cfg.include.length) {
    const re = compile(cfg.include);
    out = out.filter(n => re.some(r => r.test(n.name)));
  }
  if (cfg.exclude && cfg.exclude.length) {
    const re = compile(cfg.exclude);
    out = out.filter(n => !re.some(r => r.test(n.name)));
  }
  // Dedupe by server|port|type
  const seen = new Set();
  out = out.filter(n => {
    const key = (n.server || '') + '|' + (n.port || '') + '|' + (n.type || '');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  // Required-field check: drop incomplete nodes and record why for the admin page
  const dropped = [];
  out = out.filter(n => {
    const miss = nodeMissingField(n);
    if (miss) {
      dropped.push({ name: n.name || '', type: n.type || '', missing: miss });
      return false;
    }
    return true;
  });
  return { nodes: out, dropped };
}

/* ======================= Auth & security ======================= */

/* Constant-time string compare: no early return, so the length is not leaked. */
function safeEqual(a, b) {
  a = String(a || ''); b = String(b || '');
  if (a.length !== b.length) {
// Finish the loop anyway; never return early
    const max = Math.max(a.length, b.length);
    let d = 1;
    for (let i = 0; i < max; i++) {
      const ca = i < a.length ? a.charCodeAt(i) : 0;
      const cb = i < b.length ? b.charCodeAt(i) : 0;
      d |= ca ^ cb;
    }
    return false;
  }
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/* ======================= Admin auth (password + signed session) =======================
 * Credentials never reach the URL, logs or front-end JS; KV stores only a PBKDF2 hash. */

const ADMIN_AUTH_KEY = 'admin_auth';
const ADMIN_SESSION_KEY = 'admin_session_key';
const ADMIN_COOKIE = 'subgroup_admin';
const ADMIN_COOKIE_VER = 'v1';
const PBKDF2_ITER = 150000;

function bytesToHex(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += bytes[i].toString(16).padStart(2, '0');
  return s;
}

function bytesToB64Url(bytes) {
  return bytesToB64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64UrlToBytes(s) {
  let t = s.replace(/-/g, '+').replace(/_/g, '/');
  while (t.length % 4 !== 0) t += '=';
  return b64ToBytes(t);
}

function passwordPolicyError(pw) {
  if (typeof pw !== 'string') return '密码必须是字符串';
  if (pw.length < 8) return '密码至少需要 8 位';
  if (pw.length > 128) return '密码不能超过 128 位';
  if (!/[A-Za-z]/.test(pw)) return '密码需包含字母';
  if (!/[0-9]/.test(pw)) return '密码需包含数字';
  if (!/[^A-Za-z0-9]/.test(pw)) return '密码需包含特殊字符';
  return null;
}

async function derivePassword(password, salt, iterations) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256);
  return bytesToHex(new Uint8Array(bits));
}

async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iterations = PBKDF2_ITER;
  const hash = await derivePassword(password, salt, iterations);
  return { hash, salt: bytesToB64(salt), iterations, algo: 'PBKDF2-SHA256', updatedAt: Date.now() };
}

async function verifyPassword(rec, password) {
  if (!rec || !rec.salt || !rec.hash) return false;
  let salt;
  try { salt = b64ToBytes(rec.salt); } catch (e) { return false; }
  const h = await derivePassword(password, salt, rec.iterations || PBKDF2_ITER);
  return safeEqual(h, rec.hash);
}

async function loadAdminAuth(env) {
  const ns = env[KV_NS];
  if (!ns) return null;
  try { return await ns.get(ADMIN_AUTH_KEY, 'json'); } catch (e) { return null; }
}

async function saveAdminAuth(env, rec) {
  const ns = env[KV_NS];
  if (!ns) throw new Error('KV 未绑定');
  await ns.put(ADMIN_AUTH_KEY, JSON.stringify(rec));
}

function sessionTtlMs(env) {
  const m = Number(env.SESSION_TTL);
  if (Number.isFinite(m) && m > 0) return m * 60 * 1000;
  return 30 * 60 * 1000;
}

async function getSessionKey(env) {
  if (env.SESSION_SECRET) return new TextEncoder().encode(String(env.SESSION_SECRET));
  const ns = env[KV_NS];
  if (!ns) return null;
  let raw = await ns.get(ADMIN_SESSION_KEY);
  if (!raw) {
    raw = bytesToB64(crypto.getRandomValues(new Uint8Array(32)));
    await ns.put(ADMIN_SESSION_KEY, raw);
  }
  return new TextEncoder().encode(raw);
}

async function hmacSign(keyBytes, data) {
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data));
  return new Uint8Array(sig);
}

async function makeSessionCookie(env, ttlMs, requestUrl) {
  const key = await getSessionKey(env);
  if (!key) return null;
  const expMs = Date.now() + ttlMs;
  const sig = await hmacSign(key, ADMIN_COOKIE_VER + '.' + expMs);
  const val = ADMIN_COOKIE_VER + '.' + expMs + '.' + bytesToB64Url(sig);
  const secure = requestUrl.startsWith('https:') ? '; Secure' : '';
  return ADMIN_COOKIE + '=' + val + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + Math.ceil(ttlMs / 1000) + secure;
}

async function verifySessionCookie(cookieHeader, env) {
  if (!cookieHeader) return false;
  const key = await getSessionKey(env);
  if (!key) return false;
  for (const part of cookieHeader.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const name = part.slice(0, i).trim();
    if (name !== ADMIN_COOKIE) continue;
    const val = part.slice(i + 1).trim();
    const seg = val.split('.');
    if (seg.length !== 3 || seg[0] !== ADMIN_COOKIE_VER) continue;
    const expMs = Number(seg[1]);
    if (!Number.isFinite(expMs) || expMs <= Date.now()) continue;
    let sig;
    try { sig = b64UrlToBytes(seg[2]); } catch (e) { continue; }
    const expected = await hmacSign(key, ADMIN_COOKIE_VER + '.' + seg[1]);
    if (safeEqual(sig, expected)) return true;
  }
  return false;
}

/* Local no-auth switch: only when DEV_NO_AUTH is explicitly "1"/"true" AND the request
 * comes from loopback. Deploying it by accident still refuses public traffic. */
function devNoAuth(request, env) {
  const flag = String((env && env.DEV_NO_AUTH) || '').toLowerCase();
  if (flag !== '1' && flag !== 'true' && flag !== 'on') return false;
  let host = '';
  try { host = new URL(request.url).hostname.toLowerCase(); } catch (e) { return false; }
  if (host.startsWith('[') && host.endsWith(']')) host = host.slice(1, -1);
  const isLoopbackHost = host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '0.0.0.0';
  if (!isLoopbackHost) return false;
// Cloudflare always sends CF-Connecting-IP. A non-loopback value means real edge
// traffic, so DEV_NO_AUTH is refused.
  const ip = (request.headers.get('CF-Connecting-IP') || '').trim();
  if (ip && ip !== '127.0.0.1' && ip !== '::1') return false;
  return true;
}

async function checkAdmin(request, env) {
  if (devNoAuth(request, env)) return true;
  return verifySessionCookie(request.headers.get('Cookie') || '', env);
}

function adminCookieCleared(requestUrl) {
  const secure = requestUrl && String(requestUrl).startsWith('https:') ? '; Secure' : '';
  return ADMIN_COOKIE + '=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0' + secure;
}

function adminAuthResponse(payload, cookie, status) {
  const h = secHeaders('application/json');
  if (cookie) h['Set-Cookie'] = cookie;
  return new Response(JSON.stringify(payload), { status: status || 200, headers: h });
}

async function handleAdminLogin(env, body, request) {
  const auth = await loadAdminAuth(env);
  if (!auth) return jsonResponse({ error: '尚未设置管理员密码, 请先访问管理页完成初始化', code: 'E_NO_PW' }, 403);
  const pw = String(body.password || '');
  if (!(await verifyPassword(auth, pw))) return jsonResponse({ error: '密码错误', code: 'E_BAD_PW' }, 401);
  const cookie = await makeSessionCookie(env, sessionTtlMs(env), request.url);
  if (!cookie) return jsonResponse({ error: 'KV 未绑定且未配置 SESSION_SECRET', code: 'E_NO_KV' }, 500);
  adminRateReset(clientIp(request));
  return adminAuthResponse({ ok: true }, cookie);
}

async function handleAdminSetup(env, body, request) {
  const auth = await loadAdminAuth(env);
  if (auth) return jsonResponse({ error: '管理员密码已设置, 请直接登录', code: 'E_PW_SET' }, 403);
  const pw = String(body.password || '');
  if (pw !== String(body.confirm || '')) return jsonResponse({ error: '两次输入的密码不一致', code: 'E_PW_MISMATCH' }, 400);
  const policy = passwordPolicyError(pw);
  if (policy) return jsonResponse({ error: policy }, 400);
  await saveAdminAuth(env, await hashPassword(pw));
  const cookie = await makeSessionCookie(env, sessionTtlMs(env), request.url);
  if (!cookie) return jsonResponse({ error: 'KV 未绑定且未配置 SESSION_SECRET', code: 'E_NO_KV' }, 500);
  adminRateReset(clientIp(request));
  return adminAuthResponse({ ok: true }, cookie);
}

async function handleAdminChangePassword(env, body) {
  const auth = await loadAdminAuth(env);
  if (!auth) return jsonResponse({ error: '尚未设置管理员密码', code: 'E_NO_PW_CHG' }, 400);
  if (!(await verifyPassword(auth, String(body.oldPassword || '')))) return jsonResponse({ error: '旧密码错误', code: 'E_OLD_PW' }, 401);
  const policy = passwordPolicyError(String(body.newPassword || ''));
  if (policy) return jsonResponse({ error: policy }, 400);
  await saveAdminAuth(env, await hashPassword(String(body.newPassword)));
  return jsonResponse({ ok: true });
}

function handleAdminLogout(request) {
  return adminAuthResponse({ ok: true }, adminCookieCleared(request && request.url));
}

function isSafeUrl(u) {
  let url;
  try { url = new URL(u); } catch (e) { return false; }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
  let host = url.hostname.toLowerCase();
  if (!host) return false;
  // The URL standard keeps brackets in hostname for IPv6; strip them first
  if (host.startsWith('[') && host.endsWith(']')) host = host.slice(1, -1);
  if (host === 'localhost' || host === '0.0.0.0' || host === '0' || host === 'metadata.google.internal' ||
      host === 'metadata' || host === 'metadata.google.internal.') return false;
  // Reserved internal suffix domains
  for (const suf of ['.local', '.internal', '.corp', '.home', '.lan', '.intranet', '.localhost']) {
    if (host.endsWith(suf)) return false;
  }
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    if (isPrivateIpv4(host)) return false;
  } else if (host.includes(':')) {
    // IPv6: reject loopback / link-local / ULA / cloud metadata / 6to4 / NAT64 /
    // discard / private IPv4-mapped addresses (both dotted-quad and hex-normalized)
    if (host.includes('::ffff:')) {
      const m = host.match(/::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/);
      if (m) {
        if (isPrivateIpv4(m[1])) return false;
      } else {
        const mh = host.match(/::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
        if (!mh) return false;
        const hi = parseInt(mh[1], 16), lo = parseInt(mh[2], 16);
        const mapped = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
        if (isPrivateIpv4(mapped)) return false;
      }
    }
    if (host === '::' || host === '::1') return false;
    if (host.startsWith('fe80:')) return false;        // 链路本地
    if (host.startsWith('fe90:') || host.startsWith('fea0:') || host.startsWith('feb0:')) return false;
    if (/^f[cd][0-9a-f]{2}:/.test(host)) return false; // ULA fc00::/7
    if (host.startsWith('2002:')) return false;         // 6to4 可映射任意 IPv4
    if (host.startsWith('64:ff9b:')) return false;      // NAT64 well-known prefix
    if (host.startsWith('100::')) return false;         // discard prefix
    if (host.startsWith('ff00:') || host.startsWith('ff')) return false; // 组播
    // Parse into segments for a stricter check
    const segs = host.split(':');
    if (segs.some(s => s === '')) {
      // Contains "::" expansion; simplified: any leading 16 bits >= 0xff00 counts as
      // multicast / reserved
    }
  } else {
    // Reject dotless hostnames (bare internal names) outright; only domains or public
    // IPs are allowed
    if (!host.includes('.')) return false;
  }
  return true;
}

/* ======================= Admin endpoint protection ======================= */

/* In-memory rate limit for AUTH attempts only — never ordinary admin requests, or normal
 * use would lock the owner out. Per isolate, which is enough to raise the bar. */
const ADMIN_RATE_LIMIT = 10;
const ADMIN_RATE_WINDOW = 60 * 1000;
const adminAttempts = new Map();

/* Auth actions: rate-limited because they are callable unauthenticated (brute-force entry) */
const AUTH_ACTIONS = new Set(['admin-login', 'admin-setup', 'admin-change-password']);

function adminRateLimited(ip) {
  const now = Date.now();
  let arr = adminAttempts.get(ip) || [];
  // Drop expired entries
  arr = arr.filter(t => now - t < ADMIN_RATE_WINDOW);
  if (arr.length >= ADMIN_RATE_LIMIT) {
    adminAttempts.set(ip, arr);
    return true;
  }
  arr.push(now);
  // Trim to the cap so memory does not grow unbounded
  if (arr.length > ADMIN_RATE_LIMIT * 2) arr = arr.slice(-ADMIN_RATE_LIMIT);
  adminAttempts.set(ip, arr);
  return false;
}

/* Clear the failure count for this IP after a successful login, so a normal user who
 * mistypes a few times does not lock themselves out. */
function adminRateReset(ip) {
  adminAttempts.delete(ip);
}

/* Periodically sweep expired IP counters across the whole map; doing it on demand avoids
 * unbounded memory growth. Callers just invoke it after each auth check — no setInterval
 * (Workers has no such API). */
function adminRateSweep() {
  const now = Date.now();
  for (const [ip, arr] of adminAttempts) {
    const live = arr.filter(t => now - t < ADMIN_RATE_WINDOW);
    if (live.length === 0) adminAttempts.delete(ip);
    else if (live.length !== arr.length) adminAttempts.set(ip, live);
  }
}

/* Piggyback an expiry sweep on getCache calls, reclaiming gradually within one isolate. */
let lastSweep = 0;
function maybeSweep() {
  const now = Date.now();
  if (now - lastSweep > 300000) { lastSweep = now; adminRateSweep(); }
}

function clientIp(request) {
  return request.headers.get('CF-Connecting-IP')
    || (request.headers.get('X-Forwarded-For') || '').split(',')[0].trim()
    || 'unknown';
}

/* Simplified IPv4-mapped / IPv6 parsing into 4 segments: only for the simple form
 * without "::". */
function adminHeaders() {
  const h = secHeaders('text/html; charset=utf-8', true);
  h['Content-Security-Policy'] = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; font-src 'self' data:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
  h['X-Robots-Tag'] = 'noindex, nofollow';
  return h;
}

/* All HTML pages share one header set with CSP at default-src 'none' (inline script and
 * style only). img-src needs 'self' for the same-origin apple-touch-icon. */
function htmlPageHeaders() { return adminHeaders(); }

/* ======================= KV-backed admin storage ======================= */


function normalizeSocialUrl(val, type) {
  if (!val || typeof val !== 'string') return '';
  val = val.trim();
  if (!val) return '';
  if (type === 'github') {
    if (/^https?:\/\//i.test(val)) return val;
    const u = val.replace(/^@+/, '').replace(/^github\.com\//i, '');
    return 'https://github.com/' + u;
  }
  if (type === 'telegram') {
    if (/^https?:\/\//i.test(val)) return val;
    const u = val.replace(/^@+/, '').replace(/^t\.me\//i, '');
    return 'https://t.me/' + u;
  }
  return val;
}

/* Default social and open-source links */
/* Cap on custom links. More would burst the pill row on visitor pages, and that is not
 * how many "contact points" anyone needs anyway. */
const SOCIAL_LINK_MAX = 6;
const SOCIAL_LINK_NAME_MAX = 24;

/* Normalise custom links: name required, URL must be http(s) and pass the SSRF
 * allow-list. Icons stay generic — inferring the platform from the domain needs a mapping
 * table forever, and guessing wrong is worse than not guessing. */
function normalizeSocialLinks(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const it of list) {
    if (!it || typeof it !== 'object') continue;
    const name = String(it.name == null ? '' : it.name).trim().slice(0, SOCIAL_LINK_NAME_MAX);
    const url = String(it.url == null ? '' : it.url).trim();
    if (!name || !url) continue;
    if (!/^https?:\/\//i.test(url) || !isSafeUrl(url)) continue;
    out.push({ name, url });
    if (out.length >= SOCIAL_LINK_MAX) break;
  }
  return out;
}

const DEFAULT_SOCIAL_CONFIG = {
  github: GITHUB_PROFILE,
  telegram: TELEGRAM_URL,
  /* Extra contact points beyond GitHub / Telegram (blog / X / Discord / group...).
   * An empty array is the default — no sample entries, otherwise a fresh deployment looks
   * like it is advertising for someone. */
  links: [],
};

/* Default affiliate (provider recommendation) config */
const DEFAULT_AFF_CONFIG = {
  /* Off by default in the open-source build: the sample entries point at example.com, so showing them by default would make a fresh deployment look like it advertises providers that do not exist. */
  enabled: false,
  title: '精选网络与优质机场推荐',
  /* Empty subtitle means "use the built-in copy". That copy lives in the i18n table and
   * follows the UI language — hard-coding a Chinese string here would leak a Chinese line
   * into the English UI. */
  sub: '',
  showOnLogin: true,
  showOnSidebar: true,
  items: [
    {
      name: '极速 IEPL 跨境专线',
      desc: '晚高峰千兆跑满，低延迟游戏、4K/8K 极速秒开首选。',
      url: 'https://example.com/aff1',
      badge: '官方精选',
      tag: 'IEPL专线',
      price: '低至 ¥15/月',
      coupon: 'SUBGROUP88',
      discount: '限时 88 折',
      features: ['晚高峰千兆跑满', '原生解锁 ChatGPT/Netflix', '全平台客户端一键连接']
    },
    {
      name: '高速 BGP 智能加速',
      desc: '全节点原生解锁流媒体与 AI，多线负载均衡与容灾。',
      url: 'https://example.com/aff2',
      badge: '超低延迟',
      tag: 'BGP全互联',
      price: '低至 ¥12/月',
      coupon: 'SUBGROUP90',
      discount: '首单 9 折',
      features: ['专线智能路由', '多活容灾 SLA 99.99%', '不限设备并发数']
    }
  ]
};

const KV_CONFIG_KEY = 'config';
const KV_NS = 'CFSUB_KV';

async function loadKVConfig(env) {
  const ns = env[KV_NS];
  if (!ns) return null;
  try {
    const raw = await ns.get(KV_CONFIG_KEY, 'json');
    return raw || null;
  } catch (e) {
    return null;
  }
}

async function saveKVConfig(env, obj) {
  const ns = env[KV_NS];
  if (!ns) throw new Error('KV 未绑定');
  await ns.put(KV_CONFIG_KEY, JSON.stringify(obj));
}

/* ======================= Share tokens =======================
 * share:<id>:<secret> — a third credential, independent of SUB_TOKEN, granting a restricted subscription (group/format allow-lists, expiry, usage cap).
 */

const KV_SHARES_KEY = 'shares';
const SHARE_TOKEN_PREFIX = 'share:';
const SHARE_SECRET_LEN = 20;
const SHARE_ID_LEN = 8;
const SHARE_CHARSET = 'abcdefghijklmnopqrstuvwxyz0123456789';
const SHARE_SECRET_CHARSET = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

function randStr(len, charset) {
  const u = new Uint8Array(len);
  // Workers ships crypto.getRandomValues
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(u);
  } else {
    for (let i = 0; i < len; i++) u[i] = Math.floor(Math.random() * 256);
  }
  let s = '';
  for (let i = 0; i < len; i++) s += charset[u[i] % charset.length];
  return s;
}

function newShareId() { return randStr(SHARE_ID_LEN, SHARE_CHARSET); }
function newShareSecret() { return randStr(SHARE_SECRET_LEN, SHARE_SECRET_CHARSET); }
function makeShareToken(id, secret) { return SHARE_TOKEN_PREFIX + id + ':' + secret; }

async function loadKVShares(env) {
  const ns = env[KV_NS];
  if (!ns) return [];
  try {
    const raw = await ns.get(KV_SHARES_KEY, 'json');
    return Array.isArray(raw) ? raw : [];
  } catch (e) { return []; }
}

async function saveKVShares(env, arr) {
  const ns = env[KV_NS];
  if (!ns) throw new Error('KV 未绑定');
  await ns.put(KV_SHARES_KEY, JSON.stringify(arr));
}

/* ======================= Share-token uses throttling =======================
 * A KV write per pull burns the Free plan's 1000 writes/day, after which even saving config fails.
 */
const SHARE_USES_FLUSH_MS = 5 * 60 * 1000;
const shareUsesPending = new Map();   // shareId -> { delta, lastFlush, lastUsedAt }

/* KV uses + not-yet-flushed delta = the effective value used for the maxUses check */
function shareEffectiveUses(share) {
  const st = shareUsesPending.get(share.id);
  return (share.uses || 0) + (st ? st.delta : 0);
}

function bumpShareUses(env, ctx, share) {
  const now = Date.now();
  let st = shareUsesPending.get(share.id);
  if (!st) { st = { delta: 0, lastFlush: 0, lastUsedAt: 0 }; shareUsesPending.set(share.id, st); }
  st.delta++;
  st.lastUsedAt = now;
  if (now - st.lastFlush < SHARE_USES_FLUSH_MS) return;
  st.lastFlush = now;
  const delta = st.delta;
  st.delta = 0;
  const id = share.id;
  try {
    ctx.waitUntil((async () => {
      try {
        const latest = await loadKVShares(env);
        let hit = false;
        for (const s of latest) {
          if (s.id !== id) continue;
          s.uses = (s.uses || 0) + delta;
          s.lastUsedAt = Math.max(s.lastUsedAt || 0, now);
          hit = true;
          break;
        }
        if (!hit) return;                       // 令牌已被删除, 丢弃这段计数
        await saveKVShares(env, latest);
      } catch (e) {
        // Write failed: put the delta back and retry in the next window
        const cur = shareUsesPending.get(id);
        if (cur) cur.delta += delta;
      }
    })());
  } catch (e) { /* ignore */ }
}

/* Validate / normalise one share input; returns {ok, error?, value?}. */
function normalizeShareInput(input, existing) {
  if (!input || typeof input !== 'object') return { ok: false, error: 'share 必须是对象' };
  const label = String(input.label || '').trim().slice(0, 60);
  if (!label) return { ok: false, error: 'label 必填' };
  let groups = input.groups;
  if (groups !== undefined && groups !== null) {
    if (!Array.isArray(groups)) return { ok: false, error: 'groups 必须是数组或 null' };
    groups = groups.map(s => String(s).trim()).filter(Boolean);
    if (groups.length === 0) groups = null;
  } else groups = null;
  let formats = input.formats;
  if (formats !== undefined && formats !== null) {
    if (!Array.isArray(formats)) return { ok: false, error: 'formats 必须是数组或 null' };
    formats = formats.map(s => String(s).trim().toLowerCase()).filter(s => ['clash','base64','singbox','raw'].includes(s));
    if (formats.length === 0) formats = null;
  } else formats = null;
  let expiresAt = input.expiresAt;
  if (expiresAt !== undefined && expiresAt !== null && expiresAt !== '' && expiresAt !== 0 && String(expiresAt).trim() !== '0') {
    expiresAt = Number(expiresAt);
    if (!Number.isFinite(expiresAt) || expiresAt < 0) return { ok: false, error: 'expiresAt 必须是非负数(毫秒时间戳)' };
  } else expiresAt = 0;
  let maxUses = input.maxUses;
  if (maxUses !== undefined && maxUses !== null && maxUses !== '') {
    maxUses = Number(maxUses);
    if (!Number.isInteger(maxUses) || maxUses < 0) return { ok: false, error: 'maxUses 必须是非负整数' };
  } else maxUses = 0;
  const disabled = !!input.disabled;
  const value = { label, groups, formats, expiresAt, maxUses, disabled };
  if (existing) value.id = existing.id, value.token = existing.token, value.uses = existing.uses || 0, value.createdAt = existing.createdAt || Date.now();
  return { ok: true, value };
}

/* Resolve a token: a SUB_TOKEN hit yields full access, a share:<id>:<secret> hit yields a restricted context, anything else yields null. */
function resolveSubToken(cfg, rawToken, shares) {
  if (rawToken && String(rawToken).length > 512) return null;
  if (!rawToken) {
    if (!cfg.subToken) return { kind: 'full' };
    return null;
  }
  if (cfg.subToken && safeEqual(rawToken, cfg.subToken)) return { kind: 'full' };
  // Share-token parsing
  if (!rawToken.startsWith(SHARE_TOKEN_PREFIX)) {
    return null;
  }
  const rest = rawToken.slice(SHARE_TOKEN_PREFIX.length);
  const i = rest.indexOf(':');
  if (i <= 0 || i === rest.length) return null;
  const id = rest.slice(0, i);
  const secret = rest.slice(i + 1);
  const share = shares.find(s => s.id === id);
  if (!share) return null;
  // Compare the whole token string in constant time when checking the secret
  if (!safeEqual(rawToken, share.token)) return null;
  if (share.disabled) return null;
  if (share.expiresAt && Date.now() >= share.expiresAt) return null;
  if (share.maxUses && shareEffectiveUses(share) >= share.maxUses) return null;
  return { kind: 'share', share, id };
}

/* Apply a share's group / format allow-lists to the request; returns {ok, error?}. */
function applyShareToRequest(share, requestedFormat, groupFilter) {
  if (share.formats && requestedFormat && !share.formats.includes(requestedFormat)) {
    return {
      ok: false,
      error: '此分享令牌不允许该输出格式',
      errorEn: 'This share token does not permit the requested output format',
    };
  }
  if (share.groups) {
    if (groupFilter && !share.groups.includes(groupFilter)) {
      return {
        ok: false,
        error: '此分享令牌不允许访问该分组',
        errorEn: 'This share token does not permit access to the requested group',
      };
    }
  }
  return { ok: true };
}

/* Apply the share's group allow-list to the data returned to the client (with no group
 * parameter, only allow-listed groups survive). */
function filterDataByShare(data, share) {
  if (!share || !share.groups) return data;
  data.groups = data.groups.filter(g => share.groups.includes(g.label));
  // Filter items as well, so base64 / raw output cannot bypass the allow-list
  if (data.items) data.items = data.items.filter(it => share.groups.includes(it.group));
  return data;
}

/* ======================= Shared design system =======================
 * One token set for all pages: colours/radii/shadows/spacing only via CSS variables; light/dark via prefers-color-scheme on :root; 44px minimum hit area; depth from --sh-1/2/3 rather than borders.
 */

/* Strip CSS comments before sending to the browser: they are for developers, not
 * visitors (a page measured 37% comments). Runs once at load and skips quoted content. */
function stripCssComments(css) {
  let out = '', i = 0;
  const n = css.length;
  let quote = '';
  while (i < n) {
    const ch = css[i];
    if (quote) {
      out += ch;
      if (ch === '\\') { out += css[i + 1] || ''; i += 2; continue; }
      if (ch === quote) quote = '';
      i++;
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; out += ch; i++; continue; }
    if (ch === '/' && css[i + 1] === '*') {
      const end = css.indexOf('*/', i + 2);
      i = end < 0 ? n : end + 2;
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

const DARK_TOKENS_CSS = `
  --accent:#fafafa;
  --accent-2:#d4d4d8;
  --accent-tx:#fafafa;
  --on-accent:#09090b;
  --btn-bg:#fafafa;
  --btn-bg-hover:#e4e4e7;
  --btn-fg:#09090b;
  --ok:#34d399;
  --warn:#fbbf24;
  --err:#f87171;
  --bg:#09090b;
  --rail-bg:#0f0f12;
  --card-bg:#131317;
  --card-bd:rgba(255,255,255,.09);
  --card-hi:#1a1a20;
  --solid:#0f0f12;
  --solid-2:#1a1a20;
  --glass:rgba(9,9,11,.88);
  --fg:#fafafa;
  --fg-2:#a1a1aa;
  --fg-3:#8b8b94;
  --line:rgba(255,255,255,.07);
  --line-2:rgba(255,255,255,.14);
  --fill:rgba(255,255,255,.03);
  --fill-2:rgba(255,255,255,.06);
  --fill-3:rgba(255,255,255,.10);
  --input-bg:#09090b;
  --input-bd:rgba(255,255,255,.13);
  --aura-a:transparent;
  --aura-b:transparent;
  --aura-c:transparent;
  --aura-d:transparent;
  --sh-1:0 1px 0 rgba(255,255,255,.04) inset, 0 1px 2px rgba(0,0,0,.45);
  --sh-2:0 1px 0 rgba(255,255,255,.06) inset, 0 8px 24px rgba(0,0,0,.55);
  --sh-3:0 1px 0 rgba(255,255,255,.08) inset, 0 20px 48px rgba(0,0,0,.72);
  --sh-glow:0 1px 0 rgba(255,255,255,.1) inset;
`;

const BASE_CSS = stripCssComments(`

/* 1. Design tokens (Obsidian monochrome minimalist) */
:root{
  --c-blue:#3f3f46;
  --c-violet:#52525b;
  --c-teal:#0d9488;

  --accent:#111827;
  --accent-2:#374151;
  --accent-tx:#111827;
  --on-accent:#ffffff;
  --btn-bg:#111827;
  --btn-bg-hover:#1f2937;
  --btn-fg:#ffffff;

  --ok:#059669;
  --warn:#b45309;
  --err:#dc2626;

  --bg:#f3f4f6;
  --rail-bg:#ffffff;
  --card-bg:#ffffff;
  --card-bd:rgba(15,23,42,.085);
  --card-hi:#f8fafc;
  --solid:#ffffff;
  --solid-2:#f8fafc;
  --glass:rgba(255,255,255,.90);

  --fg:#09090b;
  --fg-2:#52525b;
  --fg-3:#71717a;

  --line:rgba(15,23,42,.075);
  --line-2:rgba(15,23,42,.14);
  --fill:rgba(15,23,42,.025);
  --fill-2:rgba(15,23,42,.048);
  --fill-3:rgba(15,23,42,.085);

  --input-bg:#ffffff;
  --input-bd:rgba(15,23,42,.14);

  --aura-a:transparent;
  --aura-b:transparent;
  --aura-c:transparent;
  --aura-d:transparent;

  --sh-1:0 1px 2px rgba(15,23,42,.05), 0 1px 1px rgba(15,23,42,.02);
  --sh-2:0 6px 20px -4px rgba(15,23,42,.08), 0 2px 6px -2px rgba(15,23,42,.04);
  --sh-3:0 18px 44px -8px rgba(15,23,42,.14), 0 2px 8px rgba(15,23,42,.05);
  --sh-glow:0 1px 2px rgba(9,9,11,.08);

  --r-1:6px; --r-2:8px; --r-3:10px; --r-4:12px; --r-5:16px; --r-pill:999px;
  --s-3:12px; --s-4:16px; --s-5:22px;

  --font:system-ui,-apple-system,"Segoe UI Variable Text","Segoe UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei",Roboto,Helvetica,Arial,sans-serif;
  --font-mono:ui-monospace,SFMono-Regular,"Cascadia Mono","JetBrains Mono",Menlo,Consolas,monospace;
  --ease:cubic-bezier(.16,1,.3,1);
  --t-fast:.18s;
  --t-mid:.28s;
  --blur:saturate(160%) blur(14px);
  --safe-b:env(safe-area-inset-bottom,0px);
}

@media (prefers-color-scheme:dark){
  :root:not([data-theme="light"]){${DARK_TOKENS_CSS}}
}
:root[data-theme="dark"]{${DARK_TOKENS_CSS}}

/* 2. Reset & base typography */
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0;-webkit-tap-highlight-color:transparent}
html{-webkit-text-size-adjust:100%;background:var(--bg)}
body{
  font-family:var(--font);
  font-size:14.5px;line-height:1.55;color:var(--fg);background:transparent;
  -webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility;
  font-variant-numeric:tabular-nums;
}

/* 3. Ambient canvas (subtle dot matrix, zero rainbow aura) */
body::before{display:none}
body::after{
  content:"";position:fixed;inset:0;z-index:-1;pointer-events:none;opacity:.55;
  background-image:radial-gradient(circle,var(--line-2) 1px,transparent 1px);
  background-size:22px 22px;
  mask-image:radial-gradient(72% 62% at 50% 42%,#000 18%,transparent 82%);
  -webkit-mask-image:radial-gradient(72% 62% at 50% 42%,#000 18%,transparent 82%);
}

/* 4. Form controls */
input[type=text],input[type=number],input[type=password],input[type=datetime-local],
textarea,select{
  width:100%;font-family:inherit;font-size:13.5px;color:var(--fg);
  background:var(--input-bg);border:1px solid var(--input-bd);border-radius:var(--r-2);
  padding:9px 12px;outline:none;-webkit-appearance:none;appearance:none;
  box-shadow:var(--sh-1);
  transition:border-color var(--t-fast) var(--ease),background var(--t-fast) var(--ease),box-shadow var(--t-fast) var(--ease);
}
input::placeholder,textarea::placeholder{color:var(--fg-3)}
input:hover:not(:focus),textarea:hover:not(:focus){border-color:var(--fg-3)}
input:focus,textarea:focus,select:focus{
  border-color:var(--fg);background:var(--solid);
  box-shadow:0 0 0 3px var(--fill-3);
}
textarea{
  resize:vertical;min-height:84px;line-height:1.6;
  white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word;
  font-family:var(--font-mono);font-size:12.5px;
}

/* 5. Buttons */
.btn{
  display:inline-flex;align-items:center;justify-content:center;gap:6px;
  min-height:36px;padding:7px 14px;border:0;border-radius:var(--r-2);cursor:pointer;
  font-family:inherit;font-size:13.5px;font-weight:550;letter-spacing:-.01em;
  white-space:nowrap;user-select:none;
  transition:background var(--t-fast) var(--ease),border-color var(--t-fast) var(--ease),color var(--t-fast) var(--ease),transform var(--t-fast) var(--ease),box-shadow var(--t-fast) var(--ease);
}
.btn:active{transform:translateY(1px) scale(.985)}
.btn:disabled{opacity:.45;cursor:not-allowed;transform:none;box-shadow:none}
.btn svg{width:14px;height:14px;flex-shrink:0}
.btn.sm{min-height:30px;padding:5px 11px;font-size:12.5px;border-radius:var(--r-1)}

.btn.fill{
  background:var(--btn-bg);
  color:var(--btn-fg);
  box-shadow:var(--sh-1);
}
.btn.fill:hover:not(:disabled){
  background:var(--btn-bg-hover);
  transform:translateY(-0.5px);
  box-shadow:var(--sh-2);
}
.btn.soft{
  background:var(--solid);color:var(--fg);
  border:1px solid var(--line-2);
  box-shadow:var(--sh-1);
}
.btn.soft:hover:not(:disabled){
  background:var(--solid-2);
  border-color:var(--fg-3);
}
.btn.danger{
  background:transparent;color:var(--err);
  border:1px solid color-mix(in srgb,var(--err) 28%,transparent);
}
.btn.danger:hover:not(:disabled){background:color-mix(in srgb,var(--err) 10%,transparent)}
.btn.plain{background:transparent;color:var(--fg);min-height:auto;padding:6px 4px}
.btn.plain:hover:not(:disabled){opacity:.72}

/* Icon button */
.icon-btn{
  width:32px;height:32px;flex-shrink:0;display:grid;place-items:center;
  border-radius:var(--r-2);cursor:pointer;background:transparent;color:var(--fg-2);
  border:1px solid transparent;
  transition:all var(--t-fast) var(--ease);
}
.icon-btn:hover{
  background:var(--fill-2);color:var(--fg);
  border-color:var(--line);
}
.icon-btn:active{transform:scale(.95)}
.icon-btn svg{width:15px;height:15px}
.icon-btn.danger:hover{
  background:color-mix(in srgb,var(--err) 10%,transparent);color:var(--err);
  border-color:color-mix(in srgb,var(--err) 24%,transparent);
}

/* 6. Toggle switch */
.switch{
  position:relative;display:inline-block;width:38px;height:22px;flex-shrink:0;
  cursor:pointer;user-select:none;-webkit-tap-highlight-color:transparent;
}
.switch input{position:absolute;opacity:0;width:100%;height:100%;margin:0;cursor:pointer;z-index:2}
.slider{
  position:absolute;inset:0;background:var(--fill-3);border-radius:var(--r-pill);
  border:1px solid var(--line-2);
  transition:background var(--t-fast) var(--ease),border-color var(--t-fast) var(--ease);
}
.slider::before{
  content:"";position:absolute;width:16px;height:16px;left:2px;top:2px;
  background:var(--solid);border-radius:50%;
  box-shadow:0 1px 2px rgba(0,0,0,.18);
  transition:transform var(--t-mid) var(--ease),background var(--t-fast) var(--ease);
}
.switch input:checked+.slider{
  background:var(--btn-bg);
  border-color:transparent;
}
.switch input:checked+.slider::before{transform:translateX(16px);background:var(--btn-fg)}
.switch input:focus-visible+.slider{
  box-shadow:0 0 0 3px var(--fill-3);
}

/* ============================================================
 * 7. Segmented control (floating slider feel)
 * ========================================================== */
.seg{
  display:inline-flex;background:var(--fill-2);border-radius:var(--r-2);padding:3px;gap:2px;
  border:1px solid var(--line);min-width:0;flex-wrap:wrap;
}
.seg button{
  border:0;background:transparent;font-family:inherit;font-size:13px;font-weight:550;
  color:var(--fg-2);padding:5px 13px;border-radius:calc(var(--r-2) - 2px);cursor:pointer;
  white-space:nowrap;user-select:none;
  transition:all var(--t-fast) var(--ease);
}
.seg button:hover:not(.on){color:var(--fg);background:var(--fill-2)}
.seg button:active{transform:scale(.97)}
/* ---------- Language & theme switches: icon + click-to-toggle dropdown ---------- */
.langpick,.themepick{position:relative;display:inline-flex;flex:none}
/* Container for floating top-right controls (theme + language switch). */
.lang{
  position:fixed;top:calc(14px + env(safe-area-inset-top,0px));right:16px;z-index:9;
  display:flex;align-items:center;gap:8px;
}
/* These pages have a gradient background, so a solid button looks pasted on */
.lang .langpick-btn,.lang .themepick-btn{
  background:var(--card-bg);backdrop-filter:var(--blur);-webkit-backdrop-filter:var(--blur);
  box-shadow:0 0 0 1px var(--card-bd) inset,var(--sh-1);
}
.langpick-btn,.themepick-btn{
  all:unset;box-sizing:border-box;cursor:pointer;
  width:34px;height:34px;display:grid;place-items:center;
  border-radius:var(--r-2);color:var(--fg-2);
  background:var(--fill-2);box-shadow:0 0 0 1px var(--line) inset;
  transition:all var(--t-fast) var(--ease);
}
.langpick-btn:hover,.themepick-btn:hover{color:var(--accent-tx);background:var(--solid);box-shadow:0 0 0 1px var(--line-2) inset}
.langpick-btn:focus-visible,.themepick-btn:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.langpick-btn svg,.themepick-btn svg{width:16px;height:16px}
.langpick-pop,.themepick-pop{
  position:absolute;top:calc(100% + 6px);right:0;min-width:150px;
  background:var(--solid);border:1px solid var(--card-bd);border-radius:var(--r-3);
  box-shadow:var(--sh-3);
  padding:5px;opacity:0;visibility:hidden;pointer-events:none;
  transform:translateY(-4px) scale(.97);transform-origin:top right;
  transition:all var(--t-fast) var(--ease);z-index:600;
}
.langpick.open .langpick-pop,
.themepick.open .themepick-pop{
  opacity:1;visibility:visible;pointer-events:auto;transform:none;
}
.langpick.open .langpick-btn,
.themepick.open .themepick-btn{
  color:var(--fg);background:var(--solid);box-shadow:0 0 0 1px var(--line-2) inset;
}
.langpick-opt,.themepick-opt{
  all:unset;box-sizing:border-box;cursor:pointer;width:100%;
  display:flex;align-items:center;gap:9px;
  padding:7px 10px;border-radius:var(--r-2);
  font-size:13px;color:var(--fg-2);
  transition:background var(--t-fast) var(--ease),color var(--t-fast) var(--ease);
}
.langpick-opt:hover,.themepick-opt:hover{background:var(--fill-2);color:var(--fg)}
.langpick-opt:focus-visible,.themepick-opt:focus-visible{outline:2px solid var(--accent);outline-offset:-2px;background:var(--fill-2);color:var(--fg)}
.langpick-opt .ck,.themepick-opt .ck{
  width:14px;height:14px;flex:none;color:var(--accent-tx);
  opacity:0;transition:opacity var(--t-fast) var(--ease);
}
.langpick-opt[aria-checked="true"],.themepick-opt[aria-checked="true"]{color:var(--fg);font-weight:600}
.langpick-opt[aria-checked="true"] .ck,.themepick-opt[aria-checked="true"] .ck{opacity:1}
.seg button.on{
  background:var(--solid);
  color:var(--fg) !important;font-weight:600;
  box-shadow:var(--sh-1), 0 0 0 1px var(--card-bd);
}
@media (prefers-color-scheme:dark){
  :root:not([data-theme="light"]) .seg button.on{
    background:#27272a;
    color:#fafafa !important;
    box-shadow:0 1px 0 rgba(255,255,255,.08) inset;
  }
}
:root[data-theme="dark"] .seg button.on{
  background:#27272a;
  color:#fafafa !important;
  box-shadow:0 1px 0 rgba(255,255,255,.08) inset;
}

/* ============================================================
 * 8. Badges
 * ========================================================== */
.pill{
  display:inline-flex;align-items:center;gap:5px;font-size:11.5px;font-weight:650;
  padding:3px 9px;border-radius:var(--r-pill);white-space:nowrap;letter-spacing:.01em;
}
.pill.green{color:var(--ok);background:color-mix(in srgb,var(--ok) 14%,transparent)}
.pill.red{color:var(--err);background:color-mix(in srgb,var(--err) 14%,transparent)}
.pill.amber{color:var(--warn);background:color-mix(in srgb,var(--warn) 15%,transparent)}
.pill.gray{color:var(--fg-2);background:var(--fill-2)}

/* ============================================================
 * 9. Loading indicator
 * ========================================================== */
.spin{
  display:inline-block;width:14px;height:14px;border:2px solid currentColor;
  border-top-color:transparent;border-radius:50%;animation:spin .7s linear infinite;opacity:.75;
}
.spinner{
  display:inline-block;width:14px;height:14px;border:2px solid var(--accent);
  border-top-color:transparent;border-radius:50%;animation:spin .7s linear infinite;
  vertical-align:-2px;margin-right:8px;
}
@keyframes spin{to{transform:rotate(360deg)}}

.author-link{color:inherit;text-decoration:none;transition:color var(--t-fast) var(--ease)}
.author-link:hover{color:var(--accent-tx);text-decoration:underline}
.dyn-copy-year{font-variant-numeric:tabular-nums}

/* Social and open-source links */
.social-links{display:inline-flex;align-items:center;gap:6px;margin-left:6px;vertical-align:middle}
.social-link{
  display:inline-grid;place-items:center;width:22px;height:22px;border-radius:var(--r-1);
  color:var(--fg-3);text-decoration:none;transition:all var(--t-fast) var(--ease);
}
.social-link:hover{color:var(--accent-tx);background:var(--fill-2);transform:scale(1.1)}
.social-link svg{width:14px;height:14px;fill:currentColor}

/* Outbound link pills, shared by notice and portal: even a dead end should offer a way out */
.social-row{display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:var(--s-4)}
.social-pill{
  display:inline-flex;align-items:center;gap:7px;text-decoration:none;
  font-size:12.5px;font-weight:600;color:var(--fg-2);
  background:var(--fill-2);box-shadow:0 0 0 1px var(--line) inset;
  border-radius:var(--r-pill);padding:7px 14px;
  transition:all var(--t-fast) var(--ease);
}
.social-pill:hover{color:var(--accent-tx);transform:translateY(-1px)}
.social-pill svg{width:15px;height:15px;fill:currentColor;flex:none}

/* Affiliate provider card style (Apple Card inspired) */
.aff-wrap{
  width:100%;max-width:390px;margin:18px auto 0;
  background:var(--card-bg);border:1px solid var(--card-bd);border-radius:var(--r-4);
  padding:16px 18px;backdrop-filter:var(--blur);-webkit-backdrop-filter:var(--blur);
  box-shadow:var(--sh-1);
}
.aff-hd{display:flex;align-items:center;gap:7px;margin-bottom:12px}
.aff-ic{width:18px;height:18px;color:var(--warn);display:grid;place-items:center}
.aff-ic svg{width:16px;height:16px}
.aff-title{font-size:12.5px;font-weight:700;color:var(--fg);letter-spacing:-.1px}
/* Subtitle: sits directly under the title. .aff-hd already has margin-bottom:12px, so a
 * negative top margin pulls the subtitle into the title's visual block instead of
 * starting a new paragraph. */
.aff-sub{font-size:11.5px;color:var(--fg-3);line-height:1.5;margin:-7px 0 12px}
.aff-list{display:flex;flex-direction:column;gap:9px}
.aff-item{
  display:flex;align-items:center;justify-content:space-between;gap:12px;
  padding:10px 12px;border-radius:var(--r-2);background:var(--fill-2);
  border:1px solid var(--line);text-decoration:none;color:inherit;
  transition:all var(--t-fast) var(--ease);
}
.aff-item:hover{
  background:var(--fill-3);border-color:var(--accent-tx);transform:translateY(-1px);
  box-shadow:0 3px 12px color-mix(in srgb,var(--accent) 15%,transparent);
}
.aff-info{flex:1;min-width:0}
/* Name row: wrapping is allowed, but badges / tags / price never wrap and never shrink. */
.aff-name{display:flex;flex-wrap:wrap;align-items:center;gap:4px 6px;font-size:13px;font-weight:700;color:var(--fg);line-height:1.4}
.aff-name>span:first-child{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.aff-badge{
  font-size:10px;font-weight:700;padding:1px 6px;border-radius:var(--r-pill);
  background:var(--btn-bg);color:var(--btn-fg);
  white-space:nowrap;flex:none;
}
.aff-tag{
  font-size:10px;font-weight:650;padding:1px 6px;border-radius:var(--r-pill);
  background:var(--fill);color:var(--fg-2);border:1px solid var(--line);
  white-space:nowrap;flex:none;
}
/* Price: a warm tone distinct from the accent badges/tags, so "from ¥15/mo" stands out in
 * the list at a glance. */
.aff-price{
  font-size:10px;font-weight:750;padding:1px 6px;border-radius:var(--r-pill);
  background:color-mix(in srgb,var(--warn) 16%,transparent);
  color:color-mix(in srgb,var(--warn) 82%,var(--fg));
  border:1px solid color-mix(in srgb,var(--warn) 36%,transparent);
  white-space:nowrap;flex:none;
}
.aff-desc{font-size:11.5px;color:var(--fg-3);margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
/* Coupon code: one tap copies it right from the compact list, no need to open the showcase. */
.aff-coupon-chip{
  all:unset;box-sizing:border-box;cursor:pointer;
  display:inline-flex;align-items:center;gap:6px;
  margin-top:6px;padding:3px 8px;border-radius:var(--r-2);max-width:100%;
  background:color-mix(in srgb,var(--ok) 12%,transparent);
  border:1px dashed color-mix(in srgb,var(--ok) 45%,transparent);
  font-size:10.5px;line-height:1.4;
}
.aff-coupon-chip:hover{background:color-mix(in srgb,var(--ok) 22%,transparent)}
.aff-coupon-chip .aff-coupon-disc{color:var(--fg-3);font-weight:600}
.aff-coupon-chip b{color:var(--ok);font-weight:750;letter-spacing:.03em}
.aff-coupon-chip .aff-coupon-cp{color:var(--fg-3);font-size:9.5px;font-weight:650}
/* Entries without a url degrade to a static card and get no clickable hover feedback, so
 * users do not click something that cannot respond. */
.aff-item-plain{cursor:default}
.aff-item-plain:hover{transform:none;box-shadow:none;border-color:var(--line);background:var(--fill-2)}
.aff-item-plain:hover .aff-go{background:var(--fill);color:var(--fg-2);transform:none}
.aff-go{
  display:inline-flex;align-items:center;justify-content:center;
  width:24px;height:24px;border-radius:50%;background:var(--fill);
  color:var(--fg-2);flex-shrink:0;transition:all var(--t-fast);
}
.aff-item:hover .aff-go{background:var(--accent);color:var(--on-accent);transform:translateX(2px)}
.aff-go svg{width:13px;height:13px}

/* Collapsible block built on native details/summary: zero JS, keyboard support and ARIA
 * semantics for free, no vertical space when collapsed. Used to tuck low-frequency
 * settings out of the main flow. */
.fold{
  background:var(--card-bg);border:1px solid var(--card-bd);border-radius:var(--r-4);
  overflow:hidden;box-shadow:var(--sh-1);
}
.fold+.fold,.fold+.card,.card+.fold{margin-top:14px}
.fold>summary{
  list-style:none;cursor:pointer;user-select:none;
  display:flex;align-items:center;gap:9px;
  padding:15px 18px;font-size:13.5px;font-weight:600;color:var(--fg);
  transition:background var(--t-fast) var(--ease);
}
.fold>summary::-webkit-details-marker{display:none}
.fold>summary::after{
  content:"";flex:none;margin-left:auto;width:7px;height:7px;
  border-right:1.6px solid var(--fg-3);border-bottom:1.6px solid var(--fg-3);
  transform:rotate(45deg) translate(-1px,-1px);
  transition:transform var(--t-fast) var(--ease);
}
.fold[open]>summary::after{transform:rotate(-135deg) translate(-1px,-1px)}
.fold>summary:hover{background:var(--fill-2)}
.fold>summary:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
.fold>summary .fold-ic{width:18px;height:18px;flex:none;color:var(--fg-3);display:grid;place-items:center}
.fold>summary .fold-ic svg{width:16px;height:16px}
.fold>summary .fold-note{
  margin-left:10px;font-size:11.5px;font-weight:400;color:var(--fg-3);
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
}
.fold-body{padding:2px 18px 18px}
.fold-body>.card{box-shadow:none;border:none;padding:0;background:none}

/* ============================================================
 * 10. Accessibility
 * ========================================================== */
:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
/* Reduced motion: disable DECORATIVE animation only. */
@media (prefers-reduced-motion:reduce){
  *,*::before,*::after{transition-duration:.01ms!important}
  body::before{animation:none!important}
  .panel.on,.modal,.alert.on,.pulse-act,.toast,.dirty.show,.save-actions.show{animation:none!important}
  .kpi:hover,.card:hover,.btn:hover,.chip:hover,.tab:hover{transform:none!important}
  /* Functional loading indicator: kept, only slowed down */
  .spin,.spinner{animation-name:spin!important;animation-duration:1.6s!important}
}

/* Touch devices have no hover state: a :hover transform STICKS after a tap, leaving the
 * element lifted/scaled as if it were stuck. Enable only on devices with a real pointer. */
@media (hover:none){
  .btn:hover,.chip:hover,.card:hover,.kpi:hover,
  .social-link:hover,.brand:hover,.pbtn:hover,.tab:hover{transform:none!important}
}
`);

/* ======================= Page templates =======================
 * All four pages' HTML: AFF_COMPACT_JS, LOGIN_HTML, noticePage(), portalPage(), ADMIN_HTML.
 */

/* ---------- 1. Shared compact card renderer ---------- */

/* One implementation injected into login / portal / notice — separate copies drift, and a
 * missed field means the price or coupon the admin filled in never reaches the visitor.
 * Lives inside a template literal: no backticks, no interpolation, no backslash escapes. */
const AFF_COMPACT_JS = `
/* A page may override these two labels before rendering, e.g.:
 * AFF_LB = { coupon: T("aff.couponLabel"), copy: T("aff.copyLabel") }; */
var AFF_LB = { coupon: '优惠码', copy: '复制' };

/* Allow http/https only, blocking pseudo-protocols like javascript: — the url comes from
 * config and must never go straight into href. */
function affSafeUrl(u){
  var s = String(u == null ? '' : u).trim();
  return /^https?:/i.test(s) ? s : '';
}
function affEsc(s){
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
/* Compact card: name + badge/tag/price + description + coupon.
 * The features list is deliberately not rendered here — that is showcase-length copy, and
 * cramming it into the compact list would blow the page up. */
function affCompactHtml(it){
  if (!it || typeof it !== 'object') return '';
  var url = affSafeUrl(it.url);
  var name = affEsc(it.name || '');
  if (!name && !url) return '';
  var badge = it.badge ? '<span class="aff-badge">' + affEsc(it.badge) + '</span>' : '';
  var tag = it.tag ? '<span class="aff-tag">' + affEsc(it.tag) + '</span>' : '';
  var price = it.price ? '<span class="aff-price">' + affEsc(it.price) + '</span>' : '';
  var desc = it.desc ? '<div class="aff-desc">' + affEsc(it.desc) + '</div>' : '';
  var coupon = '';
  if (it.coupon){
    coupon = '<button type="button" class="aff-coupon-chip" data-coupon="' + affEsc(it.coupon) + '">' +
        '<span class="aff-coupon-disc">' + affEsc(it.discount || AFF_LB.coupon) + '</span>' +
        '<b>' + affEsc(it.coupon) + '</b>' +
        '<span class="aff-coupon-cp">' + affEsc(AFF_LB.copy) + '</span>' +
      '</button>';
  }
  var inner = '<div class="aff-info">' +
      '<div class="aff-name"><span>' + name + '</span>' + badge + tag + price + '</div>' +
      desc + coupon +
    '</div>' +
    '<span class="aff-go"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M12 5l7 7-7 7"/></svg></span>';
  return url
    ? '<a class="aff-item" href="' + affEsc(url) + '" target="_blank" rel="noopener noreferrer">' + inner + '</a>'
    : '<div class="aff-item aff-item-plain">' + inner + '</div>';
}
/* Render the block. The caller supplies the gate; with nothing displayable the container
 * hides entirely rather than showing a title-only shell. Restore the ORIGINAL display from
 * data-shown (it may be .card.pad, i.e. flex). subId is the optional subtitle. */
function affRenderCompact(boxId, listId, titleId, subId, cfg, gate, fallbackTitle){
  var box = document.getElementById(boxId);
  var list = document.getElementById(listId);
  if (!box || !list) return;
  var items = (cfg && Array.isArray(cfg.items)) ? cfg.items : [];
  var html = '';
  if (cfg && cfg.enabled !== false && gate !== false){
    for (var i = 0; i < items.length; i++) html += affCompactHtml(items[i]);
  }
  if (!html){ box.style.display = 'none'; return; }
  var t = document.getElementById(titleId);
  if (t) t.textContent = cfg.title || fallbackTitle || '';
  var s = subId ? document.getElementById(subId) : null;
  if (s){
    var sub = String(cfg.sub || '').trim();
    s.textContent = sub;
    s.style.display = sub ? '' : 'none';
  }
  list.innerHTML = html;
  box.style.display = box.getAttribute('data-shown') || 'block';
}
/* Coupon copy on click: event delegation, one listener for the whole list.
 * stopPropagation is mandatory — the card itself is an <a>, so without it clicking a
 * coupon would also navigate the user to the provider page. */
function affBindCouponCopy(root, copiedTxt){
  if (!root) return;
  root.setAttribute('data-coupon-copied', copiedTxt || '');
  if (root.getAttribute('data-coupon-bound')) return;
  root.setAttribute('data-coupon-bound', '1');
  root.addEventListener('click', function(e){
    var el = e.target;
    while (el && el !== root && !(el.classList && el.classList.contains('aff-coupon-chip'))) el = el.parentNode;
    if (!el || el === root) return;
    e.preventDefault();
    e.stopPropagation();
    var code = el.getAttribute('data-coupon') || '';
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(code).catch(function(){});
    var b = el.querySelector('b');
    if (!b) return;
    var label = root.getAttribute('data-coupon-copied') || code;
    b.textContent = label;
    if (el._cpTimer) clearTimeout(el._cpTimer);
    el._cpTimer = setTimeout(function(){ b.textContent = code; el._cpTimer = null; }, 1400);
  });
}
`;

/* ---------- 2. Admin login page ---------- */

const LOGIN_HTML = `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
${HEAD_ICONS}
<meta name="color-scheme" content="light dark"><meta name="robots" content="noindex">
${THEME_HEAD_JS}
<title>SubGroup</title>
<style>${BASE_CSS}
body{min-height:100dvh;display:flex;flex-direction:column;align-items:center;
  padding:0 20px calc(28px + var(--safe-b))}
.wrap{width:100%;max-width:390px;margin:auto;padding:44px 0 8px}
.panel{
  background:var(--card-bg);border-radius:var(--r-5);padding:32px 28px 28px;
  border:1px solid var(--card-bd);
  box-shadow:var(--sh-2);
}
.appicon{
  width:52px;height:52px;margin:0 auto 18px;border-radius:13px;
  background:var(--btn-bg);color:var(--btn-fg);
  display:grid;place-items:center;
  box-shadow:var(--sh-1);
}
.appicon svg{width:26px;height:26px;color:var(--btn-fg)}
.hd{text-align:center;margin-bottom:var(--s-5)}
.hd h1{font-size:25px;font-weight:700;letter-spacing:-.2px}
.hd p{
  font-size:14px;color:var(--fg-2);margin-top:7px;line-height:1.55;
  max-width:30ch;margin-left:auto;margin-right:auto;
}
/* Form: multiple rows inside one card */
.fields{
  background:var(--card-hi);border-radius:var(--r-3);overflow:hidden;
  box-shadow:0 0 0 1px var(--card-bd),var(--sh-1);
}
.f{display:flex;align-items:center;gap:10px;padding:0 14px;min-height:50px;position:relative}
.f+.f::before{
  content:"";position:absolute;top:0;left:14px;right:0;height:1px;background:var(--line);
}
.f>svg{width:19px;height:19px;color:var(--fg-3);flex-shrink:0;transition:color var(--t-fast)}
.f:focus-within>svg{color:var(--accent-tx)}
.f input{flex:1;background:transparent;border:0;border-radius:0;padding:14px 0;font-size:15.5px}
.f input:focus{background:transparent;border:0;box-shadow:none}
.peek{
  width:34px;height:34px;flex-shrink:0;display:grid;place-items:center;
  border:0;background:transparent;color:var(--fg-3);cursor:pointer;border-radius:var(--r-1);
  transition:color var(--t-fast),background var(--t-fast);
}
.peek:hover{color:var(--fg-2);background:var(--fill-2)}
.peek svg{width:19px;height:19px}
/* Password strength */
.strength{margin-top:var(--s-3);padding:0 4px}
.bars{display:flex;gap:4px}
.bars i{
  height:4px;flex:1;border-radius:var(--r-pill);background:var(--fill);
  transition:background .3s;
}
.strength.l1 .bars i:nth-child(1){background:var(--err)}
.strength.l2 .bars i:nth-child(-n+2){background:var(--warn)}
.strength.l3 .bars i:nth-child(-n+3){background:var(--c-teal)}
.strength.l4 .bars i{background:var(--ok)}
.slabel{font-size:12.5px;color:var(--fg-2);margin-top:7px;min-height:18px}
.reqs{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}
.reqs span{
  display:inline-flex;align-items:center;gap:5px;font-size:11.5px;color:var(--fg-2);
  background:var(--fill-2);border-radius:var(--r-pill);padding:4px 10px;
  transition:color .22s,background .22s;
}
.reqs span::before{
  content:"";width:5px;height:5px;border-radius:50%;background:var(--fg-3);
  transition:background .22s;
}
.reqs span.hit{color:var(--ok);background:color-mix(in srgb,var(--ok) 14%,transparent)}
.reqs span.hit::before{background:var(--ok)}
/* Primary button */
.go{width:100%;margin-top:var(--s-5);min-height:44px;font-size:15px}
/* Hint / error */
.note{
  display:flex;gap:9px;font-size:12.5px;color:var(--fg-2);line-height:1.5;
  margin-top:var(--s-4);padding:0 4px;
}
.note svg{width:15px;height:15px;color:var(--fg-3);flex-shrink:0;margin-top:2px}
.alert{
  display:none;align-items:flex-start;gap:8px;margin-top:var(--s-4);padding:12px 14px;
  background:color-mix(in srgb,var(--err) 13%,transparent);
  box-shadow:0 0 0 1px color-mix(in srgb,var(--err) 26%,transparent) inset;
  border-radius:var(--r-2);font-size:13.5px;color:var(--err);line-height:1.5;
}
.alert.on{display:flex;animation:nudge .4s cubic-bezier(.36,.07,.19,.97)}
.alert svg{width:17px;height:17px;flex-shrink:0;margin-top:1px}
@keyframes nudge{
  10%,90%{transform:translateX(-1px)}
  30%,70%{transform:translateX(3px)}
  50%{transform:translateX(-4px)}
}
/* Footer */
.ft{margin-top:var(--s-5);text-align:center}
.ft .sec{
  display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--fg-2);
}
.ft .sec svg{width:14px;height:14px;color:var(--ok)}
.ft .v{display:block;font-size:11.5px;color:var(--fg-3);margin-top:8px}
.ft-copy{font-size:11.5px;color:var(--fg-3);margin-top:6px;opacity:.9}
/* Language switch */
@media (max-width:600px){body{padding-top:62px}}
@media (max-width:430px){
  .wrap{padding-top:8px}
  .panel{padding:26px 18px 22px;border-radius:var(--r-4)}
  .appicon{width:62px;height:62px;border-radius:var(--r-4)}
  .appicon svg{width:32px;height:32px}
  .hd h1{font-size:22px}
}
</style>
</head><body>
<div class="lang">${themePicker('zh')}${langPicker('zh')}</div>

<div class="wrap">
 <div class="panel">
  <div class="appicon">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <circle cx="12" cy="5.5" r="2.6"/><circle cx="5.5" cy="18" r="2.6"/><circle cx="18.5" cy="18" r="2.6"/>
      <path d="M12 8.1v4.4M12 12.5L7 15.9M12 12.5l5 3.4"/>
    </svg>
  </div>
  <div class="hd">
    <h1 id="hTitle"></h1>
    <p id="hDesc"></p>
  </div>

  <form id="fSetup" autocomplete="off" style="display:none">
    <input type="text" name="username" value="admin" autocomplete="username" tabindex="-1" aria-hidden="true" style="position:absolute;width:1px;height:1px;opacity:0;pointer-events:none">
    <div class="fields">
      <div class="f">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="10.5" width="16" height="10.5" rx="3"/><path d="M8 10.5V7a4 4 0 0 1 8 0v3.5"/></svg>
        <input type="password" id="p1" autocomplete="new-password" placeholder="设置密码" aria-label="管理员密码">
        <button type="button" class="peek" data-for="p1" aria-label="显示密码" aria-pressed="false"></button>
      </div>
      <div class="f">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6.5L9.5 17 4 11.5"/></svg>
        <input type="password" id="p2" autocomplete="new-password" placeholder="确认密码" aria-label="确认密码">
        <button type="button" class="peek" data-for="p2" aria-label="显示密码" aria-pressed="false"></button>
      </div>
    </div>
    <div class="strength" id="strength">
      <div class="bars"><i></i><i></i><i></i><i></i></div>
      <div class="slabel" id="slabel"></div>
      <div class="reqs">
        <span id="r-len" data-i18n="rule.len">8 位以上</span>
        <span id="r-az" data-i18n="rule.az">字母</span>
        <span id="r-num" data-i18n="rule.num">数字</span>
        <span id="r-sp" data-i18n="rule.sp">符号</span>
      </div>
    </div>
    <button type="submit" class="btn fill go" id="btnSetup"><span class="spin" style="display:none"></span><span data-i18n="setup.btn">继续</span></button>
    <div class="note">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9.2"/><path d="M12 7.6v.01M12 11v5.4"/></svg>
      <span data-i18n="setup.note">只有首位访问者能设置密码。完成后此入口将立即关闭。</span>
    </div>
  </form>

  <form id="fLogin" autocomplete="off" style="display:none">
    <input type="text" name="username" value="admin" autocomplete="username" tabindex="-1" aria-hidden="true" style="position:absolute;width:1px;height:1px;opacity:0;pointer-events:none">
    <div class="fields">
      <div class="f">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="10.5" width="16" height="10.5" rx="3"/><path d="M8 10.5V7a4 4 0 0 1 8 0v3.5"/></svg>
        <input type="password" id="pw" autocomplete="current-password" placeholder="管理员密码" aria-label="管理员密码">
        <button type="button" class="peek" data-for="pw" aria-label="显示密码" aria-pressed="false"></button>
      </div>
    </div>
    <button type="submit" class="btn fill go" id="btnLogin"><span class="spin" style="display:none"></span><span data-i18n="login.btn">登录</span></button>
  </form>

  <div class="alert" id="err" role="alert">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9.2"/><path d="M12 7.8v5M12 16.2v.01"/></svg>
    <span id="errTxt"></span>
  </div>
 </div>

 <div class="aff-wrap" id="loginAff" style="display:none">
   <div class="aff-hd">
     <span class="aff-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg></span>
     <span class="aff-title" id="loginAffTitle">精选网络与优质节点</span>
   </div>
   <div class="aff-sub" id="loginAffSub" style="display:none"></div>
   <div class="aff-list" id="loginAffList"></div>
 </div>

  <div class="ft">
    <span class="sec">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21.5s7.5-3.8 7.5-9.5V5.2L12 2.5 4.5 5.2v6.8c0 5.7 7.5 9.5 7.5 9.5z"/><path d="M9 12l2.2 2.2L15.5 10"/></svg>
      <span data-i18n="foot.sec">会话存于 HttpOnly Cookie</span>
    </span>
    <span class="v">SubGroup v__VERSION__</span>
    <div class="ft-copy">
      © <span class="dyn-copy-year">__COPY_YEAR__</span> <a class="author-link" href="${HOMEPAGE_URL}" target="_blank" rel="noopener noreferrer">${AUTHOR_NAME}</a>
      <span class="social-links">
        <a class="social-link" id="loginGhLink" href="${REPO_URL}" target="_blank" rel="noopener noreferrer" title="GitHub 源码与支持"><svg viewBox="0 0 24 24"><path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"/></svg></a>
        <a class="social-link" id="loginTgLink" href="${TELEGRAM_URL}" style="${HAS_TELEGRAM ? '' : 'display:none'}" target="_blank" rel="noopener noreferrer" title="Telegram 频道与支持"><svg viewBox="0 0 24 24"><path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z"/></svg></a>
        __CUSTOM_LINKS__
      </span>
    </div>
  </div>
</div>

<script>
(function(){
var IS_SETUP = __SETUP__;
${AFF_COMPACT_JS}
${THEME_CTRL_JS}
var EYE='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 12S6.2 5.6 12 5.6 21.5 12 21.5 12 17.8 18.4 12 18.4 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3.1"/></svg>';
var EYEOFF='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.6 17.7A10.7 10.7 0 0 1 12 18.4C6.2 18.4 2.5 12 2.5 12a18.6 18.6 0 0 1 4.1-4.9"/><path d="M9.8 5.9A10 10 0 0 1 12 5.6c5.8 0 9.5 6.4 9.5 6.4a18.7 18.7 0 0 1-2.1 3"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/><path d="M3 3l18 18"/></svg>';

var I18N={
 zh:{
  "setup.h":"设置管理员密码","setup.d":"这是首次访问，创建一个密码用于日后登录。",
  "setup.btn":"继续","setup.note":"只有首位访问者能设置密码。完成后此入口将立即关闭。",
  "login.h":"SubGroup","login.d":"输入管理员密码以继续。","login.btn":"登录",
  "rule.len":"8 位以上","rule.az":"字母","rule.num":"数字","rule.sp":"符号",
  "foot.sec":"会话存于 HttpOnly Cookie",
  "s0":"","s1":"强度：弱","s2":"强度：一般","s3":"强度：较强","s4":"强度：很强",
  "e.empty":"请输入密码","e.mismatch":"两次输入的密码不一致",
  "e.weak":"密码需 8 位以上，且包含字母、数字与符号","e.fail":"请求失败，请稍后重试",
  "err.E_NO_PW":"尚未设置管理员密码，请先刷新完成初始化",
  "err.E_BAD_PW":"密码错误",
  "err.E_NO_KV":"KV 未绑定且未配置 SESSION_SECRET",
  "err.E_PW_SET":"管理员密码已设置，请直接登录",
  "err.E_PW_MISMATCH":"两次输入的密码不一致",
  "err.E_RATE_LIMIT":"密码尝试过于频繁，请一分钟后再试",
  "aff.title":"精选网络与优质节点","aff.couponLabel":"优惠码","aff.copyLabel":"复制","aff.copied":"已复制"
 },
 en:{
  "setup.h":"Set Admin Password","setup.d":"This is the first visit. Create a password to sign in later.",
  "setup.btn":"Continue","setup.note":"Only the first visitor can set this. The entry closes right after.",
  "login.h":"SubGroup","login.d":"Enter your admin password to continue.","login.btn":"Sign In",
  "rule.len":"8+ characters","rule.az":"Letter","rule.num":"Number","rule.sp":"Symbol",
  "foot.sec":"Session kept in an HttpOnly cookie",
  "s0":"","s1":"Weak","s2":"Fair","s3":"Good","s4":"Strong",
  "e.empty":"Please enter a password","e.mismatch":"Passwords do not match",
  "e.weak":"Use 8+ characters with a letter, number and symbol","e.fail":"Request failed, please retry",
  "err.E_NO_PW":"No admin password set yet — refresh to finish setup.",
  "err.E_BAD_PW":"Wrong password.",
  "err.E_NO_KV":"KV is not bound and SESSION_SECRET is not set.",
  "err.E_PW_SET":"An admin password is already set — sign in instead.",
  "err.E_PW_MISMATCH":"The two passwords do not match.",
  "err.E_RATE_LIMIT":"Too many password attempts — please try again in one minute.",
  "aff.title":"Featured Airports","aff.couponLabel":"Coupon","aff.copyLabel":"Copy","aff.copied":"Copied"
 }
};
var LANG=(navigator.language||"zh").toLowerCase().indexOf("zh")===0?"zh":"en";
function T(k){return (I18N[LANG]||I18N.zh)[k]||"";}
function $(id){return document.getElementById(id);}

function syncPeekLabels(){
  document.querySelectorAll(".peek").forEach(function(btn){
    var t=$(btn.getAttribute("data-for"));
    var shown=!!(t && t.type==="text");
    btn.setAttribute("aria-pressed", shown?"true":"false");
    btn.setAttribute("aria-label", LANG==="zh"?(shown?"隐藏密码":"显示密码"):(shown?"Hide password":"Show password"));
  });
}
function applyLang(){
  document.documentElement.lang = LANG==="zh"?"zh-CN":"en";
  document.querySelectorAll("[data-i18n]").forEach(function(el){
    var v=T(el.getAttribute("data-i18n")); if(v) el.textContent=v;
  });
  $("hTitle").textContent = T(IS_SETUP?"setup.h":"login.h");
  $("hDesc").textContent  = T(IS_SETUP?"setup.d":"login.d");
  if (IS_SETUP){
    $("p1").placeholder=LANG==="zh"?"设置密码":"New password";
    $("p2").placeholder=LANG==="zh"?"确认密码":"Confirm password";
    $("p1").setAttribute("aria-label",LANG==="zh"?"管理员密码":"Admin password");
    $("p2").setAttribute("aria-label",LANG==="zh"?"确认密码":"Confirm password");
    score($("p1").value);
  } else {
    $("pw").placeholder=LANG==="zh"?"管理员密码":"Admin password";
    $("pw").setAttribute("aria-label",LANG==="zh"?"管理员密码":"Admin password");
  }
  if ($("loginGhLink")) $("loginGhLink").title = LANG==="zh" ? "GitHub 源码与支持" : "GitHub repository & support";
  if ($("loginTgLink")) $("loginTgLink").title = LANG==="zh" ? "Telegram 频道与支持" : "Telegram channel & support";
  syncPeekLabels();
  syncThemeLang(LANG);
  if (typeof renderLoginAff==="function") renderLoginAff();
  /* Checked state of the language menu. aria-checked instead of a class. */
  document.querySelectorAll(".langpick-opt").forEach(function(b){
    b.setAttribute("aria-checked", b.getAttribute("data-lang")===LANG ? "true" : "false");
  });
}
document.querySelectorAll(".langpick-opt").forEach(function(b){
  b.addEventListener("click",function(){LANG=b.getAttribute("data-lang");applyLang();});
});

$(IS_SETUP?"fSetup":"fLogin").style.display="block";

document.querySelectorAll(".peek").forEach(function(btn){
  btn.innerHTML=EYE;
  btn.addEventListener("click",function(){
    var t=$(btn.getAttribute("data-for"));
    var to=t.type==="password"?"text":"password";
    t.type=to; btn.innerHTML=to==="text"?EYEOFF:EYE; syncPeekLabels(); t.focus();
  });
});

function score(v){
  var len=v.length>=8,az=/[A-Za-z]/.test(v),num=/[0-9]/.test(v),sp=/[^A-Za-z0-9]/.test(v);
  $("r-len").classList.toggle("hit",len);
  $("r-az").classList.toggle("hit",az);
  $("r-num").classList.toggle("hit",num);
  $("r-sp").classList.toggle("hit",sp);
  var n=(len?1:0)+(az?1:0)+(num?1:0)+(sp?1:0);
  $("strength").className="strength"+(v?" l"+n:"");
  $("slabel").textContent=v?T("s"+n):"";
  return {ok:len&&az&&num&&sp};
}
if (IS_SETUP) $("p1").addEventListener("input",function(){score(this.value);});

/* Render the affiliate cards */
var affCfg = null, socialCfg = null;
try { affCfg = __AFF_CONFIG__; } catch(e){}
try { socialCfg = __SOCIAL_CONFIG__; } catch(e){}
if(socialCfg){
  if(socialCfg.github && $("loginGhLink")) $("loginGhLink").href = socialCfg.github;
  // Telegram starts hidden (an unconfigured constant must not become a dead link).
  // It is revealed only when the config actually resolved to an address.
  if(socialCfg.telegram && $("loginTgLink")){
    $("loginTgLink").href = socialCfg.telegram;
    $("loginTgLink").style.display = "";
  }
}
function renderLoginAff(){
  AFF_LB = { coupon: T('aff.couponLabel'), copy: T('aff.copyLabel') };
  affRenderCompact('loginAff', 'loginAffList', 'loginAffTitle', 'loginAffSub', affCfg, affCfg && affCfg.showOnLogin, T('aff.title'));
  affBindCouponCopy($('loginAff'), T('aff.copied'));
}
renderLoginAff();

var box=$("err");
function fail(m){$("errTxt").textContent=m;box.classList.remove("on");void box.offsetWidth;box.classList.add("on");}
function clr(){box.classList.remove("on");}
function busy(btn,on){
  btn.disabled=on;
  btn.querySelector(".spin").style.display=on?"inline-block":"none";
}
async function send(action,payload){
  var r,d={};
  try{
    r=await fetch("/admin/api",{method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify(Object.assign({_action:action},payload))});
  }catch(e){fail(T("e.fail"));return false;}
  try{d=await r.json();}catch(e){d={};}
  if(!r.ok){var _k=d&&d.code?"err."+d.code:"";fail((_k&&T(_k))||d.error||T("e.fail"));return false;}
  return true;
}

var fs_=$("fSetup");
if(fs_) fs_.addEventListener("submit",async function(e){
  e.preventDefault();clr();
  var p1=$("p1").value,p2=$("p2").value;
  if(!p1){fail(T("e.empty"));$("p1").focus();return;}
  if(!score(p1).ok){fail(T("e.weak"));$("p1").focus();return;}
  if(p1!==p2){fail(T("e.mismatch"));$("p2").focus();return;}
  var b=$("btnSetup");busy(b,true);
  if(await send("admin-setup",{password:p1,confirm:p2})) location.href="/admin";
  else busy(b,false);
});

var fl=$("fLogin");
if(fl) fl.addEventListener("submit",async function(e){
  e.preventDefault();clr();
  var pw=$("pw").value;
  if(!pw){fail(T("e.empty"));$("pw").focus();return;}
  var b=$("btnLogin");busy(b,true);
  if(await send("admin-login",{password:pw})) location.href="/admin";
  else {busy(b,false);$("pw").select();}
});

(function(){var y=new Date().getFullYear(),s=y>2026?"2026~"+y:"2026";document.querySelectorAll(".dyn-copy-year").forEach(function(el){el.textContent=s;});})();
applyLang();
setTimeout(function(){var f=$(IS_SETUP?"p1":"pw");if(f)f.focus();},90);
})();
</script>
</body></html>`;


/* ======================= Notice page (401/403/404/405/429) =======================
 * Same visual language as the login page (gradient background + card + language switch).
 */

/* ---------- 3. Subscription notice page ---------- */

const NOTICE_ICONS = {
  lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>',
  ban: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/></svg>',
  clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  question: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M9.2 9a2.8 2.8 0 0 1 5.4 1c0 1.9-2.6 2.2-2.6 4"/><path d="M12 17.5h.01"/></svg>',
};

/* ---------- Custom link rendering (shared by the three visitor pages) ---------- The icon is the generic "link" glyph; the platform is NOT inferred from the domain — that needs a mapping table maintained forever, and guessing wrong is worse than not guessing (a blog wearing a music-app icon is more confusing than a generic icon). */
const SOCIAL_LINK_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>';

function socialLinkPills(links) {
  return normalizeSocialLinks(links).map(function (l) {
    return '<a class="social-pill" href="' + escapeHtmlServer(l.url) + '"' +
      ' target="_blank" rel="noopener noreferrer">' +
      SOCIAL_LINK_ICON + '<span>' + escapeHtmlServer(l.name) + '</span></a>';
  }).join('');
}

function socialLinkIcons(links) {
  return normalizeSocialLinks(links).map(function (l) {
    return '<a class="social-link" href="' + escapeHtmlServer(l.url) + '"' +
      ' target="_blank" rel="noopener noreferrer"' +
      ' title="' + escapeHtmlServer(l.name) + '" aria-label="' + escapeHtmlServer(l.name) + '">' +
      SOCIAL_LINK_ICON + '</a>';
  }).join('');
}

function escapeHtmlServer(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/* A literal inlined into <script>: escape < > & and the line separators, so a </script> cannot close the tag early (safe even when the data comes from config or a share-token label). */
function jsonForScript(v) {
  return JSON.stringify(String(v == null ? '' : v))
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/* Same as above, for object / array literals (not coerced to a string). */
function jsonForScriptRaw(v) {
  return JSON.stringify(v == null ? null : v)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/* Render one notice page. opts: { status, icon, code, title, desc, hint, tone, i18n:{ en:{title,desc,hint} } } tone: 'err' | 'warn' (drives the icon colour) Labels for the two buttons at the bottom of a notice page. */
const NOTICE_BTN = {
  zh: { retry: '重试', admin: '管理页' },
  en: { retry: 'Retry', admin: 'Admin' },
};

function noticePage(opts, cfg, lang) {
  const o = opts || {};
  const useEn = lang === 'en';
  const status = o.status || 400;
  const tone = o.tone === 'warn' ? 'warn' : 'err';
  const icon = NOTICE_ICONS[o.icon] || NOTICE_ICONS.ban;
  /* The notice page is what subscribers and visitors actually see (opening a subscription link in a browser, expired token, rejected format), so outbound links and affiliate cards belong here — in the admin console only the owner would ever see them. */
  const social = (cfg && cfg.socialConfig) || {};
  const ghUrl = /^https?:\/\//i.test(social.github || '') ? social.github : '';
  const tgUrl = /^https?:\/\//i.test(social.telegram || '') ? social.telegram : '';
  const customPills = socialLinkPills(social.links);
  const hasSocial = !!(ghUrl || tgUrl || customPills);
  const affCfg = (cfg && cfg.affConfig) || null;
  const affJson = affCfg ? jsonForScriptRaw(affCfg) : 'null';
  const ghJson = jsonForScript(ghUrl);
  const tgJson = jsonForScript(tgUrl);
  const en = (o.i18n && o.i18n.en) || {};
  const t = {
    title: o.title || 'Error',
    desc: o.desc || '',
    hint: o.hint || '',
  };
  const enT = {
    title: en.title || t.title,
    desc: en.desc || t.desc,
    hint: en.hint || t.hint,
  };
  /* Render the initial text in the visitor's language server-side. */
  const L = useEn ? enT : t;
  const hintBlock = L.hint
    ? `<div class="hint" id="n-hint">${escapeHtmlServer(L.hint)}</div>`
    : '';
  const html = `<!DOCTYPE html>
<html lang="${useEn ? 'en' : 'zh-CN'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
${HEAD_ICONS}
<meta name="color-scheme" content="light dark"><meta name="robots" content="noindex">
${THEME_HEAD_JS}
<title>${escapeHtmlServer(L.title)} · SubGroup</title>
<style>${BASE_CSS}
body{min-height:100dvh;display:flex;flex-direction:column;align-items:center;padding:24px}
/* Vertically centre with margin:auto rather than justify-content:center: when the content
 * is taller than the viewport, flex centring clips the top (and you cannot scroll to it),
 * while margin:auto does not. */
.wrap{width:100%;display:flex;flex-direction:column;align-items:center;gap:16px;margin:auto}
.aff-wrap{margin:0}
.card{
  width:100%;max-width:426px;padding:32px 28px 26px;text-align:center;
  background:var(--card-bg);border-radius:var(--r-5);
  border:1px solid var(--card-bd);
  box-shadow:var(--sh-2);
}
.ic{
  width:52px;height:52px;border-radius:13px;margin:0 auto var(--s-4);
  display:grid;place-items:center;
}
.ic svg{width:24px;height:24px;stroke-width:2}
.ic.err{
  background:color-mix(in srgb,var(--err) 11%,transparent);
  border:1px solid color-mix(in srgb,var(--err) 25%,transparent);
  color:var(--err);
}
.ic.warn{
  background:color-mix(in srgb,var(--warn) 12%,transparent);
  border:1px solid color-mix(in srgb,var(--warn) 26%,transparent);
  color:var(--warn);
}
.code{
  display:inline-block;font-size:11px;font-weight:700;letter-spacing:.09em;color:var(--fg-2);
  background:var(--fill-2);box-shadow:0 0 0 1px var(--line) inset;
  border-radius:var(--r-pill);padding:4px 12px;margin-bottom:11px;
}
h1{font-size:22px;font-weight:700;letter-spacing:-.2px}
.desc{color:var(--fg-2);font-size:14px;margin-top:10px;line-height:1.6}
.hint{
  font-size:12.5px;color:var(--fg-2);margin-top:var(--s-4);text-align:left;line-height:1.7;
  background:var(--card-hi);box-shadow:0 0 0 1px var(--card-bd);
  border-radius:var(--r-3);padding:13px 15px;
  word-break:break-word;font-family:var(--font-mono);
}
.acts{display:flex;gap:10px;justify-content:center;margin-top:var(--s-5);flex-wrap:wrap}
.acts .btn{flex:1;min-width:116px;text-decoration:none}
.ver{color:var(--fg-3);font-size:11.5px;margin-top:var(--s-5)}
@media (max-width:600px){body{padding-top:62px}}
@media (max-width:430px){
  .card{padding:26px 20px 22px;border-radius:var(--r-4)}
  h1{font-size:20px}
}
</style>
</head><body>
<div class="lang">${themePicker(useEn ? 'en' : 'zh')}${langPicker(useEn ? 'en' : 'zh')}</div>
<div class="wrap">
<div class="card">
  <div class="ic ${tone}">${icon}</div>
  <div class="code">${status}</div>
  <h1 id="n-title">${escapeHtmlServer(L.title)}</h1>
  <div class="desc" id="n-desc">${escapeHtmlServer(L.desc)}</div>
  ${hintBlock}
  <div class="acts">
    <button type="button" class="btn fill" id="n-retry">${escapeHtmlServer(NOTICE_BTN[useEn ? 'en' : 'zh'].retry)}</button>
    <a class="btn soft" href="/admin" id="n-admin">${escapeHtmlServer(NOTICE_BTN[useEn ? 'en' : 'zh'].admin)}</a>
  </div>
  <div class="social-row" id="n-social" style="${hasSocial ? '' : 'display:none'}">
    <a class="social-pill" id="n-gh" href="#" style="display:none" target="_blank" rel="noopener noreferrer">
      <svg viewBox="0 0 24 24"><path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"/></svg>
      <span>GitHub</span>
    </a>
    <a class="social-pill" id="n-tg" href="#" style="display:none" target="_blank" rel="noopener noreferrer">
      <svg viewBox="0 0 24 24"><path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z"/></svg>
      <span>Telegram</span>
    </a>
    ${customPills}
  </div>
  <div class="ver">SubGroup v${WORKER_VERSION} · © ${COPY_YEAR} <a class="author-link" href="${HOMEPAGE_URL}" target="_blank" rel="noopener noreferrer">${AUTHOR_NAME}</a></div>
</div>

<div class="aff-wrap" id="n-aff" style="display:none">
  <div class="aff-hd">
    <span class="aff-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg></span>
    <span class="aff-title" id="n-aff-title"></span>
  </div>
  <div class="aff-sub" id="n-aff-sub" style="display:none"></div>
  <div class="aff-list" id="n-aff-list"></div>
</div>
</div>
<script>
(function(){
/* Notice page copy table (state title/desc/hint plus shared UI labels). */
var I18N={
zh:{title:${jsonForScript(t.title)},desc:${jsonForScript(t.desc)},hint:${jsonForScript(t.hint)},
    retry:${jsonForScript(NOTICE_BTN.zh.retry)},admin:${jsonForScript(NOTICE_BTN.zh.admin)},coupon:"优惠码",copy:"复制",copied:"已复制",affTitle:"精选网络与优质节点"},
en:{title:${jsonForScript(enT.title)},desc:${jsonForScript(enT.desc)},hint:${jsonForScript(enT.hint)},
    retry:${jsonForScript(NOTICE_BTN.en.retry)},admin:${jsonForScript(NOTICE_BTN.en.admin)},coupon:"Coupon",copy:"Copy",copied:"Copied",affTitle:"Featured networks & providers"}};
var LANG=${jsonForScript(useEn ? 'en' : 'zh')};
function T(k){var d=I18N[LANG]||I18N.zh;return d[k]!=null?d[k]:k;}
function set(id,v){var e=document.getElementById(id);if(e&&v)e.textContent=v;}
function apply(){var t=I18N[LANG]||I18N.zh;
document.documentElement.lang = LANG === 'en' ? 'en' : 'zh-CN';
set("n-title",t.title);set("n-desc",t.desc);set("n-hint",t.hint);
set("n-retry",t.retry);set("n-admin",t.admin);
syncThemeLang(LANG);
renderAff();   /* 函数声明会提升, 定义在下方也能调 */
document.querySelectorAll(".langpick-opt").forEach(function(b){b.setAttribute("aria-checked",b.getAttribute("data-lang")===LANG?"true":"false");});}
document.querySelectorAll(".langpick-opt").forEach(function(b){
  b.addEventListener("click",function(){LANG=b.getAttribute("data-lang");apply();});});
document.getElementById("n-retry").addEventListener("click",function(){location.reload();});

/* Outbound links and affiliate cards — the notice page is the one page visitors and
 * subscribers actually reach, so this is where they belong.
 * Both addresses passed the http(s) allow-list server-side; empty values inject as "". */
${AFF_COMPACT_JS}
${THEME_CTRL_JS}
var GH=${ghJson}, TG=${tgJson}, AFF=${affJson};
function $(id){ return document.getElementById(id); }
if (GH && $('n-gh')){ $('n-gh').href = GH; $('n-gh').style.display = ''; }
if (TG && $('n-tg')){ $('n-tg').href = TG; $('n-tg').style.display = ''; }
if (GH || TG) $('n-social').style.display = '';

/* Affiliate card copy comes from I18N, so switching language must re-render the whole block. */
function renderAff(){
  AFF_LB = { coupon: T('coupon'), copy: T('copy') };
  affRenderCompact('n-aff', 'n-aff-list', 'n-aff-title', 'n-aff-sub', AFF, AFF && AFF.enabled, T('affTitle'));
  affBindCouponCopy($('n-aff'), T('copied'));
}
/* The server already rendered the title and button labels in the right language; running
 * apply() once here renders the affiliate cards too (they are JS-generated, the server
 * does not emit them). */
apply();
})();
</script>
</body></html>`;
  return new Response(html, { status, headers: htmlPageHeaders() });
}

/* ---------- 4. Subscriber portal ---------- */

/* Visitor language: ?lang= wins, then Accept-Language, defaulting to Chinese. */
function pickVisitorLang(request, url) {
  const q = url && url.searchParams ? url.searchParams.get('lang') : '';
  if (q) return /^en/i.test(q) ? 'en' : 'zh';
  const al = (request && request.headers && request.headers.get('Accept-Language')) || '';
  const langs = al.split(',').map(function (part) {
    const seg = part.trim().split(';');
    const raw = (seg[1] || '').replace(/^\s*q\s*=\s*/i, '');
    const qv = parseFloat(raw);
    return { tag: seg[0].trim().toLowerCase(), q: isNaN(qv) ? 1 : qv };
  }).filter(function (x) { return x.tag; }).sort(function (a, b) { return b.q - a.q; });
  for (const l of langs) {
    if (/^zh/.test(l.tag)) return 'zh';
    if (/^en/.test(l.tag)) return 'en';
  }
  return 'zh';
}

/* Portal bilingual copy. Same structure as the notice page: the server renders the
 * initial text in the detected language, and the client refreshes via data-i18n when
 * switched — so the right language shows even with JS disabled. */
const PORTAL_I18N = {
  zh: {
    docTitle: '订阅',
    hero: '订阅链接有效。一键导入客户端、扫码添加，或复制对应格式链接。',
    badgeActive: '订阅有效',
    badgeShare: '受限分享',
    fClash: 'YAML 配置', fSingbox: 'JSON 配置', fBase64: '通用订阅', fRaw: '明文节点',
    blocked: '此令牌未授权',
    copyFmt: '复制链接', openFmt: '打开',
    clientsTitle: '一键导入客户端',
    clientsSub: '点击直接唤起本机客户端（需已安装）',
    cliClash: 'Clash / Mihomo', cliClashSub: 'Verge · Stash · Party',
    cliSingbox: 'Sing-box', cliSingboxSub: 'SFI · SFA · SFM',
    cliShadow: 'Shadowrocket', cliShadowSub: 'iOS 小火箭',
    cliBlocked: '当前令牌未授权',
    importBtn: '一键导入',
    qrShow: '扫码订阅', qrHide: '收起二维码',
    qrHint: '使用客户端「扫一扫」添加订阅，或切换上方格式',
    qrAuto: '自适应',
    qrFail: '链接过长，无法生成二维码，请直接复制链接。',
    guideTitle: '客户端快速接入指引',
    guideClash: 'Clash Verge / Mihomo：点击「一键导入」，或新建 Remote 配置粘贴订阅链接。',
    guideSingbox: 'Sing-box：支持直接导入远程配置，或复制 Sing-box JSON 格式链接。',
    guideBase64: 'Shadowrocket / v2rayN：复制 Base64 通用订阅链接，或直接点击「扫码订阅」。',
    shareTitle: '分享令牌限制',
    shareLabel: '分享名称', shareGroups: '限定分组', shareFormats: '允许格式',
    shareExpires: '到期时间', shareUses: '使用次数',
    copy: '复制订阅链接', copied: '已复制',
    coupon: '优惠码', copyCode: '复制',
    affTitle: '精选网络与优质节点',
  },
  en: {
    docTitle: 'Subscription',
    hero: 'This subscription link is valid. Import into a client, scan the QR code, or copy a format URL.',
    badgeActive: 'Active',
    badgeShare: 'Shared',
    fClash: 'YAML config', fSingbox: 'JSON config', fBase64: 'Universal', fRaw: 'Plaintext',
    blocked: 'Not allowed for this token',
    copyFmt: 'Copy URL', openFmt: 'Open',
    clientsTitle: 'Quick Client Import',
    clientsSub: 'Opens your installed proxy client directly',
    cliClash: 'Clash / Mihomo', cliClashSub: 'Verge · Stash · Party',
    cliSingbox: 'Sing-box', cliSingboxSub: 'SFI · SFA · SFM',
    cliShadow: 'Shadowrocket', cliShadowSub: 'iOS client',
    cliBlocked: 'Not permitted',
    importBtn: 'Import',
    qrShow: 'QR Code', qrHide: 'Hide QR',
    qrHint: 'Scan with your client app, or switch format above',
    qrAuto: 'Auto',
    qrFail: 'URL is too long for a compact QR code — copy the link instead.',
    guideTitle: 'Quick Setup Guide',
    guideClash: 'Clash Verge / Mihomo: click Quick Import, or add a Remote profile with the URL.',
    guideSingbox: 'Sing-box: import directly as a remote profile, or copy the Sing-box JSON URL.',
    guideBase64: 'Shadowrocket / v2rayN: copy the Base64 link, or scan the QR code above.',
    shareTitle: 'Share token limits',
    shareLabel: 'Name', shareGroups: 'Groups', shareFormats: 'Formats',
    shareExpires: 'Expires', shareUses: 'Uses',
    copy: 'Copy subscription link', copied: 'Copied',
    coupon: 'Coupon', copyCode: 'Copy',
    affTitle: 'Featured networks & providers',
  },
};


/* What a browser sees when it opens a subscription link with a valid token. */
function portalPage(opts, cfg) {
  const o = opts || {};
  const subName = String((cfg && cfg.name) || 'SubGroup');
  const token = String(o.token || '');
  const share = o.share || null;
  const lang = o.lang === 'en' ? 'en' : 'zh';
  const L = PORTAL_I18N[lang];
  const social = (cfg && cfg.socialConfig) || {};
  const ghUrl = /^https?:\/\//i.test(social.github || '') ? social.github : '';
  const tgUrl = /^https?:\/\//i.test(social.telegram || '') ? social.telegram : '';
  const affCfg = (cfg && cfg.affConfig) || null;
  const affJson = affCfg ? jsonForScriptRaw(affCfg) : 'null';
  const customPills = socialLinkPills(social.links);
  /* The social row's initial visibility is decided server-side: with custom links but no
   * GitHub/Telegram configured the row must still show, so it cannot depend on the
   * client-side GH/TG check alone. */
  const hasSocial = !!(ghUrl || tgUrl || customPills);

  const q = 'token=' + encodeURIComponent(token);
  const allow = (share && Array.isArray(share.formats) && share.formats.length) ? share.formats : null;
  const allowJson = allow ? jsonForScriptRaw(allow) : 'null';
  const isAllowed = (fmt) => !allow || allow.indexOf(fmt) >= 0;
  const FORMATS = [
    ['clash', 'Clash / Mihomo', 'fClash', true],
    ['singbox', 'Sing-box', 'fSingbox', true],
    ['base64', 'Base64', 'fBase64', true],
    ['raw', 'Raw', 'fRaw', false],
  ];
  const COPY_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="8.5" y="8.5" width="12" height="12" rx="2.5"/><path d="M15.5 8.5v-2a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2"/></svg>';
  const OPEN_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6M10 14L20 4"/><path d="M18 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h5"/></svg>';
  const IMP_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11m0 0-4-4m4 4 4-4"/><path d="M5 19h14"/></svg>';
  let fmtCards = '';
  for (const f of FORMATS) {
    const blocked = !isAllowed(f[0]);
    const subKey = blocked ? 'blocked' : f[2];
    let importAct = '';
    if (f[3]) {
      if (blocked) {
        importAct = '<span class="cli-btn off" data-client="' + f[0] + '" aria-disabled="true" data-i18n="cliBlocked">' +
          escapeHtmlServer(L.cliBlocked) + '</span>';
      } else {
        importAct = '<a class="cli-btn" data-client="' + f[0] + '" href="#">' + IMP_ICON +
          '<span data-i18n="importBtn">' + escapeHtmlServer(L.importBtn) + '</span></a>';
      }
    }
    const acts = '<div class="fmt-acts">' + importAct + (blocked ? '' : (
      '<button type="button" class="fmt-btn fmt-copy" data-fmt="' + f[0] + '"' +
      ' aria-label="' + escapeHtmlServer(L.copyFmt + ' ' + f[1]) + '"' +
      ' title="' + escapeHtmlServer(L.copyFmt) + '" data-i18n-title="copyFmt">' + COPY_ICON + '</button>' +
      '<a class="fmt-btn fmt-open" href="/?' + q + '&amp;format=' + f[0] + '"' +
      ' target="_blank" rel="noopener noreferrer"' +
      ' aria-label="' + escapeHtmlServer(L.openFmt + ' ' + f[1]) + '"' +
      ' title="' + escapeHtmlServer(L.openFmt) + '" data-i18n-title="openFmt">' + OPEN_ICON + '</a>'
    )) + '</div>';
    fmtCards += '<div class="fmt' + (blocked ? ' off' : '') + '">' +
      '<span class="fm-tx"><b>' + f[1] + '</b>' +
      '<span data-i18n="' + subKey + '">' + escapeHtmlServer(L[subKey]) + '</span></span>' +
      acts +
    '</div>';
  }

  let qrTabs = '<button type="button" class="qr-tab on" data-qr-fmt="">' +
    '<span data-i18n="qrAuto">' + escapeHtmlServer(L.qrAuto) + '</span></button>';
  for (const f of [['clash', 'Clash'], ['singbox', 'Sing-box'], ['base64', 'Base64']]) {
    if (isAllowed(f[0])) {
      qrTabs += '<button type="button" class="qr-tab" data-qr-fmt="' + f[0] + '">' + f[1] + '</button>';
    }
  }

  let shareRows = '';
  if (share) {
    const add = (key, v) => {
      if (v === undefined || v === null || v === '') return;
      shareRows += '<div class="sr"><span data-i18n="' + key + '">' + escapeHtmlServer(L[key]) + '</span>' +
        '<b>' + escapeHtmlServer(String(v)) + '</b></div>';
    };
    add('shareLabel', share.label);
    if (share.groups && share.groups.length) add('shareGroups', share.groups.join(' · '));
    if (allow) add('shareFormats', allow.join(' · '));
    if (share.expiresAt) {
      add('shareExpires', new Date(share.expiresAt).toLocaleString(
        lang === 'en' ? 'en-US' : 'zh-CN', { timeZone: 'Asia/Shanghai' }));
    }
    if (share.maxUses) add('shareUses', shareEffectiveUses(share) + ' / ' + share.maxUses);
  }

  const badgeKey = share ? 'badgeShare' : 'badgeActive';
  const html = `<!DOCTYPE html>
<html lang="${lang === 'en' ? 'en' : 'zh-CN'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
${HEAD_ICONS}
<meta name="color-scheme" content="light dark"><meta name="robots" content="noindex">
${THEME_HEAD_JS}
<title>${escapeHtmlServer(subName)} · ${escapeHtmlServer(L.docTitle)}</title>
<style>${BASE_CSS}
body{min-height:100dvh;display:flex;flex-direction:column;align-items:center;padding:32px 20px 40px}
.wrap{width:100%;max-width:540px;display:flex;flex-direction:column;gap:14px;margin:auto}
.portal-card{
  background:var(--card-bg);border:1px solid var(--card-bd);border-radius:var(--r-5);
  box-shadow:var(--sh-2);padding:28px;display:flex;flex-direction:column;gap:20px;
}
.hero{display:flex;align-items:center;gap:14px}
.hero-ic{
  width:44px;height:44px;flex:none;border-radius:var(--r-3);display:grid;place-items:center;
  background:var(--btn-bg);color:var(--btn-fg);
}
.hero-ic svg{width:22px;height:22px;stroke-width:2}
.hero-tx{min-width:0;flex:1}
.hero-hd{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.hero-tx h1{font-size:19px;font-weight:700;letter-spacing:-.02em;overflow-wrap:anywhere}
.hero-tx p{font-size:13px;color:var(--fg-2);margin-top:4px;line-height:1.55}
.portal-acts{display:flex;gap:10px}
.portal-acts .btn{flex:1;min-height:40px;text-decoration:none}
.portal-acts #p-qr-btn{flex:0 0 auto;padding:8px 16px}
.qr-panel{
  background:var(--fill);border:1px solid var(--line);border-radius:var(--r-3);
  padding:16px;display:flex;flex-direction:column;align-items:center;gap:12px;
}
.qr-tabs{display:flex;flex-wrap:wrap;gap:6px;justify-content:center}
.qr-tab{
  border:1px solid var(--line-2);background:var(--solid);color:var(--fg-2);
  font-family:inherit;font-size:12px;font-weight:550;padding:4px 12px;
  border-radius:var(--r-pill);cursor:pointer;transition:all var(--t-fast) var(--ease);
}
.qr-tab:hover{color:var(--fg);border-color:var(--fg-3)}
.qr-tab.on{background:var(--btn-bg);color:var(--btn-fg);border-color:var(--btn-bg)}
.qr-box{
  width:200px;height:200px;padding:10px;border-radius:var(--r-2);background:#ffffff;
  border:1px solid var(--line);display:grid;place-items:center;
}
.qr-box svg{width:100%;height:100%;display:block}
.qr-hint{font-size:12px;color:var(--fg-3);text-align:center;line-height:1.5}
.fmt-sec{display:flex;flex-direction:column;gap:8px}
.sec-hd{display:flex;align-items:baseline;justify-content:space-between;gap:8px;flex-wrap:wrap}
.sec-hd h2{font-size:11.5px;font-weight:650;color:var(--fg-3);letter-spacing:.04em;text-transform:uppercase}
.fmt-grid{
  display:flex;flex-direction:column;
  border:1px solid var(--line);border-radius:var(--r-3);overflow:hidden;background:var(--solid);
}
.fmt{
  display:flex;align-items:center;justify-content:space-between;gap:12px;color:inherit;
  padding:12px 14px;transition:background var(--t-fast) var(--ease);
}
.fmt + .fmt{border-top:1px solid var(--line)}
.fmt:not(.off):hover{background:var(--fill)}
.fmt.off{opacity:.52}
.fm-tx{min-width:0;flex:1}
.fm-tx b{font-size:13.5px;font-weight:600;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fm-tx span{font-size:12px;color:var(--fg-3);display:block;margin-top:1px}
.fmt-acts{display:flex;align-items:center;gap:6px;flex:none}
.cli-btn{
  display:inline-flex;align-items:center;gap:5px;height:30px;padding:0 11px;
  border-radius:var(--r-2);border:1px solid var(--line-2);background:var(--fill-2);
  color:var(--fg);font-size:12px;font-weight:550;text-decoration:none;white-space:nowrap;
  transition:all var(--t-fast) var(--ease);
}
.cli-btn svg{width:13px;height:13px;flex-shrink:0}
.cli-btn:hover:not(.off){background:var(--btn-bg);color:var(--btn-fg);border-color:var(--btn-bg)}
.cli-btn.off{opacity:.65;cursor:not-allowed;background:transparent;border-color:var(--line);color:var(--fg-3)}
.fmt-btn{
  width:30px;height:30px;display:grid;place-items:center;border-radius:var(--r-2);
  border:1px solid var(--line);background:var(--solid);color:var(--fg-2);
  cursor:pointer;text-decoration:none;transition:all var(--t-fast) var(--ease);
}
.fmt-btn:hover{background:var(--fill-2);color:var(--fg);border-color:var(--line-2)}
.fmt-btn.copied{background:color-mix(in srgb,var(--ok) 12%,var(--solid));color:var(--ok);border-color:var(--ok)}
.fmt-btn svg{width:14px;height:14px}
.share-box{border-top:1px solid var(--line);padding-top:16px}
.share-box h2{font-size:11.5px;font-weight:650;color:var(--fg-3);letter-spacing:.04em;text-transform:uppercase;margin-bottom:8px}
.sr{display:flex;justify-content:space-between;gap:14px;font-size:12.5px;padding:4px 0}
.sr span{color:var(--fg-3);flex:none}
.sr b{font-weight:550;text-align:right;word-break:break-word}
.guide-list{list-style:none;display:flex;flex-direction:column;gap:8px;font-size:12.5px;color:var(--fg-2);line-height:1.6}
.guide-list li{position:relative;padding-left:14px}
.guide-list li::before{
  content:"";position:absolute;left:0;top:9px;width:4px;height:4px;border-radius:50%;
  background:var(--fg-3);
}
.aff-wrap{margin:0;max-width:none}
.ver{color:var(--fg-3);font-size:11.5px;text-align:center;margin-top:2px}
@media (max-width:600px){body{padding-top:62px}}
@media (max-width:480px){
  .portal-card{padding:20px 16px;border-radius:var(--r-4)}
  .fmt{flex-wrap:wrap;align-items:flex-start;row-gap:10px}
  .fm-tx{flex:1 1 100%}
  .fmt-acts{width:100%;justify-content:flex-end}
  .cli-btn{margin-right:auto}
}
@media (max-width:400px){
  .portal-acts{flex-direction:column}
  .portal-acts #p-qr-btn{width:100%}
}
</style>
</head><body>
<div class="lang">${themePicker(lang)}${langPicker(lang)}</div>
<div class="wrap">
  <div class="portal-card">
    <div class="hero">
      <div class="hero-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21.5s7.5-3.8 7.5-9.5V5.2L12 2.5 4.5 5.2v6.8c0 5.7 7.5 9.5 7.5 9.5z"/><path d="M9 12l2.2 2.2L15.5 10"/></svg></div>
      <div class="hero-tx">
        <div class="hero-hd">
          <h1>${escapeHtmlServer(subName)}</h1>
          <span class="pill ${share ? 'amber' : 'green'}" data-i18n="${badgeKey}">${escapeHtmlServer(L[badgeKey])}</span>
        </div>
        <p data-i18n="hero">${escapeHtmlServer(L.hero)}</p>
      </div>
    </div>

    <div class="portal-acts">
      <button type="button" class="btn fill" id="p-copy">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="8.5" y="8.5" width="12" height="12" rx="2.5"/><path d="M15.5 8.5v-2a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2"/></svg>
        <span id="p-copy-tx" data-i18n="copy">${escapeHtmlServer(L.copy)}</span>
      </button>
      <button type="button" class="btn soft" id="p-qr-btn" aria-expanded="false" aria-controls="p-qr-panel">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 14v3M14 20h6M20 20v.01"/></svg>
        <span id="p-qr-tx" data-i18n="qrShow">${escapeHtmlServer(L.qrShow)}</span>
      </button>
    </div>

    <div class="qr-panel" id="p-qr-panel" style="display:none">
      <div class="qr-tabs" id="p-qr-tabs">${qrTabs}</div>
      <div class="qr-box" id="p-qr-box"></div>
      <div class="qr-hint" id="p-qr-hint" data-i18n="qrHint">${escapeHtmlServer(L.qrHint)}</div>
    </div>

    <div class="fmt-sec">
      <div class="sec-hd">
        <h2 data-i18n="clientsTitle">${escapeHtmlServer(L.clientsTitle)}</h2>
      </div>
      <div class="fmt-grid">${fmtCards}</div>
    </div>

    ${shareRows ? '<div class="share-box"><h2 data-i18n="shareTitle">' + escapeHtmlServer(L.shareTitle) + '</h2>' + shareRows + '</div>' : ''}
  </div>

  <details class="fold" id="p-guide">
    <summary>
      <span class="fold-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9.2"/><path d="M12 7.6v.01M12 11v5.4"/></svg></span>
      <span data-i18n="guideTitle">${escapeHtmlServer(L.guideTitle)}</span>
    </summary>
    <div class="fold-body">
      <ul class="guide-list">
        <li data-i18n="guideClash">${escapeHtmlServer(L.guideClash)}</li>
        <li data-i18n="guideSingbox">${escapeHtmlServer(L.guideSingbox)}</li>
        <li data-i18n="guideBase64">${escapeHtmlServer(L.guideBase64)}</li>
      </ul>
    </div>
  </details>

  <div class="social-row" id="p-social" style="${hasSocial ? '' : 'display:none'}">
    <a class="social-pill" id="p-gh" href="#" style="display:none" target="_blank" rel="noopener noreferrer">
      <svg viewBox="0 0 24 24"><path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"/></svg>
      <span>GitHub</span>
    </a>
    <a class="social-pill" id="p-tg" href="#" style="display:none" target="_blank" rel="noopener noreferrer">
      <svg viewBox="0 0 24 24"><path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z"/></svg>
      <span>Telegram</span>
    </a>
    ${customPills}
  </div>

  <div class="aff-wrap" id="p-aff" style="display:none">
    <div class="aff-hd">
      <span class="aff-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg></span>
      <span class="aff-title" id="p-aff-title"></span>
    </div>
    <div class="aff-sub" id="p-aff-sub" style="display:none"></div>
    <div class="aff-list" id="p-aff-list"></div>
  </div>

  <div class="ver">SubGroup v${WORKER_VERSION} · © ${COPY_YEAR} <a class="author-link" href="${HOMEPAGE_URL}" target="_blank" rel="noopener noreferrer">${AUTHOR_NAME}</a></div>
</div>
<script>
(function(){
var I18N=${jsonForScriptRaw(PORTAL_I18N)};
var LANG=${jsonForScript(lang)};
var SUB_NAME=${jsonForScript(subName)};
var SUB_TOKEN=${jsonForScript(token)};
var ALLOW_FMTS=${allowJson};
var qrOpen=false, qrFmt='';
function T(k){ var d=I18N[LANG]||I18N.zh; return d[k]!=null?d[k]:k; }
${AFF_COMPACT_JS}
${THEME_CTRL_JS}
${QR_SVG_JS}
function $(id){ return document.getElementById(id); }
var GH=${jsonForScript(ghUrl)}, TG=${jsonForScript(tgUrl)}, AFF=${affJson};
if (GH && $('p-gh')){ $('p-gh').href = GH; $('p-gh').style.display = ''; }
if (TG && $('p-tg')){ $('p-tg').href = TG; $('p-tg').style.display = ''; }
if (GH || TG) $('p-social').style.display = '';

function subUrlFor(fmt){
  var base = location.origin + '/?token=' + encodeURIComponent(SUB_TOKEN);
  return fmt ? (base + '&format=' + encodeURIComponent(fmt)) : base;
}
function b64UrlNoPad(str){
  try {
    var bytes = new TextEncoder().encode(str);
    var bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/, '');
  } catch(e){ return ''; }
}
function wireClients(){
  var nm = encodeURIComponent(SUB_NAME);
  document.querySelectorAll('.cli-btn[data-client]').forEach(function(el){
    if (el.classList.contains('off') || el.tagName !== 'A') return;
    var c = el.getAttribute('data-client');
    var url = subUrlFor(c);
    if (c === 'clash') el.href = 'clash://install-config?url=' + encodeURIComponent(url) + '&name=' + nm;
    else if (c === 'singbox') el.href = 'sing-box://import-remote-profile?url=' + encodeURIComponent(url) + '#' + nm;
    else if (c === 'base64') el.href = 'shadowrocket://add/sub://' + b64UrlNoPad(url) + '?remark=' + nm;
  });
}
function renderPortalQr(){
  var box = $('p-qr-box'), hint = $('p-qr-hint');
  if (!box) return;
  var svg = renderQrSvg(subUrlFor(qrFmt));
  if (svg){
    box.innerHTML = svg;
    if (hint) hint.textContent = T('qrHint');
  } else {
    box.innerHTML = '';
    if (hint) hint.textContent = T('qrFail');
  }
}

/* Affiliate card copy comes from I18N, so switching language must re-render the whole block. */
function renderAff(){
  AFF_LB = { coupon: T('coupon'), copy: T('copyCode') };
  affRenderCompact('p-aff', 'p-aff-list', 'p-aff-title', 'p-aff-sub', AFF, AFF && AFF.enabled, T('affTitle'));
  affBindCouponCopy($('p-aff'), T('copied'));
}

function apply(){
  document.documentElement.lang = LANG === 'en' ? 'en' : 'zh-CN';
  document.querySelectorAll('[data-i18n]').forEach(function(el){
    var k = el.getAttribute('data-i18n'); var v = T(k); if (v) el.textContent = v;
  });
  document.querySelectorAll('[data-i18n-title]').forEach(function(el){
    var k = el.getAttribute('data-i18n-title'); var v = T(k); if (v) el.title = v;
  });
  document.querySelectorAll('.langpick-opt').forEach(function(b){
    b.setAttribute('aria-checked', b.getAttribute('data-lang') === LANG ? 'true' : 'false');
  });
  if ($('p-qr-tx')) $('p-qr-tx').textContent = T(qrOpen ? 'qrHide' : 'qrShow');
  syncThemeLang(LANG);
  renderAff();
  if (qrOpen) renderPortalQr();
}
document.querySelectorAll('.langpick-opt').forEach(function(b){
  b.addEventListener('click', function(){ LANG = b.getAttribute('data-lang'); apply(); });
});

var btn = $('p-copy'), tx = $('p-copy-tx');
if (btn && tx) btn.addEventListener('click', function(){
  var url = location.href;
  var done = function(){ tx.textContent = T('copied'); setTimeout(function(){ tx.textContent = T('copy'); }, 1400); };
  if (navigator.clipboard && navigator.clipboard.writeText){
    navigator.clipboard.writeText(url).then(done, function(){ tx.textContent = url; });
  } else {
    tx.textContent = url;
  }
});

var CHECK_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6.5L9.5 17 4 11.5"/></svg>';
document.querySelectorAll('.fmt-copy').forEach(function(b){
  var orig = b.innerHTML;
  b.addEventListener('click', function(){
    var u = subUrlFor(b.getAttribute('data-fmt') || '');
    var okMark = function(){
      b.classList.add('copied'); b.innerHTML = CHECK_SVG;
      setTimeout(function(){ b.classList.remove('copied'); b.innerHTML = orig; }, 1400);
    };
    if (navigator.clipboard && navigator.clipboard.writeText){
      navigator.clipboard.writeText(u).then(okMark, function(){ if (window.prompt) prompt(T('copyFmt'), u); });
    } else if (window.prompt) { prompt(T('copyFmt'), u); }
  });
});

var qrBtn = $('p-qr-btn'), qrPanel = $('p-qr-panel');
if (qrBtn && qrPanel) qrBtn.addEventListener('click', function(){
  qrOpen = !qrOpen;
  qrPanel.style.display = qrOpen ? 'flex' : 'none';
  qrBtn.setAttribute('aria-expanded', qrOpen ? 'true' : 'false');
  if ($('p-qr-tx')) $('p-qr-tx').textContent = T(qrOpen ? 'qrHide' : 'qrShow');
  if (qrOpen) renderPortalQr();
});
document.querySelectorAll('.qr-tab').forEach(function(tb){
  tb.addEventListener('click', function(){
    qrFmt = tb.getAttribute('data-qr-fmt') || '';
    document.querySelectorAll('.qr-tab').forEach(function(x){ x.classList.toggle('on', x === tb); });
    renderPortalQr();
  });
});

wireClients();
apply();
})();
</script>
</body></html>`;
  return new Response(html, { status: 200, headers: htmlPageHeaders() });
}


/* ---------- 5. Admin console (SPA, inline script split by feature) ---------- */

const ADMIN_HTML = `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
${HEAD_ICONS}
<meta name="color-scheme" content="light dark"><meta name="robots" content="noindex">
${THEME_HEAD_JS}
<title>SubGroup 控制台</title>
<script>
/* Do NOT define switchTab here again. A second <script> block further down this template also declares switchTab and explicitly attaches it to window — both blocks share the global scope, the later declaration wins, and the version here would never run. */
function setMode(btn, val){
  var seg = btn ? btn.closest('.seg') : document.getElementById('modeSeg');
  if(seg){
    var btns = seg.querySelectorAll('button');
    for(var i=0; i<btns.length; i++){
      btns[i].classList.remove('on');
      btns[i].setAttribute('aria-pressed', 'false');
    }
  }
  if(btn){
    btn.classList.add('on');
    btn.setAttribute('aria-pressed', 'true');
  }
  if(typeof window.onModeChange === 'function'){
    window.onModeChange(val);
  }
}
window.setMode = setMode;

function setPreset(targetId, text, btn, label){
  var el = document.getElementById(targetId);
  var bar = btn && btn.closest ? btn.closest('.presets-bar') : document.querySelector('.presets-bar[data-for="' + targetId + '"]');
  if(bar){
    var btns = bar.querySelectorAll('.pbtn');
    for(var i=0; i<btns.length; i++){
      btns[i].classList.remove('on');
    }
  }
  var isClear = !text;
  if(btn && !isClear){
    btn.classList.add('on');
  }
  if(el){
    el.value = text;
    el.classList.remove('pulse-act');
    void el.offsetWidth; // 触发重绘以重新播放动画
    el.classList.add('pulse-act');
    setTimeout(function(){ el.classList.remove('pulse-act'); }, 700);
    try {
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    } catch(e){}
  }
  if(typeof window.toast === 'function'){
    /* Resolve preset feedback text through the admin console's T() helper. */
    window.toast(isClear
      ? T('preset.cleared', '已清空') + (label || '')
      : T('preset.applied', '已应用') + (label ? label + '：' : '') + (btn ? btn.textContent : ''), 'ok');
  }
}
window.setPreset = setPreset;
</script>
<style>${BASE_CSS}
/* ---------- Main viewport container (full-bleed, locked to the content column) ---------- */
html,body{
  min-height:100vh;min-height:100dvh;height:auto;margin:0;padding:0;
  overflow-x:hidden;overflow-y:auto;background:var(--bg);
  position:relative;
}

body{
  display:flex;flex-direction:column;align-items:stretch;
  padding:0;box-sizing:border-box;
}
body::before,body::after{display:none}

/* ---------- Top bar (tier 1: brand + utilities aligned to 1160px frame) ---------- */
.top{
  position:sticky;top:0;z-index:50;
  width:100%;flex-shrink:0;margin:0;padding:0;
  background:var(--solid);border:0;
  border-bottom:1px solid var(--line);
  box-shadow:none;box-sizing:border-box;
}
.top-in{
  width:100%;max-width:1160px;height:54px;margin:0 auto;padding:0 24px;
  display:flex;align-items:center;justify-content:space-between;gap:16px;
  box-sizing:border-box;
}

.brand-wrap{position:relative;display:inline-flex;align-items:center}
.brand{display:flex;align-items:center;gap:10px;text-decoration:none;color:inherit;min-width:0;border-radius:var(--r-2);padding:2px 0}
.brand:hover{opacity:.88}
.brand-pop{
  position:absolute;top:calc(100% + 10px);left:0;width:300px;
  background:var(--solid);border:1px solid var(--card-bd);border-radius:var(--r-3);
  box-shadow:var(--sh-3);padding:14px;opacity:0;visibility:hidden;pointer-events:none;
  transform:translateY(4px);transition:all var(--t-fast) var(--ease);z-index:500;
}
.brand-wrap:hover .brand-pop,
.brand:focus-visible + .brand-pop{
  opacity:1;visibility:visible;transform:translateY(0);
}
.brand-pop-title{font-size:13px;font-weight:700;color:var(--fg);margin-bottom:8px;display:flex;align-items:center;gap:6px}
.brand-pop-features{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:7px}
.brand-pop-features li{font-size:12px;color:var(--fg-2);line-height:1.45;display:flex;align-items:flex-start;gap:6px}
.brand-pop-features li b{color:var(--fg);font-weight:600}
.bp-ic{width:14px;height:14px;flex:none;margin-top:1px;display:grid;place-items:center;color:var(--fg-2)}
.bp-ic svg{width:14px;height:14px}
.brand-pop-ft{margin-top:10px;padding-top:8px;border-top:1px solid var(--line);font-size:11px;color:var(--fg-3);display:flex;justify-content:space-between;align-items:center}
.brand-logo{
  width:28px;height:28px;border-radius:var(--r-2);flex-shrink:0;
  display:grid;place-items:center;background:var(--btn-bg);color:var(--btn-fg);
}
.brand-logo svg{width:16px;height:16px}
.brand-tx{display:flex;align-items:center;gap:10px;min-width:0}
.brand-tx h1{
  font-size:15px;font-weight:700;letter-spacing:-.02em;white-space:nowrap;color:var(--fg);
}
.brand-tx span{
  font-size:12px;color:var(--fg-3);white-space:nowrap;
  padding-left:10px;border-left:1px solid var(--line-2);line-height:1.2;
}

.top-act{display:flex;align-items:center;gap:8px;flex-shrink:0}
/* Floating bottom save dock shown only after a real edit */
.save-dock{
  position:fixed;left:50%;bottom:calc(20px + var(--safe-b));z-index:110;
  display:inline-flex;align-items:center;gap:12px;
  padding:8px 10px 8px 16px;border-radius:var(--r-pill);
  background:var(--solid);border:1px solid var(--line-2);
  box-shadow:var(--sh-3);
  transform:translate(-50%,16px) scale(.97);opacity:0;pointer-events:none;
  transition:opacity var(--t-mid) var(--ease),transform var(--t-mid) var(--ease);
  max-width:calc(100vw - 24px);
}
.save-dock.show{opacity:1;pointer-events:auto;transform:translate(-50%,0) scale(1)}
.dirty{
  font-size:12.5px;font-weight:600;color:var(--fg);
  display:none;align-items:center;gap:7px;white-space:nowrap;
}
.dirty::before{
  content:"";width:7px;height:7px;border-radius:50%;background:var(--warn);flex-shrink:0;
}
.dirty.show{display:inline-flex}
.save-actions{display:none;align-items:center;gap:6px}
.save-actions.show{display:inline-flex}
.save-dock .btn.sm{border-radius:var(--r-pill);padding:6px 14px;min-height:32px;white-space:nowrap}

/* ---------- Main shell (unified 2-tier top navigation + centered canvas) ---------- */
.shell{
  width:100%;flex:1;
  display:flex;flex-direction:column;
  box-sizing:border-box;
}

/* ---------- Horizontal navigation bar (tier 2, aligned to 1160px frame) ---------- */
.side{
  position:sticky;top:54px;z-index:40;
  width:100%;box-sizing:border-box;
  background:var(--solid);
  border:0;border-bottom:1px solid var(--line);
  border-radius:0;box-shadow:none;
  display:flex;flex-direction:row;align-items:stretch;gap:4px;
  overflow-x:auto;scrollbar-width:none;-webkit-overflow-scrolling:touch;
  padding:0 max(24px,calc((100% - 1160px) / 2));
}
.side::-webkit-scrollbar{display:none}
.side.scr-r{-webkit-mask-image:linear-gradient(90deg,#000 calc(100% - 28px),transparent);mask-image:linear-gradient(90deg,#000 calc(100% - 28px),transparent)}
.side.scr-l{-webkit-mask-image:linear-gradient(90deg,transparent,#000 28px);mask-image:linear-gradient(90deg,transparent,#000 28px)}
.side.scr-l.scr-r{-webkit-mask-image:linear-gradient(90deg,transparent,#000 28px,#000 calc(100% - 28px),transparent);mask-image:linear-gradient(90deg,transparent,#000 28px,#000 calc(100% - 28px),transparent)}
.side-hd,.side-ft{display:none}
.tab{
  all:unset;box-sizing:border-box;
  display:inline-flex;align-items:center;gap:7px;
  padding:12px 10px;border-radius:0;
  font-size:13.5px;font-weight:500;color:var(--fg-2);
  cursor:pointer;user-select:none;position:relative;flex-shrink:0;
  transition:color var(--t-fast) var(--ease);
}
.tab:hover{color:var(--fg);background:transparent}
.tab:focus-visible{outline:2px solid var(--accent);outline-offset:-3px;border-radius:var(--r-1)}
.tab.on{color:var(--fg);font-weight:600;background:transparent;box-shadow:none}
.tab.on::after{
  content:"";position:absolute;left:8px;right:8px;bottom:0;height:2px;
  border-radius:2px 2px 0 0;background:var(--fg);
}
.tab-ic{width:15px;height:15px;display:grid;place-items:center;flex-shrink:0;opacity:.75}
.tab-ic svg{width:15px;height:15px}
.tab.on .tab-ic{opacity:1}
.tab.on .tab-ic svg{color:var(--fg)}
.tab-tx{font-size:13.5px;white-space:nowrap}
.tab-n{
  font-size:11px;font-weight:600;padding:1px 6px;border-radius:var(--r-pill);
  background:var(--fill-2);color:var(--fg-3);font-variant-numeric:tabular-nums;
}
.tab.on .tab-n{background:var(--fill-3);color:var(--fg)}
.main-ft{display:block;margin-top:32px;padding:18px 0 0;border-top:1px solid var(--line);font-size:12px;color:var(--fg-3);text-align:center}


/* ---------- Affiliates: in-page tabs, config left / preview right ---------- */
.aff-subtabs{
  display:flex;align-items:center;gap:2px;flex-shrink:0;
  border-bottom:1px solid var(--line);
  overflow-x:auto;scrollbar-width:none;
}
.aff-subtabs::-webkit-scrollbar{display:none}
.subtab{
  all:unset;box-sizing:border-box;cursor:pointer;white-space:nowrap;flex:none;
  padding:8px 14px;font-size:13px;color:var(--fg-3);
  border-bottom:2px solid transparent;margin-bottom:-1px;
  transition:color var(--t-fast) var(--ease),border-color var(--t-fast) var(--ease);
}
.subtab:hover{color:var(--fg-2)}
.subtab:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
.subtab.on{color:var(--fg);border-bottom-color:var(--accent-tx);font-weight:650}
/* "+ Add item" is an action, not a tab — a dashed border separates it */
.subtab-add{
  border:1px dashed var(--line-2);border-radius:var(--r-2);
  padding:5px 12px;margin:0 4px;align-self:center;
}
.subtab-add:hover{border-color:var(--accent-tx);color:var(--accent-tx)}
/* Vertical rule separates tabs from tools; action buttons stay visually lighter */
.subtab-div{
  width:1px;height:15px;background:var(--line);flex:none;align-self:center;
  margin:0 8px;
}
.subtab-act{
  padding:6px 11px;font-size:12px;border-radius:var(--r-2);
  border-bottom-color:transparent;
}
.subtab-act:hover{color:var(--fg-2);background:var(--fill-2)}
.subtab-act.on{color:var(--fg);background:var(--fill-2);font-weight:650}

.subpane{display:block}
/* Config left / preview right at 1.35 : 1 — the left holds a 2-3 column field grid,
 * the right must fit the visitor card (max-width 390px). */
.aff-split{
  display:grid;gap:18px;align-items:start;
  grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);
}
/* Falls back to one column (config above, preview below) when too narrow */
@media (max-width:1200px){
  .aff-split{grid-template-columns:minmax(0,1fr)}
}

.aff-pv{
  border:1px solid var(--card-bd);border-radius:var(--r-3);
  background:var(--fill-2);padding:14px;
}
.aff-pv-hd{display:flex;align-items:center;gap:7px;margin-bottom:12px;font-size:12px;color:var(--fg-3)}
.aff-pv-hd svg{width:14px;height:14px;flex:none;color:var(--accent-tx)}
.aff-pv-t{font-weight:700;color:var(--fg-2)}
/* "Visitor view" is a promise: the preview uses the real visitor renderer, not a
 * look-alike. A lying preview is worse than none. */
.aff-pv-note{
  margin-left:auto;font-size:11px;padding:1px 7px;border-radius:var(--r-pill);
  background:color-mix(in srgb,var(--accent) 14%,transparent);color:var(--accent-tx);
  white-space:nowrap;
}
/* The visitor .aff-wrap carries margin:18px auto 0; inside the preview box drop the top margin */
.aff-pv-box .aff-wrap{margin-top:0}
/* With the master switch off the whole preview is dimmed, consistent with the line below
 * saying visitors see nothing — the cards must not look normal while the caption says
 * otherwise. */
.aff-pv-box.off{opacity:.38}
/* The "where it appears" footnote is the only visible feedback for the three toggles, and
 * it stops the preview panel from being a floating stub. Deliberately placed OUTSIDE the
 * preview box — the box holds only what a visitor sees. */
.aff-pv-bar{
  margin:12px 0 0;padding-top:11px;
  border-top:1px dashed var(--line);
  font-size:11.5px;color:var(--fg-3);line-height:1.55;
}
.aff-pv-bar.off{color:var(--warn)}
.aff-pv-bar:empty{display:none}
.aff-pv-empty{
  font-size:12px;color:var(--fg-3);text-align:center;padding:22px 8px;
  border:1px dashed var(--line);border-radius:var(--r-2);
}

/* Project & social link styles */
.social-preview-row{
  display:flex;align-items:center;gap:6px;margin-top:6px;font-size:12px;
}
/* ---------- Custom link editor ---------- */
/* Custom link container inside the preview: display:contents lets its children join the
 * outer flex layout, so no extra box disturbs the spacing. */
.pv-links{display:contents}
.cl-box{margin-top:16px;border-top:1px dashed var(--line);padding-top:14px}
.cl-hd{display:flex;align-items:baseline;gap:8px;margin-bottom:9px}
.cl-hd > span:first-child{font-size:12.5px;font-weight:650;color:var(--fg-2)}
.cl-cap{font-size:11.5px;color:var(--fg-3);margin-left:auto}
.cl-list{display:flex;flex-direction:column;gap:8px}
.cl-list:not(:empty){margin-bottom:9px}
/* Three columns: name / URL / delete. The URL column is wider — it is naturally longer. */
.cl-row{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.7fr) 34px;gap:8px;align-items:center}
.cl-row input{
  font-family:inherit;font-size:13px;color:var(--fg);min-width:0;box-sizing:border-box;
  background:var(--card-bg);border:1px solid var(--line);border-radius:var(--r-2);padding:8px 10px;
  transition:border-color var(--t-fast) var(--ease);
}
.cl-row input:focus{outline:2px solid var(--accent);outline-offset:1px}
.cl-del{
  all:unset;box-sizing:border-box;cursor:pointer;width:34px;height:34px;
  display:grid;place-items:center;border-radius:var(--r-2);
  color:var(--fg-3);border:1px solid var(--line);
  transition:all var(--t-fast) var(--ease);
}
.cl-del:hover{color:var(--err);border-color:currentColor}
.cl-del svg{width:14px;height:14px}
/* Three columns are unusable on narrow screens — name + delete on one row, URL on its own */
@media (max-width:640px){
  .cl-row{grid-template-columns:minmax(0,1fr) 34px}
  .cl-row input[data-cl-url]{grid-column:1/-1;grid-row:2}
}
.preview-lb{color:var(--fg-3)}
.preview-url{
  color:var(--accent-tx);text-decoration:none;font-family:var(--font-mono);
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
}
.preview-url:hover{text-decoration:underline}
.social-live-preview-box{
  display:flex;flex-direction:column;gap:12px;margin-top:10px;
  padding:14px 16px;border-radius:var(--r-3);background:var(--fill-2);
  border:1px solid var(--line);
}
.live-preview-item{display:flex;align-items:center;gap:14px}
.live-preview-label{font-size:12px;color:var(--fg-3);width:100px;flex-shrink:0}
.live-preview-render{display:flex;align-items:center;gap:8px}

/* ---------- Main content area (centered 1160px frame, natural page scroll) ---------- */
.content{
  width:100%;max-width:1160px;margin:0 auto;box-sizing:border-box;
  background:transparent;border:0;border-radius:0;
  padding:28px 24px 96px;box-shadow:none;
  overflow:visible;display:flex;flex-direction:column;flex:1;
}
.panel{display:none;width:100%}
.panel.on{
  display:flex;flex-direction:column;
  animation:panel-fade var(--t-fast) var(--ease);
  flex-shrink:0;gap:20px;padding-bottom:8px;
  width:100%;box-sizing:border-box;
}
.panel.on > * { margin-bottom: 0 !important; }
@keyframes panel-fade{from{opacity:0}to{opacity:1}}
.flex-fill { flex: 1; min-height: 0; }

.panel-hd{display:flex;align-items:flex-end;justify-content:space-between;gap:16px;padding-bottom:2px;border-bottom:0}
.panel-ic{display:none}
.panel-tx{min-width:0;flex:1}
.panel-tx h2{font-size:22px;font-weight:700;letter-spacing:-.03em;line-height:1.25}
.panel-tx p{font-size:13.5px;color:var(--fg-2);margin-top:4px;line-height:1.45}
.panel-hd-act{flex-shrink:0}

/* Inner feature sub-cards */
.card{
  background:var(--card-bg);border-radius:var(--r-4);
  border:1px solid var(--card-bd);
  box-shadow:var(--sh-1);
  transition:border-color var(--t-fast) var(--ease),box-shadow var(--t-fast) var(--ease);
  position:relative;overflow:hidden;
}
.card.pad{
  padding:20px 22px;
  display:flex;flex-direction:column;gap:12px;
  box-sizing:border-box;
}
/* Drop legacy margins on direct children of card.pad; gap handles spacing uniformly */
.card.pad > * { margin-top: 0 !important; margin-bottom: 0 !important; }

/* Immersive code input well */
.card.pad textarea{
  width:100%;box-sizing:border-box;
  flex:1;min-height:126px;resize:vertical;
  background:var(--input-bg);
  border:1px solid var(--input-bd);
  border-radius:var(--r-2);
  padding:12px 14px;
  font-family:var(--font-mono);font-size:13px;
  color:var(--fg);line-height:1.65;
  box-shadow:inset 0 1px 2px rgba(15,23,42,.03);
  transition:all var(--t-fast) var(--ease);
}
.card.pad textarea:focus {
  outline:none;
  border-color:var(--accent-tx);
  box-shadow:0 0 0 3px color-mix(in srgb,var(--accent) 18%,transparent), inset 0 1px 3px rgba(0,0,0,.02);
}
.card-t{
  display:flex;align-items:center;font-size:15px;font-weight:700;
  color:var(--fg);letter-spacing:-.1px;
  min-height:24px;flex-shrink:0;
}
.card-t svg{width:17px;height:17px;flex-shrink:0;color:var(--fg-2);margin-right:8px}
.card-t.pad-t{padding:16px 20px 0;}
/* A short note to the right of the card title explaining what this block is for.
 * Hidden on narrow screens — squeezed onto one line it breaks the title, which is worse
 * than no note at all. */
.card-t-note{margin-left:auto;font-size:12px;font-weight:500;color:var(--fg-3);letter-spacing:0}
@media (max-width:700px){.card-t-note{display:none}}
.card-t-acts{margin-left:auto;display:inline-flex;align-items:center;gap:6px;flex-shrink:0}
.card-t-acts .btn.sm{min-height:28px;padding:4px 10px;font-size:12px;gap:5px}
.card-t-acts .btn.sm svg{width:13px;height:13px}
.cnt-pill{
  margin-left:auto;font-size:11.5px;font-weight:650;padding:2px 8px;
  border-radius:var(--r-pill);background:var(--fill-2);color:var(--fg-2);
  font-variant-numeric:tabular-nums;
}
.live-status{
  display:none;align-items:center;gap:6px;font-size:12px;font-weight:550;
  padding:5px 10px;border-radius:var(--r-2);line-height:1.4;
}
.live-status.ok{
  display:flex;color:var(--ok);
  background:color-mix(in srgb,var(--ok) 10%,transparent);
  border:1px solid color-mix(in srgb,var(--ok) 26%,transparent);
}
.live-status.err{
  display:flex;color:var(--err);
  background:color-mix(in srgb,var(--err) 10%,transparent);
  border:1px solid color-mix(in srgb,var(--err) 28%,transparent);
}
.tok-wrap{position:relative;display:flex;align-items:center}
.tok-wrap input{padding-right:82px;font-family:var(--font-mono)}
.tok-ops{position:absolute;right:5px;display:flex;align-items:center;gap:2px}
.tok-op{
  width:32px;height:32px;display:grid;place-items:center;
  border:0;background:transparent;color:var(--fg-3);cursor:pointer;border-radius:var(--r-1);
  transition:color var(--t-fast),background var(--t-fast);
}
.tok-op:hover{color:var(--accent-tx);background:var(--fill-2)}
.tok-op svg{width:16px;height:16px}
/* Action button at the right of the card title: the title flexes, the button sits right */

/* ---------- Structured affiliate item editor ---------- */
.aff-ed-item{
  border:1px solid var(--line);border-radius:var(--r-3);
  background:var(--fill-2);padding:14px;
}
/* Item page header: "item N of M" on the left, three actions on the right.
 * A bottom rule separates it from the fields — it is a header, not another content row. */
.aff-ed-top{
  display:flex;align-items:center;justify-content:space-between;
  gap:10px;padding-bottom:11px;margin-bottom:14px;
  border-bottom:1px solid var(--line);
}
.aff-ed-idx{
  font-size:12px;font-weight:650;color:var(--fg-2);
  letter-spacing:.01em;
}
/* Field group heading plus a rule running to the right edge.
 * Nine flat fields read long and shapeless; grouping lets the eye find "basic info"
 * first. */
.aff-ed-grp{display:flex;align-items:center;gap:10px;margin-bottom:10px}
.aff-ed-grp-mt{margin-top:20px}
.aff-ed-grp-t{
  font-size:11.5px;font-weight:700;color:var(--fg-3);
  letter-spacing:.04em;white-space:nowrap;flex:none;
}
.aff-ed-grp::after{content:'';flex:1;height:1px;background:var(--line)}
.aff-ed-ops{display:flex;gap:4px}
.aff-ed-ops button{
  all:unset;box-sizing:border-box;cursor:pointer;
  width:26px;height:26px;display:inline-flex;align-items:center;justify-content:center;
  border-radius:var(--r-2);color:var(--fg-3);
  border:1px solid var(--line);background:var(--card-bg);
  transition:all var(--t-fast) var(--ease);
}
.aff-ed-ops button:hover{color:var(--fg);border-color:var(--line-2);background:var(--fill-2)}
/* There is no --danger token in the theme; the variable is --err. Writing --danger makes
 * the whole rule silently do nothing. */
.aff-ed-ops button.danger:hover{color:var(--err);border-color:color-mix(in srgb,var(--err) 45%,transparent)}
.aff-ed-ops button:disabled{opacity:.32;cursor:not-allowed}
.aff-ed-ops button:disabled:hover{color:var(--fg-3);border-color:var(--line);background:var(--card-bg)}
.aff-ed-ops svg{width:14px;height:14px}
.aff-ed-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.aff-ed-grid .span-2{grid-column:span 2}
.aff-ed-grid .span-3{grid-column:span 3}
/* Each cell is a label wrapping a span + control: no for/id pairing needed, clicking the
 * label text focuses the input */
.aff-ed-grid label{display:flex;flex-direction:column;gap:4px;font-size:12px;margin-bottom:0!important;min-width:0}
.aff-ed-grid .aff-ed-lb{color:var(--fg-3);font-weight:600;letter-spacing:.01em}
.aff-ed-grid input,.aff-ed-grid textarea{margin:0;width:100%}
.aff-ed-grid textarea{resize:vertical;line-height:1.55}
@media (max-width:860px){
  .aff-ed-grid{grid-template-columns:minmax(0,1fr)}
  .aff-ed-grid .span-2,.aff-ed-grid .span-3{grid-column:span 1}
}
.card-note{
  font-size:13px;color:var(--fg-2);
  line-height:1.55;flex-shrink:0;
  background:var(--fill-2);
  border:1px solid var(--line);
  padding:10px 14px;border-radius:var(--r-2);
}

/* Preset toolbar: one tidy row, so selecting one never changes its size or wraps */
.presets-bar{
  display:flex;align-items:center;gap:5px;flex-wrap:nowrap;
  min-height:28px;flex-shrink:0;
  overflow-x:auto;scrollbar-width:none;
  -webkit-overflow-scrolling:touch;
}
.presets-bar::-webkit-scrollbar{display:none}
.presets-t{font-size:12px;font-weight:650;color:var(--fg-3);margin-right:2px;white-space:nowrap;flex-shrink:0}
.pbtn{
  all:unset;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;
  font-size:11.5px;font-weight:600;color:var(--fg-2);background:var(--fill-2);
  border:1px solid var(--line-2);border-radius:var(--r-pill);padding:3px 10px;
  cursor:pointer;user-select:none;white-space:nowrap;flex-shrink:0;
  transition:background var(--t-fast) var(--ease), color var(--t-fast) var(--ease), border-color var(--t-fast) var(--ease), box-shadow var(--t-fast) var(--ease);
}
.pbtn:hover{
  background:color-mix(in srgb,var(--accent) 12%,var(--fill-2));color:var(--accent-tx);
  border-color:color-mix(in srgb,var(--accent) 45%,var(--line-2));
  box-shadow:0 2px 8px color-mix(in srgb,var(--accent) 20%,transparent);
}
.pbtn:active{transform:scale(.97)}
/* Selected preset: vivid indigo gradient + white text + soft glow, with identical
 * dimensions so there is no visible layout jitter */
.pbtn.on{
  background:var(--btn-bg);
  color:var(--btn-fg) !important;font-weight:600;
  border-color:var(--btn-bg);box-shadow:none;
}
.pbtn.clear-btn{
  color:var(--fg-3);border:1px dashed var(--line-2);
}
.pbtn.clear-btn:hover{
  color:var(--err);border-color:var(--err);background:color-mix(in srgb,var(--err) 10%,transparent);
}
@keyframes pulse-fill{
  0%{box-shadow:0 0 0 3px color-mix(in srgb,var(--accent) 35%,transparent);border-color:var(--accent-tx)}
  100%{box-shadow:none;border-color:var(--input-bd)}
}
.pulse-act{animation:pulse-fill .6s ease-out}

.tag{font-size:11px;font-weight:750;letter-spacing:.05em;padding:2px 7px;border-radius:var(--r-pill);text-transform:uppercase}
/* Reuse the theme semantic palette across status tags. */
.tag.green{color:var(--ok);background:color-mix(in srgb,var(--ok) 14%,transparent);border:1px solid color-mix(in srgb,var(--ok) 36%,transparent)}
.tag.red{color:var(--err);background:color-mix(in srgb,var(--err) 14%,transparent);border:1px solid color-mix(in srgb,var(--err) 36%,transparent)}
.tag.blue{color:var(--accent-tx);background:color-mix(in srgb,var(--accent) 14%,transparent);border:1px solid color-mix(in srgb,var(--accent) 36%,transparent)}

/* Labels inside card.pad */
.card.pad label{
  display:block;font-size:13px;font-weight:600;color:var(--fg-2);
  flex-shrink:0;letter-spacing:.01em;
}
.card-t+label{margin-top:0!important}
/* Helper captions sit cleanly inline without box clutter; warnings keep a tinted alert frame */
.hint-tx{
  font-size:12px;color:var(--fg-3);
  padding:0;line-height:1.5;display:flex;align-items:flex-start;gap:6px;
  background:transparent;border:0;border-radius:0;
  min-height:auto;box-sizing:border-box;flex-shrink:0;
}
.hint-tx.warn{
  color:var(--warn);padding:8px 12px;border-radius:var(--r-2);
  border:1px solid color-mix(in srgb,var(--warn) 32%,transparent);
  background:color-mix(in srgb,var(--warn) 8%,transparent);
}
.hint-tx svg{display:none;width:14px;height:14px;flex-shrink:0;margin-top:2px}
.hint-tx.warn svg{display:block;color:var(--warn);opacity:1}

/* Two-column grid (sub-cards aligned to 100%) */
.cols{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;align-items:stretch}
.cols > *{height:100%;min-height:100%;box-sizing:border-box}

/* List row */
.field{
  display:flex;align-items:center;justify-content:space-between;gap:16px;
  min-height:50px;padding:12px 20px;position:relative;
}
.field:not(:first-child)::before{
  content:"";position:absolute;top:0;left:20px;right:20px;height:1px;background:var(--line);
}
.field-main{flex:1;min-width:0}
.field-main .f-title{font-size:14.5px;font-weight:600;color:var(--fg)}
.field-main .f-desc{font-size:13px;color:var(--fg-2);margin-top:2px;line-height:1.45}
.field-act{flex-shrink:0;display:flex;align-items:center;gap:10px}

/* ---------- Overview panel: unified hairline metric strip ---------- */
.kpis{
  display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:1px;
  background:var(--line);border:1px solid var(--card-bd);border-radius:var(--r-4);
  overflow:hidden;box-shadow:var(--sh-1);
}
.kpi{
  all:unset;box-sizing:border-box;font-family:inherit;
  background:var(--card-bg);padding:20px 22px;
  display:flex;flex-direction:column;gap:14px;min-width:0;
  transition:background var(--t-fast) var(--ease);
  position:relative;cursor:pointer;
}
.kpi:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
.kpi-go{
  position:absolute;top:21px;right:18px;width:14px;height:14px;
  color:var(--fg-3);opacity:.45;transition:all var(--t-fast) var(--ease);
}
.kpi-go svg{width:14px;height:14px;display:block}
.kpi:hover .kpi-go{color:var(--fg);opacity:1;transform:translateX(2px)}
.flash{outline:2px solid transparent;outline-offset:2px;animation:fieldFlash 1.5s var(--ease)}
@keyframes fieldFlash{
  0%,100%{outline-color:transparent}
  10%,55%{outline-color:var(--accent-tx)}
}
.kpi:hover{background:var(--card-hi)}
.kpi-hd{display:flex;align-items:center;gap:8px;padding-right:18px}
.kpi-ic{
  width:28px;height:28px;border-radius:var(--r-2);
  display:grid;place-items:center;flex-shrink:0;
  background:var(--fill-2);color:var(--fg-2);
}
.kpi-ic svg{width:15px;height:15px}
.kpi-lb{font-size:13px;color:var(--fg-2);font-weight:550;line-height:1}
.kpi-val{display:flex;align-items:baseline;gap:6px;line-height:1}
.kpi-val b{
  font-family:var(--font-mono);font-size:30px;font-weight:700;
  letter-spacing:-.04em;line-height:1;color:var(--fg);
}
.kpi-unit{font-size:12.5px;color:var(--fg-3);font-weight:500;line-height:1}

.stat-list{display:flex;flex-direction:column;gap:0;margin-top:2px}
.stat-row{
  display:flex;align-items:center;gap:10px;padding:11px 6px;
  font-size:13.5px;position:relative;border-radius:var(--r-2);
  transition:background var(--t-fast);
}
.stat-row:hover{background:var(--fill)}
.stat-row:not(:first-child)::before{
  content:"";position:absolute;top:0;left:6px;right:6px;height:1px;background:var(--line);
}
.stat-row:hover::before{opacity:0}
.stat-row:hover + .stat-row::before{opacity:0}
.stat-dot{width:7px;height:7px;border-radius:50%;flex-shrink:0}
.stat-dot.ok{background:var(--ok)}
.stat-dot.warn{background:var(--warn)}
.stat-dot.none{background:transparent;border:1.5px solid var(--line-2)}
.stat-tx{color:var(--fg-2);font-weight:500}
.stat-v{margin-left:auto;font-weight:600;color:var(--fg);font-family:var(--font);font-variant-numeric:tabular-nums;font-size:13px}

.chips{
  display:grid;gap:8px;margin:2px 0 4px;
  grid-template-columns:repeat(2,minmax(0,1fr));
}
@media (max-width:380px){.chips{grid-template-columns:minmax(0,1fr)}}
.chip{
  all:unset;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:6px;
  padding:9px 12px;border-radius:var(--r-2);font-size:13px;font-weight:550;
  background:var(--card-hi);border:1px solid var(--line-2);color:var(--fg);
  cursor:pointer;user-select:none;white-space:nowrap;min-width:0;
  transition:all var(--t-fast) var(--ease);
}
.chip svg{width:14px;height:14px;flex-shrink:0;color:var(--fg-2)}
.chip:hover{background:var(--fill-2);border-color:var(--fg-3)}
.chips .chip:first-child{
  grid-column:1/-1;background:var(--btn-bg);color:var(--btn-fg);border-color:var(--btn-bg);
}
.chips .chip:first-child svg{color:var(--btn-fg)}
.chips .chip:first-child:hover{background:var(--btn-bg-hover);border-color:var(--btn-bg-hover)}
.chip.copied{
  background:color-mix(in srgb,var(--ok) 12%,var(--solid));color:var(--ok);border-color:var(--ok);
}

/* Fixed 5/2 column breakpoints keep all ten summary cells symmetric (5x2 or 2x5).
 * Flush edge-to-edge inside .card.pad to avoid nested box borders. */
.summary{
  display:grid;gap:1px;background:var(--line);
  margin:4px -22px -20px !important;border:0;border-top:1px solid var(--line);border-radius:0;
  grid-template-columns:repeat(5,minmax(0,1fr));
}
@media (max-width:1020px){.summary{grid-template-columns:repeat(2,minmax(0,1fr))}}
.sm-item{
  background:var(--card-bg);padding:14px 18px;
  display:flex;flex-direction:column;gap:4px;
}
.sm-item span{font-size:11.5px;color:var(--fg-3);font-weight:500}
.sm-item b{font-family:var(--font);font-variant-numeric:tabular-nums;font-size:13.5px;color:var(--fg);font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}

/* Toast (shifts above floating save dock when dirty) */
#toast{
  position:fixed;left:50%;bottom:calc(24px + var(--safe-b));z-index:9999;
  transform:translateX(-50%) translateY(12px) scale(.97);opacity:0;pointer-events:none;
  background:var(--solid-2);color:var(--fg);font-size:13.5px;font-weight:550;
  box-shadow:0 0 0 1px var(--line-2) inset,var(--sh-3);
  padding:10px 20px;border-radius:var(--r-pill);max-width:82vw;text-align:center;
  transition:opacity var(--t-mid) var(--ease),transform var(--t-mid) var(--ease),bottom var(--t-mid) var(--ease);
}
body.has-dirty #toast{bottom:calc(78px + var(--safe-b))}
#toast.show{opacity:1;transform:translateX(-50%) translateY(0) scale(1)}
#toast.ok{
  background:color-mix(in srgb,var(--ok) 12%,var(--solid));color:var(--ok);
  box-shadow:0 0 0 1px color-mix(in srgb,var(--ok) 38%,transparent) inset,var(--sh-3);
}
#toast.err{
  background:color-mix(in srgb,var(--err) 12%,var(--solid));color:var(--err);
  box-shadow:0 0 0 1px color-mix(in srgb,var(--err) 38%,transparent) inset,var(--sh-3);
}

/* Empty state */
.empty-state{text-align:center;padding:48px 24px;color:var(--fg-3)}
.empty-state svg{width:40px;height:40px;margin-bottom:14px;opacity:.5}
.empty-state b{display:block;font-size:15.5px;font-weight:650;color:var(--fg)}
.empty-state p{font-size:13.5px;color:var(--fg-2);margin-top:6px;line-height:1.6}

/* Fetch test results */
.note-box{
  display:flex;gap:14px;align-items:flex-start;padding:16px 18px;
  border-radius:var(--r-3);background:var(--card-hi);
  border:1px solid var(--line);box-shadow:0 1px 2px rgba(15,23,42,.03);
}
.note-box .nb-ic{width:20px;height:20px;flex-shrink:0;margin-top:1px;color:var(--fg-2)}
.note-box b{display:block;font-size:14.5px;font-weight:650}
.note-box p{font-size:13px;color:var(--fg-2);margin-top:4px;line-height:1.6}
.note-box.ok{
  background:color-mix(in srgb,var(--ok) 11%,transparent);
  border-color:color-mix(in srgb,var(--ok) 35%,transparent);
}
.note-box.ok .nb-ic,.note-box.ok b{color:var(--ok)}
.note-box.err{
  background:color-mix(in srgb,var(--err) 11%,transparent);
  border-color:color-mix(in srgb,var(--err) 35%,transparent);
}
.note-box.err .nb-ic,.note-box.err b{color:var(--err)}
.note-box.warn{
  background:color-mix(in srgb,var(--warn) 13%,transparent);
  border-color:color-mix(in srgb,var(--warn) 35%,transparent);
}
.note-box.warn .nb-ic,.note-box.warn b{color:var(--warn)}

.res-sec{margin-top:20px}
.res-t{font-size:12px;font-weight:700;color:var(--fg-3);letter-spacing:.07em;text-transform:uppercase;margin-bottom:10px}
.res-t.bad{color:var(--err)}
.stats{display:grid;grid-template-columns:repeat(auto-fill,minmax(104px,1fr));gap:10px;margin-top:16px}
.stat{background:var(--card-hi);border-radius:var(--r-2);padding:13px 15px;min-width:0;border:1px solid var(--line);box-shadow:0 1px 2px rgba(15,23,42,.03)}
.stat b{display:block;font-size:22px;font-weight:700;letter-spacing:-.5px;line-height:1.2}
.stat span{display:block;color:var(--fg-2);font-size:12px;margin-top:3px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.bars-wrap{margin-top:16px}
.grp{display:flex;align-items:center;gap:12px;margin-top:10px;min-width:0}
.gname{font-size:13.5px;flex:0 1 150px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gtrack{flex:1 1 auto;min-width:40px;height:8px;border-radius:var(--r-pill);background:var(--fill-3);overflow:hidden}
.gbar{display:block;height:100%;border-radius:var(--r-pill);min-width:4px;background:var(--btn-bg)}
.gcnt{font-size:13px;font-weight:600;color:var(--fg-2);min-width:36px;text-align:right;flex-shrink:0}
.gcopy{
  all:unset;box-sizing:border-box;width:26px;height:26px;border-radius:var(--r-1);
  display:grid;place-items:center;cursor:pointer;color:var(--fg-3);flex-shrink:0;
  border:1px solid transparent;transition:all var(--t-fast) var(--ease);
}
.gcopy:hover{color:var(--accent-tx);background:var(--fill-2);border-color:var(--line-2)}
.gcopy svg{width:13px;height:13px}
.ti-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:10px}
.ti-item{background:var(--card-hi);border-radius:var(--r-2);padding:11px 13px;border:1px solid var(--line)}
.ti-item span{display:block;font-size:11.5px;color:var(--fg-3)}
.ti-item b{display:block;font-size:14.5px;font-weight:650;color:var(--fg);margin-top:2px;font-variant-numeric:tabular-nums}
.drop-list{list-style:none;display:flex;flex-direction:column;gap:6px;margin-top:8px}
.drop-list li{
  background:color-mix(in srgb,var(--warn) 8%,var(--card-hi));
  border:1px solid color-mix(in srgb,var(--warn) 26%,transparent);
  border-radius:var(--r-2);padding:8px 12px;font-size:12px;color:var(--fg-2);
  display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;
}
.drop-list li b{color:var(--fg);font-weight:600;overflow-wrap:anywhere}
.drop-list li code{color:var(--warn);font-family:var(--font-mono);font-size:11.5px}
.imp-tools{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.imp-file-lb{cursor:pointer}
.imp-file-name{font-size:12px;color:var(--fg-3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:260px}
.qr-modal-box{display:flex;flex-direction:column;align-items:center;gap:12px}
.qr-tabs{display:flex;flex-wrap:wrap;gap:6px;justify-content:center}
.qr-tab{
  border:1px solid var(--line-2);background:var(--fill-2);color:var(--fg-2);
  font-family:inherit;font-size:12px;font-weight:600;padding:4px 12px;
  border-radius:var(--r-pill);cursor:pointer;transition:all var(--t-fast) var(--ease);
}
.qr-tab:hover{color:var(--fg);border-color:var(--fg-3)}
.qr-tab.on{background:var(--btn-bg);color:var(--btn-fg);border-color:var(--btn-bg)}
.qr-frame{
  width:216px;height:216px;padding:10px;border-radius:var(--r-3);background:#ffffff;
  box-shadow:0 2px 14px rgba(15,23,42,.12);display:grid;place-items:center;
}
.qr-frame svg{width:100%;height:100%;display:block}
.qr-url-preview{
  width:100%;font-family:var(--font-mono);font-size:11.5px;color:var(--fg-2);
  background:var(--fill);border:1px solid var(--line);border-radius:var(--r-2);
  padding:8px 10px;word-break:break-all;line-height:1.45;
}
.fmts{margin-top:12px;font-size:13.5px;color:var(--fg-2);line-height:1.75}
.fmts b{color:var(--fg);font-weight:600}
.err-list{list-style:none;display:flex;flex-direction:column;gap:8px}
.err-list li{background:var(--card-hi);border-radius:var(--r-2);padding:12px 14px;border:1px solid var(--line);box-shadow:0 1px 2px rgba(15,23,42,.03)}
.err-list code{display:block;font-size:12px;color:var(--fg);overflow-wrap:anywhere;line-height:1.5;font-family:var(--font-mono)}
.err-list span{display:block;font-size:12px;color:var(--err);margin-top:4px;line-height:1.5;overflow-wrap:anywhere}
.size-row{display:flex;flex-wrap:wrap;gap:10px}
.size-row span{flex:1;min-width:92px;background:var(--card-hi);border-radius:var(--r-2);padding:12px 14px;font-size:12px;color:var(--fg-2);border:1px solid var(--line);box-shadow:0 1px 2px rgba(15,23,42,.03)}
.size-row b{display:block;font-size:15px;font-weight:650;color:var(--fg);letter-spacing:-.3px;margin-bottom:3px}
.test-insp{
  margin-top:20px;border:1px solid var(--line);border-radius:var(--r-3);
  background:var(--card-bg);overflow:hidden;
}
.test-insp-hd{
  display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;
  padding:10px 14px;background:var(--card-hi);border-bottom:1px solid var(--line);
}
.test-subtabs{display:flex;align-items:center;gap:6px}
.test-subtab{
  all:unset;box-sizing:border-box;cursor:pointer;font-size:12.5px;font-weight:600;
  padding:5px 12px;border-radius:var(--r-pill);color:var(--fg-2);
  border:1px solid transparent;transition:all var(--t-fast) var(--ease);
}
.test-subtab:hover{color:var(--fg);background:var(--fill-2)}
.test-subtab.on{background:var(--btn-bg);color:var(--btn-fg)}
.node-tools,.cfg-tools{
  display:flex;align-items:center;gap:8px;flex-wrap:wrap;
  padding:10px 14px;background:var(--card-bg);
}
.node-tools select,.node-tools input{
  width:auto;min-height:34px;padding:5px 10px;font-size:12.5px;border-radius:var(--r-2);
  border:1px solid var(--input-bd);background:var(--input-bg);color:var(--fg);
}
.node-tools select{min-width:128px}
.node-tools input[type="search"]{flex:1;min-width:180px}
.node-cnt{margin-left:auto;font-size:12px;color:var(--fg-3);white-space:nowrap;font-variant-numeric:tabular-nums}
.node-list{max-height:340px;overflow-y:auto;border-top:1px solid var(--line)}
.node-row{
  display:flex;align-items:center;gap:10px;padding:10px 14px;font-size:12.5px;
  border-bottom:1px solid var(--line);transition:background var(--t-fast);
}
.node-row:last-child{border-bottom:0}
.node-row:hover{background:var(--fill)}
.node-proto{
  flex:none;font-family:var(--font-mono);font-size:10.5px;font-weight:700;
  text-transform:uppercase;letter-spacing:.03em;padding:2px 7px;border-radius:var(--r-1);
  background:var(--fill-2);color:var(--fg-2);border:1px solid var(--line);min-width:56px;text-align:center;
}
.node-main{flex:1;min-width:0}
.node-main b{display:block;font-weight:600;color:var(--fg);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.node-main span{display:block;font-size:11.5px;color:var(--fg-3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.node-meta{display:flex;align-items:center;gap:8px;flex:none;min-width:0}
.node-grp{
  font-size:11.5px;padding:2px 8px;border-radius:var(--r-pill);
  background:var(--fill-2);color:var(--fg-2);white-space:nowrap;
}
.node-ep{
  font-family:var(--font-mono);font-size:11.5px;color:var(--fg-3);
  max-width:190px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
}
.node-empty{padding:26px 16px;text-align:center;font-size:12.5px;color:var(--fg-3)}
.cfg-tools-acts{margin-left:auto;display:flex;align-items:center;gap:6px}
.cfg-trunc{
  padding:7px 14px;font-size:11.5px;color:var(--warn);border-top:1px solid var(--line);
  background:color-mix(in srgb,var(--warn) 8%,transparent);
}
.cfg-pre{
  margin:0;padding:14px 16px;max-height:360px;overflow:auto;
  border-top:1px solid var(--line);background:var(--input-bg);color:var(--fg);
  font-family:var(--font-mono);font-size:12px;line-height:1.55;white-space:pre;
  scrollbar-width:thin;scrollbar-color:var(--line-2) transparent;
}
@media (max-width:640px){
  .node-tools select,.node-tools input[type="search"]{flex:1 1 100%;width:100%}
  .node-cnt,.cfg-tools-acts{margin-left:0;width:100%;justify-content:flex-end}
  .node-row{flex-wrap:wrap;gap:6px 8px}
  .node-meta{width:100%;justify-content:space-between}
}
.empty,.loading{color:var(--fg-2);font-size:13.5px;padding:18px 0;line-height:1.6}

/* Share token list and cards */
.srow{padding:18px 22px;position:relative}
.srow:not(:first-child)::before{content:"";position:absolute;top:0;left:22px;right:22px;height:1px;background:var(--line)}
.srow-hd{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:8px;min-width:0}
.srow-hd b{font-size:15.5px;font-weight:650;overflow-wrap:anywhere}
.srow-meta{font-size:13px;color:var(--fg-2);line-height:1.8}
.srow-meta b{color:var(--fg);font-weight:600}
.srow-acts{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px}
.share-ed-t{display:flex;align-items:center;gap:8px;font-size:16px;font-weight:650;margin-bottom:14px}
.share-ed-t svg{width:18px;height:18px;color:var(--accent-tx)}
.share-ed-acts{display:flex;justify-content:flex-end;gap:10px;margin-top:18px}
@media (max-width:640px){
  .presets-bar{flex-wrap:wrap;row-gap:6px}
  .share-ed-acts .btn{flex:1}
}

/* Config import modal */
.modal{
  position:fixed;inset:0;z-index:120;display:grid;place-items:center;padding:20px;
  background:rgba(9,13,22,.48);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);
}
.modal-card{
  width:100%;max-width:520px;background:var(--solid);border:1px solid var(--card-bd);
  border-radius:var(--r-4);padding:22px 24px;box-shadow:var(--sh-3);
  display:flex;flex-direction:column;gap:14px;
}
.modal-card h3{font-size:17px;font-weight:700;color:var(--fg)}
.modal-card textarea{min-height:180px}
.modal-acts{display:flex;justify-content:flex-end;gap:10px}

#btnTest.btn-disabled{opacity:0.62;cursor:not-allowed}

/* Admin password change card */
.pw-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}
.pw-wrap{position:relative;display:flex;align-items:center}
.pw-wrap input{padding-right:42px}
.pw-wrap .peek{
  position:absolute;right:5px;width:32px;height:32px;display:grid;place-items:center;
  border:0;background:transparent;color:var(--fg-3);cursor:pointer;border-radius:var(--r-1);
  transition:color var(--t-fast),background var(--t-fast);
}
.pw-wrap .peek:hover{color:var(--fg-2);background:var(--fill-2)}
.pw-wrap .peek svg{width:18px;height:18px}
.pw-acts{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-top:14px;padding-top:12px;border-top:1px dashed var(--line)}
@media (max-width:860px){.pw-grid{grid-template-columns:1fr}}

/* Responsive adjustments */
@media (max-width:860px){
  .top-in{height:50px;padding:0 16px;gap:10px}
  .brand-tx span{display:none}
  .top-act{gap:6px}
  .side{top:50px;padding:0 12px;gap:2px}
  .content{padding:20px 16px 96px}
  .tab{padding:11px 9px;font-size:13px}
  .kpis{grid-template-columns:repeat(2,minmax(0,1fr))}
  .cols{grid-template-columns:1fr;gap:14px}
  .card.pad{padding:16px}
  .summary{margin:4px -16px -16px !important}
  .field{padding:12px 16px}
  .panel-hd{flex-wrap:wrap;align-items:flex-start;row-gap:12px}
  .panel-tx{flex:1 1 200px}
  .panel-hd-act{flex:1 1 100%;width:100%;justify-content:center}
  .fold>summary .fold-note{display:none}
}

@media (max-width:480px){
  .top-in{padding:0 12px;gap:6px}
  .brand-logo{width:28px;height:28px}
  .brand-tx h1{font-size:15px}
  .top-act .icon-btn,.top-act .langpick-btn,.top-act .themepick-btn{width:32px;height:32px;min-height:32px}
  .side{padding:0 8px}
  .tab{padding:11px 8px;font-size:13px}
  .chip{padding:8px 10px;font-size:12.5px}
  .card-t{flex-wrap:wrap;row-gap:8px}
  .card-t-acts{width:100%;margin-left:0}
  .brand-pop{width:calc(100vw - 40px);left:0}
  .save-dock{padding:7px 8px 7px 14px;gap:10px}
}
@media (max-width:340px){
  .brand-tx{display:none}
}

/* Weak-token warning bar. */
.sec-alert{
  display:flex;align-items:center;gap:12px;
  width:100%;margin:0 0 18px;box-sizing:border-box;
  padding:12px 16px;border-radius:var(--r-3);
  background:color-mix(in srgb,var(--err) 10%,transparent);
  box-shadow:0 0 0 1px color-mix(in srgb,var(--err) 30%,transparent) inset;
}
.sa-ic{width:19px;height:19px;flex:none;color:var(--err)}
.sa-tx{flex:1;min-width:0}
.sa-tx b{display:block;font-size:13px;font-weight:600;color:var(--fg)}
.sa-tx span{display:block;font-size:12px;color:var(--fg-2);margin-top:2px;line-height:1.5}
@media (max-width:640px){
  .sec-alert{flex-wrap:wrap}
  .sec-alert .btn{width:100%}
}

/* Token strength hint — an input aid, not a warning. Sits beside the input, not on top. */
.tok-hint{
  display:flex;align-items:center;gap:8px;flex-wrap:wrap;
  margin-top:9px;font-size:12px;line-height:1.5;color:var(--fg-3);
}
.tok-hint-dot{width:7px;height:7px;border-radius:50%;flex:none;background:var(--fg-3)}
.tok-hint.ok .tok-hint-dot{background:var(--ok);box-shadow:0 0 7px color-mix(in srgb,var(--ok) 60%,transparent)}
.tok-hint.weak .tok-hint-dot{background:var(--warn)}
.tok-hint.bad .tok-hint-dot{background:var(--err)}
.tok-hint-tx{flex:1;min-width:0}
.tok-hint .btn{margin-left:auto;flex:none}
@media (max-width:640px){
  .tok-hint .btn{margin-left:0;width:100%}
}
</style>
</head>
<body>

<header class="top">
  <div class="top-in">
  <div class="brand-wrap">
    <a class="brand" href="/" target="_blank" data-i18n-title="top.brandTitle" title="在新标签打开主页">
      <span class="brand-logo">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/></svg>
      </span>
      <div class="brand-tx">
        <h1 data-i18n="top.title">SubGroup</h1>
        <span data-i18n="top.desc">订阅管理控制台</span>
      </div>
    </a>
    <div class="brand-pop" role="tooltip">
      <div class="brand-pop-title" data-i18n="brand.popTitle">SubGroup 云原生订阅分组中心</div>
      <ul class="brand-pop-features">
        <li><span class="bp-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 3 7.5l9 4.5 9-4.5z"/><path d="M3 12l9 4.5 9-4.5"/><path d="M3 16.5 12 21l9-4.5"/></svg></span><span><b data-i18n="brand.featMerge">多源聚合：</b><span data-i18n="brand.featMergeDesc">汇聚多条上游订阅与手动节点池，自动去重与健康重排</span></span></li>
        <li><span class="bp-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 3h5v5"/><path d="M4 20 21 3"/><path d="M21 16v5h-5"/><path d="M15 15l6 6"/><path d="M4 4l5 5"/></svg></span><span><b data-i18n="brand.featGroup">智能分流：</b><span data-i18n="brand.featGroupDesc">按国家地区、倍率自动提取并生成专属分流节点组</span></span></li>
        <li><span class="bp-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21.5s7.5-3.8 7.5-9.5V5.2L12 2.5 4.5 5.2v6.8c0 5.7 7.5 9.5 7.5 9.5z"/><path d="M9 12l2.2 2.2L15.5 10"/></svg></span><span><b data-i18n="brand.featSec">安全沙箱：</b><span data-i18n="brand.featSecDesc">全方位 SSRF 防护、分享令牌权限隔离与防爆破速率限制</span></span></li>
      </ul>
      <div class="brand-pop-ft">
        <span data-i18n="brand.popFoot">Cloudflare Workers 边缘计算</span>
        <span>v__VERSION__</span>
      </div>
    </div>
  </div>

  <div class="top-act">
    ${themePicker('zh')}
    ${langPicker('zh')}
    <button type="button" class="icon-btn danger" id="btnLogout" data-i18n-title="top.logout" data-i18n-al="top.logout" title="退出登录" aria-label="退出登录">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 17l5-5-5-5"/><path d="M20 12H9"/><path d="M12 3.5H6.5A2.5 2.5 0 0 0 4 6v12a2.5 2.5 0 0 0 2.5 2.5H12"/></svg>
    </button>
  </div>
  </div>
</header>

<div class="shell">

<nav class="side" id="side" role="tablist" data-i18n-al="nav.sideAria" aria-label="配置分类">
  <div class="side-hd" data-i18n="nav.summary">总览</div>
  <button type="button" class="tab on" data-tab="overview" id="tab-overview" role="tab">
    <span class="tab-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="3.5" width="7.5" height="9" rx="2"/><rect x="13.5" y="3.5" width="7" height="5.5" rx="2"/><rect x="3.5" y="15.5" width="7.5" height="5" rx="2"/><rect x="13.5" y="12" width="7" height="8.5" rx="2"/></svg></span>
    <span class="tab-tx" data-i18n="nav.overview">概览</span>
  </button>
  <div class="side-hd" data-i18n="nav.config">配置</div>
  <button type="button" class="tab" data-tab="sources" id="tab-sources" role="tab">
    <span class="tab-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.5 13.5a4.5 4.5 0 0 0 6.4 0l2.6-2.6a4.5 4.5 0 0 0-6.4-6.4l-1.5 1.5"/><path d="M13.5 10.5a4.5 4.5 0 0 0-6.4 0l-2.6 2.6a4.5 4.5 0 0 0 6.4 6.4l1.5-1.5"/></svg></span>
    <span class="tab-tx" data-i18n="nav.sources">来源与筛选</span><span class="tab-n" id="nSources">0</span>
  </button>
  <button type="button" class="tab" data-tab="group" id="tab-group" role="tab">
    <span class="tab-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/></svg></span>
    <span class="tab-tx" data-i18n="nav.group">分组与输出</span>
  </button>
  <button type="button" class="tab" data-tab="share" id="tab-share" role="tab">
    <span class="tab-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="17.5" cy="6" r="2.8"/><circle cx="6.5" cy="12" r="2.8"/><circle cx="17.5" cy="18" r="2.8"/><path d="M15 7.4l-6 3.2M9 13.4l6 3.2"/></svg></span>
    <span class="tab-tx" data-i18n="nav.share">分享与展示</span><span class="tab-n" id="nShares">0</span>
  </button>
  <button type="button" class="tab" data-tab="advanced" id="tab-advanced" role="tab">
    <span class="tab-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2.2"/><circle cx="8" cy="17" r="2.2"/></svg></span>
    <span class="tab-tx" data-i18n="nav.advanced">高级选项</span>
  </button>
  <button type="button" class="tab" data-tab="backup" id="tab-backup" role="tab">
    <span class="tab-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7.5c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3z"/><path d="M4 7.5v9c0 1.7 3.6 3 8 3s8-1.3 8-3v-9"/><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/></svg></span>
    <span class="tab-tx" data-i18n="nav.backup">规则与备份</span>
  </button>
  <div class="side-hd" id="sideHdAff" data-i18n="nav.recommend">推荐</div>
  <button type="button" class="tab" data-tab="aff" id="tab-aff" role="tab">
    <span class="tab-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg></span>
    <span class="tab-tx" data-i18n="nav.aff">推荐机场</span>
  </button>
  <div class="side-hd" data-i18n="nav.tools">工具</div>
  <button type="button" class="tab" data-tab="test" id="tab-test" role="tab">
    <span class="tab-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3.5h6"/><path d="M10 3.5v6.2L5.6 17a2.4 2.4 0 0 0 2 3.5h8.8a2.4 2.4 0 0 0 2-3.5L14 9.7V3.5"/><path d="M7.5 14.5h9"/></svg></span>
    <span class="tab-tx" data-i18n="nav.test">抓取测试</span>
  </button>
</nav>

<main class="content" id="content">

<div class="sec-alert" id="tokenWarn" role="alert" style="display:none">
  <svg class="sa-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.3 3.9L1.9 18a2 2 0 0 0 1.7 3h16.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/></svg>
  <div class="sa-tx">
    <b id="tokenWarnTitle"></b>
    <span id="tokenWarnDesc"></span>
  </div>
  <button type="button" class="btn soft sm" onclick="gotoTokenFix()" data-i18n="sec.fixNow">去修改</button>
</div>

<section class="panel on" id="panel-overview" data-panel="overview" style="display:flex" role="tabpanel">
  <div class="panel-hd">
    <span class="panel-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="3.5" width="7.5" height="9" rx="2"/><rect x="13.5" y="3.5" width="7" height="5.5" rx="2"/><rect x="3.5" y="15.5" width="7.5" height="5" rx="2"/><rect x="13.5" y="12" width="7" height="8.5" rx="2"/></svg></span>
    <div class="panel-tx"><h2 data-i18n="ov.title">概览</h2><p data-i18n="ov.desc">当前配置运行状态与多端订阅链接</p></div>
  </div>

  <div class="kpis">
    <button type="button" class="kpi" onclick="gotoKpi('sources','sources')" data-i18n-title="kpi.goSources" title="前往上游订阅设置">
      <span class="kpi-go" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg></span>
      <div class="kpi-hd">
        <span class="kpi-ic blue"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.5 13.5a4.5 4.5 0 0 0 6.4 0l2.6-2.6a4.5 4.5 0 0 0-6.4-6.4l-1.5 1.5"/><path d="M13.5 10.5a4.5 4.5 0 0 0-6.4 0l-2.6 2.6a4.5 4.5 0 0 0 6.4 6.4l1.5-1.5"/></svg></span>
        <span class="kpi-lb" data-i18n="kpi.sources">上游订阅</span>
      </div>
      <div class="kpi-val"><b id="kpiSources">0</b><span class="kpi-unit" data-i18n="kpi.unitSub">条</span></div>
    </button>
    <button type="button" class="kpi" onclick="gotoKpi('sources','manualNodes')" data-i18n-title="kpi.goSources" title="前往上游订阅设置">
      <span class="kpi-go" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg></span>
      <div class="kpi-hd">
        <span class="kpi-ic violet"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.5l8 4.3v8.4l-8 4.3-8-4.3V7.8z"/><path d="M4 7.8l8 4.3 8-4.3M12 12.1v8.4"/></svg></span>
        <span class="kpi-lb" data-i18n="kpi.manual">手动节点</span>
      </div>
      <div class="kpi-val"><b id="kpiManual">0</b><span class="kpi-unit" data-i18n="kpi.unitNode">个</span></div>
    </button>
    <button type="button" class="kpi" onclick="gotoKpi('share','shareList')" data-i18n-title="kpi.goShares" title="前往分享与展示">
      <span class="kpi-go" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg></span>
      <div class="kpi-hd">
        <span class="kpi-ic green"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="17.5" cy="6" r="2.8"/><circle cx="6.5" cy="12" r="2.8"/><circle cx="17.5" cy="18" r="2.8"/><path d="M15 7.4l-6 3.2M9 13.4l6 3.2"/></svg></span>
        <span class="kpi-lb" data-i18n="kpi.shares">分享令牌</span>
      </div>
      <div class="kpi-val"><b id="kpiShares">0</b><span class="kpi-unit" data-i18n="kpi.unitShare">个</span></div>
    </button>
    <button type="button" class="kpi" onclick="gotoKpi('group','cacheTtl')" data-i18n-title="kpi.goCache" title="前往分组与输出">
      <span class="kpi-go" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg></span>
      <div class="kpi-hd">
        <span class="kpi-ic amber"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg></span>
        <span class="kpi-lb" data-i18n="kpi.cache">缓存时间</span>
      </div>
      <div class="kpi-val"><b id="kpiCache">0</b><span class="kpi-unit" data-i18n="kpi.sec">秒</span></div>
    </button>
  </div>

  <div class="cols">
    <div class="card pad">
      <div class="card-t">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="8.5" y="8.5" width="12" height="12" rx="2.5"/><path d="M15.5 8.5v-2a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2"/></svg>
        <span data-i18n="ov.linksTitle">我的主订阅链接</span>
        <span class="card-t-acts">
          <button type="button" class="btn soft sm" id="btnOvQr" data-i18n-title="ov.qrTitle" title="显示二维码">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 14v3M14 20h6M20 20v.01"/></svg>
            <span data-i18n="ov.btnQr">二维码</span>
          </button>
          <button type="button" class="btn soft sm" id="btnOpenPortal" data-i18n-title="ov.portalTitle" title="在新标签打开订阅者门户">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6M10 14L20 4"/><path d="M18 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h5"/></svg>
            <span data-i18n="ov.btnPortal">门户</span>
          </button>
        </span>
      </div>
      <div class="chips" id="chips">
        <button type="button" class="chip"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="8.5" y="8.5" width="12" height="12" rx="2.5"/><path d="M15.5 8.5v-2a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2"/></svg><span>通用自适应</span></button>
        <button type="button" class="chip"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="8.5" y="8.5" width="12" height="12" rx="2.5"/><path d="M15.5 8.5v-2a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2"/></svg><span>Clash YAML</span></button>
        <button type="button" class="chip"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="8.5" y="8.5" width="12" height="12" rx="2.5"/><path d="M15.5 8.5v-2a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2"/></svg><span>Sing-box JSON</span></button>
        <button type="button" class="chip"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="8.5" y="8.5" width="12" height="12" rx="2.5"/><path d="M15.5 8.5v-2a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2"/></svg><span>Base64</span></button>
        <button type="button" class="chip"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="8.5" y="8.5" width="12" height="12" rx="2.5"/><path d="M15.5 8.5v-2a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2"/></svg><span>Raw 明文</span></button>
      </div>
      <div class="hint-tx" id="chipsHint"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg><span id="chipsHintTx" data-i18n="ov.formatsNote">支持 Clash、Sing-box、Base64 与 Raw 格式。</span></div>
    </div>
    <div class="card pad">
      <div class="card-t">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21.5s7.5-3.8 7.5-9.5V5.2L12 2.5 4.5 5.2v6.8c0 5.7 7.5 9.5 7.5 9.5z"/><path d="M9 12l2.2 2.2L15.5 10"/></svg>
        <span data-i18n="ov.statusTitle">安全与运行状态</span>
      </div>
      <div class="stat-list" id="statusList">
        <div class="stat-row"><span class="stat-dot ok"></span><span class="stat-tx">主订阅令牌</span><span class="stat-v">已就绪</span></div>
        <div class="stat-row"><span class="stat-dot ok"></span><span class="stat-tx">订阅来源</span><span class="stat-v">实时检测</span></div>
        <div class="stat-row"><span class="stat-dot ok"></span><span class="stat-tx">边缘缓存 TTL</span><span class="stat-v">600s</span></div>
        <div class="stat-row"><span class="stat-dot ok"></span><span class="stat-tx">Clash 混合端口</span><span class="stat-v">7890</span></div>
      </div>
      <div class="hint-tx"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg><span data-i18n="ov.statusHint">实时检测 Workers 边缘运行状态与安全策略。</span></div>
    </div>
  </div>

  <div class="card pad">
    <div class="card-t">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6.5h16M4 12h10M4 17.5h13"/></svg>
      <span data-i18n="ov.summaryCard">当前生效的配置摘要</span>
    </div>
    <div class="summary" id="summary">
      <div class="sm-item"><span>订阅名称</span><b>SubGroup</b></div>
      <div class="sm-item"><span>缓存时间</span><b>600秒</b></div>
      <div class="sm-item"><span>地区成组阈值</span><b>3</b></div>
      <div class="sm-item"><span>倍率子组阈值</span><b>2</b></div>
      <div class="sm-item"><span>自动重命名</span><b>开启</b></div>
      <div class="sm-item"><span>地区国旗 Emoji</span><b>开启</b></div>
      <div class="sm-item"><span>保留原节点名</span><b>关闭</b></div>
      <div class="sm-item"><span>混合端口</span><b>7890</b></div>
      <div class="sm-item"><span>运行模式</span><b>rule</b></div>
      <div class="sm-item"><span>允许局域网连接</span><b>关闭</b></div>
    </div>
  </div>
</section>

<section class="panel" id="panel-sources" data-panel="sources" style="display:none" role="tabpanel">
  <div class="panel-hd">
    <span class="panel-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.5 13.5a4.5 4.5 0 0 0 6.4 0l2.6-2.6a4.5 4.5 0 0 0-6.4-6.4l-1.5 1.5"/><path d="M13.5 10.5a4.5 4.5 0 0 0-6.4 0l-2.6 2.6a4.5 4.5 0 0 0 6.4 6.4l1.5-1.5"/></svg></span>
    <div class="panel-tx"><h2 data-i18n="src.title">来源与筛选</h2><p data-i18n="src.desc">配置上游订阅 URL、手动节点，以及包含 / 排除正则规则</p></div>
  </div>
  <div class="cols flex-fill">
    <div class="card pad">
      <div class="card-t">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
        <span id="lbl-sources" data-i18n="src.upstreamTitle">订阅地址</span>
        <span class="cnt-pill" id="cntSources">0</span>
      </div>
      <textarea id="sources" data-i18n-ph="src.upstreamPh" placeholder="https://example.com/sub1&#10;https://example.com/sub2" aria-labelledby="lbl-sources"></textarea>
      <div class="hint-tx"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg><span data-i18n="src.upstreamHint">每行一个订阅链接，也支持逗号分隔。仅允许公网 http / https 地址。</span></div>
    </div>
    <div class="card pad">
      <div class="card-t">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg>
        <span id="lbl-manualNodes" data-i18n="src.manualTitle">手动节点（可选）</span>
        <span class="cnt-pill" id="cntManual">0</span>
      </div>
      <textarea id="manualNodes" data-i18n-ph="src.manualPh" placeholder="vless://...&#10;vmess://...&#10;trojan://..." aria-labelledby="lbl-manualNodes"></textarea>
      <div class="hint-tx"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg><span data-i18n="src.manualHint">每行一个节点链接，支持 vless:// vmess:// trojan:// ss:// hysteria2:// 等。</span></div>
    </div>
  </div>
  <div class="cols flex-fill">
    <div class="card pad">
      <div class="card-t">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="M16.2 16.2L21 21"/></svg>
        <span id="lbl-include" data-i18n="src.includeTitle">仅保留节点（包含规则）</span>
      </div>
      <div class="presets-bar" data-for="include">
        <span class="presets-t" data-i18n="src.presets">快捷预设:</span>
        <button type="button" class="pbtn" data-preset-val="香港|日本|美国|新加坡|台湾|韩国" onclick="window._setInc(this,'香港|日本|美国|新加坡|台湾|韩国')" data-i18n="src.presetCommon">主流常用地区</button>
        <button type="button" class="pbtn" data-preset-val="0\\.[1-9]|1倍|直连" onclick="window._setInc(this,this.getAttribute('data-preset-val'))" data-i18n="src.presetLowMult">低倍率节点</button>
        <button type="button" class="pbtn clear-btn" data-preset-val="" onclick="window._setInc(this,'')" data-i18n="src.presetClear">清空</button>
      </div>
      <textarea id="include" data-i18n-ph="src.includePh" placeholder="东京|日本|US|HK" aria-labelledby="lbl-include"></textarea>
      <div class="live-status" id="incStatus" role="status" aria-live="polite"></div>
      <div class="hint-tx"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg><span data-i18n="src.includeHint">留空不过滤。每行一条正则，命中任意一条即保留。</span></div>
    </div>
    <div class="card pad">
      <div class="card-t">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.5"/><path d="M6.5 6.5l11 11"/></svg>
        <span id="lbl-exclude" data-i18n="src.excludeTitle">排除节点（过滤规则）</span>
      </div>
      <div class="presets-bar" data-for="exclude">
        <span class="presets-t" data-i18n="src.presets">快捷预设:</span>
        <button type="button" class="pbtn" data-preset-val="官网|测试|过期|重置|剩余|群|返利|通知|公告|traffic" onclick="window._setExc(this,'官网|测试|过期|重置|剩余|群|返利|通知|公告|traffic')" data-i18n="src.presetJunk">常见垃圾杂质</button>
        <button type="button" class="pbtn" data-preset-val="[2-9]倍|[1-9][0-9]倍" onclick="window._setExc(this,'[2-9]倍|[1-9][0-9]倍')" data-i18n="src.presetHighMult">排除高倍率</button>
        <button type="button" class="pbtn clear-btn" data-preset-val="" onclick="window._setExc(this,'')" data-i18n="src.presetClear">清空</button>
      </div>
      <textarea id="exclude" data-i18n-ph="src.excludePh" placeholder="测试|过期|官网|重置" aria-labelledby="lbl-exclude"></textarea>
      <div class="live-status" id="excStatus" role="status" aria-live="polite"></div>
      <div class="hint-tx"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg><span data-i18n="src.excludeHint">每行一条正则，命中任意一条即剔除。排除优先级高于保留。</span></div>
    </div>
  </div>
</section>

<section class="panel" id="panel-group" data-panel="group" style="display:none" role="tabpanel">
  <div class="panel-hd">
    <span class="panel-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/></svg></span>
    <div class="panel-tx"><h2 data-i18n="grp.title">分组与输出</h2><p data-i18n="grp.desc">地区分组阈值、节点命名风格，以及基本订阅参数</p></div>
  </div>
  <div class="cols">
    <div class="card pad">
      <div class="card-t">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6.5h16M4 12h16M4 17.5h11"/></svg>
        <span data-i18n="grp.basicTitle">基本参数</span>
      </div>
      <label for="name" data-i18n="grp.nameLabel">订阅名称</label>
      <input type="text" id="name" placeholder="SubGroup">
      <div class="hint-tx"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg><span data-i18n="grp.nameHint">显示在客户端配置里的名称</span></div>
      <label for="cacheTtl" data-i18n="grp.cacheLabel">缓存时间（秒）</label>
      <input type="number" id="cacheTtl" min="0" value="600">
      <div class="hint-tx"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg><span data-i18n="grp.cacheHint">0 表示每次都回源抓取，推荐 600 秒（10分钟）</span></div>
    </div>
    <div class="card pad">
      <div class="card-t">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/><path d="M10.5 7h6.5v6.5"/></svg>
        <span data-i18n="grp.threshTitle">分组阈值</span>
      </div>
      <label for="groupMin" data-i18n="grp.groupMinLabel">地区最少节点数</label>
      <input type="number" id="groupMin" min="1" value="3">
      <div class="hint-tx"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg><span data-i18n="grp.groupMinHint">不足此数的地区节点合并归入「其他」组</span></div>
      <label for="groupSubMin" data-i18n="grp.groupSubMinLabel">倍率子组最少节点数</label>
      <input type="number" id="groupSubMin" min="1" value="2">
      <div class="hint-tx"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg><span data-i18n="grp.groupSubMinHint">不足此数则不按倍率细分子组</span></div>
    </div>
  </div>
  <div class="card">
    <div class="card-t pad-t">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 7h9M4.5 12h15M4.5 17h11"/></svg>
      <span data-i18n="grp.namingTitle">节点命名规则</span>
    </div>
    <div class="field">
      <div class="field-main">
        <div class="f-title" data-i18n="grp.renameTitle">自动重命名</div>
        <div class="f-desc" data-i18n="grp.renameDesc">输出节点统一命名为「组名-序号」（如「香港01」）</div>
      </div>
      <div class="field-act">
        <label class="switch"><input type="checkbox" id="rename" checked><span class="slider"></span></label>
      </div>
    </div>
    <div class="field">
      <div class="field-main">
        <div class="f-title" data-i18n="grp.emojiTitle">地区国旗 Emoji</div>
        <div class="f-desc" data-i18n="grp.emojiDesc">在节点名前添加地区国旗 Emoji（如 🇭🇰 🇯🇵 🇺🇸）</div>
      </div>
      <div class="field-act">
        <label class="switch"><input type="checkbox" id="emoji" checked><span class="slider"></span></label>
      </div>
    </div>
    <div class="field">
      <div class="field-main">
        <div class="f-title" data-i18n="grp.keepNameTitle">保留原节点名</div>
        <div class="f-desc" data-i18n="grp.keepNameDesc">重命名时在序号后追加原节点名称（形如「日本01 · 原机场名」）</div>
      </div>
      <div class="field-act">
        <label class="switch"><input type="checkbox" id="keepName"><span class="slider"></span></label>
      </div>
    </div>
  </div>
</section>

<section class="panel" id="panel-share" data-panel="share" style="display:none" role="tabpanel">
  <div class="panel-hd">
    <span class="panel-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="17.5" cy="6" r="2.8"/><circle cx="6.5" cy="12" r="2.8"/><circle cx="17.5" cy="18" r="2.8"/><path d="M15 7.4l-6 3.2M9 13.4l6 3.2"/></svg></span>
    <div class="panel-tx"><h2 data-i18n="share.title">分享与展示</h2><p data-i18n="share.desc">签发受限订阅链接，并配置对外展示入口</p></div>
    <button type="button" class="btn fill sm panel-hd-act" id="btnShareNew">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"/></svg>
      <span data-i18n="share.btnNew">新建令牌</span>
    </button>
  </div>

  <div id="shareEditor" class="card pad" style="display:none;margin-bottom:14px"></div>
  <div class="card">
    <div class="card-t pad-t">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 2l-2 2m-7.6 7.6a5.5 5.5 0 1 1-7.8 7.8 5.5 5.5 0 0 1 7.8-7.8zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3"/></svg>
      <span data-i18n="share.listTitle">分享令牌</span>
      <span class="card-t-note" data-i18n="share.listNote">每条令牌可单独限定分组、格式、有效期与使用次数</span>
    </div>
    <div id="shareList" class="share-list">
      <div class="empty-state">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="17.5" cy="6" r="2.8"/><circle cx="6.5" cy="12" r="2.8"/><circle cx="17.5" cy="18" r="2.8"/><path d="M15 7.4l-6 3.2M9 13.4l6 3.2"/></svg>
        <b data-i18n="share.emptyTitle">还没有分享令牌</b>
        <p data-i18n="share.emptyDesc">点击右上角「新建令牌」，为他人签发一条受限订阅链接。可限定分组、格式、有效期与使用次数，且无法访问管理后台。</p>
      </div>
    </div>
  </div>

  <details class="fold" id="socialFold">
    <summary>
      <span class="fold-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg></span>
      <span data-i18n="social.linksTitle">对外链接（GitHub · Telegram）</span>
      <span class="fold-note" data-i18n="social.foldNote">登录页 · 订阅者门户 · 订阅提示页</span>
    </summary>
    <div class="fold-body">
    <div class="cols">
      <div>
        <label for="socialGithub" data-i18n="social.ghLabel">GitHub 用户名或仓库地址</label>
        <input type="text" id="socialGithub" data-i18n-ph="social.ghPh" placeholder="${GITHUB_PROFILE} 或用户名">
        <div class="hint-tx"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg><span data-i18n="social.ghHint">可填写用户名（如 ${AUTHOR_NAME}，系统自动补全主页）或完整 URL</span></div>
        <div class="social-preview-row">
          <span class="preview-lb" data-i18n="social.resolved">解析链接:</span>
          <a class="preview-url" id="socialGhResolved" href="${GITHUB_PROFILE}" target="_blank" rel="noopener noreferrer">${GITHUB_PROFILE}</a>
        </div>
      </div>
      <div>
        <label for="socialTelegram" data-i18n="social.tgLabel">Telegram 用户名或群组链接</label>
        <input type="text" id="socialTelegram" data-i18n-ph="social.tgPh" placeholder="${TELEGRAM_URL} 或用户名">
        <div class="hint-tx"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg><span data-i18n="social.tgHint">可填写用户名（如 ${AUTHOR_NAME}，系统自动补全）或完整频道群组链接</span></div>
        <div class="social-preview-row" id="socialTgRow" style="display:none">
          <span class="preview-lb" data-i18n="social.resolved">解析链接:</span>
          <a class="preview-url" id="socialTgResolved" href="${TELEGRAM_URL}" style="display:none" target="_blank" rel="noopener noreferrer">${TELEGRAM_URL}</a>
        </div>
      </div>
    </div>
    <div class="cl-box">
      <div class="cl-hd">
        <span data-i18n="social.linksSub">其他链接</span>
        <span class="cl-cap" data-i18n="social.linksCap">最多 6 条</span>
      </div>
      <div class="cl-list" id="customLinks"></div>
      <button type="button" class="btn soft sm" id="btnAddLink">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"/></svg>
        <span data-i18n="social.addLink">添加一条</span>
      </button>
    </div>
    <p class="card-note" style="margin-top:14px" data-i18n="social.previewDesc">以上链接只出现在访客能看到的三个地方 —— 管理台不显示它们：</p>
    <div class="social-live-preview-box">
      <div class="live-preview-item">
        <span class="live-preview-label" data-i18n="social.previewLogin">登录页页脚</span>
        <div class="live-preview-render">
          <span class="social-links">
            <a class="social-link" id="previewLoginGh" href="#" target="_blank" rel="noopener noreferrer" title="GitHub"><svg viewBox="0 0 24 24"><path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"/></svg></a>
            <a class="social-link" id="previewLoginTg" href="#" style="display:none" target="_blank" rel="noopener noreferrer" title="Telegram"><svg viewBox="0 0 24 24"><path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z"/></svg></a>
            <span class="pv-links" id="previewLoginLinks"></span>
          </span>
        </div>
      </div>
      <div class="live-preview-item">
        <span class="live-preview-label" data-i18n="social.previewVisitor">订阅者门户 / 提示页</span>
        <div class="live-preview-render">
          <div class="social-row" style="margin:0">
            <a class="social-pill" id="previewPillGh" href="#" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24"><path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"/></svg><span>GitHub</span></a>
            <a class="social-pill" id="previewPillTg" href="#" style="display:none" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24"><path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z"/></svg><span>Telegram</span></a>
            <span class="pv-links" id="previewPillLinks"></span>
          </div>
        </div>
      </div>
    </div>
    </div>
  </details>

</section>

<section class="panel" id="panel-advanced" data-panel="advanced" style="display:none" role="tabpanel">
  <div class="panel-hd">
    <span class="panel-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2.2"/><circle cx="8" cy="17" r="2.2"/></svg></span>
    <div class="panel-tx"><h2 data-i18n="adv.title">高级选项</h2><p data-i18n="adv.desc">主订阅令牌、Clash 输出参数、回源请求与局域网设置</p></div>
  </div>
  <div class="card pad">
    <div class="card-t">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
      <span data-i18n="adv.tokenCard">主订阅令牌 (SUB_TOKEN)</span>
    </div>
    <label for="subToken" data-i18n="adv.subTokenLabel">主订阅 Token</label>
    <div class="tok-wrap">
      <input type="text" id="subToken" data-i18n-ph="adv.subTokenPh" placeholder="留空则使用环境变量 SUB_TOKEN">
      <div class="tok-ops">
        <button type="button" class="tok-op" id="btnPeekSubToken" data-i18n-title="adv.tokHide" data-i18n-al="adv.tokHide" title="隐藏令牌" aria-label="隐藏令牌" aria-pressed="true"></button>
        <button type="button" class="tok-op" id="btnCopySubToken" data-i18n-title="adv.tokCopy" data-i18n-al="adv.tokCopy" title="复制令牌" aria-label="复制令牌">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="8.5" y="8.5" width="12" height="12" rx="2.5"/><path d="M15.5 8.5v-2a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2"/></svg>
        </button>
      </div>
    </div>
    <div class="tok-hint" id="tokHint" style="display:none">
      <span class="tok-hint-dot"></span>
      <span class="tok-hint-tx" id="tokHintTx"></span>
      <button type="button" class="btn soft sm" id="tokGenBtn" style="display:none" onclick="genSubToken()" data-i18n="adv.genToken">随机生成</button>
    </div>
    <div class="hint-tx"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg><span data-i18n="adv.subTokenHint">拥有最高拉取权限（全部节点与格式）。设置后拉取主订阅必须附加 ?token=&lt;SUB_TOKEN&gt;。修改后保存即时生效。</span></div>
  </div>
  <div class="cols">
    <div class="card pad">
      <div class="card-t">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6.5h6M4 12h10M4 17.5h7"/><path d="M17 9l3 3-3 3"/></svg>
        <span data-i18n="adv.clashCard">Clash 核心参数</span>
      </div>
      <label for="mixedPort" data-i18n="adv.mixedPort">混合端口</label>
      <input type="number" id="mixedPort" min="1" value="7890">
      <div class="hint-tx"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg><span data-i18n="adv.mixedPortHint">Clash 本地代理混合端口（默认 7890）</span></div>
      <label data-i18n="adv.modeLabel">运行模式</label>
      <div class="seg" id="modeSeg"><button type="button" data-v="rule" class="on" onclick="setMode(this,'rule')">rule</button><button type="button" data-v="global" onclick="setMode(this,'global')">global</button><button type="button" data-v="direct" onclick="setMode(this,'direct')">direct</button></div>
      <div class="hint-tx"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg><span data-i18n="adv.modeHint">rule 走规则分流，global 全局代理，direct 全部直连。</span></div>
    </div>
    <div class="card pad">
      <div class="card-t">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 17.5V13a8 8 0 0 1 16 0v4.5"/><rect x="2.5" y="14.5" width="4" height="6" rx="2"/><rect x="17.5" y="14.5" width="4" height="6" rx="2"/></svg>
        <span data-i18n="adv.netTitle">回源与网络设置</span>
      </div>
      <label for="ua" data-i18n="adv.uaLabel">拉取上游时使用的 UA</label>
      <input type="text" id="ua" placeholder="clash-verge/v1.3.8">
      <div class="hint-tx"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg><span data-i18n="adv.uaHint">部分机场会按 UA 返回不同格式，填客户端 UA 通常更稳。</span></div>
      <div style="margin-top:14px;padding-top:12px;border-top:1px dashed var(--line);display:flex;align-items:center;justify-content:space-between">
        <div>
          <div style="font-size:14px;font-weight:600;color:var(--fg)" data-i18n="adv.allowLanTitle">允许局域网连接</div>
          <div style="font-size:12px;color:var(--fg-2);margin-top:2px" data-i18n="adv.allowLanDesc">在 Clash 配置中输出 allow-lan: true</div>
        </div>
        <label class="switch"><input type="checkbox" id="allowLan"><span class="slider"></span></label>
      </div>
    </div>
  </div>
  <div class="card pad" style="margin-top:14px">
    <div class="card-t">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21.5s7.5-3.8 7.5-9.5V5.2L12 2.5 4.5 5.2v6.8c0 5.7 7.5 9.5 7.5 9.5z"/><path d="M9 12l2 2 4-4"/></svg>
      <span data-i18n="adv.pwCard">修改管理员密码</span>
    </div>
    <div class="pw-grid">
      <div>
        <label for="pwOld" data-i18n="adv.pwOld">当前密码</label>
        <div class="pw-wrap">
          <input type="password" id="pwOld" autocomplete="current-password" data-i18n-ph="adv.pwOldPh" placeholder="输入当前管理员密码">
          <button type="button" class="peek" data-for="pwOld" aria-label="显示密码" aria-pressed="false"></button>
        </div>
      </div>
      <div>
        <label for="pwNew" data-i18n="adv.pwNew">新密码</label>
        <div class="pw-wrap">
          <input type="password" id="pwNew" autocomplete="new-password" data-i18n-ph="adv.pwNewPh" placeholder="至少 8 位，含字母、数字与符号">
          <button type="button" class="peek" data-for="pwNew" aria-label="显示密码" aria-pressed="false"></button>
        </div>
      </div>
      <div>
        <label for="pwConfirm" data-i18n="adv.pwConfirm">确认新密码</label>
        <div class="pw-wrap">
          <input type="password" id="pwConfirm" autocomplete="new-password" data-i18n-ph="adv.pwConfirmPh" placeholder="再次输入新密码">
          <button type="button" class="peek" data-for="pwConfirm" aria-label="显示密码" aria-pressed="false"></button>
        </div>
      </div>
    </div>
    <div class="pw-acts">
      <div class="hint-tx" style="margin-top:0"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg><span data-i18n="adv.pwHint">独立于上方配置保存；修改成功后下次登录生效。</span></div>
      <button type="button" class="btn soft sm" id="btnChangePw" data-i18n="adv.pwBtn">更新密码</button>
    </div>
  </div>
</section>

<section class="panel" id="panel-backup" data-panel="backup" style="display:none" role="tabpanel">
  <div class="panel-hd">
    <span class="panel-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7.5c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3z"/><path d="M4 7.5v9c0 1.7 3.6 3 8 3s8-1.3 8-3v-9"/><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/></svg></span>
    <div class="panel-tx"><h2 data-i18n="bak.title">规则与备份</h2><p data-i18n="bak.desc">自定义 Clash 分流规则预设库、地区识别表与配置导入导出</p></div>
  </div>
  <div class="cols flex-fill">
    <div class="card pad">
      <div class="card-t">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6.5h6M4 12h10M4 17.5h7"/><path d="M17 9l3 3-3 3"/></svg>
        <span id="lbl-rules" data-i18n="bak.clashRulesTitle">自定义 Clash 规则</span>
      </div>
      <div class="presets-bar" data-for="rules">
        <span class="presets-t" data-i18n="bak.presetLabel">分流模版:</span>
        <button type="button" class="pbtn" data-preset-rule="standard" onclick="window._setRule(this,'standard')" data-i18n="bak.ruleStandard">标准分流</button>
        <button type="button" class="pbtn" data-preset-rule="acl4ssr" onclick="window._setRule(this,'acl4ssr')" data-i18n="bak.ruleAcl">ACL4SSR 精简</button>
        <button type="button" class="pbtn" data-preset-rule="global" onclick="window._setRule(this,'global')" data-i18n="bak.ruleGlobal">全局代理</button>
        <button type="button" class="pbtn" data-preset-rule="direct" onclick="window._setRule(this,'direct')" data-i18n="bak.ruleDirect">全部直连</button>
        <button type="button" class="pbtn clear-btn" data-preset-rule="clear" onclick="window._setRule(this,'clear')" data-i18n="bak.ruleClear">清空</button>
      </div>
      <textarea id="rules" data-i18n-ph="bak.clashRulesPh" placeholder="GEOIP,CN,DIRECT&#10;MATCH,🚀 节点选择" aria-labelledby="lbl-rules"></textarea>
      <div class="hint-tx"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg><span data-i18n="bak.clashRulesHint">每行一条，留空则使用默认标准分流规则。</span></div>
    </div>
    <div class="card pad">
      <div class="card-t">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.4 2.4 2.4 14.6 0 17M12 3.5c-2.4 2.4-2.4 14.6 0 17"/></svg>
        <span id="lbl-regionTable" data-i18n="bak.regionTitle">自定义地区表</span>
      </div>
      <div class="presets-bar" data-for="regionTable">
        <span class="presets-t" data-i18n="src.presets">模版示例:</span>
        <button type="button" class="pbtn" data-preset-region="sample" onclick="window._setRegion(this,'sample')" data-i18n="bak.regionSample">填入示例配置</button>
        <button type="button" class="pbtn clear-btn" data-preset-region="clear" onclick="window._setRegion(this,'clear')" data-i18n="bak.regionClear">清空</button>
      </div>
      <textarea id="regionTable" data-i18n-ph="bak.regionPh" placeholder='[{"name":"东京","keys":["tokyo","tky","東"]}]' aria-labelledby="lbl-regionTable"></textarea>
      <div class="live-status" id="regStatus" role="status" aria-live="polite"></div>
      <div class="hint-tx"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg><span data-i18n="bak.regionHint">JSON 数组，用于覆盖默认地区识别。留空使用内置表。</span></div>
    </div>
  </div>
  <div class="card">
    <div class="field">
      <div class="field-main">
        <div class="f-title" data-i18n="bak.migTitle">配置备份与迁移</div>
        <div class="f-desc" data-i18n="bak.migDesc">导出完整配置 JSON 备份留存，或粘贴已有 JSON 整体覆盖恢复当前配置</div>
      </div>
      <div class="field-act">
        <button type="button" class="btn soft sm" id="btnExport">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.5v11"/><path d="M8 10.5l4 4 4-4"/><path d="M4.5 19.5h15"/></svg>
          <span data-i18n="bak.btnExport">导出配置</span>
        </button>
        <button type="button" class="btn soft sm" id="btnImport">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 14.5v-11"/><path d="M8 7.5l4-4 4 4"/><path d="M4.5 19.5h15"/></svg>
          <span data-i18n="bak.btnImport">导入配置</span>
        </button>
      </div>
    </div>
  </div>
</section>


<section class="panel" id="panel-aff" data-panel="aff" style="display:none" role="tabpanel">
  <div class="panel-hd">
    <span class="panel-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg></span>
    <div class="panel-tx"><h2 data-i18n="aff.title">推荐机场</h2><p data-i18n="aff.desc">精选优质高速机场与合作伙伴，专线直连、流媒体全解锁与优质出海服务</p></div>
  </div>

  <div class="aff-subtabs" id="affSubtabs" role="tablist" data-i18n-al="aff.tabsAria" aria-label="推荐机场分页"></div>

  <div class="subpane" id="affPaneSet" data-subpane="set" role="tabpanel">
    <div class="aff-split">
      <div class="aff-cfg">

        <div class="card">
          <div class="field">
            <div class="field-main">
              <div class="f-title" data-i18n="aff.enableTitle">开启推荐展示</div>
              <div class="f-desc" data-i18n="aff.enableDesc">总开关：控制全局是否启用机场推荐展示功能</div>
            </div>
            <div class="field-act">
              <label class="switch"><input type="checkbox" id="affEnabled" checked><span class="slider"></span></label>
            </div>
          </div>
          <div class="field">
            <div class="field-main">
              <div class="f-title" data-i18n="aff.loginShowTitle">在登录页同步显示</div>
              <div class="f-desc" data-i18n="aff.loginShowDesc">访客访问管理登录页时，在表单下方展示精选推荐卡片</div>
            </div>
            <div class="field-act">
              <label class="switch"><input type="checkbox" id="affShowOnLogin" checked><span class="slider"></span></label>
            </div>
          </div>
          <div class="field">
            <div class="field-main">
              <div class="f-title" data-i18n="aff.sideShowTitle">顶部导航栏入口</div>
              <div class="f-desc" data-i18n="aff.sideShowDesc">在管理控制台顶部导航栏保留独立的「推荐机场」选项卡</div>
            </div>
            <div class="field-act">
              <label class="switch"><input type="checkbox" id="affShowOnSidebar" checked><span class="slider"></span></label>
            </div>
          </div>
        </div>

        <div class="card pad" style="margin-top:14px">
          <div class="card-t">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
            <span data-i18n="aff.cfgTitle">板块文案</span>
          </div>
          <label for="affTitle" data-i18n="aff.titleLabel">板块标题</label>
          <input type="text" id="affTitle" data-i18n-ph="aff.titlePh" placeholder="精选网络与优质机场推荐">
          <div class="hint-tx"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg><span data-i18n="aff.titleHint">显示在推荐卡片顶部的标题文字</span></div>

          <label for="affSub" style="margin-top:14px" data-i18n="aff.subLabel">板块副标题</label>
          <input type="text" id="affSub" data-i18n-ph="aff.subPh" placeholder="高速 IEPL / BGP 专线直连，解锁流媒体与 AI 工具">
          <div class="hint-tx"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg><span data-i18n="aff.subHint">标题下方的一行说明文字，留空则使用内置文案</span></div>
        </div>

      </div>
      <div class="aff-pv">
        <div class="aff-pv-hd">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg>
          <span class="aff-pv-t" data-i18n="aff.pvTitle">实时预览</span>
          <span class="aff-pv-note" data-i18n="aff.pvVisitor">访客视角</span>
        </div>
        <div class="aff-pv-box" id="affPvSet"></div>
        <p class="aff-pv-bar" id="affPvSetBar"></p>
      </div>
    </div>
  </div>

  <div id="affItemPanes"></div>

  <div class="subpane" id="affPaneJson" data-subpane="json" style="display:none" role="tabpanel">
    <div class="aff-split">
      <div class="aff-cfg">
        <textarea id="affItemsJson" style="min-height:380px" spellcheck="false" data-i18n-al="aff.jsonLabel"></textarea>
        <div class="hint-tx"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg><span data-i18n="aff.itemsHint">支持自定义 name(名称), desc(说明), url(AFF外链), badge(徽标), tag(标签), price(价格), coupon(优惠券), discount(折扣), features(特性数组)</span></div>
      </div>
      <div class="aff-pv">
        <div class="aff-pv-hd">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg>
          <span class="aff-pv-t" data-i18n="aff.pvTitle">实时预览</span>
          <span class="aff-pv-note" data-i18n="aff.pvVisitor">访客视角</span>
        </div>
        <div class="aff-pv-box" id="affPvJson"></div>
        <p class="aff-pv-bar" id="affPvJsonBar"></p>
      </div>
    </div>
  </div>
</section>

<section class="panel" id="panel-test" data-panel="test" style="display:none" role="tabpanel">
  <div class="panel-hd">
    <span class="panel-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3.5h6"/><path d="M10 3.5v6.2L5.6 17a2.4 2.4 0 0 0 2 3.5h8.8a2.4 2.4 0 0 0 2-3.5L14 9.7V3.5"/><path d="M7.5 14.5h9"/></svg></span>
    <div class="panel-tx"><h2 data-i18n="test.title">抓取测试工作台</h2><p data-i18n="test.desc">按当前表单参数抓取上游并预览分组结果与流量指标，不会写入配置</p></div>
    <button type="button" class="btn fill sm panel-hd-act" id="btnTest" data-i18n-title="test.btnRunTitle" title="按当前配置运行抓取测试">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 4.5l12 7.5-12 7.5z"/></svg>
      <span data-i18n="test.btnRun">运行测试</span>
    </button>
  </div>
  <div class="card pad">
    <p class="card-note" data-i18n="test.note">用于验证订阅地址、筛选正则与分组参数是否符合预期。测试使用页面上未保存的当前值，不会修改任何服务端配置。</p>
    <div id="testResult"><div class="empty-state">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3.5h6"/><path d="M10 3.5v6.2L5.6 17a2.4 2.4 0 0 0 2 3.5h8.8a2.4 2.4 0 0 0 2-3.5L14 9.7V3.5"/><path d="M7.5 14.5h9"/></svg>
      <b data-i18n="test.emptyTitle">还没有测试结果</b>
      <p data-i18n="test.emptyDesc">点击右上角「运行测试」开始抓取并预览分组统计与输出体积</p>
    </div></div>
  </div>
</section>

  <div class="main-ft">
    SubGroup v__VERSION__ · Cloudflare Workers · © <span class="dyn-copy-year">__COPY_YEAR__</span> <a class="author-link" href="${HOMEPAGE_URL}" target="_blank" rel="noopener noreferrer">${AUTHOR_NAME}</a>
    <span class="social-links">
      <a class="social-link" href="${REPO_URL}" target="_blank" rel="noopener noreferrer" title="GitHub"><svg viewBox="0 0 24 24"><path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"/></svg></a>
      <a class="social-link" href="${TELEGRAM_URL}" style="${HAS_TELEGRAM ? '' : 'display:none'}" target="_blank" rel="noopener noreferrer" title="Telegram"><svg viewBox="0 0 24 24"><path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z"/></svg></a>
    </span>
  </div>
</main>
</div>
<div class="save-dock" id="saveDock" role="region" aria-live="polite">
  <span id="dirty" class="dirty" data-i18n="top.dirty">未保存更改</span>
  <div class="save-actions" id="saveActions">
    <button type="button" class="btn soft sm" id="btnReload" data-i18n-title="top.reloadTitle" title="放弃改动并重新加载">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.5 12a8.5 8.5 0 1 1-2.5-6"/><path d="M20.5 4.5V10H15"/></svg>
      <span class="btn-tx" data-i18n="top.btnReload">放弃</span>
    </button>
    <button type="button" class="btn fill sm" id="btnSave" data-i18n-title="top.saveTitle" title="保存配置 (Ctrl/Cmd + S)">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6.5L9.5 17 4 11.5"/></svg>
      <span class="btn-tx" data-i18n="top.btnSave">保存配置</span>
    </button>
  </div>
</div>
<div id="toast" role="status" aria-live="polite"></div>
<script>
(function(){
'use strict';
${AFF_COMPACT_JS}
${THEME_CTRL_JS}
${QR_SVG_JS}
/* The compact card renderer above is shared by login / portal / notice — keep them in sync. */
function $(id){ return document.getElementById(id); }


function normalizeSocialUrl(val, type) {
  if (!val || typeof val !== 'string') return '';
  val = val.trim();
  if (!val) return '';
  if (type === 'github') {
    if (/^https?:\\/\\//i.test(val)) return val;
    var u = val.replace(/^@+/, '').replace(/^github\\.com\\//i, '');
    return 'https://github.com/' + u;
  }
  if (type === 'telegram') {
    if (/^https?:\\/\\//i.test(val)) return val;
    var u = val.replace(/^@+/, '').replace(/^t\\.me\\//i, '');
    return 'https://t.me/' + u;
  }
  return val;
}
window.normalizeSocialUrl = normalizeSocialUrl;

/* ================= Structured affiliate item editor =================
 * A structured form instead of hand-written JSON: one stray comma silently wipes the list. */
var affJsonMode = false;

/* Field table: form render, read-back and template fill all read it, so names live once. */
var AFF_GROUPS = [
  { g: 'basic', t: 'aff.grpBasic' },
  { g: 'mark',  t: 'aff.grpMark'  },
  { g: 'offer', t: 'aff.grpOffer' }
];
var AFF_FIELDS = [
  { k: 'name',     g: 'basic', i18n: 'aff.edName',     ph: 'aff.edPhName',     span: 2 },
  { k: 'url',      g: 'basic', i18n: 'aff.edUrl',      ph: 'aff.edPhUrl',      span: 1 },
  { k: 'desc',     g: 'basic', i18n: 'aff.edDesc',     ph: 'aff.edPhDesc',     span: 3, type: 'textarea', rows: 2 },
  { k: 'badge',    g: 'mark',  i18n: 'aff.edBadge',    ph: 'aff.edPhBadge',    span: 1 },
  { k: 'tag',      g: 'mark',  i18n: 'aff.edTag',      ph: 'aff.edPhTag',      span: 1 },
  { k: 'price',    g: 'mark',  i18n: 'aff.edPrice',    ph: 'aff.edPhPrice',    span: 1 },
  { k: 'coupon',   g: 'offer', i18n: 'aff.edCoupon',   ph: 'aff.edPhCoupon',   span: 1 },
  { k: 'discount', g: 'offer', i18n: 'aff.edDiscount', ph: 'aff.edPhDiscount', span: 2 },
  { k: 'features', g: 'offer', i18n: 'aff.edFeatures', ph: 'aff.edPhFeatures', span: 3, type: 'textarea', rows: 3 }
];

/* One item card. data-aff-field is the only read-back hook; do not rename it. */
function affItemCard(it, idx, total){
  var up = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M5 12l7-7 7 7"/></svg>';
  var dn = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M19 12l-7 7-7-7"/></svg>';
  var rm = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>';

  var cell = function(fd){
// The newline escape must be written as two backslashes + n. The whole HTML block is a
// template literal here, so a single backslash becomes a real newline and the inline
// script gets an unterminated string literal — even inside a comment.
    var v = fd.k === 'features'
      ? (Array.isArray(it.features) ? it.features.join('\\n') : '')
      : (it[fd.k] == null ? '' : String(it[fd.k]));
    var cls = 'aff-ed-field' + (fd.span === 3 ? ' span-3' : fd.span === 2 ? ' span-2' : '');
/* data-i18n goes on a span, never on a label — applyLang overwrites with textContent,
 * which would wipe the inputs inside it. */
    var lbl = '<span class="aff-ed-lb" data-i18n="' + fd.i18n + '">' + escapeHtml(T(fd.i18n)) + '</span>';
    var ctl = fd.type === 'textarea'
      ? '<textarea rows="' + (fd.rows || 2) + '" data-aff-field="' + fd.k + '" placeholder="' + escapeHtml(T(fd.ph)) + '" spellcheck="false">' + escapeHtml(v) + '</textarea>'
      : '<input type="text" data-aff-field="' + fd.k + '" value="' + escapeHtml(v) + '" placeholder="' + escapeHtml(T(fd.ph)) + '" spellcheck="false">';
    return '<label class="' + cls + '">' + lbl + ctl + '</label>';
  };

/* Render fields in AFF_GROUPS order. Group headings turn nine flat fields into three
 * sections with a visible hierarchy. */
  var body = '';
  for (var gi = 0; gi < AFF_GROUPS.length; gi++){
    var grp = AFF_GROUPS[gi];
    var cells = AFF_FIELDS.filter(function(fd){ return fd.g === grp.g; }).map(cell).join('');
    if (!cells) continue;
    body += '<div class="aff-ed-grp' + (gi ? ' aff-ed-grp-mt' : '') + '">' +
        '<span class="aff-ed-grp-t" data-i18n="' + grp.t + '">' + escapeHtml(T(grp.t)) + '</span>' +
      '</div>' +
      '<div class="aff-ed-grid">' + cells + '</div>';
  }

  return '<div class="aff-ed-item" data-aff-idx="' + idx + '">' +
    '<div class="aff-ed-top">' +
      '<span class="aff-ed-idx">' +
        escapeHtml(T('aff.edIdx').replace('{n}', String(idx + 1)).replace('{m}', String(total))) +
      '</span>' +
      '<div class="aff-ed-ops">' +
        '<button type="button" data-op="up" title="' + escapeHtml(T('aff.edUp')) + '" aria-label="' + escapeHtml(T('aff.edUp')) + '" onclick="affMoveItem(' + idx + ',-1)"' + (idx === 0 ? ' disabled' : '') + '>' + up + '</button>' +
        '<button type="button" data-op="down" title="' + escapeHtml(T('aff.edDown')) + '" aria-label="' + escapeHtml(T('aff.edDown')) + '" onclick="affMoveItem(' + idx + ',1)"' + (idx === total - 1 ? ' disabled' : '') + '>' + dn + '</button>' +
        '<button type="button" class="danger" data-op="del" title="' + escapeHtml(T('aff.edRemove')) + '" aria-label="' + escapeHtml(T('aff.edRemove')) + '" onclick="affRemoveItem(' + idx + ')">' + rm + '</button>' +
      '</div>' +
    '</div>' +
    body +
  '</div>';
}

/* ================= Affiliates - in-page tabs =================
 * Tab bar + one pane per tab ("config left / preview right").
 */
var affTab = 'set';
/* The item array and count from the last render into the DOM. Tab switches rebuild the
 * tabs from this (just to move the highlight) instead of re-reading the DOM — the DOM read
 * finds nothing in test stubs, and in a browser it is a wasted scan. */
var affItemsCache = [];
var affItemCount = 0;

/* Tab list. An item tab's label comes from the item's "name" field, so renaming updates
 * the tab — otherwise with several items every tab reads "Item 1 / Item 2" and none is
 * identifiable. */
function affTabsOf(items){
  var out = [{ k: 'set', label: T('aff.tabSettings') }];
  for (var i = 0; i < items.length; i++){
    var nm = String((items[i] && items[i].name) || '').trim();
    out.push({ k: 'item:' + i, label: nm || T('aff.tabUnnamed').replace('{n}', String(i + 1)) });
  }
  return out;
}

function affRenderTabs(items){
  var bar = $('affSubtabs');
  if (!bar) return;
  var tabs = affTabsOf(items);
  var html = '';
  for (var i = 0; i < tabs.length; i++){
    var on = tabs[i].k === affTab;
    /* Note: \\' must be written as two backslashes plus a single quote. */
    html += '<button type="button" class="subtab' + (on ? ' on' : '') + '" role="tab"' +
      ' data-subtab="' + tabs[i].k + '"' +
      ' aria-selected="' + (on ? 'true' : 'false') + '"' +
      ' tabindex="' + (on ? '0' : '-1') + '"' +
      ' onclick="affGoTab(\\'' + tabs[i].k + '\\')">' + escapeHtml(tabs[i].label) + '</button>';
  }
  /* "+ Add item" sits right after the tabs — semantically it "opens a new one", so this is
   * the natural spot. A dashed border separates it from the switchable pages. */
  html += '<button type="button" class="subtab subtab-add" onclick="affAddItem()">' +
    escapeHtml(T('aff.btnAdd')) + '</button>';
  /* The right-hand action area is separated by a vertical rule, so it reads at a glance as
   * "tools, not tabs". */
  html += '<span class="subtab-div" aria-hidden="true"></span>';
  /* "Start from a sample" appears ONLY when there are no items at all. */
  if (!items.length){
    html += '<button type="button" class="subtab subtab-act" onclick="loadDefaultAffTemplate()">' +
      escapeHtml(T('aff.btnDefaultTpl')) + '</button>';
  }
  var jOn = affTab === 'json';
  html += '<button type="button" class="subtab subtab-act' + (jOn ? ' on' : '') + '" role="tab"' +
    ' data-subtab="json" aria-selected="' + (jOn ? 'true' : 'false') + '"' +
    ' tabindex="' + (jOn ? '0' : '-1') + '" onclick="affGoTab(\\'json\\')">' +
    escapeHtml(T('aff.btnJson')) + '</button>';
  bar.innerHTML = html;
}

/* Update the tab labels only, never rebuild the DOM — the item name syncs as you type, and
 * going through affRenderTabs() would replace the very input being typed into, losing the
 * caret. */
function affSyncTabLabels(){
  var bar = $('affSubtabs');
  if (!bar) return;
  var items = readAffItems();
  if (items === null) return;
  var tabs = affTabsOf(items);
  for (var i = 0; i < tabs.length; i++){
    var btn = bar.querySelector('[data-subtab="' + tabs[i].k + '"]');
    if (btn) btn.textContent = tabs[i].label;
  }
}

/* Preview header. "Visitor view" is a promise: what renders below is the visitor-side affCompactHtml() output, not a look-alike reimplementation — if that cannot be honoured, drop the label. */
function affPvHead(id){
  return '<div class="aff-pv-hd">' +
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg>' +
    '<span class="aff-pv-t">' + escapeHtml(T('aff.pvTitle')) + '</span>' +
    '<span class="aff-pv-note">' + escapeHtml(T('aff.pvVisitor')) + '</span>' +
  '</div>' +
  '<div class="aff-pv-box" id="' + id + '"></div>' +
  '<p class="aff-pv-bar" id="' + id + 'Bar"></p>';
}

/* The "where it appears" footnote. This line is the only visible feedback for the three
 * toggles — without it the preview never changes as they are flipped and the user can only
 * guess; it also explains "why is the preview dimmed" when the master switch is off. */
function affPvBar(){
  if (!val('affEnabled')) return { t: T('aff.pvOff'), off: true };
  var spots = [T('aff.wherePortal'), T('aff.whereNotice')];
  if (val('affShowOnLogin') !== false) spots.unshift(T('aff.whereLogin'));
  return { t: T('aff.pvWhere').replace('{list}', spots.join(' · ')), off: false };
}

function affSyncPvBars(ids){
  var b = affPvBar();
  for (var i = 0; i < ids.length; i++){
    var el = $(ids[i]);
    if (!el) continue;
    el.textContent = b.t;
    el.setAttribute('class', 'aff-pv-bar' + (b.off ? ' off' : ''));
  }
}

/* The visitor-side affiliate block header markup; it must match the login / portal / notice versions, or the preview is no longer "what visitors see". */
function affVisitorHead(title, sub){
  var s = String(sub || '').trim();
  return '<div class="aff-hd">' +
    '<span class="aff-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg></span>' +
    '<span class="aff-title">' + escapeHtml(title) + '</span>' +
  '</div>' +
  (s ? '<div class="aff-sub">' + escapeHtml(s) + '</div>' : '');
}

function affRenderPreviews(items){
  /* Callers may pass the item array directly: affRenderItems() reuses the data it just
   * rendered instead of re-reading the DOM. A DOM read is only needed while the user is
   * editing. */
  var arr = Array.isArray(items) ? items : readAffItems();
  if (!Array.isArray(arr)) arr = [];   // JSON 写坏时预览留空, 不抛错打断正在进行的编辑
  var title = String(val('affTitle') || '').trim() || T('aff.title');
  var sub = String(val('affSub') || '').trim();
  var cards = arr.map(function(it){ return affCompactHtml(it); }).join('');
  var full = '<div class="aff-wrap">' + affVisitorHead(title, sub) +
    '<div class="aff-list">' +
      (cards || '<div class="aff-pv-empty">' + escapeHtml(T('aff.pvEmpty')) + '</div>') +
    '</div></div>';
  /* Dim the whole preview when the master switch is off — otherwise the screen
   * contradicts itself: the line below says visitors see nothing while the cards above
   * look normal. */
  var pvCls = 'aff-pv-box' + (val('affEnabled') ? '' : ' off');
  if ($('affPvSet')){ $('affPvSet').innerHTML = full; $('affPvSet').setAttribute('class', pvCls); }
  if ($('affPvJson')){ $('affPvJson').innerHTML = full; $('affPvJson').setAttribute('class', pvCls); }
  var barIds = ['affPvSetBar', 'affPvJsonBar'];
  /* An item pane shows only that one item: editing one at a time, a single card is what
   * makes text wrapping and badge crowding visible. */
  for (var i = 0; i < arr.length; i++){
    var el = $('affPvItem' + i);
    if (el){
      el.innerHTML = '<div class="aff-wrap"><div class="aff-list">' +
        affCompactHtml(arr[i]) + '</div></div>';
      el.setAttribute('class', pvCls);
    }
    barIds.push('affPvItem' + i + 'Bar');
  }
  affSyncPvBars(barIds);
}

/* Render all item panes: N panes + tabs + preview.
 * Add / remove / move all rebuild through here, so data-aff-idx always matches DOM order. */
function affRenderItems(items){
  var arr = Array.isArray(items) ? items : [];
  affItemsCache = arr;              // 切页签时用它重建页签, 不必回读 DOM
  affItemCount = arr.length;
  var panes = $('affItemPanes');
  if (panes){
    var html = '';
    for (var i = 0; i < arr.length; i++){
      html += '<div class="subpane" id="affPaneItem' + i + '" data-subpane="item:' + i + '"' +
        ' role="tabpanel" style="display:none">' +
        '<div class="aff-split">' +
          '<div class="aff-cfg">' + affItemCard(arr[i] || {}, i, arr.length) + '</div>' +
          '<div class="aff-pv">' + affPvHead('affPvItem' + i) + '</div>' +
        '</div>' +
      '</div>';
    }
    panes.innerHTML = html;
  }
  affRenderTabs(arr);
  affSyncPanes();
  affRenderPreviews(arr);
}
window.affRenderItems = affRenderItems;

/* Sync pane visibility. Fetch by explicit id rather than document.querySelectorAll('#panel-aff .subpane') — the panel holds both static panes (settings / JSON) and dynamically generated item panes, and an explicit id list both avoids a DOM scan on every tab switch and makes "which panes belong to this page" a visible fact in the code rather than something hidden in a selector. */
function affSyncPanes(){
  var ids = ['affPaneSet', 'affPaneJson'];
  for (var i = 0; i < affItemCount; i++) ids.push('affPaneItem' + i);
  var found = false;
  for (var j = 0; j < ids.length; j++){
    var el = $(ids[j]);
    if (!el) continue;
    var on = el.getAttribute('data-subpane') === affTab;
    if (on) found = true;
    el.style.display = on ? '' : 'none';
  }
  /* The tab points at an item that no longer exists (all deleted / a middle one removed) —
   * fall back to the settings tab rather than leaving a blank page that looks broken. */
  if (!found){
    affTab = 'set';
    for (var k = 0; k < ids.length; k++){
      var e2 = $(ids[k]);
      if (e2) e2.style.display = e2.getAttribute('data-subpane') === 'set' ? '' : 'none';
    }
  }
}

/* Switch tabs. All JSON <-> form conversion gating is centralised here — the old implementation gated it on an affToggleJson() button; the gate moved to "switching tabs" but its nature is unchanged: you may not leave while the JSON is still broken, or the user believes the edit took effect when it was all lost. */
function affGoTab(k){
  if (!k || k === affTab) return;
  if (affTab === 'json'){
    var parsed = readAffItems();     // affJsonMode 此刻仍为 true
    if (parsed === null){
      toast(T('aff.jsonInvalid'), 'err');
      if ($('affItemsJson')) $('affItemsJson').focus();
      return;                        // 停在 JSON 页, 不切走
    }
    affJsonMode = false;
    affTab = k;
    affRenderItems(parsed);
    checkDirty();
    return;
  }
  if (k === 'json'){
    var items = readAffItems();
    if (items === null) items = [];
    if ($('affItemsJson')) $('affItemsJson').value = JSON.stringify(items, null, 2);
    affJsonMode = true;
    affTab = 'json';
    affRenderItems(items);           // 顺带刷新页签文字与预览
    checkDirty();
    return;
  }
  affTab = k;
  /* Rebuild the tabs from cache (only to move the highlight). Rebuilding the tab bar never
   * touches the item inputs — those live in the panes, not the tab bar, so there is no
   * "caret lost mid-typing" problem. */
  affRenderTabs(affItemsCache);
  affSyncPanes();
  /* Clicking an item tab means you want to edit it, so send focus straight into "name". */
  var m = /^item:(\\d+)$/.exec(k);
  if (m){
    var inp = document.querySelector('#affPaneItem' + m[1] + ' [data-aff-field="name"]');
    if (inp) inp.focus();
  }
}
window.affGoTab = affGoTab;

/* DOM rows for all item editors; DOM order equals item order.
 * Each item now has its own pane, so a single list container cannot be queried — querying
 * from the panel root keeps the order stable (panes are appended in array order). */
function affItemRows(){
  var root = $('panel-aff');
  return root ? root.querySelectorAll('.aff-ed-item') : [];
}

function affAddItem(){
  var items = readAffItems();
  if (items === null){
    toast(T('aff.jsonInvalid'), 'err');
    if ($('affItemsJson')) $('affItemsJson').focus();
    return;
  }
  // "Add" clicked on the JSON tab: the data was already read safely, so go straight back
  // to the form and continue editing
  if (affJsonMode) affJsonMode = false;
  items.push({ name: '', url: '', desc: '' });
  affTab = 'item:' + (items.length - 1);   // 新建完直接跳到它那一页
  affRenderItems(items);
  checkDirty();
  var inp = document.querySelector('#affPaneItem' + (items.length - 1) + ' [data-aff-field="name"]');
  if (inp) inp.focus();
}
window.affAddItem = affAddItem;

function affRemoveItem(idx){
  var items = affReadDom();
  if (idx < 0 || idx >= items.length) return;
  items.splice(idx, 1);
  /* After deleting, stay on the neighbouring item instead of jumping back to the first page — when deleting several in a row there is nothing to find again. */
  affTab = items.length ? 'item:' + Math.min(idx, items.length - 1) : 'set';
  affRenderItems(items);
  checkDirty();
  toast(T('aff.edRemoved'), 'info');
}
window.affRemoveItem = affRemoveItem;

function affMoveItem(idx, delta){
  var items = affReadDom();
  var to = idx + delta;
  if (idx < 0 || idx >= items.length || to < 0 || to >= items.length) return;
  var tmp = items[idx]; items[idx] = items[to]; items[to] = tmp;
  affTab = 'item:' + to;                   // 页签跟着条目一起挪
  affRenderItems(items);
  checkDirty();
  // Focus follows the card: repeated move up/down never has to hunt for the button again
  var row = affItemRows()[to];
  if (!row) return;
  var b = row.querySelector(delta < 0 ? '[data-op="up"]' : '[data-op="down"]');
  if (b && !b.disabled) b.focus();
}
window.affMoveItem = affMoveItem;

function loadDefaultAffTemplate(){
  /* This button only appears when there are NO items (see affRenderTabs), so it needs no "confirm before overwrite" defence — it cannot overwrite anything. */
  var tpl = [
    {
      name: "极速 IEPL 跨境专线",
      desc: "晚高峰千兆跑满，低延迟游戏、4K/8K 极速秒开首选。",
      url: "https://example.com/aff1",
      badge: "官方精选",
      tag: "IEPL专线",
      price: "低至 ¥15/月",
      coupon: "SUBGROUP88",
      discount: "限时 88 折",
      features: ["晚高峰千兆跑满", "原生解锁 ChatGPT/Netflix", "全平台客户端一键连接"]
    },
    {
      name: "高速 BGP 智能加速",
      desc: "全节点原生解锁流媒体与 AI，多线负载均衡与容灾。",
      url: "https://example.com/aff2",
      badge: "超低延迟",
      tag: "BGP全互联",
      price: "低至 ¥12/月",
      coupon: "SUBGROUP90",
      discount: "首单 9 折",
      features: ["专线智能路由", "多活容灾 SLA 99.99%", "不限设备并发数"]
    }
  ];
  // Templates always fill the structured form: the next step is always editing links, and
  // that is far safer in the form than in raw JSON
  affJsonMode = false;
  /* Deliberately does NOT switch tabs. This button means "fill in data", not "jump somewhere"; and bouncing the user to item 1 right after replacing the whole list would leave them unable to find their own content. */
  affRenderItems(tpl);
  if($('affItemsJson')) $('affItemsJson').value = JSON.stringify(tpl, null, 2);
  checkDirty();
  toast(T('aff.tplIsDemo'), 'warn');
}
window.loadDefaultAffTemplate = loadDefaultAffTemplate;

/* Weak-token warning. Only deterministic criteria (token empty / still the sample
 * placeholder) — a heuristic warning would misfire and teach users to ignore this bar.
 * Warns only, never blocks saving. */
function renderTokenWarning(){
  var box = $('tokenWarn');
  if (!box) return;
  var v = ($('subToken') ? String($('subToken').value || '') : '').trim();
  /* These two are SECURITY warnings — if an English user cannot read them, the most important message on the page is wasted. */
  var title = '', desc = '';
  if (!v){
    title = T('adv.tokWarnEmptyTitle');
    desc = T('adv.tokWarnEmptyDesc');
  } else if (isWeakSecret(v)){
    title = T('adv.tokWarnWeakTitle');
    desc = T('adv.tokWarnWeakDesc');
  }
  if (!title){ box.style.display = 'none'; return; }
  box.style.display = 'flex';
  if ($('tokenWarnTitle')) $('tokenWarnTitle').textContent = title;
  if ($('tokenWarnDesc')) $('tokenWarnDesc').textContent = desc;
}
window.renderTokenWarning = renderTokenWarning;

/* Number of character classes in the token (0-4): lowercase / uppercase / digits / other
 * symbols. Purely heuristic and deliberately conservative — it only feeds a rough "how hard
 * to guess" sentence, never a blocking decision, and never drives the top warning bar. */
function tokenCharKinds(v){
  var s = String(v == null ? '' : v);
  var lo = 0, up = 0, num = 0, sym = 0;
  for (var i = 0; i < s.length; i++){
    var c = s.charCodeAt(i);
    if (c >= 97 && c <= 122) lo = 1;
    else if (c >= 65 && c <= 90) up = 1;
    else if (c >= 48 && c <= 57) num = 1;
    else sym = 1;
  }
  return lo + up + num + sym;
}

/* Token strength hint — an input aid, not a warning. The criteria are heuristic, so the
 * wording must stay descriptive: "how hard this string is to guess", never "you are in
 * danger". */
function renderTokenHint(){
  var box = $('tokHint');
  if (!box) return;
  var v = ($('subToken') ? String($('subToken').value || '') : '').trim();
  var tx = $('tokHintTx');
  var gen = $('tokGenBtn');
// The generate button appears only when there is no usable token. With one, it does
// not: replacing it invalidates every distributed link and forces notifying each user,
// which should never be one careless click away.
  if (gen) gen.style.display = (!v || isWeakSecret(v)) ? '' : 'none';

  if (!v){
    box.style.display = 'flex';
    box.className = 'tok-hint bad';
    if (tx) tx.textContent = T('adv.tokEmpty');
    return;
  }
  if (isWeakSecret(v)){
    box.style.display = 'flex';
    box.className = 'tok-hint bad';
    if (tx) tx.textContent = T('adv.tokPlaceholder');
    return;
  }
  var kinds = tokenCharKinds(v);
  var longEnough = v.length >= 12;
  var richEnough = kinds >= 3;
  box.style.display = 'flex';
// Both criteria must pass. Either alone misfires: 22 x "a" is long but single-class;
// "Password123!" is 12 chars with 3 classes. Heuristic by nature — which is exactly why
// this is an aid, never a warning.
  if (longEnough && richEnough){
    box.className = 'tok-hint ok';
    if (tx) tx.textContent = T('adv.tokStrong').replace('{n}', v.length).replace('{k}', kinds);
  } else if (!longEnough && !richEnough){
    box.className = 'tok-hint weak';
    if (tx) tx.textContent = T('adv.tokShortAndPlain').replace('{n}', v.length).replace('{k}', kinds);
  } else if (!longEnough){
    box.className = 'tok-hint weak';
    if (tx) tx.textContent = T('adv.tokShort').replace('{n}', v.length);
  } else {
    box.className = 'tok-hint weak';
    if (tx) tx.textContent = T('adv.tokPlain').replace('{k}', kinds);
  }
}
window.renderTokenHint = renderTokenHint;

/* Generate a 24-char token into the input. The button shows only when the token is
 * empty or a placeholder. The charset drops l/I/O/0/1: tokens end up in URLs and may be
 * read by eye, so removing look-alikes beats the extra 4 characters of entropy. */
function genSubToken(){
  var el = $('subToken');
  if (!el) return;
  var A = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  var out = '';
  var buf = new Uint8Array(1);
// Rejection sampling instead of a plain modulo: 256 % 58 = 24, which would bias the
// first 24 characters. Negligible here, but modulo bias does not belong in security code.
  var limit = 256 - (256 % A.length);
  var guard = 0;
  while (out.length < 24 && guard++ < 4000){
    if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(buf);
    else buf[0] = Math.floor(Math.random() * 256);
    if (buf[0] < limit) out += A.charAt(buf[0] % A.length);
  }
  el.value = out;
  try {
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  } catch(e){}
  renderTokenHint();
  renderTokenWarning();
  checkDirty();
  toast(T('adv.tokGenerated'), 'ok');
}
window.genSubToken = genSubToken;

/* "Go fix it" on the warning bar: switch to Advanced and focus the token input —
 * switching alone would leave the user hunting for the field. */
function gotoTokenFix(){
  switchTab('advanced');
  var el = $('subToken');
  if (!el) return;
  setTimeout(function(){
    if (el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (el.focus) el.focus();
  }, 80);
}
window.gotoTokenFix = gotoTokenFix;

/* KPI jump: switch tab + briefly highlight the target — switching alone is not enough */
function gotoKpi(tab, targetId){
  switchTab(tab);
  var el = $(targetId);
  if (!el || !el.classList) return;
  el.classList.remove('flash');
  void el.offsetWidth;          // 强制重排, 让连续点同一张卡片也能重新播放动画
  el.classList.add('flash');
  setTimeout(function(){ el.classList.remove('flash'); }, 1500);
}
window.gotoKpi = gotoKpi;

/* ---------- Custom link editor (row count is user-controlled) ---------- */

function customLinkRow(name, url){
  var row = document.createElement('div');
  row.className = 'cl-row';
  row.setAttribute('data-cl', '1');
  row.innerHTML =
    '<input type="text" data-cl-name maxlength="${SOCIAL_LINK_NAME_MAX}" spellcheck="false"' +
      ' data-i18n-ph="social.linkNamePh" placeholder="' + escapeHtml(T('social.linkNamePh')) + '">' +
    '<input type="text" data-cl-url spellcheck="false" placeholder="https://…">' +
    '<button type="button" class="cl-del" data-cl-del' +
      ' data-i18n-title="social.delLink" title="' + escapeHtml(T('social.delLink')) + '"' +
      ' aria-label="' + escapeHtml(T('social.delLink')) + '">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M6 6l12 12M18 6L6 18"/></svg></button>';
  row.querySelector('[data-cl-name]').value = name || '';
  row.querySelector('[data-cl-url]').value = url || '';
  row.querySelector('[data-cl-del]').addEventListener('click', function(){
    row.remove();
    syncCustomLinks();
  });
// Live preview while typing — the point of custom links is what visitors will see
  row.querySelectorAll('input').forEach(function(inp){
    inp.addEventListener('input', renderSocialPreview);
  });
  return row;
}

function renderCustomLinks(list){
  var box = $('customLinks');
  if (!box) return;
  box.innerHTML = '';
  (list || []).slice(0, ${SOCIAL_LINK_MAX}).forEach(function(it){
    box.appendChild(customLinkRow(it && it.name, it && it.url));
  });
  syncCustomLinks();
}

/* Read the in-progress edits. Rows with both name and URL empty are dropped, so a row
 * the user opened and abandoned does not fail validation on save. */
function readCustomLinks(){
  var box = $('customLinks');
  if (!box) return [];
  return [].slice.call(box.querySelectorAll('[data-cl]')).map(function(r){
    var n = r.querySelector('[data-cl-name]'), u = r.querySelector('[data-cl-url]');
    return { name: n ? n.value.trim() : '', url: u ? u.value.trim() : '' };
  }).filter(function(x){ return x.name || x.url; });
}

/* Disable "add one" at the cap — better than a click that does nothing. */
function syncCustomLinks(){
  var box = $('customLinks'), btn = $('btnAddLink');
  if (!box || !btn) return;
  btn.disabled = box.querySelectorAll('[data-cl]').length >= ${SOCIAL_LINK_MAX};
  renderSocialPreview();
}

if ($('btnAddLink')) $('btnAddLink').addEventListener('click', function(){
  var box = $('customLinks');
  if (!box || box.querySelectorAll('[data-cl]').length >= ${SOCIAL_LINK_MAX}) return;
  box.appendChild(customLinkRow('', ''));
  syncCustomLinks();
  var last = box.querySelectorAll('[data-cl] [data-cl-name]');
  if (last.length) last[last.length - 1].focus();
});

function renderSocialPreview(){
  var rawGh = $('socialGithub') ? $('socialGithub').value : '';
  var rawTg = $('socialTelegram') ? $('socialTelegram').value : '';
// This is page JS and cannot see Worker-side constants — they must be interpolated in
  var gh = normalizeSocialUrl(rawGh, 'github') || '${GITHUB_PROFILE}';
// No default Telegram constant: empty means "not configured", so the entry stays
// hidden rather than rendering an href pointing at an empty string.
  var tg = normalizeSocialUrl(rawTg, 'telegram') || '${TELEGRAM_URL}';

/* Show only when a link resolved, otherwise hide the block. These entries render as
 * display:none because static rendering cannot know whether Telegram is configured —
 * showing then hiding would flash a dead link. */
  var setLink = function(id, url){
    var el = $(id);
    if (!el) return;
    if (url){ el.href = url; el.style.display = ''; }
    else { el.removeAttribute('href'); el.style.display = 'none'; }
  };
  var setText = function(id, url){
    var el = $(id);
    if (!el) return;
    if (url){ el.href = url; el.textContent = url; el.style.display = ''; }
    else { el.removeAttribute('href'); el.textContent = ''; el.style.display = 'none'; }
  };

  setText('socialGhResolved', gh);
  setText('socialTgResolved', tg);
// Collapse the "Resolved link:" row label too, or it stays behind with no content
  if($('socialTgRow')) $('socialTgRow').style.display = tg ? '' : 'none';
  /* Keep visitor-side preview elements synchronized with social link edits. */
  setLink('previewLoginGh', gh);    setLink('previewLoginTg', tg);
  setLink('previewPillGh', gh);     setLink('previewPillTg', tg);

/* Preview for custom links. Uses the same generic link icon as the server-side
 * socialLinkPills / socialLinkIcons — no domain-to-platform guessing. */
  var clLinks = readCustomLinks();
  var clIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>';
  var clEsc = function(s){ return escapeHtml(String(s == null ? '' : s)); };
  if ($('previewLoginLinks')) $('previewLoginLinks').innerHTML = clLinks.map(function(l){
    var u = affSafeUrl(l.url);
    if (!u) return '';
    return '<a class="social-link" href="' + clEsc(u) + '" target="_blank" rel="noopener noreferrer"' +
      ' title="' + clEsc(l.name) + '">' + clIcon + '</a>';
  }).join('');
  if ($('previewPillLinks')) $('previewPillLinks').innerHTML = clLinks.map(function(l){
    var u = affSafeUrl(l.url);
    if (!u) return '';
    return '<a class="social-pill" href="' + clEsc(u) + '" target="_blank" rel="noopener noreferrer">' +
      clIcon + '<span>' + clEsc(l.name) + '</span></a>';
  }).join('');
}
window.renderSocialPreview = renderSocialPreview;

/* ---------- I18N language packs ---------- */
var I18N = {
  zh: {
    "err.E_NO_PW": "尚未设置管理员密码，请先访问管理页完成初始化",
    "err.E_BAD_PW": "密码错误",
    "err.E_NO_KV": "KV 未绑定且未配置 SESSION_SECRET",
    "err.E_PW_SET": "管理员密码已设置，请直接登录",
    "err.E_PW_MISMATCH": "两次输入的密码不一致",
    "err.E_NO_PW_CHG": "尚未设置管理员密码",
    "err.E_OLD_PW": "旧密码错误",
    "err.E_RATE_LIMIT": "密码尝试过于频繁，请一分钟后再试",
    "top.title": "SubGroup",
    "top.desc": "订阅管理控制台",
    "top.dirty": "未保存更改",
    "top.btnReload": "放弃",
    "top.reloadTitle": "放弃改动并重新加载",
    "top.btnSave": "保存配置",
    "top.saveTitle": "保存配置 (Ctrl/Cmd + S)",
    "top.logout": "退出登录",
    "top.brandTitle": "在新标签打开主页",
    "brand.popTitle": "SubGroup 云原生订阅分组中心",
    "brand.popFoot": "Cloudflare Workers 边缘计算",
    "brand.featMerge": "多源聚合：",
    "brand.featMergeDesc": "汇聚多条上游订阅与手动节点池，自动去重与健康重排",
    "brand.featGroup": "智能分流：",
    "brand.featGroupDesc": "按国家地区、倍率自动提取并生成专属分流节点组",
    "brand.featSec": "安全沙箱：",
    "brand.featSecDesc": "全方位 SSRF 防护、分享令牌权限隔离与防爆破速率限制",

    "nav.summary": "总览",
    "nav.sideAria": "配置分类",
    "nav.config": "配置",
    "nav.tools": "工具",
    "nav.overview": "概览",
    "nav.sources": "来源与筛选",
    "nav.group": "分组与输出",
    "nav.share": "分享与展示",
    "nav.advanced": "高级选项",
    "nav.backup": "规则与备份",
    "nav.test": "抓取测试",

    "ov.title": "概览",
    "ov.desc": "当前配置运行状态与多端订阅链接",
    "kpi.sources": "上游订阅",
    "kpi.manual": "手动节点",
    "kpi.shares": "分享令牌",
    "kpi.cache": "缓存时间",
/* KPI cards are clickable; these three are the title / a11y labels */
    "kpi.goSources": "前往上游订阅设置",
    "kpi.goShares": "前往分享与展示",
    "kpi.goCache": "前往分组与输出",
    "kpi.sec": "秒",
    "kpi.unitSub": "条",
    "kpi.unitNode": "个",
    "kpi.unitShare": "个",
    "ov.btnQr": "二维码",
    "ov.qrTitle": "显示订阅二维码",
    "ov.btnPortal": "门户",
    "ov.portalTitle": "在新标签打开订阅者门户",
    "qr.auto": "自适应",
    "qr.copyUrl": "复制链接",
    "qr.close": "关闭",
    "qr.tooLong": "链接过长，无法生成紧凑二维码，请直接复制下方链接。",
    "ov.linksTitle": "我的主订阅链接",
    "ov.summaryCard": "当前生效的配置摘要",
    "ov.linksNote": "点击按钮一键复制对应格式订阅 URL。客户端会自动适配。",
    "ov.formatsNote": "支持 Clash、Sing-box、Base64 与 Raw 格式。",
    "ov.chipAuto": "通用自适应",
    "ov.chipClash": "Clash YAML",
    "ov.chipSingbox": "Sing-box JSON",
    "ov.chipBase64": "Base64",
    "ov.chipRaw": "Raw 明文",
    "ov.statusTitle": "安全与运行状态",
    "ov.statusHint": "当前配置与安全策略概览。",
    "ov.copied": "已复制",
    "ov.noTokenWarn": "SUB_TOKEN 为空或仍是示例占位值，任何人都能拉取你的订阅。请到「高级选项」改成随机字符串并保存。",
    "ov.tokReady": "已就绪",
    "ov.tokMissing": "未配置",
    "ov.srcDetect": "实时检测",
    "ov.noCache": "实时回源",
    "ov.tokenStat": "主订阅令牌",
    "ov.sourcesStat": "订阅来源",
    "ov.cacheStat": "边缘缓存 TTL",
    "ov.portStat": "Clash 混合端口",
    "ov.none": "暂无",
    "ov.nSubs": "{n} 条订阅",
    "ov.nSubs1": "{n} 条订阅",
    "imp.exported": "已导出配置",
    "imp.exportFail": "导出失败：",
    "ov.nManual": "{n} 条手动",
    "ov.nManual1": "{n} 条手动",
    "ov.enabled": "开启",
    "ov.disabled": "关闭",
    "ov.ruleMode": "规则分流",
    "ov.globalMode": "全局代理",
    "ov.directMode": "全部直连",

    "src.title": "来源与筛选",
    "src.desc": "添加上游订阅地址、手动节点池，并按正则保留或剔除节点",
    "src.upstreamTitle": "上游订阅地址",
    "src.upstreamPh": ["https://example.com/api/v1/client/subscribe?token=xxx", "支持 http/https，每行一条"].join(String.fromCharCode(10)),
    "src.upstreamHint": "支持批量粘贴，自动去重与协议规范化。",
    "src.manualTitle": "手动节点池",
    "src.manualPh": ["vless://...", "vmess://...", "trojan://...", "ss://...", "hysteria2://..."].join(String.fromCharCode(10)),
    "src.manualHint": "每行一个节点链接，支持 vless:// vmess:// trojan:// ss:// hysteria2:// 等。",
    "src.includeTitle": "仅保留节点（包含规则）",
    "src.presets": "快捷预设:",
    "src.presetCommon": "主流常用地区",
    "src.presetLowMult": "低倍率节点",
    "src.presetClear": "清空",
    "src.includePh": "东京|日本|US|HK",
    "src.includeHint": "留空不过滤。每行一条正则，命中任意一条即保留。",
    "src.regexOk": "已启用 {n} 条有效正则",
    "src.regexErr": "第 {line} 行正则语法有误：{msg}",
    "src.excludeTitle": "排除节点（过滤规则）",
    "src.presetJunk": "常见垃圾杂质",
    "src.presetHighMult": "排除高倍率",
    "src.excludePh": "测试|过期|官网|重置",
    "src.excludeHint": "每行一条正则，命中任意一条即剔除。排除优先级高于保留。",

    "grp.title": "分组与输出",
    "grp.desc": "地区分组阈值、节点命名风格，以及基本订阅参数",
    "grp.basicTitle": "基本参数",
    "grp.nameLabel": "订阅名称",
    "grp.namePh": "SubGroup",
    "grp.nameHint": "显示在客户端配置里的名称",
    "grp.cacheLabel": "缓存时间（秒）",
    "grp.cacheHint": "0 表示每次都回源抓取，推荐 600 秒（10分钟）",
    "grp.threshTitle": "分组阈值",
    "grp.groupMinLabel": "地区最少节点数",
    "grp.groupMinHint": "不足此数的地区节点合并归入「其他」组",
    "grp.groupSubMinLabel": "倍率子组最少节点数",
    "grp.groupSubMinHint": "不足此数则不按倍率细分子组",
    "grp.namingTitle": "节点命名规则",
    "grp.renameTitle": "自动重命名",
    "grp.renameDesc": "输出节点统一命名为「组名-序号」（如「香港01」）",
    "grp.emojiTitle": "地区国旗 Emoji",
    "grp.emojiDesc": "在节点名前添加地区国旗 Emoji（如 🇭🇰 🇯🇵 🇺🇸）",
    "grp.keepNameTitle": "保留原节点名",
    "grp.keepNameDesc": "重命名时在序号后追加原节点名称（形如「日本01 · 原机场名」）",

    "share.title": "分享与展示",
    "share.desc": "签发受限订阅链接，并配置对外展示入口",
    "share.btnNew": "新建令牌",
    "share.listTitle": "分享令牌",
    "share.listNote": "每条令牌可单独限定分组、格式、有效期与使用次数",
    "share.emptyTitle": "还没有分享令牌",
    "share.loading": "加载中…",
    "share.emptyDesc": "点击右上角「新建令牌」，为他人签发一条受限订阅链接。可限定分组、格式、有效期与使用次数，且无法访问管理后台。",
    "share.allFormats": "全部格式",
    "share.allGroups": "全部分组",
    "share.unlimited": "无限",
    "share.never": "永不过期",
    "share.active": "正常",
    "share.disabled": "已禁用",
    "share.groupsAuth": "分组授权: ",
    "share.formatsAuth": "格式授权: ",
    "share.usesCount": "拉取次数: ",
    "share.expires": "有效期: ",
    "share.created": "创建时间: ",
    "share.lastUsed": "最近拉取: ",
    "share.copyLink": "复制链接",
    "share.qr": "二维码",
    "share.portal": "门户",
    "share.edit": "编辑",
    "share.regen": "重置密钥",
    "share.enable": "启用",
    "share.disable": "禁用",
    "share.delete": "删除",
    "share.edNew": "新建分享令牌",
    "share.edEdit": "编辑分享令牌",
    "share.edLabel": "备注名称",
    "share.edLabelPh": "如: 给朋友小明的专属分享",
    "share.edGroups": "分组白名单（留空表示全部分组）",
    "share.edGroupsPh": "每行一个组名 (如: 香港01、日本0.1倍), 留空表示全部分组",
    "share.edFormats": "格式白名单（留空表示全部格式）",
    "share.edFormatsPh": "clash / base64 / singbox / raw, 每行一个, 留空表示全部格式",
    "share.edExp": "过期时间（留空表示永不过期）",
    "share.edMax": "最大拉取次数（0 表示不限）",
    "share.btnSave": "保存修改",
    "share.btnCreate": "创建分享",
    "share.btnCancel": "取消",
    "share.confirmRegen": "重置密钥会让旧链接失效，确定重置？",
    "share.confirmDel": "删除该分享令牌？对方将无法继续使用。",
    "share.promptCopy": "复制分享链接:",
    "share.copied": "已复制分享链接",
    "share.labelReq": "备注名称必填",
    "share.badFormat": "不支持的格式白名单：",
    "share.enabledOk": "已启用该分享令牌",
    "share.disabledOk": "已禁用该分享令牌",

    "adv.title": "高级选项",
    "adv.desc": "Clash 核心网络参数、订阅访问令牌与回源请求配置",
    "adv.clashTitle": "Clash 核心设置",
    "adv.mixedPort": "混合代理端口",
    "adv.tokWarnEmptyTitle": "主订阅令牌为空，任何人都能拉走全量节点",
    "adv.tokWarnEmptyDesc": "当前没有设置 SUB_TOKEN，访问订阅根路径即可直接获取全部节点与所有输出格式。",
    "adv.tokWarnWeakTitle": "主订阅令牌还是示例占位值",
    "adv.tokWarnWeakDesc": "这类字符串会随开源仓库一起公开，任何人都知道，等于没有设防。请改成自己生成的随机串。",
    "adv.tokenCard": "主订阅令牌 (SUB_TOKEN)",
    "adv.clashCard": "Clash 核心参数",
    "adv.mixedPortHint": "Clash 本地混合代理端口（同时监听 HTTP 与 SOCKS5），默认 7890。",
    "adv.modeLabel": "客户端运行模式",
    "adv.modeRule": "规则分流",
    "adv.modeGlobal": "全局代理",
    "adv.modeDirect": "全部直连",
    "adv.modeHint": "rule 走分流规则，global 强制所有流量走节点，direct 全部直连不走代理。",
    "adv.secTitle": "令牌与安全",
    "adv.subTokenLabel": "主订阅访问 Token (SUB_TOKEN)",
    "adv.subTokenPh": "留空表示不设防，任何人可拉取全量节点",
    "adv.subTokenHint": "拥有最高拉取权限（全部节点与格式）。设置后拉取主订阅必须附加 ?token=<SUB_TOKEN>。修改后保存即时生效。",
    "adv.tokCopy": "复制令牌",
    "adv.tokShow": "显示令牌",
    "adv.tokHide": "隐藏令牌",
    "adv.tokEmptyCopy": "当前令牌为空",
    "adv.genToken": "随机生成",
    "adv.tokGenerated": "已生成 24 位随机令牌，记得点「保存配置」",
    "adv.tokEmpty": "还没有令牌 —— 任何人都能拉走全量节点。",
    "adv.tokPlaceholder": "这是随开源仓库一起公开的示例值，等于没有设防。",
    "adv.tokStrong": "看起来是随机串，足够安全（{n} 位 / {k} 类字符）。",
    "adv.tokShortAndPlain": "又短又单一（{n} 位 / {k} 类字符），很容易被猜到。",
    "adv.tokShort": "偏短（{n} 位）。随机生成的其实够用；自己随手敲的建议加长。",
    "adv.tokPlain": "字符种类偏少（{k} 类），容易被猜到，建议混入大小写与数字。",
    "sec.fixNow": "去修改",
    "adv.netTitle": "回源与网络设置",
    "adv.uaLabel": "拉取上游时使用的 UA",
    "adv.uaPh": "clash-verge/v1.3.8",
    "adv.uaHint": "部分机场会根据 User-Agent 返回不同协议或格式，填写常见客户端 UA 更稳定。",
    "adv.allowLanTitle": "允许局域网连接",
    "adv.allowLanDesc": "在生成的 Clash 配置中包含 allow-lan: true，允许局域网内其他设备连接代理",
    "adv.pwCard": "修改管理员密码",
    "adv.pwOld": "当前密码",
    "adv.pwOldPh": "输入当前管理员密码",
    "adv.pwNew": "新密码",
    "adv.pwNewPh": "至少 8 位，含字母、数字与符号",
    "adv.pwConfirm": "确认新密码",
    "adv.pwConfirmPh": "再次输入新密码",
    "adv.pwHint": "独立于上方配置保存；修改成功后下次登录生效。",
    "adv.pwBtn": "更新密码",
    "adv.pwReq": "请填写当前密码、新密码与确认密码",
    "adv.pwMismatch": "两次输入的新密码不一致",
    "adv.pwWeak": "新密码至少需 8 位，且包含字母、数字与符号",
    "adv.pwOk": "管理员密码已更新",
    "adv.pwShow": "显示密码",
    "adv.pwHide": "隐藏密码",

    "bak.title": "规则与备份",
    "bak.desc": "自定义 Clash 分流规则预设库、地区识别表与配置导入导出",
    "bak.clashRulesTitle": "自定义 Clash 规则",
    "bak.presetLabel": "分流模版:",
    "bak.ruleStandard": "标准分流",
    "bak.ruleAcl": "ACL4SSR 精简",
    "bak.ruleGlobal": "全局代理",
    "bak.ruleDirect": "全部直连",
    "bak.ruleClear": "清空",
    "bak.clashRulesPh": ["GEOIP,CN,DIRECT", "MATCH,🚀 节点选择"].join(String.fromCharCode(10)),
    "bak.clashRulesHint": "每行一条 Clash 路由规则，留空则使用默认标准分流规则。",
    "bak.regionTitle": "自定义地区表",
    "bak.regionSample": "填入示例配置",
    "bak.regionClear": "清空",
    "bak.regionPh": '[{"name":"东京","keys":["tokyo","tky","東"]}]',
    "bak.regionHint": "JSON 数组格式，用于自定义匹配或覆盖内置地区表。留空使用内置表。",
    "bak.migTitle": "配置备份与迁移",
    "bak.migDesc": "导出完整配置 JSON 备份留存，或粘贴已有 JSON 整体覆盖恢复当前配置",
    "bak.btnExport": "导出配置",
    "bak.btnImport": "导入配置",

    "nav.aff": "推荐机场",
    "nav.recommend": "推荐",
    "aff.title": "推荐机场",
    "aff.couponLabel": "优惠码",
    "aff.copyLabel": "复制",
    "aff.copied": "已复制",
    "aff.desc": "精选优质高速机场与合作伙伴，专线直连、流媒体全解锁与优质出海服务",
    "aff.adminSecTitle": "推荐展示管理与机场配置",
    "aff.adminSecDesc": "配置全局推荐展示开关、多入口展示策略及推荐机场数据",
    "aff.tabSettings": "展示设置",
    "aff.tabUnnamed": "未命名条目 {n}",
    "aff.pvTitle": "实时预览",
    "aff.jsonLabel": "推荐条目内容（JSON）",
    "aff.pvVisitor": "访客视角",
    "aff.pvEmpty": "还没有推荐条目 —— 点上方「+ 新增条目」添加，或点「从示例开始」用示例数据起步。",
    "aff.pvWhere": "此区块出现在：{list}",
    "aff.pvOff": "总开关已关闭 —— 访客看不到任何内容。",
    "aff.whereLogin": "登录页",
    "aff.wherePortal": "订阅者门户",
    "aff.whereNotice": "订阅提示页",
    "aff.btnDefaultTpl": "从示例开始",
    "aff.grpBasic": "基本信息",
    "aff.grpMark": "展示标记",
    "aff.grpOffer": "优惠与卖点",
    "aff.edIdx": "第 {n} 条 · 共 {m} 条",
    "aff.couponCopied": "已复制优惠码，前往官网结账时直接粘贴！",
    "aff.enableTitle": "开启推荐展示",
    "aff.enableDesc": "总开关：控制全局是否启用机场推荐展示功能",
    "aff.loginShowTitle": "在登录页同步显示",
    "aff.loginShowDesc": "访客访问管理登录页时，在表单下方展示推荐卡片",
    "aff.sideShowTitle": "顶部导航栏入口",
    "aff.sideShowDesc": "在管理控制台顶部导航栏保留独立的「推荐机场」选项卡",
    "aff.cfgTitle": "板块文案",
    "aff.titleLabel": "板块标题",
    "aff.titlePh": "精选网络与优质机场推荐",
    "aff.titleHint": "显示在推荐列表顶部的标题文字",
    "aff.subLabel": "板块副标题",
    "aff.subPh": "高速 IEPL / BGP 专线直连，解锁流媒体与 AI 工具",
    "aff.subHint": "标题下方的一行说明文字；留空则不显示这一行",
    "aff.tabsAria": "推荐机场分页",
    "aff.itemsHint": "支持自定义 name(名称), desc(说明), url(AFF外链), badge(徽标), tag(标签), price(价格), coupon(优惠券), discount(折扣), features(特性数组)",
    "aff.edRemoved": "已删除该条推荐",
    "aff.jsonInvalid": "推荐条目的 JSON 格式有误，已阻止保存以免清空列表。请修正后重试。",
    "aff.itemIncomplete": "第 ",
    "aff.itemIncomplete2": " 条推荐缺少名称或链接，请补全后再保存。",
    "aff.btnAdd": "+ 新增条目",
    "aff.btnJson": "高级 JSON",
    "aff.edName": "名称",
    "aff.edUrl": "官网注册链接",
    "aff.edDesc": "一句话说明",
    "aff.edBadge": "徽标",
    "aff.edTag": "标签",
    "aff.edPrice": "价格",
    "aff.edCoupon": "优惠码",
    "aff.edDiscount": "折扣说明",
    "aff.edFeatures": "特性（每行一条）",
    "aff.edRemove": "删除这条",
    "aff.edUp": "上移",
    "aff.edDown": "下移",
    "aff.edPhName": "例：极速 IEPL 跨境专线",
    "aff.edPhUrl": "https://…",
    "aff.edPhDesc": "例：晚高峰千兆跑满，4K 秒开",
    "aff.edPhBadge": "例：官方精选",
    "aff.edPhTag": "例：IEPL专线",
    "aff.edPhPrice": "例：低至 ¥15/月",
    "aff.edPhCoupon": "例：SUBGROUP88",
    "aff.edPhDiscount": "例：限时 88 折",
    "aff.edPhFeatures": "晚高峰千兆跑满",
    "aff.tplIsDemo": "模版里的链接指向 example.com，请替换成你自己的推广链接后再保存。",
    "social.title": "项目与社交",
    "social.desc": "配置 GitHub 开源主页、Telegram 交流社群与官方链接，支持用户名自动补全",
    "social.linksTitle": "对外链接（GitHub · Telegram）",
    "social.foldNote": "登录页 · 订阅者门户 · 订阅提示页",
    "social.ghLabel": "GitHub 用户名或仓库地址",
    "social.ghPh": "${GITHUB_PROFILE} 或用户名",
    "social.ghHint": "可填写用户名（如 ${AUTHOR_NAME}，系统自动补全主页）或完整 URL",
    "social.tgLabel": "Telegram 用户名或群组链接",
    "social.tgPh": "${TELEGRAM_URL} 或用户名",
    "social.linksSub": "其他链接",
    "social.linksCap": "最多 6 条",
    "social.addLink": "添加一条",
    "social.linkNamePh": "名称（如 博客）",
    "social.delLink": "删除这条链接",
    "social.tgHint": "可填写用户名（如 ${AUTHOR_NAME}，系统自动补全）或完整频道群组链接",
    "social.previewTitle": "实时效果预览",
    "social.previewDesc": "以上链接只出现在访客能看到的三个地方 —— 管理台不显示它们：",
    "social.resolved": "解析链接:",
    "social.previewLogin": "登录页页脚",
    "social.previewVisitor": "订阅者门户 / 提示页",
    "bak.importTitle": "导入配置",
    "bak.importPh": "粘贴之前的配置 JSON，整体替换当前配置",
    "bak.importOk": "覆盖导入",
    "bak.importCancel": "取消",
    "bak.importEmpty": "请先粘贴配置 JSON",
    "bak.regionInvalid": "自定义地区表 JSON 格式有误（须为含 name 与 keys 数组的 JSON 数组），已阻止保存。",
    "bak.regionOk": "JSON 有效 · 共 {n} 个地区规则",
    "bak.regionErr": "JSON 格式或结构有误：{msg}",
    "bak.regionNeedArr": "须为 JSON 数组，每项包含 name 字符串与 keys 数组",
    "bak.importPick": "选择 .json 文件",
    "bak.importFileLoaded": "已载入文件：{name}",
    "bak.importFileFail": "读取文件失败：",

    "test.title": "抓取测试工作台",
    "test.desc": "按当前表单参数抓取上游并预览分组结果与流量指标，不会写入配置",
    "test.btnRun": "运行测试",
    "test.btnRunTitle": "按当前配置运行抓取测试",
    "test.btnRunDisabledTitle": "请先填入订阅地址或手动节点",
    "test.note": "用于验证订阅地址、筛选正则与分组参数是否符合预期。测试使用页面上未保存的当前值，不会修改任何服务端配置。",
    "test.emptyTitle": "还没有测试结果",
    "test.emptyDesc": "点击右上角「运行测试」开始抓取并预览分组统计与输出体积",
    "test.fetching": "抓取中…",
    "test.loading": "正在抓取上游并解析…",
    "test.emptySourcesWarn": "请先在「来源与筛选」中填入订阅地址或手动节点",
    "test.noSourcesConfigured": "还没有配置订阅来源",
    "test.noSourcesDesc": "先到「来源与筛选」填入上游地址或手动节点，再运行测试。",
    "test.allFailed": "所有上游都抓取失败",
    "test.allFailedDesc": "共 {n} 个来源全部失败，详见下方抓取错误列表。",
    "test.noNodes": "抓到了数据，但没有解析出节点",
    "test.noNodesDesc": "可能是筛选正则把节点全部排除了，或上游返回内容格式不受支持。",
    "test.successTitle": "解析成功",
    "test.successDesc": "共抓取并解析到 {total} 个节点，分为 {groups} 组{failNote}。",
    "test.failedSourcesNote": "（有 {n} 个来源失败）",
    "test.totalNodes": "节点总数",
    "test.trafficInfo": "上游流量信息",
    "test.trafficUsed": "已用流量",
    "test.trafficTotal": "总流量",
    "test.trafficLeft": "剩余流量",
    "test.trafficExpire": "到期时间",
    "test.elapsed": "耗时 {ms} ms",
    "test.droppedTitle": "已过滤 {n} 个残缺节点",
    "test.droppedMissing": "缺 {field}",
    "test.copyGroup": "复制分组订阅链接",
    "test.groupCopied": "已复制分组「{g}」的订阅链接",
    "test.failedSources": "抓取失败的来源（{n}）",
    "test.sizesTitle": "各客户端配置输出体积",
    "test.tabNodes": "节点明细",
    "test.tabPreview": "配置预览",
    "test.allGroups": "全部分组",
    "test.allProtos": "全部协议",
    "test.searchPh": "搜索节点名、原名或服务器…",
    "test.nodeMatch": "显示 {n} / {total} 个节点",
    "test.nodeNoMatch": "没有符合筛选条件的节点",
    "test.nodeCapped": "仅展示前 {n} 个节点",
    "test.copyCfg": "复制配置",
    "test.dlCfg": "下载文件",
    "test.cfgCopied": "已复制 {fmt} 配置",
    "test.cfgTruncated": "配置较长，仅预览前 64 KB",

    "toast.saved": "配置已保存",
    "toast.saving": "保存中…",
    "toast.saveFail": "保存失败：",
    "toast.discarded": "已放弃更改",
    "toast.loadFail": "加载失败：",
    "toast.importOk": "导入成功",
    "toast.importFail": "导入失败：",
    "toast.copied": "已复制",
    "toast.resetSecretOk": "已重置密钥",
    "toast.updated": "已更新",
    "toast.created": "已创建",
    "toast.deleted": "已删除",
    "toast.promptCopy": "复制链接:",
    "confirm.discard": "放弃所有未保存的更改？",
    "confirm.logout": "有未保存的更改，确定退出登录？",
    "preset.cleared": "已清空",
    "preset.applied": "已应用",
    "preset.lbRules": "Clash 规则",
    "preset.lbRegion": "地区表",
    "preset.lbInclude": "保留规则",
    "preset.lbExclude": "排除规则",
    "common.unknownError": "未知错误",
    "beforeunload.msg": "您有未保存的配置更改，直接离开将丢失改动。"
  },
  en: {
    "err.E_NO_PW": "No admin password set yet — open the admin page to finish setup.",
    "err.E_BAD_PW": "Wrong password.",
    "err.E_NO_KV": "KV is not bound and SESSION_SECRET is not set.",
    "err.E_PW_SET": "An admin password is already set — sign in instead.",
    "err.E_PW_MISMATCH": "The two passwords do not match.",
    "err.E_NO_PW_CHG": "No admin password set yet.",
    "err.E_OLD_PW": "Current password is wrong.",
    "err.E_RATE_LIMIT": "Too many password attempts — please try again in one minute.",
    "top.title": "SubGroup",
    "top.desc": "Subscription Admin Console",
    "top.dirty": "Unsaved Changes",
    "top.btnReload": "Discard",
    "top.reloadTitle": "Discard changes and reload",
    "top.btnSave": "Save Changes",
    "top.saveTitle": "Save Configuration (Ctrl/Cmd + S)",
    "top.logout": "Sign Out",
    "top.brandTitle": "Open homepage in new tab",
    "brand.popTitle": "SubGroup Edge Subscription Hub",
    "brand.popFoot": "Edge computing on Cloudflare Workers",
    "brand.featMerge": "Multi-Source Merge: ",
    "brand.featMergeDesc": "Aggregate multiple upstreams & manual nodes with deduplication",
    "brand.featGroup": "Smart Grouping: ",
    "brand.featGroupDesc": "Auto categorize nodes by region and multiplier profiles",
    "brand.featSec": "Security Sandbox: ",
    "brand.featSecDesc": "Full SSRF defense, token isolation & rate-limiting protection",

    "nav.summary": "OVERVIEW",
    "nav.sideAria": "Configuration sections",
    "nav.config": "CONFIG",
    "nav.tools": "TOOLS",
    "nav.overview": "Overview",
    "nav.sources": "Sources & Filter",
    "nav.group": "Groups & Output",
    "nav.share": "Share & Display",
    "nav.advanced": "Advanced",
    "nav.backup": "Rules & Backup",
    "nav.test": "Test & Debug",

    "ov.title": "Overview",
    "ov.desc": "Current configuration status and subscription client URLs",
    "kpi.sources": "Upstream Sources",
    "kpi.manual": "Manual Nodes",
    "kpi.shares": "Share Tokens",
    "kpi.cache": "Cache TTL",
    "kpi.goSources": "Go to upstream subscription settings",
    "kpi.goShares": "Go to Share & Display",
    "kpi.goCache": "Go to Grouping & Output",
    "kpi.sec": "s",
    "kpi.unitSub": "URLs",
    "kpi.unitNode": "nodes",
    "kpi.unitShare": "tokens",
    "ov.btnQr": "QR Code",
    "ov.qrTitle": "Show subscription QR code",
    "ov.btnPortal": "Portal",
    "ov.portalTitle": "Open subscriber portal in a new tab",
    "qr.auto": "Auto",
    "qr.copyUrl": "Copy URL",
    "qr.close": "Close",
    "qr.tooLong": "URL is too long for a compact QR code — copy the link below instead.",
    "ov.linksTitle": "My Master Subscription Links",
    "ov.summaryCard": "Current configuration summary",
    "ov.linksNote": "Click any button to copy subscription URL. Clients auto-adapt format.",
    "ov.formatsNote": "Supports Clash, Sing-box, Base64 and Raw formats.",
    "ov.chipAuto": "Universal Adaptive",
    "ov.chipClash": "Clash YAML",
    "ov.chipSingbox": "Sing-box JSON",
    "ov.chipBase64": "Base64",
    "ov.chipRaw": "Raw Plaintext",
    "ov.statusTitle": "Security & Runtime Status",
    "ov.statusHint": "Current configuration and security policy at a glance.",
    "ov.copied": "Copied!",
    "ov.noTokenWarn": "SUB_TOKEN is empty or still a sample placeholder — anyone can fetch your subscription. Set a random string in Advanced Options and save.",
    "ov.tokReady": "Ready",
    "ov.tokMissing": "Not Configured",
    "ov.srcDetect": "Active",
    "ov.noCache": "Direct Fetch (No Cache)",
    "ov.tokenStat": "Master Token",
    "ov.sourcesStat": "Subscription Sources",
    "ov.cacheStat": "Edge Cache TTL",
    "ov.portStat": "Clash Mixed Port",
    "ov.none": "None",
    "ov.nSubs": "{n} sources",
    "ov.nSubs1": "{n} source",
    "imp.exported": "Configuration exported",
    "imp.exportFail": "Export failed: ",
    "ov.nManual": "{n} manuals",
    "ov.nManual1": "{n} manual",
    "ov.enabled": "Enabled",
    "ov.disabled": "Disabled",
    "ov.ruleMode": "Rule Routing",
    "ov.globalMode": "Global Proxy",
    "ov.directMode": "Direct All",

    "src.title": "Sources & Filter",
    "src.desc": "Add upstream subscription URLs, manual nodes, and regex filters",
    "src.upstreamTitle": "Upstream Subscription URLs",
    "src.upstreamPh": ["https://example.com/api/v1/client/subscribe?token=xxx", "HTTP/HTTPS supported, one URL per line"].join(String.fromCharCode(10)),
    "src.upstreamHint": "Supports multi-line paste, automatic deduplication and URL normalization.",
    "src.manualTitle": "Manual Node Pool",
    "src.manualPh": ["vless://...", "vmess://...", "trojan://...", "ss://...", "hysteria2://..."].join(String.fromCharCode(10)),
    "src.manualHint": "One link per line. Supports vless:// vmess:// trojan:// ss:// hysteria2:// and more.",
    "src.includeTitle": "Include Filter (Whitelist)",
    "src.presets": "Presets:",
    "src.presetCommon": "Common Regions",
    "src.presetLowMult": "Low Multiplier",
    "src.presetClear": "Clear",
    "src.includePh": "Tokyo|Japan|US|HK",
    "src.includeHint": "Leave empty to keep all. Regex per line, matches any line to keep.",
    "src.regexOk": "{n} valid regex rule(s) active",
    "src.regexErr": "Invalid regex on line {line}: {msg}",
    "src.excludeTitle": "Exclude Filter (Blacklist)",
    "src.presetJunk": "Spam & Adverts",
    "src.presetHighMult": "High Multiplier",
    "src.excludePh": "test|expired|website|reset",
    "src.excludeHint": "Regex per line, matches any line to exclude. Exclude takes precedence over Include.",

    "grp.title": "Groups & Output",
    "grp.desc": "Regional grouping thresholds, node naming styles, and core parameters",
    "grp.basicTitle": "Basic Parameters",
    "grp.nameLabel": "Subscription Name",
    "grp.namePh": "SubGroup",
    "grp.nameHint": "Display name shown in client configuration profiles",
    "grp.cacheLabel": "Cache Time (Seconds)",
    "grp.cacheHint": "0 forces fetch upstream on every request; 600s (10 min) is recommended",
    "grp.threshTitle": "Grouping Thresholds",
    "grp.groupMinLabel": "Min Nodes per Region",
    "grp.groupMinHint": "Regions with fewer nodes will be grouped into 'Other'",
    "grp.groupSubMinLabel": "Min Nodes per Multiplier",
    "grp.groupSubMinHint": "Fewer nodes will not split into multiplier subgroups",
    "grp.namingTitle": "Node Naming Rules",
    "grp.renameTitle": "Auto Rename",
    "grp.renameDesc": "Standardize node names to 'GroupName-Index' (e.g. 'HK01')",
    "grp.emojiTitle": "Region Flag Emoji",
    "grp.emojiDesc": "Prefix node names with national flag emoji (e.g. 🇭🇰 🇯🇵 🇺🇸)",
    "grp.keepNameTitle": "Keep Original Name",
    "grp.keepNameDesc": "Append original node title after the index (e.g. 'JP01 · OriginalName')",

    "share.title": "Share & Display",
    "share.desc": "Issue restricted subscription links, and control what subscribers and visitors can see",
    "share.btnNew": "New Token",
    "share.listTitle": "Share Tokens",
    "share.listNote": "Each token can restrict groups, formats, expiry and usage count",
    "share.emptyTitle": "No Share Tokens Yet",
    "share.loading": "Loading…",
    "share.emptyDesc": "Click 'New Token' at the top right to issue a restricted subscription link. Restrict groups, formats, expiration, and usage count safely without exposing admin.",
    "share.allFormats": "All Formats",
    "share.allGroups": "All Groups",
    "share.unlimited": "Unlimited",
    "share.never": "Never",
    "share.active": "Active",
    "share.disabled": "Disabled",
    "share.groupsAuth": "Groups: ",
    "share.formatsAuth": "Formats: ",
    "share.usesCount": "Usage: ",
    "share.expires": "Expires: ",
    "share.created": "Created: ",
    "share.lastUsed": "Last Used: ",
    "share.copyLink": "Copy Link",
    "share.qr": "QR Code",
    "share.portal": "Portal",
    "share.edit": "Edit",
    "share.regen": "Reset Secret",
    "share.enable": "Enable",
    "share.disable": "Disable",
    "share.delete": "Delete",
    "share.edNew": "New Share Token",
    "share.edEdit": "Edit Share Token",
    "share.edLabel": "Label / Remark",
    "share.edLabelPh": "e.g., Dedicated share for Alice",
    "share.edGroups": "Group Whitelist (Empty for all groups)",
    "share.edGroupsPh": "One group name per line (e.g., HK01, Japan 0.1x), empty for all",
    "share.edFormats": "Format Whitelist (Empty for all formats)",
    "share.edFormatsPh": "clash / base64 / singbox / raw, one per line, empty for all",
    "share.edExp": "Expiration Date (Empty for never expires)",
    "share.edMax": "Max Uses (0 for unlimited)",
    "share.btnSave": "Save Changes",
    "share.btnCreate": "Create Share",
    "share.btnCancel": "Cancel",
    "share.confirmRegen": "Resetting the secret will invalidate the existing link. Continue?",
    "share.confirmDel": "Delete this share token? The recipient will lose access immediately.",
    "share.promptCopy": "Copy share link:",
    "share.copied": "Share link copied",
    "share.labelReq": "Label name is required",
    "share.badFormat": "Unsupported format(s): ",
    "share.enabledOk": "Share token enabled",
    "share.disabledOk": "Share token disabled",

    "adv.title": "Advanced Options",
    "adv.desc": "Clash core network settings, master access token, and upstream fetch headers",
    "adv.clashTitle": "Clash Core Settings",
    "adv.mixedPort": "Mixed Proxy Port",
    "adv.tokWarnEmptyTitle": "Master token is empty — anyone can pull every node",
    "adv.tokWarnEmptyDesc": "SUB_TOKEN is not set. Requesting the subscription root path returns every node and all output formats to anyone.",
    "adv.tokWarnWeakTitle": "Master token is still the sample placeholder",
    "adv.tokWarnWeakDesc": "This string ships with the public repository, so everyone knows it — it offers no protection. Replace it with a random string you generated.",
    "adv.tokenCard": "Master token (SUB_TOKEN)",
    "adv.clashCard": "Clash core options",
    "adv.mixedPortHint": "Local Clash mixed proxy port (handles HTTP & SOCKS5 simultaneously), default 7890.",
    "adv.modeLabel": "Client Run Mode",
    "adv.modeRule": "Rule",
    "adv.modeGlobal": "Global",
    "adv.modeDirect": "Direct",
    "adv.modeHint": "rule applies routing rules, global proxies all traffic, direct bypasses proxies completely.",
    "adv.secTitle": "Token & Security",
    "adv.subTokenLabel": "Master Subscription Token (SUB_TOKEN)",
    "adv.subTokenPh": "Leave empty for open access; anyone can pull all nodes",
    "adv.subTokenHint": "Highest fetch privileges (all nodes and formats). When set, requests must append ?token=<SUB_TOKEN>. Changes take effect on save.",
    "adv.tokCopy": "Copy token",
    "adv.tokShow": "Show token",
    "adv.tokHide": "Hide token",
    "adv.tokEmptyCopy": "Token is empty",
    "adv.genToken": "Generate",
    "adv.tokGenerated": "Generated a 24-character random token. Remember to save.",
    "adv.tokEmpty": "No token yet — anyone can pull your full node list.",
    "adv.tokPlaceholder": "This is a sample value published with the repo — effectively no protection.",
    "adv.tokStrong": "Looks like a random string — strong enough ({n} characters, {k} type(s)).",
    "adv.tokShortAndPlain": "Short and repetitive — {n} characters across only {k} type(s). Very easy to guess.",
    "adv.tokShort": "A bit short ({n} characters). Fine if randomly generated; lengthen it if you typed it by hand.",
    "adv.tokPlain": "Low character variety — only {k} type(s). Easy to guess; mix upper case, lower case and digits.",
    "sec.fixNow": "Fix now",
    "adv.netTitle": "Network & Upstream",
    "adv.uaLabel": "Upstream Fetch User-Agent",
    "adv.uaPh": "clash-verge/v1.3.8",
    "adv.uaHint": "Some providers return different formats depending on User-Agent. Using a client UA is more stable.",
    "adv.allowLanTitle": "Allow LAN Connections",
    "adv.allowLanDesc": "Output allow-lan: true in Clash configuration, allowing LAN devices to connect to this proxy",
    "adv.pwCard": "Change Admin Password",
    "adv.pwOld": "Current Password",
    "adv.pwOldPh": "Enter current admin password",
    "adv.pwNew": "New Password",
    "adv.pwNewPh": "8+ chars with letter, number and symbol",
    "adv.pwConfirm": "Confirm New Password",
    "adv.pwConfirmPh": "Re-enter new password",
    "adv.pwHint": "Saved independently from the config above; takes effect on next sign-in.",
    "adv.pwBtn": "Update Password",
    "adv.pwReq": "Please fill in current, new, and confirmation passwords",
    "adv.pwMismatch": "New passwords do not match",
    "adv.pwWeak": "New password must be 8+ characters with a letter, number, and symbol",
    "adv.pwOk": "Admin password updated",
    "adv.pwShow": "Show password",
    "adv.pwHide": "Hide password",

    "bak.title": "Rules & Backup",
    "bak.desc": "Custom Clash routing presets, region mapping table, and configuration backup",
    "bak.clashRulesTitle": "Custom Clash Rules",
    "bak.presetLabel": "Rule Presets:",
    "bak.ruleStandard": "Standard Rules",
    "bak.ruleAcl": "ACL4SSR Lite",
    "bak.ruleGlobal": "Global Proxy",
    "bak.ruleDirect": "Direct All",
    "bak.ruleClear": "Clear",
    "bak.clashRulesPh": ["GEOIP,CN,DIRECT", "MATCH,🚀 Node Select"].join(String.fromCharCode(10)),
    "bak.clashRulesHint": "One Clash rule per line. Leave empty to use default standard routing rules.",
    "bak.regionTitle": "Custom Region Table",
    "bak.regionSample": "Fill Sample Config",
    "bak.regionClear": "Clear",
    "bak.regionPh": '[{"name":"Tokyo","keys":["tokyo","tky","jp"]}]',
    "bak.regionHint": "JSON array format to override or extend built-in region detection. Leave empty to use built-in table.",
    "bak.migTitle": "Configuration Backup & Migration",
    "bak.migDesc": "Export full JSON configuration for backup, or paste existing JSON to restore",
    "bak.btnExport": "Export Config",
    "bak.btnImport": "Import Config",
    "bak.importTitle": "Import Configuration",
    "bak.importPh": "Paste previous configuration JSON to overwrite current settings",
    "bak.importOk": "Overwrite Import",
    "bak.importCancel": "Cancel",
    "bak.importEmpty": "Please paste configuration JSON first",
    "bak.regionInvalid": "Invalid custom region table JSON (must be an array of {name, keys}). Save blocked.",
    "bak.regionOk": "Valid JSON · {n} region rule(s)",
    "bak.regionErr": "Invalid JSON or schema: {msg}",
    "bak.regionNeedArr": "Must be a JSON array where each item has a name string and keys array",
    "bak.importPick": "Choose .json file",
    "bak.importFileLoaded": "Loaded file: {name}",
    "bak.importFileFail": "Failed to read file: ",

    "nav.aff": "Featured Airports",
    "nav.recommend": "Featured",
    "aff.title": "Featured Airports",
    "aff.couponLabel": "Coupon",
    "aff.copyLabel": "Copy",
    "aff.copied": "Copied",
    "aff.desc": "Curated premium airports with high-speed direct lines and streaming unlocking",
    "aff.adminSecTitle": "Affiliate Display Management & Settings",
    "aff.adminSecDesc": "Configure global display switches, multi-entrance policies, and airport data",
    "aff.tabSettings": "Display settings",
    "aff.tabUnnamed": "Untitled {n}",
    "aff.pvTitle": "Live preview",
    "aff.jsonLabel": "Affiliate items content (JSON)",
    "aff.pvVisitor": "Visitor view",
    "aff.pvEmpty": "No recommendation items yet — click “+ Add item” above, or “Start from example”.",
    "aff.pvWhere": "This block appears on: {list}",
    "aff.pvOff": "Master switch is off — visitors see nothing.",
    "aff.whereLogin": "Login page",
    "aff.wherePortal": "Subscriber portal",
    "aff.whereNotice": "Notice page",
    "aff.btnDefaultTpl": "Start from example",
    "aff.grpBasic": "Basics",
    "aff.grpMark": "Badges",
    "aff.grpOffer": "Offer & highlights",
    "aff.edIdx": "Item {n} of {m}",
    "aff.couponCopied": "Coupon code copied to clipboard!",
    "aff.enableTitle": "Enable Showcase",
    "aff.enableDesc": "Global master switch for affiliate recommendation showcase",
    "aff.loginShowTitle": "Show on Login Page",
    "aff.loginShowDesc": "Display recommendation cards below login form",
    "aff.sideShowTitle": "Show in Top Navigation",
    "aff.sideShowDesc": "Keep dedicated 'Featured Airports' tab in top navigation bar",
    "aff.cfgTitle": "Block copy",
    "aff.titleLabel": "Showcase Title",
    "aff.titlePh": "Featured High-Speed Network Providers",
    "aff.titleHint": "Header text displayed above the recommendation list",
    "aff.subLabel": "Showcase Subtitle",
    "aff.subPh": "Dedicated IEPL / BGP routing with streaming and AI unlocking",
    "aff.subHint": "One-line description under the title; leave empty to hide the line entirely.",
    "aff.tabsAria": "Affiliate item tabs",
    "aff.itemsHint": "Custom fields: name, desc, url, badge, tag, price, coupon, discount, features[]",
    "aff.edRemoved": "Item removed",
    "aff.jsonInvalid": "The recommendation JSON is malformed. Save was blocked to avoid wiping the list.",
    "aff.itemIncomplete": "Item ",
    "aff.itemIncomplete2": " is missing a name or URL. Please complete it before saving.",
    "aff.btnAdd": "+ Add item",
    "aff.btnJson": "Advanced JSON",
    "aff.edName": "Name",
    "aff.edUrl": "Signup URL",
    "aff.edDesc": "Short description",
    "aff.edBadge": "Badge",
    "aff.edTag": "Tag",
    "aff.edPrice": "Price",
    "aff.edCoupon": "Coupon code",
    "aff.edDiscount": "Discount note",
    "aff.edFeatures": "Features (one per line)",
    "aff.edRemove": "Remove this item",
    "aff.edUp": "Move up",
    "aff.edDown": "Move down",
    "aff.edPhName": "e.g. Premium IEPL line",
    "aff.edPhUrl": "https://…",
    "aff.edPhDesc": "e.g. Gigabit at peak hours, instant 4K",
    "aff.edPhBadge": "e.g. Official pick",
    "aff.edPhTag": "e.g. IEPL",
    "aff.edPhPrice": "e.g. from $2/mo",
    "aff.edPhCoupon": "e.g. SUBGROUP88",
    "aff.edPhDiscount": "e.g. 12% off",
    "aff.edPhFeatures": "Gigabit at peak hours",
    "aff.tplIsDemo": "Template links point to example.com. Replace them with your own referral links before saving.",
    "social.title": "Project & Social",
    "social.desc": "Configure GitHub repository and Telegram community links with auto-completion",
    "social.linksTitle": "External Links (GitHub · Telegram)",
    "social.foldNote": "Login · Portal · Notice page",
    "social.ghLabel": "GitHub Username or URL",
    "social.ghPh": "${GITHUB_PROFILE} or username",
    "social.ghHint": "Enter username (e.g. ${AUTHOR_NAME}, auto-completed) or full repository URL",
    "social.tgLabel": "Telegram Username or URL",
    "social.tgPh": "${TELEGRAM_URL} or username",
    "social.linksSub": "Other links",
    "social.linksCap": "Up to 6",
    "social.addLink": "Add one",
    "social.linkNamePh": "Name (e.g. Blog)",
    "social.delLink": "Remove this link",
    "social.tgHint": "Enter username (e.g. ${AUTHOR_NAME}, auto-completed) or full channel/group link",
    "social.previewTitle": "Live Preview",
    "social.previewDesc": "These links appear only where visitors can see them — never in the admin console:",
    "social.resolved": "Resolved:",
    "social.previewLogin": "Login page footer",
    "social.previewVisitor": "Subscriber portal / notice page",
    "test.title": "Test & Debug Workbench",
    "test.desc": "Fetch upstream with current form values to preview node groups and traffic without saving",
    "test.btnRun": "Run Test",
    "test.btnRunTitle": "Run fetch and parse test with current form values",
    "test.btnRunDisabledTitle": "Please enter subscription URLs or manual nodes first",
    "test.note": "Used to verify upstream URLs, filter regexes, and grouping thresholds. Tests current unsaved values without modifying server configuration.",
    "test.emptyTitle": "No Test Results Yet",
    "test.emptyDesc": "Click 'Run Test' at the top right to start fetching upstream and preview group distribution",
    "test.fetching": "Fetching...",
    "test.loading": "Fetching upstream and parsing nodes...",
    "test.emptySourcesWarn": "Please enter subscription URLs or manual nodes first",
    "test.noSourcesConfigured": "No Subscription Sources Configured",
    "test.noSourcesDesc": "Go to 'Sources & Filter' to add upstream URLs or manual nodes before running test.",
    "test.allFailed": "All Upstreams Failed to Fetch",
    "test.allFailedDesc": "All {n} upstream sources failed. See the failure details below.",
    "test.noNodes": "Data Fetched, But No Nodes Parsed",
    "test.noNodesDesc": "Your filters might have excluded all nodes, or the upstream format is unsupported.",
    "test.successTitle": "Parsed Successfully",
    "test.successDesc": "Fetched and parsed {total} nodes across {groups} groups{failNote}.",
    "test.failedSourcesNote": " ({n} upstream sources failed)",
    "test.totalNodes": "Total Nodes",
    "test.trafficInfo": "Upstream Traffic Info",
    "test.trafficUsed": "Used",
    "test.trafficTotal": "Total",
    "test.trafficLeft": "Remaining",
    "test.trafficExpire": "Expires",
    "test.elapsed": "{ms} ms",
    "test.droppedTitle": "Dropped {n} incomplete node(s)",
    "test.droppedMissing": "missing {field}",
    "test.copyGroup": "Copy group subscription URL",
    "test.groupCopied": "Copied subscription URL for group '{g}'",
    "test.failedSources": "Failed Sources ({n})",
    "test.sizesTitle": "Output Sizes per Client Format",
    "test.tabNodes": "Node Explorer",
    "test.tabPreview": "Config Preview",
    "test.allGroups": "All Groups",
    "test.allProtos": "All Protocols",
    "test.searchPh": "Search node name, original name or host...",
    "test.nodeMatch": "Showing {n} of {total} nodes",
    "test.nodeNoMatch": "No nodes match the current filter",
    "test.nodeCapped": "Showing first {n} nodes",
    "test.copyCfg": "Copy",
    "test.dlCfg": "Download",
    "test.cfgCopied": "Copied {fmt} config",
    "test.cfgTruncated": "Preview truncated to first 64 KB",

    "toast.saved": "Configuration saved successfully",
    "toast.saving": "Saving...",
    "toast.saveFail": "Save failed: ",
    "toast.discarded": "Changes discarded",
    "toast.loadFail": "Load failed: ",
    "toast.importOk": "Imported successfully",
    "toast.importFail": "Import failed: ",
    "toast.copied": "Copied to clipboard",
    "toast.resetSecretOk": "Secret regenerated",
    "toast.updated": "Updated successfully",
    "toast.created": "Created successfully",
    "toast.deleted": "Deleted successfully",
    "toast.promptCopy": "Copy link:",
    "confirm.discard": "Discard all unsaved changes?",
    "confirm.logout": "You have unsaved changes. Log out anyway?",
    "preset.cleared": "Cleared ",
    "preset.applied": "Applied ",
    "preset.lbRules": "Clash rules",
    "preset.lbRegion": "Region table",
    "preset.lbInclude": "Include rules",
    "preset.lbExclude": "Exclude rules",
    "common.unknownError": "Unknown error",
    "beforeunload.msg": "You have unsaved changes. Leaving now will discard them."
  }
};

var LANG = (function(){
  try {
    var s = localStorage.getItem('subgroup_admin_lang') || localStorage.getItem('subgroup_lang');
    if (s === 'zh' || s === 'en') return s;
  } catch(e){}
  return (navigator.language || 'zh').toLowerCase().indexOf('zh') === 0 ? 'zh' : 'en';
})();

function T(k, fallback){
  var dict = I18N[LANG] || I18N.zh;
  var v = dict[k];
  if (v !== undefined) return v;
  var def = I18N.zh[k];
  return def !== undefined ? def : (fallback !== undefined ? fallback : k);
}
window.T = T;
window.I18N = I18N;

function applyLang(lang){
  if (lang) LANG = lang;
  try {
    localStorage.setItem('subgroup_admin_lang', LANG);
    localStorage.setItem('subgroup_lang', LANG);
  } catch(e){}
  document.documentElement.lang = LANG === 'zh' ? 'zh-CN' : 'en';

  document.querySelectorAll('[data-i18n]').forEach(function(el){
    var k = el.getAttribute('data-i18n');
    var v = T(k);
    if (v) el.textContent = v;
  });

  document.querySelectorAll('[data-i18n-ph]').forEach(function(el){
    var k = el.getAttribute('data-i18n-ph');
    var v = T(k);
    if (v) el.placeholder = v;
  });
/* aria-label is driven by the copy table too, for controls with no visible text to
 * reference (e.g. the textarea on the advanced JSON tab). */
  document.querySelectorAll('[data-i18n-al]').forEach(function(el){
    var v = T(el.getAttribute('data-i18n-al'));
    if (v) el.setAttribute('aria-label', v);
  });

  document.querySelectorAll('[data-i18n-title]').forEach(function(el){
    var k = el.getAttribute('data-i18n-title');
    var v = T(k);
    if (v) el.title = v;
  });

  /* Checked state of the language menu. aria-checked instead of a class — it carries both
   * the visual state and the accessibility semantics, so there is no second source of
   * truth to keep in sync. */
  document.querySelectorAll('.langpick-opt').forEach(function(b){
    b.setAttribute('aria-checked', b.getAttribute('data-lang') === LANG ? 'true' : 'false');
  });

  renderOverview();
/* Tab labels and preview copy come from T(), so they carry no data-i18n — tabs follow
 * the item name and the preview follows the admin copy. Redraw after the data-i18n pass. */
  affRenderTabs(readAffItems() || []);
  affSyncPanes();
  affRenderPreviews();
// Token strength text depends on the current input, so it must run after data-i18n
  renderTokenHint();
/* The next four blocks are JS-generated copy too, so data-i18n will not update them */
  affRenderItems(readAffItems() || []);
  if (_lastShares) renderShares(_lastShares);
  renderTokenWarning();
  renderSocialPreview();
/* Custom link rows are JS-generated, so placeholders and delete titles must follow the
 * language. Read the current edits first — a plain re-render would discard them. */
  renderCustomLinks(readCustomLinks());
  updateBtnTestState();
  if (typeof syncThemeLang === 'function') syncThemeLang(LANG);
  if (typeof syncSubTokenPeekUi === 'function') syncSubTokenPeekUi();
  if (typeof updateSourceCounters === 'function') updateSourceCounters();
  if (typeof validateRegexListField === 'function') {
    validateRegexListField('include', 'incStatus');
    validateRegexListField('exclude', 'excStatus');
  }
  if (typeof validateRegionField === 'function') validateRegionField();
  if (typeof syncAdminPeekLabels === 'function') syncAdminPeekLabels();
  if (window._lastTestResult) {
    renderTest(window._lastTestResult);
  }
}
window.applyLang = applyLang;

function val(id){ var el=$(id); if(!el) return ''; return el.type==='checkbox'?el.checked:el.value; }
function escapeHtml(s){ return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
function fmtBytes(n){ n=+n||0; if(n<1024) return n+' B'; if(n<1048576) return (n/1024).toFixed(1)+' KB'; return (n/1048576).toFixed(2)+' MB'; }

/* Is SUB_TOKEN / SESSION_SECRET still the sample placeholder? */
var PLACEHOLDER_SECRETS = [
  'change_me_sub_token','change_me','changeme','change-me','change_me_token',
  'replace_with_random_string','replace_with_a_random_string','replace_me','replace-me',
  'your_token_here','your-token-here','yourtokenhere',
  'sub_token','sub-token','subtoken','placeholder','todo'
];
function isWeakSecret(v){
  var s = String(v == null ? '' : v).trim().toLowerCase();
  if (!s) return true;
  return PLACEHOLDER_SECRETS.indexOf(s) >= 0;
}

function parseLines(v, splitComma){
  var s = String(v || '');
  var out = [], cur = '';
  for (var i = 0; i < s.length; i++){
    var code = s.charCodeAt(i);
    if (code === 13 || code === 10 || (splitComma && code === 44)){
      var t = cur.trim();
      if (t) out.push(t);
      cur = '';
    } else {
      cur += s.charAt(i);
    }
  }
  var last = cur.trim();
  if (last) out.push(last);
  return out;
}
function parseNormRules(v){
  return parseLines(v, false).map(function(line){
    return line.split(',').map(function(p){ return p.trim(); }).filter(Boolean).join(',');
  }).filter(Boolean);
}

var dirty=false;
var savedConfigSnapshot=null;

/* ---------- Public display config: social links + affiliate items ---------- */

/* Read the raw rows from the structured form without filtering. Add / remove / move
 * must use this: dropping half-filled rows here would make a row vanish right after
 * the user clicks "+ Add" and then "move down". */
function affReadDom(){
/* Each item is its own pane, so query from the panel root — panes are appended in
 * array order, so DOM order still equals item order. */
  var rows = affItemRows();
  var out = [];
  for (var i = 0; i < rows.length; i++){
    var row = rows[i];
    var get = function(k){
      var el = row.querySelector('[data-aff-field="' + k + '"]');
      return el ? String(el.value || '').trim() : '';
    };
    var it = { name: get('name'), desc: get('desc'), url: get('url') };
    ['badge', 'tag', 'price', 'coupon', 'discount'].forEach(function(k){ var v = get(k); if (v) it[k] = v; });
    var feats = parseLines(get('features'), false);
    if (feats.length) it.features = feats;
    out.push(it);
  }
  return out;
}

var AFF_MEANINGFUL = ['name', 'url', 'desc', 'badge', 'tag', 'price', 'coupon', 'discount', 'features'];

/* Single source of truth for affiliate items, used by collect() / getSnapshot(). */
function readAffItems(){
  if (!affJsonMode){
    return affReadDom().filter(function(it){
      for (var i = 0; i < AFF_MEANINGFUL.length; i++){
        var v = it[AFF_MEANINGFUL[i]];
        if (Array.isArray(v) ? v.length : v) return true;
      }
      return false;
    });
  }
  var ta = $('affItemsJson');
  if (!ta) return [];
  var raw = String(ta.value || '').trim();
  if (!raw) return [];
  try {
    var arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : null;
  } catch(e){ return null; }
}

function readSocialConfig(){
  return {
    github: normalizeSocialUrl(val('socialGithub'), 'github') || '${GITHUB_PROFILE}',
    telegram: normalizeSocialUrl(val('socialTelegram'), 'telegram') || '${TELEGRAM_URL}',
    links: readCustomLinks()
  };
}

function readAffConfig(){
  return {
    enabled: !!val('affEnabled'),
    showOnLogin: !!val('affShowOnLogin'),
    showOnSidebar: !!val('affShowOnSidebar'),
    title: String(val('affTitle')||'').trim() || '精选网络与优质节点',
    sub: String(val('affSub')||'').trim(),
    items: readAffItems()
  };
}

function getSnapshot(){
  var regRaw = String(val('regionTable') || '').trim();
  var reg = [];
  if (regRaw) {
    try { var parsed = JSON.parse(regRaw); reg = Array.isArray(parsed) ? parsed : regRaw; }
    catch(e){ reg = regRaw; }
  }
  var aff = readAffConfig();
  return JSON.stringify({
    sources: parseLines(val('sources'), true),
    manualNodes: parseLines(val('manualNodes'), false),
    name: String(val('name')||'').trim(),
    groupMin: +val('groupMin')||3,
    groupSubMin: +val('groupSubMin')||2,
    cacheTtl: +val('cacheTtl')||0,
    include: parseLines(val('include'), false),
    exclude: parseLines(val('exclude'), false),
    rules: parseNormRules(val('rules')),
    ua: String(val('ua')||'').trim(),
    rename: !!val('rename'),
    emoji: !!val('emoji'),
    keepName: !!val('keepName'),
    allowLan: !!val('allowLan'),
    mixedPort: +val('mixedPort')||7890,
    mode: String(segVal('modeSeg')||'rule'),
    subToken: String(val('subToken')||'').trim(),
    regionTable: reg,
// These two were missing, so editing "Project & social" or the affiliate config never
// set the unsaved-changes state — users believed the change was already saved.
    socialConfig: readSocialConfig(),
    affConfig: aff
  });
}
function checkDirty(){
  if (!savedConfigSnapshot) { dirty = false; }
  else { dirty = (getSnapshot() !== savedConfigSnapshot); }
  showDirty();
}
function showDirty(){
  if($('dirty')) $('dirty').classList.toggle('show', dirty);
  if($('saveActions')) $('saveActions').classList.toggle('show', dirty);
  if($('saveDock')) $('saveDock').classList.toggle('show', dirty);
  if(document.body && document.body.classList) document.body.classList.toggle('has-dirty', dirty);
}
function updateBtnTestState(){
  var btn = $('btnTest');
  if(!btn) return;
  var nSrc = parseLines(val('sources'), true).length;
  var nMnl = parseLines(val('manualNodes'), false).length;
/* aria-disabled rather than disabled: the button stays clickable so it can explain why */
  var blocked = (!nSrc && !nMnl);
  btn.setAttribute('aria-disabled', blocked ? 'true' : 'false');
  btn.classList.toggle('btn-disabled', blocked);
  btn.title = T(blocked ? 'test.btnRunDisabledTitle' : 'test.btnRunTitle');
}
var _tT;
function toast(msg,type){
  var el=$('toast'); if(!el) return;
  el.textContent=msg; el.className='show'+(type?' '+type:'');
  clearTimeout(_tT);
  _tT=setTimeout(function(){ el.className=''; },3200);
}
window.toast = toast;
var ICON_WARN='<svg class="nb-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.3 3.5L1.7 18a1.1 1.1 0 0 0 1 1.7h18.6a1.1 1.1 0 0 0 1-1.7L13.7 3.5a1.6 1.6 0 0 0-3.4 0z"/><path d="M12 9v5"/><circle cx="12" cy="17" r=".7" fill="currentColor" stroke="none"/></svg>';
var ICON_INFO='<svg class="nb-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.5"/><path d="M12 8v4"/><circle cx="12" cy="15.5" r=".7" fill="currentColor" stroke="none"/></svg>';
var ICON_CHECK_C='<svg class="nb-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.5"/><path d="M9 12l2 2 4-4"/></svg>';
var ICON_EDIT='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-6"/><path d="M18.5 2.5a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4z"/></svg>';

function switchTab(name){
  document.querySelectorAll('.tab').forEach(function(t){
    var on = t.getAttribute('data-tab') === name;
    t.classList.toggle('on', on);
    t.setAttribute('aria-selected', on ? 'true' : 'false');
// roving tabindex: only the active tab is in the Tab order; arrows move between tabs
    t.setAttribute('tabindex', on ? '0' : '-1');
/* On narrow screens the sidebar scrolls horizontally — switching to an off-screen tab
 * by keyboard or script must scroll it into view, or the user cannot see where they
 * are. block:nearest keeps the desktop (vertical) sidebar from scrolling needlessly. */
    if (on && t.scrollIntoView){
      try { t.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch(e){}
      if (typeof syncSideScroll === 'function') syncSideScroll();
    }
  });
  document.querySelectorAll('.panel').forEach(function(p){
    var on = p.getAttribute('data-panel') === name;
    p.classList.toggle('on', on);
    p.style.display = on ? 'flex' : 'none';
  });
  if (name === 'overview') renderOverview();
  if (name === 'share') { refreshShares(); renderSocialPreview(); }
  if (name === 'sources') { syncPresetButtons('include'); syncPresetButtons('exclude'); }
  if (name === 'backup') { syncPresetButtons('rules'); syncPresetButtons('regionTable'); }
/* The Affiliates pane is persistent (switching only toggles display), so only the
 * preview needs recomputing — other pages may have changed affTitle/affSub. */
  if (name === 'aff') { affSyncPanes(); affRenderPreviews(); }
}
window.switchTab = switchTab;

/* ---- Sidebar tab keyboard navigation (WAI-ARIA tabs pattern) ---- */
(function bindTabKeys(){
  var nav = $('side');
  if (!nav) return;
  nav.addEventListener('keydown', function(e){
    var key = e.key;
    if (key !== 'ArrowLeft' && key !== 'ArrowRight' && key !== 'ArrowUp' && key !== 'ArrowDown'
        && key !== 'Home' && key !== 'End') return;
// Only visible tabs count — the Affiliates tab may be hidden by its switch
    var list = [].filter.call(nav.querySelectorAll('.tab'), function(t){
      return t.style.display !== 'none';
    });
    if (list.length < 2) return;
    var cur = list.indexOf(document.activeElement);
    if (cur < 0) cur = list.findIndex(function(t){ return t.classList.contains('on'); });
    if (cur < 0) cur = 0;
    var next;
    if (key === 'Home') next = 0;
    else if (key === 'End') next = list.length - 1;
    else if (key === 'ArrowUp' || key === 'ArrowLeft') next = (cur - 1 + list.length) % list.length;
    else next = (cur + 1) % list.length;
    e.preventDefault();
    var target = list[next];
    switchTab(target.getAttribute('data-tab'));
    target.focus();
  });
})();

/* ---- Global delegated tab binding ---- */
document.addEventListener('click', function(e){
  var btn = e.target && e.target.closest ? e.target.closest('[data-tab]') : null;
  if(btn){
    e.preventDefault();
    var name = btn.getAttribute('data-tab');
    if(name) switchTab(name);
  }
});

/* ---- Segmented run-mode selector helpers ---- */
window.onModeChange = function(val){
  checkDirty();
  renderOverview();
};
function segVal(id){ var on=document.querySelector('#'+id+' .on'); return on?on.getAttribute('data-v'):''; }
function segSet(id,v){
  var s=$(id); if(!s) return;
  s.querySelectorAll('button').forEach(function(b){
    var on = b.getAttribute('data-v') === v;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
}
window.segVal = segVal; window.segSet = segSet;

function collect(extra){
  var srcArr = parseLines(val('sources'), true);
  var mnlArr = parseLines(val('manualNodes'), false);
  var ttlRaw = String(val('cacheTtl')).trim();
  var ttlNum = ttlRaw === '' ? 600 : parseInt(ttlRaw, 10);
  var ttlVal = (Number.isFinite(ttlNum) && ttlNum >= 0) ? ttlNum : 600;
  return Object.assign({
    sources:srcArr, manualNodes:mnlArr, name:val('name'),
    groupMin:+val('groupMin')||3, groupSubMin:+val('groupSubMin')||2, cacheTtl:ttlVal,
    include:val('include'), exclude:val('exclude'), rules:val('rules'), ua:val('ua'),
    rename:val('rename'), emoji:val('emoji'), keepName:val('keepName'), allowLan:val('allowLan'),
    mixedPort:+val('mixedPort')||7890, mode:segVal('modeSeg'), subToken:val('subToken'),
    regionTable:(function(){try{return JSON.parse(val('regionTable')||'[]');}catch(e){return [];}})(),
    socialConfig: readSocialConfig(),
    affConfig: readAffConfig()
  }, extra||{});
}

function fill(c){
  if(!c) return;
  ['sources','manualNodes','name','include','exclude','rules','ua','subToken'].forEach(function(k){
    if(c[k]!==undefined && $(k)) {
      $(k).value = Array.isArray(c[k]) ? c[k].join(String.fromCharCode(10)) : (c[k] || '');
    }
  });
  if(c.groupMin!==undefined && $('groupMin')) $('groupMin').value=c.groupMin;
  if(c.groupSubMin!==undefined && $('groupSubMin')) $('groupSubMin').value=c.groupSubMin;
  if(c.cacheTtl!==undefined && $('cacheTtl')) $('cacheTtl').value=c.cacheTtl;
  if(c.rename!==undefined && $('rename')) $('rename').checked=!!c.rename;
  if(c.emoji!==undefined && $('emoji')) $('emoji').checked=!!c.emoji;
  if(c.keepName!==undefined && $('keepName')) $('keepName').checked=!!c.keepName;
  if(c.allowLan!==undefined && $('allowLan')) $('allowLan').checked=!!c.allowLan;
  if(c.mixedPort!==undefined && $('mixedPort')) $('mixedPort').value=c.mixedPort||7890;
  if(c.mode!==undefined) segSet('modeSeg',c.mode||'rule');
// Evaluate the warning as soon as a token is typed — waiting for the Advanced tab means
// users who never open it stay unaware.
  renderTokenWarning();
  renderTokenHint();
  if(c.regionTable!==undefined && $('regionTable')) $('regionTable').value=Array.isArray(c.regionTable)&&c.regionTable.length?JSON.stringify(c.regionTable,null,2):'';
  var sc = c.socialConfig || {};
  var ghUrl = normalizeSocialUrl(sc.github, 'github') || '${GITHUB_PROFILE}';
  var tgUrl = normalizeSocialUrl(sc.telegram, 'telegram') || '${TELEGRAM_URL}';
  if($('socialGithub')) $('socialGithub').value = sc.github || '${GITHUB_PROFILE}';
  if($('socialTelegram')) $('socialTelegram').value = sc.telegram || '${TELEGRAM_URL}';
  renderCustomLinks(sc.links || []);
  renderSocialPreview();

  var ac = c.affConfig || {};
  if($('affEnabled')) $('affEnabled').checked = ac.enabled !== false;
  if($('affShowOnLogin')) $('affShowOnLogin').checked = ac.showOnLogin !== false;
  if($('affShowOnSidebar')) $('affShowOnSidebar').checked = ac.showOnSidebar !== false;
  if($('affTitle')) $('affTitle').value = ac.title || '精选网络与优质节点';
// An empty subtitle is valid (falls back to built-in copy), so || would be wrong here
  if($('affSub')) $('affSub').value = ac.sub || '';
// Feed both: the structured form renders the item panes, the JSON textarea holds an
// equivalent copy, so switching modes never shows an empty box.
  var acItems = Array.isArray(ac.items) ? ac.items : [];
  affJsonMode = false;
  affTab = 'set';                  // 载入配置后回到展示设置页, 不停留在上次的页签
  affRenderItems(acItems);         // 内部会一并刷新页签文字与三处预览
  if($('affItemsJson')) $('affItemsJson').value = JSON.stringify(acItems, null, 2);

// The Affiliates tab and its group heading hide together — hiding only the tab leaves
// an empty "Affiliates" heading that looks like a failed load.
  var affTabOn = !!(ac.enabled && ac.showOnSidebar !== false);
  if($('tab-aff')) $('tab-aff').style.display = affTabOn ? 'flex' : 'none';
  if($('sideHdAff')) $('sideHdAff').style.display = affTabOn ? '' : 'none';
// If the switch is turned off while on that page, fall back to the overview
  if(!affTabOn && $('tab-aff') && $('tab-aff').classList.contains('on')) switchTab('overview');
  var nSrc = Array.isArray(c.sources) ? c.sources.length : parseLines(c.sources, true).length;
  var nMnl = Array.isArray(c.manualNodes) ? c.manualNodes.length : parseLines(c.manualNodes, false).length;
  if($('nSources')) $('nSources').textContent=nSrc;
  if($('kpiSources')) $('kpiSources').textContent=nSrc;
  if($('kpiManual')) $('kpiManual').textContent=nMnl;
  if($('kpiCache')) $('kpiCache').textContent=(c.cacheTtl!==undefined&&c.cacheTtl!==null)?c.cacheTtl:0;
  if(typeof updateSourceCounters === 'function') updateSourceCounters();
  if(typeof validateRegexListField === 'function') {
    validateRegexListField('include', 'incStatus');
    validateRegexListField('exclude', 'excStatus');
  }
  if(typeof validateRegionField === 'function') validateRegionField();
  if(typeof syncPresetButtons === 'function'){
    ['include', 'exclude', 'rules', 'regionTable'].forEach(syncPresetButtons);
  }
  renderOverview(c); savedConfigSnapshot=getSnapshot(); dirty=false; showDirty();
  updateBtnTestState();
}

function renderOverview(c){
  var cfg=typeof c==='object'&&c!==null?c:collect({});
  var tok=($('subToken')?$('subToken').value:'').trim();
  var tokWeak=isWeakSecret(tok);
  var chips=$('chips');
  if(chips){
    chips.innerHTML='';
    var base = tokWeak ? '' : (location.origin+'/?token='+encodeURIComponent(tok));
    var cpIco='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="8.5" y="8.5" width="12" height="12" rx="2.5"/><path d="M15.5 8.5v-2a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2"/></svg>';
    var chipDefs = [
      {k:'ov.chipAuto', q:''},
      {k:'ov.chipClash', q:'format=clash'},
      {k:'ov.chipSingbox', q:'format=singbox'},
      {k:'ov.chipBase64', q:'format=base64'},
      {k:'ov.chipRaw', q:'format=raw'}
    ];
    chipDefs.forEach(function(f){
      var label = T(f.k);
      var url = base ? (base + (f.q ? '&'+f.q : '')) : '';
      var btn = document.createElement('button');
      btn.className = 'chip';
      btn.innerHTML = cpIco + '<span>' + escapeHtml(label) + '</span>';
      btn.title = url || T('ov.noTokenWarn');
      btn.addEventListener('click', function(e){
        e.preventDefault();
        var curTok = ($('subToken')?$('subToken').value:'').trim();
        if(isWeakSecret(curTok)) {
          toast(T('ov.noTokenWarn'), 'warn');
          switchTab('advanced');
          if($('subToken')) $('subToken').focus();
          return;
        }
        var curUrl = location.origin + '/?token=' + encodeURIComponent(curTok) + (f.q ? '&'+f.q : '');
        if(navigator.clipboard && navigator.clipboard.writeText){
          navigator.clipboard.writeText(curUrl).then(function(){
            btn.classList.add('copied');
            var oldSpan = btn.querySelector('span');
            var origTxt = oldSpan ? oldSpan.textContent : '';
            if(oldSpan) oldSpan.textContent = T('ov.copied');
            setTimeout(function(){
              btn.classList.remove('copied');
              if(oldSpan) oldSpan.textContent = origTxt;
            }, 1500);
          }, function(){ prompt(T('toast.promptCopy'), curUrl); });
        } else { prompt(T('toast.promptCopy'), curUrl); }
      });
      chips.appendChild(btn);
    });
/* chipsHint only touches the text node, never innerHTML — a full rewrite would wipe
 * the children and stop this row from updating on a language switch. The data-i18n key
 * is swapped to the one actually in effect so applyLang() keeps it correct. */
    if($('chipsHintTx')){
      var hintKey = tokWeak ? 'ov.noTokenWarn' : 'ov.formatsNote';
      $('chipsHintTx').setAttribute('data-i18n', hintKey);
      $('chipsHintTx').textContent = T(hintKey);
      if($('chipsHint')) $('chipsHint').setAttribute('class', 'hint-tx' + (tokWeak ? ' warn' : ''));
    }
  }

  var sl=$('statusList');
  if(sl){
    sl.innerHTML='';
    var nSrc = Array.isArray(cfg.sources) ? cfg.sources.length : parseLines(cfg.sources, true).length;
    var nMnl = Array.isArray(cfg.manualNodes) ? cfg.manualNodes.length : parseLines(cfg.manualNodes, false).length;
    var srcLabel = T('ov.none');
    if (nSrc || nMnl) {
      var parts = [];
      if (nSrc) parts.push(T(nSrc === 1 ? 'ov.nSubs1' : 'ov.nSubs').replace('{n}', nSrc));
      if (nMnl) parts.push(T(nMnl === 1 ? 'ov.nManual1' : 'ov.nManual').replace('{n}', nMnl));
      srcLabel = parts.join(' · ');
    }
// Must test tokWeak, not tok: a placeholder is a non-empty string, so tok would pass.
    [{dot:tokWeak?'warn':'ok',tx:T('ov.tokenStat'),v:tokWeak?T('ov.tokMissing'):T('ov.tokReady')},
     {dot:(nSrc||nMnl)?'ok':'warn',tx:T('ov.sourcesStat'),v:srcLabel},
     {dot:'none',tx:T('ov.cacheStat'),v:cfg.cacheTtl?cfg.cacheTtl+'s':T('ov.noCache')},
     {dot:'none',tx:T('ov.portStat'),v:cfg.mixedPort||7890}].forEach(function(r){
      var row=document.createElement('div'); row.className='stat-row';
      row.innerHTML='<span class="stat-dot '+r.dot+'"></span><span class="stat-tx">'+escapeHtml(String(r.tx))+'</span><span class="stat-v">'+escapeHtml(String(r.v))+'</span>';
      sl.appendChild(row);
    });
  }

/* Overview displays runtime status and subscription links; previews live on the Affiliates page. */

  var sum=$('summary');
  if(sum){
    sum.innerHTML='';
    var modeMap = { global: T('ov.globalMode'), direct: T('ov.directMode'), rule: T('ov.ruleMode') };
    [{k:T('grp.nameLabel'),v:cfg.name||'SubGroup'},
     {k:T('grp.cacheLabel'),v:cfg.cacheTtl?cfg.cacheTtl+T('kpi.sec'):T('ov.noCache')},
     {k:T('grp.groupMinLabel'),v:cfg.groupMin||3},
     {k:T('grp.groupSubMinLabel'),v:cfg.groupSubMin||2},
     {k:T('grp.renameTitle'),v:cfg.rename?T('ov.enabled'):T('ov.disabled')},
     {k:T('grp.emojiTitle'),v:cfg.emoji?T('ov.enabled'):T('ov.disabled')},
     {k:T('grp.keepNameTitle'),v:cfg.keepName?T('ov.enabled'):T('ov.disabled')},
     {k:T('adv.mixedPort'),v:cfg.mixedPort||7890},
     {k:T('adv.modeLabel'),v:modeMap[cfg.mode]||T('ov.ruleMode')},
     {k:T('adv.allowLanTitle'),v:cfg.allowLan?T('ov.enabled'):T('ov.disabled')}].forEach(function(item){
      var d=document.createElement('div'); d.className='sm-item';
      d.innerHTML='<span>'+escapeHtml(item.k)+'</span><b>'+escapeHtml(String(item.v))+'</b>';
      sum.appendChild(d);
    });
  }
}

/* Server error text is Chinese; prefer the localized string when a code is present. */
function errText(d){
  if (d && d.code){ var k='err.'+d.code, m=T(k); if (m && m!==k) return m; }
  return (d && d.error) || "";
}
async function api(method, body){
  var opt={method:method,headers:{'Content-Type':'application/json'}};
  if(body!==undefined&&method!=='GET') opt.body=JSON.stringify(body);
  var r = await fetch("/admin/api", opt);
  var tx = await r.text();
  var d = null;
  try { d = JSON.parse(tx); } catch(e) { d = tx; }
  if (!r.ok) throw new Error(errText(d) || tx);
  return d;
}

function parseUserInfoFields(raw){
  if (!raw || typeof raw !== 'string') return null;
  var map = {};
  var matched = false;
  raw.split(';').forEach(function(part){
    var m = part.trim().match(/^([a-zA-Z]+)\\s*=\\s*(\\d+)$/);
    if (m) { map[m[1].toLowerCase()] = Number(m[2]); matched = true; }
  });
  return matched ? map : null;
}

function renderTest(res){
  window._lastTestResult = res;
  var box=$("testResult");
  if (!box) return;
  if (!res.ok){
    box.innerHTML = '<div class="note-box err">' + ICON_WARN +
      '<div><b>' + escapeHtml(T("toast.saveFail", "测试未执行")) + '</b><p>' + escapeHtml(res.error || T("common.unknownError")) + '</p></div></div>';
    return;
  }
  var h = "", i;
  var nSrc = parseLines(val("sources"), true).length;
  var nManual = parseLines(val("manualNodes"), false).length;
  var failed = res.fetchErrors || [];
  var dropped = res.droppedSample || [];
  var dropCnt = typeof res.droppedCount === 'number' ? res.droppedCount : dropped.length;
  var cpIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="8.5" y="8.5" width="12" height="12" rx="2.5"/><path d="M15.5 8.5v-2a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2"/></svg>';

  if (!res.total){
    if (!nSrc && !nManual){
      h += '<div class="note-box">' + ICON_INFO +
        '<div><b>' + escapeHtml(T("test.noSourcesConfigured")) + '</b><p>' + escapeHtml(T("test.noSourcesDesc")) + '</p></div></div>';
    } else if (failed.length && failed.length >= nSrc){
      h += '<div class="note-box err">' + ICON_WARN +
        '<div><b>' + escapeHtml(T("test.allFailed")) + '</b><p>' + escapeHtml(T("test.allFailedDesc").replace('{n}', nSrc)) + '</p></div></div>';
    } else {
      h += '<div class="note-box warn">' + ICON_WARN +
        '<div><b>' + escapeHtml(T("test.noNodes")) + '</b><p>' + escapeHtml(T("test.noNodesDesc")) + '</p></div></div>';
    }
  } else {
    var max = 1;
    for (i = 0; i < res.groups.length; i++) if (res.groups[i].count > max) max = res.groups[i].count;
    var failNote = failed.length ? T("test.failedSourcesNote").replace('{n}', failed.length) : '';
    var succDesc = T("test.successDesc").replace('{total}', res.total).replace('{groups}', res.groups.length).replace('{failNote}', failNote);
    if (typeof res.elapsedMs === 'number') {
      succDesc += ' · ' + T("test.elapsed").replace('{ms}', String(res.elapsedMs));
    }
    h += '<div class="note-box ok">' + ICON_CHECK_C +
      '<div><b>' + escapeHtml(T("test.successTitle")) + '</b><p>' + escapeHtml(succDesc) + '</p></div></div>';
    h += '<div class="stats"><div class="stat"><b>' + res.total + '</b><span>' + escapeHtml(T("test.totalNodes")) + '</span></div>';
    for (i = 0; i < res.groups.length; i++){
      h += '<div class="stat"><b>' + res.groups[i].count + '</b><span>' + escapeHtml(res.groups[i].label) + '</span></div>';
    }
    h += '</div><div class="bars-wrap">';
    for (i = 0; i < res.groups.length; i++){
      var gLabel = res.groups[i].label;
      var w = Math.round(res.groups[i].count / max * 100);
      h += '<div class="grp"><span class="gname">' + escapeHtml(gLabel) +
        '</span><span class="gtrack"><span class="gbar" style="width:' + w + '%"></span></span>' +
        '<span class="gcnt">' + res.groups[i].count + '</span>' +
        '<button type="button" class="gcopy" data-group="' + escapeHtml(gLabel) + '" title="' + escapeHtml(T("test.copyGroup")) + '" aria-label="' + escapeHtml(T("test.copyGroup")) + '">' + cpIcon + '</button></div>';
    }
    h += '</div>';
  }

  if (res.userInfo){
    var ui = parseUserInfoFields(res.userInfo);
    h += '<div class="res-sec"><div class="res-t">' + escapeHtml(T("test.trafficInfo")) + '</div>';
    if (ui && (ui.total || ui.upload || ui.download)) {
      var used = (ui.upload || 0) + (ui.download || 0);
      var left = ui.total ? Math.max(0, ui.total - used) : 0;
      h += '<div class="ti-grid">';
      h += '<div class="ti-item"><span>' + escapeHtml(T("test.trafficUsed")) + '</span><b>' + fmtBytes(used) + '</b></div>';
      if (ui.total) {
        h += '<div class="ti-item"><span>' + escapeHtml(T("test.trafficTotal")) + '</span><b>' + fmtBytes(ui.total) + '</b></div>';
        h += '<div class="ti-item"><span>' + escapeHtml(T("test.trafficLeft")) + '</span><b>' + fmtBytes(left) + '</b></div>';
      }
      if (ui.expire) {
        var ed = new Date(ui.expire * 1000);
        var expTxt = isNaN(ed.getTime()) ? String(ui.expire) : ed.toLocaleDateString(LANG === 'en' ? 'en-US' : 'zh-CN');
        h += '<div class="ti-item"><span>' + escapeHtml(T("test.trafficExpire")) + '</span><b>' + escapeHtml(expTxt) + '</b></div>';
      }
      h += '</div>';
    } else {
      h += '<div class="fmts">' + escapeHtml(res.userInfo) + '</div>';
    }
    h += '</div>';
  }
  if (dropCnt > 0){
    h += '<div class="res-sec"><div class="res-t">' + escapeHtml(T("test.droppedTitle").replace('{n}', String(dropCnt))) + '</div>';
    if (dropped.length){
      h += '<ul class="drop-list">';
      for (var d = 0; d < dropped.length; d++){
        var dn = dropped[d].name || dropped[d].type || '-';
        var dm = T("test.droppedMissing").replace('{field}', dropped[d].missing || '?');
        h += '<li><b>' + escapeHtml(dn) + '</b><code>' + escapeHtml((dropped[d].type || '') + ' · ' + dm) + '</code></li>';
      }
      h += '</ul>';
    }
    h += '</div>';
  }
  if (failed.length){
    h += '<div class="res-sec"><div class="res-t bad">' + escapeHtml(T("test.failedSources").replace('{n}', failed.length)) + '</div><ul class="err-list">';
    for (var k = 0; k < failed.length; k++){
      h += '<li><code>' + escapeHtml(failed[k].url) + '</code><span>' +
        escapeHtml(failed[k].error) + '</span></li>';
    }
    h += '</ul></div>';
  }
  if (res.total){
    var fm = res.formats || {};
    h += '<div class="res-sec"><div class="res-t">' + escapeHtml(T("test.sizesTitle")) + '</div><div class="size-row">' +
      '<span><b>' + fmtBytes(fm.clash) + '</b>Clash</span>' +
      '<span><b>' + fmtBytes(fm.base64) + '</b>Base64</span>' +
      '<span><b>' + fmtBytes(fm.singbox) + '</b>sing-box</span>' +
      '<span><b>' + fmtBytes(fm.raw) + '</b>Raw</span>' +
      '</div></div>';
  }
  var inspNodes = Array.isArray(res.nodes) ? res.nodes : [];
  var inspPreviews = (res.previews && typeof res.previews === 'object') ? res.previews : {};
  var inspTrunc = (res.previewTruncated && typeof res.previewTruncated === 'object') ? res.previewTruncated : {};
  var hasInsp = res.total > 0 && (inspNodes.length > 0 || Object.keys(inspPreviews).length > 0);
  if (hasInsp){
    var gOpts = '<option value="">' + escapeHtml(T('test.allGroups')) + '</option>';
    var pSeen = {};
    var pList = [];
    for (i = 0; i < res.groups.length; i++){
      var gl = res.groups[i].label;
      gOpts += '<option value="' + escapeHtml(gl) + '">' + escapeHtml(gl) + ' (' + res.groups[i].count + ')</option>';
    }
    for (i = 0; i < inspNodes.length; i++){
      var pt = String(inspNodes[i].type || '').toLowerCase();
      if (pt && !pSeen[pt]) { pSeen[pt] = true; pList.push(pt); }
    }
    pList.sort();
    var pOpts = '<option value="">' + escapeHtml(T('test.allProtos')) + '</option>';
    for (i = 0; i < pList.length; i++){
      pOpts += '<option value="' + escapeHtml(pList[i]) + '">' + escapeHtml(pList[i].toUpperCase()) + '</option>';
    }
    h += '<div class="test-insp">' +
      '<div class="test-insp-hd">' +
        '<div class="test-subtabs">' +
          '<button type="button" class="test-subtab on" data-insp="nodes">' + escapeHtml(T('test.tabNodes')) + '</button>' +
          '<button type="button" class="test-subtab" data-insp="preview">' + escapeHtml(T('test.tabPreview')) + '</button>' +
        '</div>' +
        '<span class="node-cnt" id="testNodeCount"></span>' +
      '</div>' +
      '<div data-insp-pane="nodes">' +
        '<div class="node-tools">' +
          '<select id="testNodeGroup" aria-label="' + escapeHtml(T('test.allGroups')) + '">' + gOpts + '</select>' +
          '<select id="testNodeProto" aria-label="' + escapeHtml(T('test.allProtos')) + '">' + pOpts + '</select>' +
          '<input type="search" id="testNodeSearch" placeholder="' + escapeHtml(T('test.searchPh')) + '" aria-label="' + escapeHtml(T('test.searchPh')) + '">' +
        '</div>' +
        '<div class="node-list" id="testNodeList"></div>' +
      '</div>' +
      '<div data-insp-pane="preview" style="display:none">' +
        '<div class="cfg-tools">' +
          '<div class="test-subtabs">' +
            '<button type="button" class="test-subtab on" data-cfg-fmt="clash">Clash YAML</button>' +
            '<button type="button" class="test-subtab" data-cfg-fmt="singbox">Sing-box</button>' +
            '<button type="button" class="test-subtab" data-cfg-fmt="base64">Base64</button>' +
            '<button type="button" class="test-subtab" data-cfg-fmt="raw">Raw</button>' +
          '</div>' +
          '<div class="cfg-tools-acts">' +
            '<button type="button" class="btn soft sm" id="btnTestCopyCfg">' + escapeHtml(T('test.copyCfg')) + '</button>' +
            '<button type="button" class="btn soft sm" id="btnTestDlCfg">' + escapeHtml(T('test.dlCfg')) + '</button>' +
          '</div>' +
        '</div>' +
        '<div class="cfg-trunc" id="testCfgTrunc" style="display:none">' + escapeHtml(T('test.cfgTruncated')) + '</div>' +
        '<pre class="cfg-pre" id="testCfgPre"></pre>' +
      '</div>' +
    '</div>';
  }
  box.innerHTML = h;
  box.querySelectorAll('.gcopy').forEach(function(btn){
    btn.addEventListener('click', function(){
      var curTok = ($('subToken') ? $('subToken').value : '').trim();
      if (isWeakSecret(curTok)){
        toast(T('ov.noTokenWarn'), 'warn');
        switchTab('advanced');
        if ($('subToken') && $('subToken').focus) $('subToken').focus();
        return;
      }
      var g = btn.getAttribute('data-group') || '';
      var u = location.origin + '/?token=' + encodeURIComponent(curTok) + '&group=' + encodeURIComponent(g);
      var msg = T('test.groupCopied').replace('{g}', g);
      if (navigator.clipboard && navigator.clipboard.writeText){
        navigator.clipboard.writeText(u).then(function(){ toast(msg, 'ok'); }, function(){ prompt(T('toast.promptCopy'), u); });
      } else { prompt(T('toast.promptCopy'), u); }
    });
  });
  if (hasInsp){
    var selG = box.querySelector('#testNodeGroup');
    var selP = box.querySelector('#testNodeProto');
    var inpQ = box.querySelector('#testNodeSearch');
    var listEl = box.querySelector('#testNodeList');
    var cntEl = box.querySelector('#testNodeCount');
    var cfgPre = box.querySelector('#testCfgPre');
    var cfgTrunc = box.querySelector('#testCfgTrunc');
    var curCfgFmt = 'clash';
    var totalNum = typeof res.nodesTotal === 'number' ? res.nodesTotal : inspNodes.length;
    function renderNodeRows(){
      if (!listEl) return;
      var gf = selG ? selG.value : '';
      var pf = selP ? selP.value : '';
      var qf = inpQ ? String(inpQ.value || '').trim().toLowerCase() : '';
      var rows = [];
      for (var ri = 0; ri < inspNodes.length; ri++){
        var nd = inspNodes[ri];
        if (gf && nd.group !== gf) continue;
        if (pf && String(nd.type || '').toLowerCase() !== pf) continue;
        if (qf){
          var hay = ((nd.name || '') + ' ' + (nd.orig || '') + ' ' + (nd.server || '') + ' ' + (nd.type || '') + ' ' + (nd.group || '')).toLowerCase();
          if (hay.indexOf(qf) < 0) continue;
        }
        var sub = (nd.orig && nd.orig !== nd.name) ? ('<span>' + escapeHtml(nd.orig) + '</span>') : '';
        rows.push('<div class="node-row">' +
          '<span class="node-proto">' + escapeHtml(String(nd.type || '?')) + '</span>' +
          '<div class="node-main"><b>' + escapeHtml(nd.name || '-') + '</b>' + sub + '</div>' +
          '<div class="node-meta"><span class="node-grp">' + escapeHtml(nd.group || '-') + '</span>' +
          '<span class="node-ep">' + escapeHtml((nd.server || '') + (nd.port ? (':' + nd.port) : '')) + '</span></div>' +
        '</div>');
      }
      if (!rows.length){
        listEl.innerHTML = '<div class="node-empty">' + escapeHtml(T('test.nodeNoMatch')) + '</div>';
      } else {
        listEl.innerHTML = rows.join('');
      }
      if (cntEl){
        var cTxt = T('test.nodeMatch').replace('{n}', String(rows.length)).replace('{total}', String(totalNum));
        if (totalNum > inspNodes.length) cTxt += ' · ' + T('test.nodeCapped').replace('{n}', String(inspNodes.length));
        cntEl.textContent = cTxt;
      }
    }
    function renderCfgPreview(){
      if (!cfgPre) return;
      cfgPre.textContent = String(inspPreviews[curCfgFmt] || '');
      if (cfgTrunc) cfgTrunc.style.display = inspTrunc[curCfgFmt] ? '' : 'none';
    }
    if (selG) selG.addEventListener('change', renderNodeRows);
    if (selP) selP.addEventListener('change', renderNodeRows);
    if (inpQ) inpQ.addEventListener('input', renderNodeRows);
    box.querySelectorAll('[data-insp]').forEach(function(tab){
      tab.addEventListener('click', function(){
        var target = tab.getAttribute('data-insp');
        box.querySelectorAll('[data-insp]').forEach(function(x){ x.classList.toggle('on', x === tab); });
        box.querySelectorAll('[data-insp-pane]').forEach(function(p){
          p.style.display = (p.getAttribute('data-insp-pane') === target) ? '' : 'none';
        });
        if (target === 'preview') renderCfgPreview();
      });
    });
    box.querySelectorAll('[data-cfg-fmt]').forEach(function(fb){
      fb.addEventListener('click', function(){
        curCfgFmt = fb.getAttribute('data-cfg-fmt') || 'clash';
        box.querySelectorAll('[data-cfg-fmt]').forEach(function(x){ x.classList.toggle('on', x === fb); });
        renderCfgPreview();
      });
    });
    var btnCopyCfg = box.querySelector('#btnTestCopyCfg');
    if (btnCopyCfg) btnCopyCfg.addEventListener('click', function(){
      var txt = String(inspPreviews[curCfgFmt] || '');
      var msg = T('test.cfgCopied').replace('{fmt}', curCfgFmt.toUpperCase());
      if (navigator.clipboard && navigator.clipboard.writeText){
        navigator.clipboard.writeText(txt).then(function(){ toast(msg, 'ok'); }, function(){ prompt(T('toast.promptCopy'), txt); });
      } else { prompt(T('toast.promptCopy'), txt); }
    });
    var btnDlCfg = box.querySelector('#btnTestDlCfg');
    if (btnDlCfg) btnDlCfg.addEventListener('click', function(){
      var txt = String(inspPreviews[curCfgFmt] || '');
      var extMap = { clash: '.yaml', singbox: '.json', base64: '.txt', raw: '.txt' };
      var mimeMap = { clash: 'text/yaml;charset=utf-8', singbox: 'application/json;charset=utf-8', base64: 'text/plain;charset=utf-8', raw: 'text/plain;charset=utf-8' };
      var baseName = (val('name') || 'SubGroup').trim().replace(/[^a-zA-Z0-9._-]+/g, '-');
      var fn = baseName + '-' + curCfgFmt + (extMap[curCfgFmt] || '.txt');
      try {
        var blob = new Blob([txt], { type: mimeMap[curCfgFmt] || 'text/plain;charset=utf-8' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url; a.download = fn;
        document.body.appendChild(a); a.click();
        setTimeout(function(){ URL.revokeObjectURL(url); if (a.parentNode) a.parentNode.removeChild(a); }, 100);
      } catch(e){ toast(T('toast.saveFail') + e.message, 'err'); }
    });
    renderNodeRows();
    renderCfgPreview();
  }
}

if($("btnTest")) $("btnTest").addEventListener("click", async function(){
  var nSrc = parseLines(val('sources'), true).length;
  var nMnl = parseLines(val('manualNodes'), false).length;
  if (!nSrc && !nMnl) {
    toast(T('test.emptySourcesWarn'), 'warn');
    switchTab('sources');
    if ($('sources')) $('sources').focus();
    return;
  }
  var btn = this, box = $("testResult"), html = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = '<span class="spin"></span>' + escapeHtml(T('test.fetching'));
  box.innerHTML = '<div class="loading"><span class="spinner"></span>' + escapeHtml(T('test.loading')) + '</div>';
  try { renderTest(await api("POST", collect({_test: true}))); }
  catch(e){
    box.innerHTML = '<div class="note-box err">' + ICON_WARN +
      '<div><b>' + escapeHtml(T('toast.saveFail', '请求失败')) + '</b><p>' + escapeHtml(e.message) + '</p></div></div>';
  }
  btn.disabled = false;
  btn.innerHTML = html;
});

async function reloadConfig(){
  if (dirty && !window.confirm(T("confirm.discard"))) return;
  try { fill(await api("GET")); toast(T("toast.discarded"), "ok"); }
  catch(e){ toast(T("toast.loadFail") + e.message, "err"); }
}

if($("btnSave")) $("btnSave").addEventListener("click", async function(){
  var btn = this;
  var newSub = val("subToken").trim();
  /* Validate affiliate items before saving so malformed JSON cannot silently overwrite the list. */
  var items = readAffItems();
  if (items === null){
    toast(T('aff.jsonInvalid'), 'err');
    if ($('affItemsJson')) $('affItemsJson').focus();
    return;
  }
  var regRaw = val("regionTable").trim();
  if (regRaw) {
    var regParsed = null;
    try { regParsed = JSON.parse(regRaw); } catch(e) { regParsed = null; }
    var regOk = Array.isArray(regParsed) && regParsed.every(function(it){
      return it && typeof it.name === 'string' && it.name.trim() && Array.isArray(it.keys);
    });
    if (!regOk) {
      toast(T('bak.regionInvalid'), 'err');
      if ($('regionTable') && $('regionTable').focus) $('regionTable').focus();
      return;
    }
  }
  var bad = -1;
  for (var bi=0; bi<items.length; bi++){
    var it = items[bi];
    if (!it || typeof it !== 'object' || !it.name || !it.url){ bad = bi; break; }
  }
  if (bad >= 0){ toast(T('aff.itemIncomplete', '第 ') + (bad+1) + T('aff.itemIncomplete2', ' 条推荐缺少名称或链接'), 'err'); return; }
  var html = btn.innerHTML;
  btn.innerHTML = '<span class="spin"></span>' + escapeHtml(T('toast.saving', '保存中…')); btn.disabled = true;
  try {
    var payload = collect({});
    if (!newSub) { delete payload.subToken; } else { payload.subToken = newSub; }
    await api("POST", payload);
    savedConfigSnapshot = getSnapshot();
    dirty = false; showDirty(); toast(T("toast.saved"), "ok");
    try { fill(await api("GET")); } catch(e) { /* ignore */ }
  }
  catch(e){ toast(T("toast.saveFail") + e.message, "err"); }
  finally { btn.innerHTML = html; btn.disabled = false; }
});

if($("btnReload")) $("btnReload").addEventListener("click", reloadConfig);
if($("btnLogout")) $("btnLogout").addEventListener("click", async function(e){
  e.preventDefault();
  if (dirty && !window.confirm(T("confirm.logout"))) return;
  try { await api("POST", { _action: "admin-logout" }); } catch(e){}
  location.href = "/admin";
});

(function bindDirty(){
  var ids = ["sources","manualNodes","name","groupMin","groupSubMin","cacheTtl","include","exclude","rules","ua","rename","emoji","keepName","allowLan","mixedPort","subToken","regionTable","socialGithub","socialTelegram","affEnabled","affShowOnLogin","affShowOnSidebar","affTitle","affSub","affItemsJson"];
  for (var i = 0; i < ids.length; i++){
    (function(id){
      var el = $(id);
      if (!el) return;
      var mark = function(){
        checkDirty();
        if (id === 'sources' || id === 'manualNodes') {
          updateBtnTestState();
          updateSourceCounters();
        }
        if (id === 'include') validateRegexListField('include', 'incStatus');
        if (id === 'exclude') validateRegexListField('exclude', 'excStatus');
        if (id === 'regionTable') validateRegionField();
      };
      el.addEventListener("input", mark);
      el.addEventListener("change", mark);
    })(ids[i]);
  }
// Item editors are generated dynamically; one delegated listener covers the whole panel
  var affPaneBox = $('affItemPanes');
  if (affPaneBox){
    var affT = 0;
    var onAffEdit = function(e){
      checkDirty();
/* Tab labels follow the item name live, but the DOM must NOT be rebuilt — that would
 * replace the input being typed into and lose the caret. So only the text changes. */
      if (e && e.target && e.target.getAttribute && e.target.getAttribute('data-aff-field') === 'name') affSyncTabLabels();
      if (affT) clearTimeout(affT);
      affT = setTimeout(function(){ affT = 0; affRenderPreviews(); }, 250);
    };
    affPaneBox.addEventListener("input", onAffEdit);
    affPaneBox.addEventListener("change", onAffEdit);
  }
// Title and subtitle are the exception: syncing them is a couple of innerHTML writes, no
// item DOM rebuild, and the banner is exactly what the user wants to see update live.
  var onAffHead = function(){ affRenderPreviews(); checkDirty(); };
  ['affTitle','affSub'].forEach(function(id){
    var el = $(id);
    if (!el) return;
    el.addEventListener('input', onAffHead);
    el.addEventListener('change', onAffHead);
  });
// Same on the JSON tab: refresh the preview while typing. Broken JSON leaves the
// preview empty instead of throwing — it must not interrupt typing.
  var affJsonTa = $('affItemsJson');
  if (affJsonTa){
    var affJT = 0;
    var onJsonEdit = function(){
      checkDirty();
      if (affJT) clearTimeout(affJT);
      affJT = setTimeout(function(){ affJT = 0; affRenderPreviews(); }, 250);
    };
    affJsonTa.addEventListener("input", onJsonEdit);
  }
  var live = ["sources","manualNodes","include","exclude","name","cacheTtl",
              "groupMin","groupSubMin","mixedPort","subToken","rename","emoji","keepName","allowLan"];
  for (var k = 0; k < live.length; k++){
    var el = $(live[k]);
    if (!el) continue;
// Recompute the token warning and strength hint together, so edits give instant feedback
    el.addEventListener("input", function(){ renderOverview(); renderTokenWarning(); renderTokenHint(); });
    el.addEventListener("change", function(){ renderOverview(); renderTokenWarning(); renderTokenHint(); });
  }
})();

document.addEventListener("keydown", function(e){
  if ((e.ctrlKey || e.metaKey) && e.key === "s"){ e.preventDefault(); if($("btnSave")) $("btnSave").click(); }
});

/* ---------- Unsaved-changes guard ---------- */
window.addEventListener("beforeunload", function(e){
  if (dirty) {
    var msg = T("beforeunload.msg");
    e.preventDefault();
    e.returnValue = msg;
    return msg;
  }
});

/* ---------- Import / export ---------- */
function download(name, content, type){
  var blob = new Blob([content], { type: type || "application/json" });
  var u = URL.createObjectURL(blob);
  var a = document.createElement("a");
  a.href = u; a.download = name; document.body.appendChild(a);
  a.click(); setTimeout(function(){ document.body.removeChild(a); URL.revokeObjectURL(u); }, 100);
}
if($("btnExport")) $("btnExport").addEventListener("click", async function(){
  try {
    var c = await api("GET");
    download("subgroup-config.json", JSON.stringify(c, null, 2), "application/json");
    toast(T("imp.exported"), "ok");
  } catch(e){ toast(T("imp.exportFail") + e.message, "err"); }
});

// ---- All preset buttons are exposed on window for inline HTML onclick ----
var rulePresets = {
  "standard": ["GEOIP,CN,DIRECT","MATCH,🚀 节点选择"].join(String.fromCharCode(10)),
  "acl4ssr": ["RULE-SET,LocalAreaNetwork,DIRECT","RULE-SET,GlobalTV,📺 国际媒体","RULE-SET,Proxy,🚀 节点选择","RULE-SET,China,DIRECT","GEOIP,CN,DIRECT","MATCH,🚀 节点选择"].join(String.fromCharCode(10)),
  "global": "MATCH,🚀 节点选择",
  "direct": "MATCH,DIRECT",
  "clear": ""
};
var regionPresets = {
  "sample": JSON.stringify([
    {"name":"香港","keys":["hk","hongkong","港"]},
    {"name":"台湾","keys":["tw","taiwan","台"]},
    {"name":"日本","keys":["jp","japan","tokyo","日"]},
    {"name":"新加坡","keys":["sg","singapore","狮"]},
    {"name":"美国","keys":["us","america","美"]}
  ], null, 2),
  "clear": ""
};

// Routing rule presets
window._setRule = function(btn, key) {
  var val = rulePresets[key] !== undefined ? rulePresets[key] : '';
  if (typeof window.setPreset === 'function') {
    window.setPreset('rules', val, btn, T('preset.lbRules'));
  } else if ($("rules")) {
    $("rules").value = val;
    checkDirty();
  }
  syncPresetButtons('rules');
};
// Region table presets
window._setRegion = function(btn, key) {
  var val = regionPresets[key] !== undefined ? regionPresets[key] : '';
  if (typeof window.setPreset === 'function') {
    window.setPreset('regionTable', val, btn, T('preset.lbRegion'));
  } else if ($("regionTable")) {
    $("regionTable").value = val;
    checkDirty();
  }
  syncPresetButtons('regionTable');
};
// Include rule presets
window._setInc = function(btn, val) {
  if (typeof window.setPreset === 'function') {
    window.setPreset('include', val, btn, T('preset.lbInclude'));
  } else if ($("include")) {
    $("include").value = val;
    checkDirty(); renderOverview();
  }
  syncPresetButtons('include');
};
// Exclude rule presets
window._setExc = function(btn, val) {
  if (typeof window.setPreset === 'function') {
    window.setPreset('exclude', val, btn, T('preset.lbExclude'));
  } else if ($("exclude")) {
    $("exclude").value = val;
    checkDirty(); renderOverview();
  }
  syncPresetButtons('exclude');
};

// Normalise rule text so whitespace/newline differences do not break matching
function normStr(s){
  if(!s) return '';
  var trimmed = String(s).trim();
  if (trimmed.charAt(0) === '[' || trimmed.charAt(0) === '{') {
    try { return JSON.stringify(JSON.parse(trimmed)); } catch(e){}
  }
  return parseNormRules(s).join(String.fromCharCode(10));
}

// Two-way sync: highlight the preset button matching the textarea content
function syncPresetButtons(targetId) {
  var el = $(targetId);
  var bar = document.querySelector('.presets-bar[data-for="' + targetId + '"]');
  if (!el || !bar) return;
  var curVal = normStr(el.value);
  var btns = bar.querySelectorAll('.pbtn:not(.clear-btn)');
  btns.forEach(function(b){
    var pVal = b.getAttribute('data-preset-val');
    if (pVal === null && b.hasAttribute('data-preset-rule')) {
      var rk = b.getAttribute('data-preset-rule');
      pVal = rulePresets[rk];
    }
    if (pVal === null && b.hasAttribute('data-preset-region')) {
      var gk = b.getAttribute('data-preset-region');
      pVal = regionPresets[gk];
    }
    if (pVal !== undefined && pVal !== null && pVal !== '') {
      var matched = (curVal && curVal === normStr(pVal));
      b.classList.toggle('on', !!matched);
      b.setAttribute('aria-pressed', matched ? 'true' : 'false');
    } else {
      b.classList.remove('on');
      b.setAttribute('aria-pressed', 'false');
    }
  });
}
['include', 'exclude', 'rules', 'regionTable'].forEach(function(id){
  var el = $(id);
  if (el) {
    el.addEventListener('input', function(){ syncPresetButtons(id); });
    el.addEventListener('change', function(){ syncPresetButtons(id); });
  }
});

function updateSourceCounters(){
  var ns = parseLines(val('sources'), true).length;
  var nm = parseLines(val('manualNodes'), false).length;
  if ($('cntSources')) $('cntSources').textContent = ns;
  if ($('cntManual')) $('cntManual').textContent = nm;
}
function validateRegexListField(inputId, statusId){
  var st = $(statusId);
  if (!st) return true;
  var raw = String(val(inputId) || '');
  var lines = raw.split(/\\r?\\n/);
  var validCount = 0;
  for (var i = 0; i < lines.length; i++){
    var p = lines[i].trim();
    if (!p) continue;
    try { new RegExp(p, 'i'); validCount++; }
    catch(e){
      st.className = 'live-status err';
      st.textContent = T('src.regexErr').replace('{line}', String(i + 1)).replace('{msg}', e.message || String(e));
      return false;
    }
  }
  if (!validCount){
    st.className = 'live-status';
    st.textContent = '';
    return true;
  }
  st.className = 'live-status ok';
  st.textContent = T('src.regexOk').replace('{n}', String(validCount));
  return true;
}
function validateRegionField(){
  var st = $('regStatus');
  if (!st) return true;
  var raw = String(val('regionTable') || '').trim();
  if (!raw){
    st.className = 'live-status';
    st.textContent = '';
    return true;
  }
  try {
    var parsed = JSON.parse(raw);
    var ok = Array.isArray(parsed) && parsed.every(function(it){
      return it && typeof it.name === 'string' && it.name.trim() && Array.isArray(it.keys);
    });
    if (!ok){
      st.className = 'live-status err';
      st.textContent = T('bak.regionNeedArr');
      return false;
    }
    st.className = 'live-status ok';
    st.textContent = T('bak.regionOk').replace('{n}', String(parsed.length));
    return true;
  } catch(e){
    st.className = 'live-status err';
    st.textContent = T('bak.regionErr').replace('{msg}', e.message || String(e));
    return false;
  }
}

function openQrModal(titleText, baseUrl, allowFormats){
  var wrap = document.createElement('div');
  wrap.className = 'modal';
  wrap.setAttribute('role', 'dialog');
  wrap.setAttribute('aria-modal', 'true');
  var card = document.createElement('div');
  card.className = 'modal-card';
  var h = document.createElement('h3');
  h.textContent = titleText || T('ov.btnQr');
  card.appendChild(h);
  var box = document.createElement('div');
  box.className = 'qr-modal-box';
  var tabs = document.createElement('div');
  tabs.className = 'qr-tabs';
  var frame = document.createElement('div');
  frame.className = 'qr-frame';
  var urlPv = document.createElement('div');
  urlPv.className = 'qr-url-preview';
  var allow = (Array.isArray(allowFormats) && allowFormats.length) ? allowFormats : null;
  var fmts = [['', T('qr.auto')]];
  [['clash','Clash'], ['singbox','Sing-box'], ['base64','Base64']].forEach(function(pair){
    if (!allow || allow.indexOf(pair[0]) >= 0) fmts.push(pair);
  });
  var curFmt = '';
  function curUrl(){
    return curFmt ? (baseUrl + '&format=' + encodeURIComponent(curFmt)) : baseUrl;
  }
  function paint(){
    var u = curUrl();
    urlPv.textContent = u;
    var svg = renderQrSvg(u);
    frame.innerHTML = svg || '';
    frame.style.display = svg ? 'grid' : 'none';
    if (!svg) urlPv.textContent = T('qr.tooLong') + ' ' + u;
  }
  fmts.forEach(function(pair, idx){
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'qr-tab' + (idx === 0 ? ' on' : '');
    b.textContent = pair[1];
    b.addEventListener('click', function(){
      curFmt = pair[0];
      tabs.querySelectorAll('.qr-tab').forEach(function(x){ x.classList.toggle('on', x === b); });
      paint();
    });
    tabs.appendChild(b);
  });
  box.appendChild(tabs);
  box.appendChild(frame);
  box.appendChild(urlPv);
  card.appendChild(box);
  var acts = document.createElement('div');
  acts.className = 'modal-acts';
  var btnClose = document.createElement('button');
  btnClose.type = 'button';
  btnClose.className = 'btn soft';
  btnClose.textContent = T('qr.close');
  var btnCopy = document.createElement('button');
  btnCopy.type = 'button';
  btnCopy.className = 'btn fill';
  btnCopy.textContent = T('qr.copyUrl');
  acts.appendChild(btnClose);
  acts.appendChild(btnCopy);
  card.appendChild(acts);
  wrap.appendChild(card);
  document.body.appendChild(wrap);
  function onEsc(e){ if (e.key === 'Escape') close(); }
  function close(){
    document.removeEventListener('keydown', onEsc);
    if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
  }
  document.addEventListener('keydown', onEsc);
  btnClose.addEventListener('click', close);
  wrap.addEventListener('click', function(e){ if (e.target === wrap) close(); });
  btnCopy.addEventListener('click', function(){
    var u = curUrl();
    if (navigator.clipboard && navigator.clipboard.writeText){
      navigator.clipboard.writeText(u).then(function(){ toast(T('toast.copied'), 'ok'); }, function(){ prompt(T('toast.promptCopy'), u); });
    } else { prompt(T('toast.promptCopy'), u); }
  });
  paint();
}
window.openQrModal = openQrModal;

if ($('btnOpenPortal')) $('btnOpenPortal').addEventListener('click', function(){
  var tok = ($('subToken') ? $('subToken').value : '').trim();
  if (isWeakSecret(tok)){
    toast(T('ov.noTokenWarn'), 'warn');
    switchTab('advanced');
    if ($('subToken') && $('subToken').focus) $('subToken').focus();
    return;
  }
  var u = location.origin + '/?token=' + encodeURIComponent(tok);
  if (window.open) window.open(u, '_blank', 'noopener,noreferrer');
});
if ($('btnOvQr')) $('btnOvQr').addEventListener('click', function(){
  var tok = ($('subToken') ? $('subToken').value : '').trim();
  if (isWeakSecret(tok)){
    toast(T('ov.noTokenWarn'), 'warn');
    switchTab('advanced');
    if ($('subToken') && $('subToken').focus) $('subToken').focus();
    return;
  }
  openQrModal(T('ov.linksTitle'), location.origin + '/?token=' + encodeURIComponent(tok), null);
});

if($("btnImport")) $("btnImport").addEventListener("click", async function(){
  var ta = document.createElement("textarea");
  ta.setAttribute("data-i18n-ph", "bak.importPh");
  ta.placeholder = T("bak.importPh");
  var wrap = document.createElement("div");
  wrap.className = "modal";
  wrap.setAttribute("role", "dialog");
  wrap.setAttribute("aria-modal", "true");
  wrap.setAttribute("aria-labelledby", "impModalTitle");
  var card = document.createElement("div"); card.className = "modal-card";
  var h = document.createElement("h3");
  h.id = "impModalTitle";
  h.setAttribute("data-i18n", "bak.importTitle");
  h.textContent = T("bak.importTitle");
  card.appendChild(h);
  var impTools = document.createElement("div"); impTools.className = "imp-tools";
  var fileLbl = document.createElement("label"); fileLbl.className = "btn soft sm imp-file-lb";
  var fileInp = document.createElement("input");
  fileInp.type = "file"; fileInp.setAttribute("id", "impFileInput"); fileInp.accept = ".json,application/json";
  fileInp.style.display = "none";
  var fileTxt = document.createElement("span"); fileTxt.textContent = T("bak.importPick");
  var fileName = document.createElement("span"); fileName.className = "imp-file-name";
  fileLbl.appendChild(fileInp); fileLbl.appendChild(fileTxt);
  impTools.appendChild(fileLbl); impTools.appendChild(fileName);
  card.appendChild(impTools);
  card.appendChild(ta);
  fileInp.addEventListener("change", function(){
    var f = fileInp.files && fileInp.files[0];
    if (!f) return;
    fileName.textContent = f.name || "";
    var done = function(txt){
      ta.value = String(txt || "");
      toast(T("bak.importFileLoaded").replace("{name}", f.name || "file.json"), "ok");
    };
    if (f.text) {
      f.text().then(done, function(err){ toast(T("bak.importFileFail") + (err && err.message ? err.message : err), "err"); });
    } else if (typeof FileReader !== "undefined") {
      var fr = new FileReader();
      fr.onload = function(){ done(fr.result); };
      fr.onerror = function(){ toast(T("bak.importFileFail") + "read error", "err"); };
      fr.readAsText(f);
    }
  });
  var btns = document.createElement("div"); btns.className = "modal-acts";
  var ok = document.createElement("button"); ok.className = "btn fill"; ok.type = "button";
  ok.setAttribute("data-i18n", "bak.importOk");
  ok.textContent = T("bak.importOk");
  var cancel = document.createElement("button"); cancel.className = "btn soft"; cancel.type = "button";
  cancel.setAttribute("data-i18n", "bak.importCancel");
  cancel.textContent = T("bak.importCancel");
  btns.appendChild(cancel); btns.appendChild(ok); card.appendChild(btns); wrap.appendChild(card); document.body.appendChild(wrap);
  function onEsc(e){ if (e.key === "Escape") close(); }
  function close(){
    document.removeEventListener("keydown", onEsc);
    if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
    if ($("btnImport") && $("btnImport").focus) $("btnImport").focus();
  }
  document.addEventListener("keydown", onEsc);
  cancel.addEventListener("click", close);
  wrap.addEventListener("click", function(e){ if (e.target === wrap) close(); });
  ok.addEventListener("click", guardClick(async function(){
    var raw = (ta.value || "").trim();
    if (!raw){ toast(T("toast.importFail") + T("bak.importEmpty"), "err"); if (ta.focus) ta.focus(); return; }
    try {
      var obj = JSON.parse(raw);
      await api("POST", { _action: "import-config", config: obj });
      close(); toast(T("toast.importOk"), "ok");
      try { fill(await api("GET")); } catch(e) { /* ignore */ }
    } catch(e){ toast(T("toast.importFail") + e.message, "err"); }
  }));
  ta.focus();
});

/* ---------- Share token management ---------- */
function fmtExpires(ts){
  if (!ts) return T("share.never");
  var d = new Date(ts);
  return d.toLocaleString ? d.toLocaleString(LANG === "zh" ? "zh-CN" : "en-US") : String(ts);
}
function fmtDate(ts){
  if (!ts) return "-";
  var d = new Date(ts);
  return d.toLocaleString ? d.toLocaleString(LANG === "zh" ? "zh-CN" : "en-US") : String(ts);
}
/* datetime-local carries no timezone, so it must be filled from local time. */
function toLocalInput(ts){
  var d = new Date(ts);
  if (isNaN(d.getTime())) return "";
  var p = function(n){ return (n < 10 ? "0" : "") + n; };
  return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate())
    + "T" + p(d.getHours()) + ":" + p(d.getMinutes());
}
async function listShares(){
  try { return (await api("POST", { _action: "share-list" })).shares || []; }
  catch(e){ return []; }
}
/* Guard async buttons against double clicks. Deleting twice fires two requests — the
 * second is rejected by the server, but the user sees a puzzling error. The save button
 * always had this; the share row actions did not. */
function guardClick(fn){
  return async function(evt){
    var el = this;
    if (el.disabled) return;
    el.disabled = true;
    try { return await fn.call(el, evt); }
    finally { el.disabled = false; }
  };
}

function renderShareRow(s){
  var div = document.createElement("div");
  div.className = "srow";
  var fmts = s.formats ? s.formats.join(" / ") : T("share.allFormats");
  var grids = s.groups ? s.groups.join("，") : T("share.allGroups");
  var uses = s.uses || 0;
  var max = s.maxUses || T("share.unlimited");
  var state = s.disabled
    ? '<span class="pill red">' + escapeHtml(T("share.disabled")) + '</span>'
    : '<span class="pill green">' + escapeHtml(T("share.active")) + '</span>';
  var head = '<div class="srow-hd"><b>' + escapeHtml(s.label) + '</b>' + state + '</div>';
  var meta = '<div class="srow-meta">' +
    escapeHtml(T("share.groupsAuth")) + '<b>' + escapeHtml(grids) + '</b> · ' + escapeHtml(T("share.formatsAuth")) + '<b>' + escapeHtml(fmts) + '</b><br>' +
    escapeHtml(T("share.usesCount")) + '<b>' + uses + '/' + max + '</b> · ' + escapeHtml(T("share.expires")) + '<b>' + fmtExpires(s.expiresAt) + '</b><br>' +
    escapeHtml(T("share.created")) + fmtDate(s.createdAt) + ' · ' + escapeHtml(T("share.lastUsed")) + fmtDate(s.lastUsedAt) +
    '</div>';
  var actions = '<div class="srow-acts">' +
    '<button class="btn soft sm" data-act="copy">' + escapeHtml(T("share.copyLink")) + '</button>' +
    '<button class="btn soft sm" data-act="qr">' + escapeHtml(T("share.qr")) + '</button>' +
    '<button class="btn soft sm" data-act="portal">' + escapeHtml(T("share.portal")) + '</button>' +
    '<button class="btn soft sm" data-act="edit">' + escapeHtml(T("share.edit")) + '</button>' +
    '<button class="btn soft sm" data-act="regen">' + escapeHtml(T("share.regen")) + '</button>' +
    '<button class="btn soft sm" data-act="' + (s.disabled ? "enable" : "disable") + '">' +
      (s.disabled ? escapeHtml(T("share.enable")) : escapeHtml(T("share.disable"))) + '</button>' +
    '<button class="btn danger sm" data-act="del">' + escapeHtml(T("share.delete")) + '</button>' +
    '</div>';
  div.innerHTML = head + meta + actions;
  div.querySelector('[data-act=copy]').addEventListener("click", function(){
    var u = location.origin + "/?token=" + encodeURIComponent(s.token);
    if (navigator.clipboard && navigator.clipboard.writeText){
      navigator.clipboard.writeText(u).then(
        function(){ toast(T("share.copied"), "ok"); },
        function(){ prompt(T("share.promptCopy"), u); });
    } else { prompt(T("share.promptCopy"), u); }
  });
  div.querySelector('[data-act=qr]').addEventListener("click", function(){
    var u = location.origin + "/?token=" + encodeURIComponent(s.token);
    openQrModal(s.label, u, s.formats);
  });
  div.querySelector('[data-act=portal]').addEventListener("click", function(){
    var u = location.origin + "/?token=" + encodeURIComponent(s.token);
    if (window.open) window.open(u, "_blank", "noopener,noreferrer");
  });
  div.querySelector('[data-act=edit]').addEventListener("click", function(){ openShareEditor(s); });
  div.querySelector('[data-act=regen]').addEventListener("click", guardClick(async function(){
    if (!window.confirm(T("share.confirmRegen"))) return;
    try { await api("POST", { _action: "share-regen-secret", id: s.id }); toast(T("toast.resetSecretOk"), "ok"); await refreshShares(); }
    catch(e){ toast(T("toast.saveFail") + e.message, "err"); }
  }));
  div.querySelector('[data-act=disable], [data-act=enable]').addEventListener("click", guardClick(async function(){
    var nextDis = !s.disabled;
    try {
      await api("POST", { _action: "share-update", id: s.id, share: { label: s.label, groups: s.groups, formats: s.formats, expiresAt: s.expiresAt, maxUses: s.maxUses, disabled: nextDis } });
      toast(T(nextDis ? "share.disabledOk" : "share.enabledOk"), "ok");
      await refreshShares();
    } catch(e){ toast(T("toast.saveFail") + e.message, "err"); }
  }));
  div.querySelector('[data-act=del]').addEventListener("click", guardClick(async function(){
    if (!window.confirm(T("share.confirmDel"))) return;
    try { await api("POST", { _action: "share-delete", id: s.id }); toast(T("toast.deleted"), "ok"); await refreshShares(); }
    catch(e){ toast(T("toast.saveFail") + e.message, "err"); }
  }));
  return div;
}

/* Split share-list fetching from rendering: a language switch re-renders this block
 * without refetching. */
var _lastShares = null;
function renderShares(shares){
  var box = $("shareList");
  if (!box) return;
  box.innerHTML = "";
  if (!shares || !shares.length){
    box.innerHTML = '<div class="empty-state">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">' +
      '<circle cx="17.5" cy="6" r="2.8"/><circle cx="6.5" cy="12" r="2.8"/>' +
      '<circle cx="17.5" cy="18" r="2.8"/><path d="M15 7.4l-6 3.2M9 13.4l6 3.2"/></svg>' +
      '<b>' + escapeHtml(T("share.emptyTitle")) + '</b>' +
      '<p>' + escapeHtml(T("share.emptyDesc")) + '</p>' +
      '</div>';
    return;
  }
  for (var i = 0; i < shares.length; i++) box.appendChild(renderShareRow(shares[i]));
}
async function refreshShares(){
  var box = $("shareList");
  if (!box) return;
  box.innerHTML = '<div class="loading"><span class="spinner"></span>' + escapeHtml(T("share.loading")) + '</div>';
  var shares = await listShares();
  _lastShares = shares;
  if($("nShares")) $("nShares").textContent = shares.length;
  if($("kpiShares")) $("kpiShares").textContent = shares.length;
  renderShares(shares);
}
window.refreshShares = refreshShares;

/* On narrow screens the sidebar is a horizontally scrolling tab strip with the scrollbar
 * hidden, so fade both edges to hint that more exists. Only applied when it can actually
 * scroll — the desktop sidebar is vertical and never needs it. */
function syncSideScroll(){
  var el = $('side');
  if (!el || !el.classList) return;
  var max = el.scrollWidth - el.clientWidth;
  el.classList.toggle('scr-r', max > 1 && el.scrollLeft < max - 1);
  el.classList.toggle('scr-l', el.scrollLeft > 1);
}
if ($('side')){
  $('side').addEventListener('scroll', syncSideScroll, { passive: true });
  window.addEventListener('resize', syncSideScroll);
  syncSideScroll();
}

function openShareEditor(existing){
  var box = $("shareEditor");
  if(!box) return;
  box.style.display = ""; box.innerHTML = "";
/* The editor sits ABOVE the share list, so scroll it into view after showing it. */
  if (box.scrollIntoView){
    try { box.scrollIntoView({ block: 'nearest' }); } catch(e){}
  }
  var isEdit = !!existing;
  var s = isEdit ? existing : { label: "", groups: null, formats: null, expiresAt: 0, maxUses: 0, disabled: false };
  var title = document.createElement("h3");
  title.className = "share-ed-t";
  title.innerHTML = ICON_EDIT + "<span></span>";
  var titleSpan = title.querySelector("span");
  titleSpan.setAttribute("data-i18n", isEdit ? "share.edEdit" : "share.edNew");
  titleSpan.textContent = isEdit ? T("share.edEdit") : T("share.edNew");
  box.appendChild(title);
  function field(labelKey, inputEl, phKey){
    var l = document.createElement("label");
    l.setAttribute("data-i18n", labelKey);
    l.textContent = T(labelKey);
    if (phKey) { inputEl.setAttribute("data-i18n-ph", phKey); inputEl.placeholder = T(phKey); }
    box.appendChild(l); box.appendChild(inputEl);
  }
  var inpLabel = document.createElement("input"); inpLabel.type = "text"; inpLabel.value = s.label;
  field("share.edLabel", inpLabel, "share.edLabelPh");
  var inpGroups = document.createElement("textarea"); inpGroups.rows = 2;
  inpGroups.value = s.groups ? s.groups.join(String.fromCharCode(10)) : '';
  field("share.edGroups", inpGroups, "share.edGroupsPh");
  var inpFormats = document.createElement("textarea"); inpFormats.rows = 2;
  inpFormats.value = s.formats ? s.formats.join(String.fromCharCode(10)) : '';
  field("share.edFormats", inpFormats, "share.edFormatsPh");
  var grid = document.createElement("div"); grid.className = "cols";
  var inpExp = document.createElement("input"); inpExp.type = "datetime-local";
  if (s.expiresAt) inpExp.value = toLocalInput(s.expiresAt);
  var expWrap = document.createElement("div"); expWrap.innerHTML = '<label data-i18n="share.edExp">' + escapeHtml(T("share.edExp")) + '</label>'; expWrap.appendChild(inpExp);
  var inpMax = document.createElement("input"); inpMax.type = "number"; inpMax.min = "0"; inpMax.value = s.maxUses || 0;
  var maxWrap = document.createElement("div"); maxWrap.innerHTML = '<label data-i18n="share.edMax">' + escapeHtml(T("share.edMax")) + '</label>'; maxWrap.appendChild(inpMax);
  grid.appendChild(expWrap); grid.appendChild(maxWrap); box.appendChild(grid);
  var btns = document.createElement("div"); btns.className = "share-ed-acts";
  var save = document.createElement("button"); save.className = "btn fill"; save.type = "button";
  save.setAttribute("data-i18n", isEdit ? "share.btnSave" : "share.btnCreate");
  save.textContent = isEdit ? T("share.btnSave") : T("share.btnCreate");
  var cancel = document.createElement("button"); cancel.className = "btn soft"; cancel.type = "button";
  cancel.setAttribute("data-i18n", "share.btnCancel");
  cancel.textContent = T("share.btnCancel");
  btns.appendChild(cancel); btns.appendChild(save); box.appendChild(btns);
  cancel.addEventListener("click", function(){ box.style.display = "none"; box.innerHTML = ""; });
  save.addEventListener("click", guardClick(async function(){
    var label = inpLabel.value.trim();
    if (!label){ toast(T("share.labelReq"), "err"); if (inpLabel.focus) inpLabel.focus(); return; }
    var groupsArr = parseLines(inpGroups.value, false);
    var rawFmts = parseLines(inpFormats.value, false).map(function(x){
      var low = x.toLowerCase();
      return low === "sing-box" ? "singbox" : low;
    });
    var badFmt = rawFmts.filter(function(x){ return ["clash","base64","singbox","raw"].indexOf(x) < 0; });
    if (badFmt.length){
      toast(T("share.badFormat") + badFmt.join(", "), "err");
      if (inpFormats.focus) inpFormats.focus();
      return;
    }
    var fmtArr = rawFmts;
    var expVal = inpExp.value ? Date.parse(inpExp.value) : 0;
    var maxUses = parseInt(inpMax.value, 10) || 0;
    var payload = { _action: isEdit ? "share-update" : "share-create", share: {
      label: label, groups: groupsArr.length ? groupsArr : null,
      formats: fmtArr.length ? fmtArr : null, expiresAt: expVal || 0, maxUses: maxUses,
      disabled: isEdit ? !!existing.disabled : false
    } };
    if (isEdit) payload.id = existing.id;
    try { await api("POST", payload); toast(isEdit ? T("toast.updated") : T("toast.created"), "ok"); box.style.display = "none"; box.innerHTML = ""; await refreshShares(); }
    catch(e){ toast(T("toast.saveFail") + e.message, "err"); }
  }));
  if (inpLabel.focus) inpLabel.focus();
  if (box.scrollIntoView) { try { box.scrollIntoView({ block: "nearest" }); } catch(e){} }
}
if($("btnShareNew")) $("btnShareNew").addEventListener("click", function(){ openShareEditor(null); });

var EYE_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 12S6.2 5.6 12 5.6 21.5 12 21.5 12 17.8 18.4 12 18.4 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3.1"/></svg>';
var EYEOFF_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.6 17.7A10.7 10.7 0 0 1 12 18.4C6.2 18.4 2.5 12 2.5 12a18.6 18.6 0 0 1 4.1-4.9"/><path d="M9.8 5.9A10 10 0 0 1 12 5.6c5.8 0 9.5 6.4 9.5 6.4a18.7 18.7 0 0 1-2.1 3"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/><path d="M3 3l18 18"/></svg>';
function syncSubTokenPeekUi(){
  var inp = $("subToken"), btn = $("btnPeekSubToken");
  if (!inp || !btn) return;
  var shown = inp.type !== "password";
  btn.innerHTML = shown ? EYEOFF_SVG : EYE_SVG;
  btn.setAttribute("aria-pressed", shown ? "true" : "false");
  var lb = T(shown ? "adv.tokHide" : "adv.tokShow");
  btn.setAttribute("aria-label", lb);
  btn.title = lb;
}
syncSubTokenPeekUi();
if ($("btnPeekSubToken")) $("btnPeekSubToken").addEventListener("click", function(){
  var inp = $("subToken");
  if (!inp) return;
  inp.type = inp.type === "password" ? "text" : "password";
  syncSubTokenPeekUi();
  if (inp.focus) inp.focus();
});
if ($("btnCopySubToken")) $("btnCopySubToken").addEventListener("click", function(){
  var tok = ($("subToken") ? $("subToken").value : "").trim();
  if (!tok){ toast(T("adv.tokEmptyCopy"), "warn"); return; }
  if (navigator.clipboard && navigator.clipboard.writeText){
    navigator.clipboard.writeText(tok).then(
      function(){ toast(T("toast.copied"), "ok"); },
      function(){ prompt(T("toast.promptCopy"), tok); });
  } else { prompt(T("toast.promptCopy"), tok); }
});
function syncAdminPeekLabels(){
  document.querySelectorAll(".pw-wrap .peek").forEach(function(btn){
    var t = $(btn.getAttribute("data-for"));
    var shown = !!(t && t.type === "text");
    btn.setAttribute("aria-pressed", shown ? "true" : "false");
    btn.setAttribute("aria-label", T(shown ? "adv.pwHide" : "adv.pwShow"));
  });
}
document.querySelectorAll(".pw-wrap .peek").forEach(function(btn){
  btn.innerHTML = EYE_SVG;
  btn.addEventListener("click", function(){
    var t = $(btn.getAttribute("data-for"));
    if (!t) return;
    var to = t.type === "password" ? "text" : "password";
    t.type = to;
    btn.innerHTML = to === "text" ? EYEOFF_SVG : EYE_SVG;
    syncAdminPeekLabels();
    if (t.focus) t.focus();
  });
});
if ($("btnChangePw")) $("btnChangePw").addEventListener("click", guardClick(async function(){
  var oldPw = val("pwOld");
  var newPw = val("pwNew");
  var cfmPw = val("pwConfirm");
  if (!oldPw || !newPw || !cfmPw){
    toast(T("adv.pwReq"), "err");
    if (!oldPw && $("pwOld") && $("pwOld").focus) $("pwOld").focus();
    else if (!newPw && $("pwNew") && $("pwNew").focus) $("pwNew").focus();
    else if ($("pwConfirm") && $("pwConfirm").focus) $("pwConfirm").focus();
    return;
  }
  if (newPw !== cfmPw){
    toast(T("adv.pwMismatch"), "err");
    if ($("pwConfirm") && $("pwConfirm").focus) $("pwConfirm").focus();
    return;
  }
  if (newPw.length < 8 || newPw.length > 128 || !/[A-Za-z]/.test(newPw) || !/[0-9]/.test(newPw) || !/[^A-Za-z0-9]/.test(newPw)){
    toast(T("adv.pwWeak"), "err");
    if ($("pwNew") && $("pwNew").focus) $("pwNew").focus();
    return;
  }
  try {
    await api("POST", { _action: "admin-change-password", oldPassword: oldPw, newPassword: newPw });
    if ($("pwOld")) $("pwOld").value = "";
    if ($("pwNew")) $("pwNew").value = "";
    if ($("pwConfirm")) $("pwConfirm").value = "";
    toast(T("adv.pwOk"), "ok");
  } catch(e){
    toast(T("toast.saveFail") + e.message, "err");
  }
}));

document.querySelectorAll('.langpick-opt').forEach(function(b){
  b.addEventListener('click', function(e){
    e.stopPropagation();
    var targetLang = b.getAttribute('data-lang');
    if (targetLang && targetLang !== LANG) {
      applyLang(targetLang);
    }
  });
});

(async function init(){
  (function(){var y=new Date().getFullYear(),s=y>2026?"2026~"+y:"2026";document.querySelectorAll(".dyn-copy-year").forEach(function(el){el.textContent=s;});})();
  savedConfigSnapshot = getSnapshot();
  applyLang();
// Run switchTab once to seed the initial state — it sets aria-selected and the tabindex,
// otherwise every tab is Tab-stoppable and breaks the ARIA tabs pattern.
  var firstTab = document.querySelector('.tab.on') || document.querySelector('.tab');
  switchTab(firstTab ? firstTab.getAttribute('data-tab') : 'overview');
  updateBtnTestState();
  try { fill(await api("GET")); }
  catch(e){ toast(T("toast.loadFail") + (e && e.message ? e.message : e), "err"); }
  try {
    var shares = await listShares();
    if ($('nShares')) $('nShares').textContent = shares.length;
    if ($('kpiShares')) $('kpiShares').textContent = shares.length;
  } catch(e){ /* ignore */ }
})();

})();
</script></body></html>`;
/* ======================= HTTP handling ======================= */

function uaDetectFormat(ua) {
  const s = (ua || '').toLowerCase();
  if (s.includes('sing-box') || s.includes('singbox')) return 'singbox';
  if (s.includes('clash') || s.includes('mihomo') || s.includes('stash') || s.includes('verge') || s.includes('clashx') || s.includes('surge')) return 'clash';
  if (s.includes('shadowrocket') || s.includes('v2ray') || s.includes('nekoray') || s.includes('nekobox') || s.includes('quantumult') || s.includes('qv2ray') || s.includes('v2rayng') || s.includes('hiddify')) return 'base64';
  return 'clash';
}

function jsonResponse(obj, status) {
  return new Response(JSON.stringify(obj, null, 2), { status: status || 200, headers: secHeaders('application/json; charset=utf-8') });
}

function secHeaders(ct, noStore) {
  const h = {
    'Content-Type': ct || 'text/plain; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Frame-Options': 'DENY',
  };
  if (noStore) h['Cache-Control'] = 'no-store';
  return h;
}

/* Does this caller want the styled HTML notice page? Subscription clients (Clash /
 * v2rayN / sing-box) never ask for text/html, so they keep getting plain text. */
function wantsHtml(request) {
  const accept = (request && request.headers && request.headers.get('Accept')) || '';
  if (!accept.includes('text/html')) return false;
  const ua = (request.headers.get('User-Agent') || '').toLowerCase();
  if (/clash|meta|stash|v2ray|sing-?box|surge|quantumult|shadowrocket|loon/.test(ua)) return false;
  return true;
}

/* Notice response: browsers get the styled page, subscription clients get plain text
 * (keeping the key keywords). cfg is passed through for links and affiliate cards. */
function noticeResponse(request, plainText, opts, cfg) {
  if (wantsHtml(request)) return noticePage(opts, cfg, pickVisitorLang(request, new URL(request.url)));
  return new Response(plainText, {
    status: opts.status,
    headers: secHeaders('text/plain; charset=utf-8', true),
  });
}

async function buildData(cfg, env, ctx, request) {
  const fetched = await fetchAllNodes(cfg, ctx);
  const filtered = applyFilters(fetched.nodes, cfg);
  const nodes = filtered.nodes;
  for (const n of nodes) {
    if (!n.region) n.region = detectRegion(n, cfg.regionTable);
    if (!n.multiplier) n.multiplier = detectMultiplier(n);
  }
// Optional GeoIP fallback: only for unrecognised regions whose server is an IP
  if (cfg.geoip === 'ip-api') {
    const unknown = nodes.filter(n => (n.region === null || n.region === undefined || n.region === '其他') && isIpAddr(n.server));
    if (unknown.length) {
      await geoipFill(unknown, ctx, cfg, request);
    }
  }
  const grouped = groupNodes(nodes, { rename: cfg.rename, emoji: cfg.emoji, keepName: cfg.keepName, groupMin: cfg.groupMin, groupSubMin: cfg.groupSubMin });
// Also carry fetch errors and upstream headers, for traffic aggregation
  grouped.fetchErrors = fetched.errors || [];
  grouped.rawHeaders = fetched.rawHeaders || [];
  grouped.droppedNodes = filtered.dropped || [];
  grouped.userInfo = aggregateUserInfo(fetched.rawHeaders);
  return grouped;
}

/* ip-api free tier is HTTP-only: HTTPS returns 403 (Pro). Opt-in, and it sends node IPs
 * to a third party. */
const GEOIP_ENDPOINT = 'http://ip-api.com/batch?fields=country,countryCode,city,status';
const GEOIP_BATCH = 20;
const GEOIP_MAX_LOOKUPS = 120; // 最多 6 个子请求, 避免撞 Workers 的 50 子请求上限

async function geoipFill(nodes, ctx, cfg, request) {
  const list = nodes.slice(0, GEOIP_MAX_LOOKUPS);
  for (let i = 0; i < list.length; i += GEOIP_BATCH) {
    const batch = list.slice(i, i + GEOIP_BATCH);
    try {
      const res = await fetch(GEOIP_ENDPOINT, {
        method: 'POST',
        body: JSON.stringify(batch.map(n => ({ query: n.server }))),
        headers: { 'Content-Type': 'application/json' },
      });
      if (!res.ok) continue;
      const arr = await res.json();
      if (!Array.isArray(arr)) continue;
      for (let j = 0; j < batch.length && j < arr.length; j++) {
        const info = arr[j];
        const n = batch[j];
        if (!n.region && info && info.status === 'success' && info.countryCode) {
          const code = info.countryCode.toLowerCase();
          const byName = REGION_TABLE.find(r => r.keys.includes(code));
          n.region = byName ? byName.name : (info.country || code.toUpperCase());
          n.geoSource = 'ip';
        }
      }
    } catch (e) { /* continue */ }
  }
}

function publicConfig(cfg) {
  return {
    sources: cfg.sources,
    manualNodes: cfg.manualNodes,
    name: cfg.name,
    groupMin: cfg.groupMin,
    groupSubMin: cfg.groupSubMin,
    include: cfg.include,
    exclude: cfg.exclude,
    rules: cfg.rules,
    ua: cfg.ua,
    geoip: cfg.geoip,
    rename: cfg.rename,
    emoji: !!cfg.emoji,
    keepName: !!cfg.keepName,
    cacheTtl: cfg.cacheTtl,
    mixedPort: cfg.mixedPort,
    allowLan: cfg.allowLan,
    mode: cfg.mode,
    regionTable: regionTableToArray(cfg.regionTable),
    subToken: cfg.subToken,
    affConfig: cfg.affConfig || DEFAULT_AFF_CONFIG,
    socialConfig: cfg.socialConfig || DEFAULT_SOCIAL_CONFIG,
  };
}

async function runTestBuild(body, env, ctx) {
  const base = mergeConfig(env);
  const testCfg = applyKVConfig(base, body);
  for (const s of testCfg.sources) {
    if (!isSafeUrl(s)) return { ok: false, error: '配置包含不安全的订阅地址: ' + s };
  }
  if (!testCfg.sources.length && !testCfg.manualNodes.length) {
    return { ok: true, total: 0, groups: [], nodesTotal: 0, nodes: [], previews: {}, previewTruncated: {}, fetchErrors: [], formats: {} };
  }
  try {
    const t0 = Date.now();
    const data = await buildData(testCfg, env, ctx, null);
    const elapsedMs = Math.max(0, Date.now() - t0);
    const groups = data.groups.map(g => ({ label: g.label, count: g.nodes.length }));
    const total = groups.reduce((s, g) => s + g.count, 0);
    const dropped = data.droppedNodes || [];
    const clashOut = buildClashYaml(data, testCfg);
    const base64Out = buildBase64(data);
    const singboxOut = buildSingBox(data, testCfg);
    const rawOut = buildRaw(data);
    const NODE_CAP = 200;
    const PREVIEW_MAX = 65536;
    const allNodes = [];
    for (const g of data.groups) {
      for (const n of g.nodes) {
        if (allNodes.length >= NODE_CAP) break;
        allNodes.push({
          name: n.outName || n.name || '',
          orig: n.name || '',
          group: g.label,
          type: n.type || '',
          server: n.server || '',
          port: n.port || 0,
        });
      }
      if (allNodes.length >= NODE_CAP) break;
    }
    return {
      ok: true,
      total,
      groups,
      nodesTotal: total,
      nodes: allNodes,
      elapsedMs,
      droppedCount: dropped.length,
      droppedSample: dropped.slice(0, 5).map(d => ({
        name: d.name || '',
        type: d.type || '',
        missing: d.missing || '',
      })),
      userInfo: data.userInfo || null,
      fetchErrors: data.fetchErrors || [],
      formats: {
        clash: clashOut.length,
        base64: base64Out.length,
        singbox: singboxOut.length,
        raw: rawOut.length,
      },
      previews: {
        clash: clashOut.slice(0, PREVIEW_MAX),
        base64: base64Out.slice(0, PREVIEW_MAX),
        singbox: singboxOut.slice(0, PREVIEW_MAX),
        raw: rawOut.slice(0, PREVIEW_MAX),
      },
      previewTruncated: {
        clash: clashOut.length > PREVIEW_MAX,
        base64: base64Out.length > PREVIEW_MAX,
        singbox: singboxOut.length > PREVIEW_MAX,
        raw: rawOut.length > PREVIEW_MAX,
      },
    };
  } catch (e) {
    return { ok: false, error: '抓取/解析失败: ' + e.message };
  }
}

/* Share token management (action-based, reusing /admin/api) */
async function handleShareAction(env, body) {
  const action = body._action;
  try {
    if (action === 'share-list') {
      const shares = await loadKVShares(env);
      return jsonResponse({ ok: true, shares: shares.map(s => ({
        id: s.id, label: s.label, groups: s.groups, formats: s.formats,
        expiresAt: s.expiresAt, maxUses: s.maxUses, uses: s.uses, disabled: s.disabled,
        createdAt: s.createdAt, lastUsedAt: s.lastUsedAt, token: s.token,
      })) });
    }
    if (action === 'share-create') {
      const nr = normalizeShareInput(body.share || {});
      if (!nr.ok) return jsonResponse({ error: nr.error }, 400);
      const shares = await loadKVShares(env);
      const id = newShareId();
      const secret = newShareSecret();
      const share = {
        id,
        label: nr.value.label,
        token: makeShareToken(id, secret),
        groups: nr.value.groups,
        formats: nr.value.formats,
        expiresAt: nr.value.expiresAt,
        maxUses: nr.value.maxUses,
        uses: 0,
        disabled: nr.value.disabled,
        createdAt: Date.now(),
        lastUsedAt: 0,
      };
      shares.push(share);
      await saveKVShares(env, shares);
      return jsonResponse({ ok: true, share });
    }
    if (action === 'share-update') {
      const id = String(body.id || '');
      if (!id) return jsonResponse({ error: 'id 必填' }, 400);
      const shares = await loadKVShares(env);
      const idx = shares.findIndex(s => s.id === id);
      if (idx < 0) return jsonResponse({ error: '分享令牌不存在' }, 404);
      const nr = normalizeShareInput(body.share || {}, shares[idx]);
      if (!nr.ok) return jsonResponse({ error: nr.error }, 400);
  // update must not change token / uses / createdAt
      shares[idx] = {
        ...shares[idx],
        label: nr.value.label,
        groups: nr.value.groups,
        formats: nr.value.formats,
        expiresAt: nr.value.expiresAt,
        maxUses: nr.value.maxUses,
        disabled: nr.value.disabled,
      };
      await saveKVShares(env, shares);
      return jsonResponse({ ok: true, share: shares[idx] });
    }
    if (action === 'share-delete') {
      const id = String(body.id || '');
      if (!id) return jsonResponse({ error: 'id 必填' }, 400);
      const shares = await loadKVShares(env);
      const next = shares.filter(s => s.id !== id);
      if (next.length === shares.length) return jsonResponse({ error: '分享令牌不存在' }, 404);
      await saveKVShares(env, next);
      return jsonResponse({ ok: true });
    }
    if (action === 'share-regen-secret') {
      const id = String(body.id || '');
      if (!id) return jsonResponse({ error: 'id 必填' }, 400);
      const shares = await loadKVShares(env);
      const s = shares.find(x => x.id === id);
      if (!s) return jsonResponse({ error: '分享令牌不存在' }, 404);
      const secret = newShareSecret();
      s.token = makeShareToken(id, secret);
      s.uses = 0;
      await saveKVShares(env, shares);
      return jsonResponse({ ok: true, share: s });
    }
    return jsonResponse({ error: '未知的分享操作: ' + action }, 400);
  } catch (e) {
    return jsonResponse({ error: '分享令牌操作失败: ' + e.message }, 500);
  }
}



/* Extract the subscription token from the request (query / X-Sub-Token / Bearer). */
function extractRawToken(request, url) {
  const q = (url && url.searchParams.get('token')) || (new URL(request.url)).searchParams.get('token');
  if (q) return q;
  const h = request.headers.get('X-Sub-Token');
  if (h) return h;
  const auth = request.headers.get('Authorization') || '';
  if (auth.startsWith('Bearer ')) return auth.slice(7);
  return '';
}

async function handleRequest(request, env, ctx) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const method = request.method;

  maybeSweep();

/* ---------- Static assets: must come before the subscription fallback ---------- */
  if (method === 'GET' || method === 'HEAD') {
    if (path === '/favicon.svg' || path === '/favicon.ico') {
      return new Response(FAVICON_SVG, {
        headers: {
          'Content-Type': 'image/svg+xml; charset=utf-8',
          'Cache-Control': 'public, max-age=86400',
        },
      });
    }
    if (path === '/robots.txt') {
/* A private tool: not for indexing, and crawlers must not get a subscription config. */
      return new Response('User-agent: *\nDisallow: /\n', {
        headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=86400' },
      });
    }
/* A path with an extension that is not a known format -> 404. Known formats keep the
 * path-as-format shorthand (/clash, /base64). */
    const ext = /\.([a-z0-9]{1,5})$/i.exec(path);
    if (ext && !['/clash', '/base64', '/singbox', '/raw'].includes(path)) {
      return new Response('Not Found', {
        status: 404,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }
  }

  const kvCfg = await loadKVConfig(env);
  let cfg = mergeConfig(env);
  cfg = applyKVConfig(cfg, kvCfg);

  // Admin endpoints
  if (path === '/admin' && method === 'GET') {
    if (await checkAdmin(request, env)) {
      return new Response(ADMIN_HTML.replace(/__VERSION__/g, WORKER_VERSION).replace(/__COPY_YEAR__/g, COPY_YEAR), { headers: adminHeaders() });
    }
    const auth = await loadAdminAuth(env);
    return new Response(LOGIN_HTML
      .replace(/__VERSION__/g, WORKER_VERSION)
      .replace(/__COPY_YEAR__/g, COPY_YEAR)
      .replace(/__SETUP__/g, auth ? 'false' : 'true')
// Use the function form of replace: "$&" and "$'" in a replacement string are special
      .replace(/__AFF_CONFIG__/g, () => jsonForScriptRaw(cfg.affConfig || DEFAULT_AFF_CONFIG))
      .replace(/__SOCIAL_CONFIG__/g, () => jsonForScriptRaw(cfg.socialConfig || DEFAULT_SOCIAL_CONFIG))
/* Custom links use small icons only in the login footer (no room for pills), name in
 * title. Rendered server-side — this block is static. */
      .replace(/__CUSTOM_LINKS__/g, () => socialLinkIcons((cfg.socialConfig || {}).links)),
      { headers: adminHeaders() });
  }
  if (path === '/admin/api') {
    if (method === 'GET') {
      if (!(await checkAdmin(request, env))) return jsonResponse({ error: '未授权' }, 401);
      return jsonResponse(publicConfig(cfg));
    }
    if (method === 'POST') {
      let body = {};
      try {
        const raw = await request.text();
        if (raw.length > 1024 * 1024) return jsonResponse({ error: '请求体过大' }, 413);
        body = JSON.parse(raw || '{}');
      } catch (e) { return jsonResponse({ error: '无效 JSON' }, 400); }
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return jsonResponse({ error: '请求体必须是 JSON 对象' }, 400);
      }
  // Auth actions (no session needed): login / first-time setup / logout
      const action = body._action;
      if (action !== undefined && action !== null && typeof action !== 'string') {
        return jsonResponse({ error: '无效的操作类型' }, 400);
      }
  // Rate limiting covers auth attempts only; page loads and sessions are unaffected
      if (AUTH_ACTIONS.has(action) && adminRateLimited(clientIp(request))) {
        return jsonResponse({ error: '密码尝试过于频繁，请一分钟后再试', code: 'E_RATE_LIMIT' }, 429);
      }
      if (action === 'admin-login') return await handleAdminLogin(env, body, request);
      if (action === 'admin-setup') return await handleAdminSetup(env, body, request);
      if (action === 'admin-logout') return handleAdminLogout(request);
  // Everything else needs an authenticated session
      if (!(await checkAdmin(request, env))) return jsonResponse({ error: '未授权' }, 401);
      if (action === 'admin-change-password') return await handleAdminChangePassword(env, body);
  // Share token management: body._action = share-list | share-create | ...
      if (action && action.startsWith('share-')) {
        return await handleShareAction(env, body);
      }
  // Import: replaces the whole KV config
      if (action === 'import-config') {
        if (!body.config || typeof body.config !== 'object' || Array.isArray(body.config)) return jsonResponse({ error: 'config 必须是对象' }, 400);
        const err = validateAdminBody(body.config);
        if (err) return jsonResponse({ error: err }, 400);
        try { await saveKVConfig(env, body.config); return jsonResponse({ ok: true }); }
        catch (e) { return jsonResponse({ error: '导入失败: ' + e.message }, 500); }
      }
      if (action && action !== 'admin-save') return jsonResponse({ error: '未知操作: ' + action }, 400);
      const err = validateAdminBody(body);
      if (err) return jsonResponse({ error: err }, 400);
      if (body._test) {
        return jsonResponse(await runTestBuild(body, env, ctx));
      }
      try {
        await saveKVConfig(env, body);
        return jsonResponse({ ok: true });
      } catch (e) {
        return jsonResponse({ error: '保存失败: ' + e.message }, 500);
      }
    }
  // Other methods (OPTIONS / DELETE / PUT) are not enabled yet
    return new Response('Method Not Allowed', { status: 405, headers: secHeaders() });
  }

  // Subscription endpoint
  if (method !== 'GET' && method !== 'HEAD') {
    return noticeResponse(request, 'Method Not Allowed', {
      status: 405,
      icon: 'ban',
      tone: 'warn',
      title: '不支持的请求方法',
      desc: '订阅接口只接受 GET 与 HEAD 请求。',
      hint: '如果你想修改配置，请前往管理页；订阅客户端请使用 GET 拉取。',
      i18n: {
        en: {
          title: 'Method not allowed',
          desc: 'The subscription endpoint only accepts GET and HEAD requests.',
          hint: 'To change settings use the admin page; subscription clients should fetch with GET.',
        },
      },
    }, cfg);
  }

  // Token routing: SUB_TOKEN = full, share:<id>:<secret> = restricted
  const rawToken = extractRawToken(request, url);
  const shares = await loadKVShares(env);
  const resolveResult = resolveSubToken(cfg, rawToken, shares);
  if (!resolveResult) {
    return noticeResponse(request, '未授权: 需要 ?token=<SUB_TOKEN> 或 share:<id>:<secret>', {
      status: 401,
      icon: 'lock',
      tone: 'err',
      title: '需要订阅令牌',
      desc: '此订阅地址受保护，请在链接后附加有效令牌后再试。',
      hint: '用法：/?token=<SUB_TOKEN>（全量订阅）或 /?token=share:<id>:<secret>（受限分享）。令牌可在管理页「分享与展示」中查看或重新生成。',
      i18n: {
        en: {
          title: 'Subscription token required',
          desc: 'This subscription endpoint is protected. Append a valid token and try again.',
          hint: 'Usage: /?token=<SUB_TOKEN> for the full subscription, or /?token=share:<id>:<secret> for a restricted share. Manage tokens on the admin page.',
        },
      },
    }, cfg);
  }
  const isShareMode = resolveResult.kind === 'share';
  const share = isShareMode ? resolveResult.share : null;

  // Validate every upstream URL (SSRF guard)
  for (const s of cfg.sources) {
    if (!isSafeUrl(s)) return jsonResponse({ error: '配置包含不安全的订阅地址: ' + s }, 400);
  }

  // Root path: UA-adaptive subscription
  const requestedFormat = url.searchParams.get('format');
  let format = requestedFormat || (path === '/' || path === '/sub' ? uaDetectFormat(request.headers.get('User-Agent') || '') : path.replace(/^\/+/, ''));
  if (!['clash', 'base64', 'singbox', 'raw'].includes(format)) format = 'clash';

  // A browser opening the subscription link gets the portal, not raw Clash YAML
  if (wantsHtml(request) && !requestedFormat) {
    return portalPage({ token: rawToken, share, lang: pickVisitorLang(request, url) }, cfg);
  }

  // Share allow-list check
  if (isShareMode) {
    const ok = applyShareToRequest(share, format, url.searchParams.get('group'));
    if (!ok.ok) {
      return noticeResponse(request, ok.error, {
        status: 403,
        icon: 'ban',
        tone: 'err',
        title: '分享令牌权限不足',
        desc: ok.error,
        hint: '此分享令牌被限制在特定的分组与输出格式内。请去掉多余的 format / group 参数，或联系令牌提供者放宽白名单。',
        i18n: {
          en: {
            title: 'Share token not permitted',
            desc: ok.errorEn || ok.error,
            hint: 'This share token is restricted to specific groups and output formats. Remove the extra format / group parameter, or ask the owner to widen the allowlist.',
          },
        },
      }, cfg);
    }
  }

  // Cache key: fingerprint for the full token; share id + its allow-lists for a share
  const fp = cfgFingerprint(cfg);
  const groupFilter = url.searchParams.get('group');
  const cacheKeyPrefix = isShareMode
    ? 'share:' + share.id + ':' + format + ':' + fp + (share.groups ? ':g:' + hashStr(JSON.stringify(share.groups) + (groupFilter || '')) : (groupFilter ? ':g:' + hashStr(groupFilter) : ''))
    : 'sub:' + format + ':' + fp + (groupFilter ? ':g:' + hashStr(String(groupFilter)) : '');
  const cacheKey = cacheKeyPrefix;
  const cache = cfg.cacheTtl > 0 ? getCache(ctx) : null;
  let cachedUserInfo = null, cachedWarnings = null;
  if (cache) {
    const cached = await cache.match(cacheKey);
    if (cached && cached.ok) {
      const body = await cached.text();
      const ct = cached.headers.get('Content-Type') || 'text/plain; charset=utf-8';
  // Output format follows the UA (client UA -> client format, browser -> HTML notice).
  // Without Vary an intermediary could cache the Clash YAML for a browser.
  const headers = { 'Content-Type': ct, 'Cache-Control': cfg.cacheTtl > 0 ? ('max-age=' + cfg.cacheTtl) : 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Vary': 'User-Agent' };
      const su = cached.headers.get('subscription-userinfo');
      if (su) headers['subscription-userinfo'] = su;
      const fx = cached.headers.get('x-fetch-warnings');
      if (fx) headers['x-fetch-warnings'] = headerSafe(fx);
  // Bump share uses asynchronously; do not block the response
      if (isShareMode && share) {
        bumpShareUses(env, ctx, share);
      }
      if (method === 'HEAD') return new Response(null, { status: 200, headers });
      return new Response(body, { headers });
    }
  }

  let data;
  try {
    data = await buildData(cfg, env, ctx, request);
  } catch (e) {
    return jsonResponse({ error: '抓取/解析失败: ' + e.message }, 502);
  }

  // Both full and share modes prune by the group allow-list
  if (isShareMode && share && share.groups) {
    data = filterDataByShare(data, share);
  }
  // Optional per-group filter via ?group=label
  if (groupFilter) {
    const filtered = data.groups.filter(g => g.label === groupFilter);
    if (filtered.length) data.groups = filtered;
    else return jsonResponse({ error: '分组不存在: ' + groupFilter }, 404);
  }

  let body, ct;
  switch (format) {
    case 'base64':
      body = buildBase64(data); ct = 'text/plain; charset=utf-8';
      break;
    case 'raw':
      body = buildRaw(data); ct = 'text/plain; charset=utf-8';
      break;
    case 'singbox':
      body = buildSingBox(data, cfg); ct = 'application/json; charset=utf-8';
      break;
    default:
      body = buildClashYaml(data, cfg); ct = 'text/yaml; charset=utf-8';
  }

  const userInfo = data.userInfo || null;
  const warnParts = (data.fetchErrors && data.fetchErrors.length)
    ? [data.fetchErrors.length + ' 个上游拉取失败']
    : [];
  if (data.droppedNodes && data.droppedNodes.length) {
    warnParts.push('已丢弃 ' + data.droppedNodes.length + ' 个残缺节点(缺必填字段, 如 ' +
      data.droppedNodes[0].type + ' 缺 ' + data.droppedNodes[0].missing + ')');
  }
  const warnings = warnParts.length ? warnParts.join('|') : '';
  const cacheHeaders = { 'Content-Type': ct, 'Cache-Control': 'max-age=' + cfg.cacheTtl };
  if (userInfo) cacheHeaders['subscription-userinfo'] = userInfo;
  if (warnings) cacheHeaders['x-fetch-warnings'] = headerSafe(warnings);
  if (cache) {
    await cache.put(cacheKey, new Response(body, { headers: cacheHeaders }));
  }
  // Output format follows the UA (client UA -> client format, browser -> HTML notice).
  // Without Vary an intermediary could cache the Clash YAML for a browser.
  const headers = { 'Content-Type': ct, 'Cache-Control': cfg.cacheTtl > 0 ? ('max-age=' + cfg.cacheTtl) : 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Vary': 'User-Agent' };
  if (userInfo) headers['subscription-userinfo'] = userInfo;
  if (warnings) headers['x-fetch-warnings'] = headerSafe(warnings);

  // Bump share uses asynchronously; do not block the response
  if (isShareMode && share) {
    bumpShareUses(env, ctx, share);
  }

  if (method === 'HEAD') return new Response(null, { status: 200, headers });
  return new Response(body, { headers });
}

export default {
  async fetch(request, env, ctx) {
    try {
      return await handleRequest(request, env, ctx);
    } catch (e) {
      return jsonResponse({ error: '内部错误: ' + e.message }, 500);
    }
  },
};

/* ======================= Exports (for tests) ======================= */

export {
  parseNodeLink, detectRegion, detectMultiplier, groupNodes,
  buildClashYaml, buildBase64, buildRaw, buildSingBox, singboxOutbound, yamlQuote, nodeToRawUri,
  b64Encode, b64Decode, parseSubscriptionText, REGION_TABLE,
  uaDetectFormat, isIpAddr, fmtMult, isSafeUrl, nonNegIntOr, parseBool, mergeConfig, applyKVConfig, validateAdminBody,
  safeEqual, aggregateUserInfo, parseClashProxyToNode, extractClashProxies,
  resolveSubToken, normalizeShareInput, makeShareToken,
  pickVisitorLang, PORTAL_I18N,
  normalizeSocialLinks,
  newShareId, newShareSecret, REGION_EMOJI,
  passwordPolicyError, hashPassword, verifyPassword,
  makeSessionCookie, verifySessionCookie, sessionTtlMs,
  encodeQrMatrix, qrSvgFromText,
};
