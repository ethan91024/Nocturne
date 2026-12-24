// 16-bit 像素美術：所有圖都用色階、網點與光源方向即時算出來，沒有外部圖片。
const Art = (() => {
  let g; const ramps = {}, BAY = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  function ramp(hex) { // 6 階：暗部偏藍紫、亮部偏黃，才有 16-bit 的色感
    if (ramps[hex]) return ramps[hex]; let [r, gg, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255); const mx = Math.max(r, gg, b), mn = Math.min(r, gg, b), d = mx - mn, l = (mx + mn) / 2; let h = 0, s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
    if (d) h = mx === r ? ((gg - b) / d + 6) % 6 * 60 : mx === gg ? ((b - r) / d + 2) * 60 : ((r - gg) / d + 4) * 60;
    const to = (h, a, k) => { const df = ((a - h + 540) % 360) - 180; return h + Math.max(-14, Math.min(14, df)) * k; };
    return ramps[hex] = [[.3, .9, 1.1], [.55, .7, 1.08], [.78, .4, 1.04], [1, 0, 1], [1.17, .4, .98], [1.36, .8, .92]].map(([m, k, sm], i) => `hsl(${to(h, i < 3 ? 255 : 55, k).toFixed(0)} ${Math.min(100, s * sm * 100).toFixed(0)}% ${Math.min(97, l * m * 100).toFixed(0)}%)`);
  }
  const px = (c, x, y, w = 1, h = 1) => { g.fillStyle = c; g.fillRect(x | 0, y | 0, w, h); };
  const dith = (v, x, y) => Math.floor(v + (BAY[(y & 3) * 4 + (x & 3)] + .5) / 16);
  const cl = (v, a, b) => Math.max(a, Math.min(b, v));
  function ell(cx, cy, rx, ry, hex, o = 0) { const R = ramp(hex); for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) { const u = (x + .5 - cx) / rx, v = (y + .5 - cy) / ry, q = u * u + v * v; if (q > 1) continue; let t = 3.15 - u * 1.1 - v * 1.5 + (q > .75 && u + v > .3 ? -.9 : 0) + o; px(R[cl(Math.round(t), 1, 5)], x, y); } }
  function tri(x, y, w, h, hex, lean = 0) { const R = ramp(hex); for (let i = 0; i < h; i++) { const ww = Math.max(1, Math.round(w * (i + 1) / h)), sx = Math.round(x + (w - ww) / 2 + lean * (1 - i / h)); px(R[3], sx, y + i, ww); px(R[4], sx, y + i); if (ww > 2) px(R[2], sx + ww - 1, y + i); } }
  function box(x, y, w, h, hex, line = true) { const R = ramp(hex); if (line) { px(R[0], x, y + 1, w, h - 2); px(R[0], x + 1, y, w - 2, h); x++; y++; w -= 2; h -= 2; } px(R[3], x, y, w, h); if (h > 7) px(R[2], x, y + Math.ceil(h * .72), w, h - Math.ceil(h * .72)); px(R[5], x, y, w, 1); px(R[4], x, y, 1, h); px(R[1], x + w - 1, y + 1, 1, h - 1); px(R[1], x, y + h - 1, w, 1); }
  const grad = (x, y, w, h, cols) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) px(cols[cl(dith(j / h * (cols.length - 1), x + i, y + j), 0, cols.length - 1)], x + i, y + j); };
  const rnd = s => () => (s = (s * 16807 + 11) % 2147483647) / 2147483647;
  const on = (ctx, f) => { const o = g; g = ctx; try { return f(); } finally { g = o; } };
  const make = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

  const INK = '#1a1626';
  // ── 房間與家具 ──
  function wall(x, y, w, h, hex, pat, wains) { const R = ramp(hex); px(R[3], x, y, w, h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { let c = 0; if (pat === 'stripe' && i % 12 < 5) c = 4; if (pat === 'dot' && ((i + (j / 8 | 0) % 2 * 6) % 12 === 3) && j % 8 === 3) c = 5; if (pat === 'brick' && (j % 7 === 6 || (i + (j / 7 | 0) % 2 * 8) % 16 === 0)) c = 2; if (pat === 'tile' && (i % 10 === 0 || j % 10 === 0)) c = 2; if (pat === 'diamond' && (Math.abs(i % 14 - 7) + Math.abs(j % 14 - 7) === 6)) c = 4; if (j < 3 || i < 2 || (i < 3 + (j % 3 === 0) && j < 40)) c = c === 4 || c === 5 ? 3 : 2; if (c) px(R[c], x + i, y + j); }
    if (wains) { const q = y + h - 26; box(x, q, w, 26, wains, false); for (let i = 4; i < w - 12; i += 20) { px(ramp(wains)[1], x + i, q + 6, 16, 1); px(ramp(wains)[1], x + i, q + 6, 1, 15); px(ramp(wains)[4], x + i, q + 21, 16, 1); px(ramp(wains)[4], x + i + 15, q + 6, 1, 16); } px(ramp(wains)[5], x, q, w, 2); px(ramp(wains)[1], x, q + 2, w, 1); } }
  function floor(x, y, w, hex, tile) { const R = ramp(hex); for (let j = 0; j < 10; j++) for (let i = 0; i < w; i++) { const row = j / 3 | 0; let c = 3; if (tile) c = ((i + j) / 8 + (j > 4 ? 1 : 0) | 0) % 2 ? 4 : 3; else { if (j % 5 === 4) c = 2; else if ((i + (j / 5 | 0) * 41) % 78 === 0) c = 2; else if (j % 5 === 1 && (i * 3 + row * 29) % 61 < 9) c = 4; else if (j % 5 === 2 && (i * 5 + row * 17) % 83 < 7) c = 2; } if (j < 1) c = Math.max(1, c - 1); px(R[c], x + i, y + j); } px(R[5], x, y + 9, w, 1); }
  function windowPane(x, y, w, h, night, seed = 3) { box(x - 3, y - 3, w + 6, h + 6, '#8a5b38'); grad(x, y, w, h, night ? ['#141a3c', '#1f2a5c', '#3d3f7e', '#6a4c8c'] : ['#5aa9e0', '#86c8ee', '#b8e4f4', '#fbeec8']); const r = rnd(seed * 97); if (night) { ell(x + w - 9, y + 8, 4, 4, '#f4ecc4', 1); for (let i = 0; i < 8; i++) px('#fff', x + r() * w, y + r() * h * .4); } else { px('#fff', x + 5, y + 7, 12, 3); px('#fff', x + 8, y + 5, 6, 2); }
    for (let i = 0; i < w;) { const bw = 5 + r() * 7 | 0, bh = 8 + r() * h * .45 | 0, ww = Math.min(bw, w - i); px(night ? '#10142e' : '#6d8fb4', x + i, y + h - bh, ww, bh); px(night ? '#252c58' : '#8fb0cc', x + i, y + h - bh, 1, bh); for (let a = 2; a < ww - 1; a += 3) for (let b = 2; b < bh - 1; b += 4) if (r() > .4) px(night ? '#ffd873' : '#c9e2ee', x + i + a, y + h - bh + b, 1, 2); i += bw; }
    px('#8a5b38', x + (w >> 1) - 1, y, 2, h); px('#b98452', x + (w >> 1) - 1, y, 1, h); px('#8a5b38', x, y + (h >> 1), w, 1); for (let i = 0; i < 6; i++) px('#ffffff40', x + 4 + i, y + h - 10 - i, 2, 1); box(x - 5, y + h + 2, w + 10, 4, '#b98452'); }
  function curtain(x, y, h, hex) { const R = ramp(hex); for (let i = 0; i < 9; i++) px(R[[4, 3, 2, 1, 4, 3, 2, 4, 1][i]], x + i, y, 1, h - (i % 4 === 3 ? 1 : 0)); px(R[5], x, y + h * .6 | 0, 9, 1); }
  function shelf(x, b, w, h, seed) { box(x, b - h, w, h, '#7a4a2a'); const r = rnd(seed * 131); for (let y = b - h + 3; y < b - 10; y += 15) { px('#2c1a20', x + 3, y, w - 6, 13); for (let i = x + 4; i < x + w - 7;) { if (r() < .16) { ell(i + 3, y + 10, 2.6, 2.6, ['#e8b83a', '#6fb0c8', '#c86a7a'][r() * 3 | 0]); i += 7; continue; } const bw = 2 + r() * 3 | 0, bh = 8 + r() * 4 | 0, R = ramp(['#c04a44', '#3f7fa8', '#e0a63a', '#4f8f5a', '#8a5aa0', '#d8cdb0'][r() * 6 | 0]); px(R[3], i, y + 13 - bh, bw, bh); px(R[5], i, y + 13 - bh, 1, bh); px(R[1], i, y + 15 - bh, bw, 1); i += bw; } px('#a9703f', x + 2, y + 13, w - 4, 1); } }
  function plant(x, b, big) { box(x + 3, b - 10, 13, 10, '#c4673a'); box(x + 2, b - 12, 15, 4, '#d97f4c'); const c = '#3c8f4a', n = big ? 30 : 22; for (const [dx, dy, rx, ry] of [[3, .55, 5, 3], [15, .5, 5, 3], [9, .95, 4, 6], [4, .8, 4, 4], [14, .82, 4, 4], [9, .65, 5, 4]]) ell(x + dx, b - 10 - n * dy * .75, rx, ry, c); px('#256b3c', x + 9, b - 24, 1, 12); px('#8fd07a', x + 7, b - 10 - n * .7); }
  function lamp(x, y, night) { px('#2a2436', x, y, 1, 7); tri(x - 6, y + 6, 13, 6, '#c8503c'); px('#fff6c0', x - 4, y + 12, 9, 2); if (night) for (let j = 0; j < 60; j++) { const q = 5 + (j * .42 | 0); px('#ffdf8a22', x - q, y + 14 + j, q * 2 + 1); if (j < 34) px('#ffdf8a18', x - (q >> 1), y + 14 + j, q); } }
  function frame(x, y, w, h, kind) { box(x, y, w, h, '#d6a33a'); grad(x + 3, y + 3, w - 6, h - 6, kind ? ['#f2b06a', '#e87a6a', '#7a4a8a'] : ['#9ad4e8', '#dcefd8', '#5a9a5a']); if (kind) ell(x + w / 2, y + h / 2, 3, 3, '#ffe28a', 1); else tri(x + 5, y + h - 10, 10, 7, '#5a6f8a'); }
  function desk(x, b, lit, t, face) { const R = ramp('#a8693a'); px('#1a162640', x, b - 1, 29, 2); box(x + 1, b - 12, 4, 12, '#7d4a28'); box(x + 21, b - 12, 7, 12, '#8a5530'); px('#d9b060', x + 24, b - 8, 2, 1); px('#d9b060', x + 24, b - 4, 2, 1); box(x - 1, b - 15, 31, 5, '#b87a48'); box(x + 21, b - 24, 9, 9, '#3a4058'); px(lit ? '#123850' : '#20263a', x + 22, b - 23, 6, 6); if (lit) for (let i = 0; i < 3; i++) px(['#7ff0c8', '#8fd0ff', '#ffd873'][(i + (t * 3 | 0) + x) % 3], x + 23, b - 22 + i * 2, 1 + ((t * 5 + i * 3 + x) % 4 | 0), 1); px('#e9e4d4', x + 9, b - 15, 9, 2); px('#b9b2a4', x + 9, b - 13, 9, 1); if (face) { box(x, b - 19, 5, 5, '#d85a4a'); } }
  // 生活雜物：故意擺得不整齊
  const clutter = {
    notes(x, y, seed = 1) { const r = rnd(seed * 71); box(x, y, 34, 22, '#b98452'); px('#d2a26c', x + 2, y + 2, 30, 18); for (let i = 0; i < 6; i++) { const c = ['#ffe27a', '#f7a9b0', '#a6dcec', '#b9e29a', '#fff6e0'][r() * 5 | 0], a = x + 3 + (i % 3) * 10 + (r() * 3 | 0), b = y + 3 + (i / 3 | 0) * 9 + (r() * 2 | 0); px(c, a, b, 7, 6); px('#0003', a, b + 5, 7); px('#5a4a5a', a + 1, b + 2, 3 + r() * 3 | 0); px('#d1404a', a + 3, b); } },
    boxes(x, b) { box(x, b - 12, 17, 12, '#c4935a'); px('#e8d2a0', x + 7, b - 11, 3, 5); box(x + 3, b - 21, 12, 9, '#d3a56c'); px('#8a5a34', x + 5, b - 17, 5); tri(x + 1, b - 14, 5, 3, '#d3a56c'); },
    bin(x, b) { box(x, b - 11, 9, 11, '#6d86a0'); ell(x + 3, b - 12, 2.4, 2, '#f4efe2'); ell(x + 7, b - 12, 2, 2, '#f4efe2'); ell(x + 13, b - 1, 1.8, 1.6, '#f4efe2'); },
    cable(x, b, w) { for (let i = 0; i < w; i++) px('#3a3348', x + i, b - 3 + Math.round(Math.sin(i * .35) * 1.6)); },
    calendar(x, y) { box(x, y, 17, 19, '#f7f1e2'); px('#cf4038', x + 1, y + 1, 15, 5); px('#3a3348', x + 4, y - 1, 1, 3); px('#3a3348', x + 12, y - 1, 1, 3); },
    board(x, y, seed) { const r = rnd(seed * 37); box(x, y, 46, 27, '#b8bfc9'); px('#f8faf7', x + 2, y + 2, 42, 22); const c = ['#d1504a', '#3f7fb0', '#3d8f5a']; for (let i = 0; i < 3; i++) { box(x + 5 + i * 13, y + 5 + (r() * 5 | 0), 9, 6, ['#ffe27a', '#a6dcec', '#f7a9b0'][i]); px(c[i], x + 4 + i * 13, y + 18, 5 + r() * 5 | 0); px(c[(i + 1) % 3], x + 4 + i * 13, y + 21, 3 + r() * 5 | 0); } px('#d1504a', x + 30, y + 25, 5); px('#3f7fb0', x + 37, y + 25, 5); },
    mug(x, b, c) { box(x, b - 6, 6, 6, c); px(ramp(c)[0], x + 6, b - 5, 1, 3); px('#5a3424', x + 1, b - 6, 4); },
    cabinet(x, b) { box(x, b - 30, 18, 30, '#9aa6b0'); for (let i = 0; i < 3; i++) { box(x + 2, b - 28 + i * 9, 14, 8, '#b4bfc8'); px('#5a6470', x + 7, b - 25 + i * 9, 4); } box(x + 2, b - 35, 12, 5, '#4f8f5a'); box(x + 3, b - 39, 12, 4, '#d8a03a'); },
  };
  // ── 上材質：把單一顏色的色塊變成有明暗、紋理和反光的表面；描邊跟著物件的顏色走 ──
  const h2 = (a, b) => { let n = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) | 0; n = Math.imul(n ^ n >>> 13, 1274126177); return ((n ^ n >>> 16) >>> 0) / 4294967296; };
  const smooth = (x, y) => { const a = Math.floor(x), b = Math.floor(y), u = x - a, v = y - b, s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v); return (h2(a, b) * (1 - s) + h2(a + 1, b) * s) * (1 - t) + (h2(a, b + 1) * (1 - s) + h2(a + 1, b + 1) * s) * t; };
  const kindOf = (r, g, b) => { const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 510, s = mx ? (mx - mn) / mx : 0; if (l > .82) return 'paper'; if (l < .17) return 'dark'; if (r > g && g > b && s > .2 && (g - b) / (mx - mn) > .28 && (g - b) / (mx - mn) < .82 && s < .72) return 'wood'; return s < .3 ? 'metal' : 'cloth'; };
  const GRAIN = {
    wood: (x, y, H) => { const row = h2(y, 7), n = smooth((x + row * 40) / 9, y * .9), k = smooth(x / 13 + 3, y / 7); return (n - .5) * .2 + (h2(Math.floor((x + row * 31) / 7), y) > .86 ? -.09 : 0) + (k > .86 ? -.12 : 0); },
    cloth: (x, y) => ((x + y) & 1 ? .025 : -.025) + (smooth(x / 6, y / 4) - .5) * .15,
    metal: (x, y) => { const q = ((x + y * .7) % 34 + 34) % 34; return (q < 3 ? .1 : q < 5 ? .05 : 0) + (smooth(x / 11, y / 2) - .5) * .06; },
    paper: (x, y) => (smooth(x / 5, y / 5) - .5) * .05,
    dark: (x, y) => { const q = ((x + y) % 23 + 23) % 23; return q < 3 ? .22 : (smooth(x / 5, y / 3) - .5) * .12; },
    plaster: (x, y) => (smooth(x / 10, y / 6) - .5) * .07 + (h2(x, y) > .93 ? -.035 : 0),
  };
  // 先畫在一張記憶體畫布上再上材質，讀像素才快；回傳新的一張
  const pads = {}, craft = (w, h, ox, oy, f) => { const c = pads[w + 'x' + h] ||= make(w, h), q = c.soft ||= c.getContext('2d', { willReadFrequently: true }); q.setTransform(1, 0, 0, 1, 0, 0); q.clearRect(0, 0, w, h); q.translate(-ox, -oy); f(q); return finish(c, ox, oy); };
  // 裁掉四周透明的部分，貼圖才快；[圖, 往右幾格, 往下幾格]
  const trim = c => { const [a, b, w, h] = c.box || [0, 0, 1, 1], t = make(w, h); t.getContext('2d').drawImage(c, -a, -b); if (c.full) t.full = [c.full[0] - a, c.full[1] - b, c.full[2], c.full[3]]; return [t, a, b]; };
  const NB = [1, 0, -1, 0, 0, 1, 0, -1], INKV = 0xff43282b, KIND = new Map();
  function finish(c, ox = 0, oy = 0, force) {
    const w = c.width, h = c.height, im = (c.soft || c.getContext('2d')).getImageData(0, 0, w, h), d = im.data, live = new Uint32Array(d.buffer), o = make(w, h), G = force && GRAIN[force];
    let x0 = w, x1 = -1, y0 = h, y1 = -1, a0 = w, a1 = -1, b0 = h, b1 = -1; for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) if (live[i]) { if (live[i] >>> 24 > 200) { if (x < a0) a0 = x; if (x > a1) a1 = x; if (y < b0) b0 = y; b1 = y; } if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; y1 = y; } if (x1 < 0) return o; o.box = [x0, y0, x1 - x0 + 1, y1 - y0 + 1]; o.full = [a0, b0, a1 - a0 + 1, b1 - b0 + 1]; // full 是不含半透明影子的範圍
    const p = live.slice(), up = new Uint16Array(w * h), lf = new Uint16Array(w * h), dn = new Uint16Array(w * h), rt = new Uint16Array(w * h);
    for (let y = y0; y <= y1; y++) for (let x = x0, i = y * w + x0; x <= x1; x++, i++) { if (y > y0 && p[i] === p[i - w]) up[i] = up[i - w] + 1; if (x > x0 && p[i] === p[i - 1]) lf[i] = lf[i - 1] + 1; }
    for (let y = y1; y >= y0; y--) for (let x = x1, i = y * w + x1; x >= x0; x--, i--) { if (y < y1 && p[i] === p[i + w]) dn[i] = dn[i + w] + 1; if (x < x1 && p[i] === p[i + 1]) rt[i] = rt[i + 1] + 1; }
    for (let y = y0; y <= y1; y++) for (let x = x0, i = y * w + x0; x <= x1; x++, i++) {
      const v = p[i]; if (v >>> 24 !== 255) continue; const j = i * 4;
      if (v === INKV) { // 描邊：外框留深，裡面的線染成旁邊的顏色
        let n = 0, r = 0, g2 = 0, b = 0, out = false; for (let e = 0; e < 8; e += 2) { const X = x + NB[e], Y = y + NB[e + 1], t = X < 0 || Y < 0 || X >= w || Y >= h ? 0 : p[Y * w + X]; if (t >>> 24 < 200) out = true; else if (t !== INKV) { n++; r += t & 255; g2 += t >> 8 & 255; b += t >> 16 & 255; } }
        if (n) { const m = out ? .3 : .62; d[j] = d[j] * (1 - m) + r / n * .42 * m; d[j + 1] = d[j + 1] * (1 - m) + g2 / n * .36 * m; d[j + 2] = d[j + 2] * (1 - m) + b / n * .46 * m; } continue; }
      const H = up[i] + dn[i] + 1, L = lf[i] + rt[i] + 1; if (H * L < 9 || H < 2 && L < 9) continue;
      let f = G; if (!f) { f = KIND.get(v); if (!f) KIND.set(v, f = GRAIN[kindOf(d[j], d[j + 1], d[j + 2])]); }
      const a = Math.min(1, H / 9), u = H > 2 ? up[i] / (H - 1) - .5 : 0, z = L > 5 ? lf[i] / (L - 1) - .5 : 0;
      let t = f(x + ox, y + oy) - u * .2 * a - z * .07; if (H > 5 && !dn[i]) t -= .07; if (H > 5 && !up[i]) t += .06; if (L > 7 && !rt[i]) t -= .06;
      t = Math.floor(t / .05 + .5 + (BAY[(y & 3) * 4 + (x & 3)] / 16 - .47) * .7) * .05; // 分階再抖動，保持像素感
      d[j] = Math.min(255, d[j] * (1 + t * (t > 0 ? 1.05 : 1.15))); d[j + 1] = Math.min(255, d[j + 1] * (1 + t * (t > 0 ? .95 : 1.08))); d[j + 2] = Math.min(255, d[j + 2] * (1 + t * (t > 0 ? .62 : .72)));
    }
    o.getContext('2d').putImageData(im, 0, 0); return o;
  }
  return { craft, trim, finish, smooth, h2, on, make, px, ell, tri, box, grad, ramp, rnd, dith, wall, floor, windowPane, curtain, shelf, plant, lamp, frame, desk, clutter };
})();
