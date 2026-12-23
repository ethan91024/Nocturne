// 斜角 2.5D 辦公室。地圖單位是「格」，一格 32x16 像素；(x 往右下、y 往左下、z 往上)。
const Office = (() => {
  const { px, ell, tri, box, ramp } = Art, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const C0 = 0, CW = 12, AX = 13.2, C1 = 14.4, N = 26.4, TD = 8.2, D = 9, KD = 8.6, BD = 8.4, WH = 58, MX = 30, MT = 104, MB = 54; // 欄位、走道、深度、牆高、邊界
  let S = { projects: [], agents: [], tasks: [] }, sim = new Map(), hits = [], onPick = () => {}, cv, o, buf, big, stat, items = [], statKey = '', k = 1, W = 700, H = 500, OX = 0, OY = 0, hover = null, sel = null, night = false;
  let party = null, seen = null, nextParty = Date.now() + 12e4 + Math.random() * 2e5, bot = { x: C1 + 2, d: 1 }; const texts = [];
  const rows = () => Math.max(1, Math.ceil(S.projects.length / 2)), YA = () => TD + D * rows(), YB = () => YA() + KD, M = () => YB() + BD; // 前排主管、中間專案室、後兩排公共空間
  let SX = 0, SY = 0; const shift = (x, y, f) => { SX += x; SY += y; f(); SX -= x; SY -= y; }; // 每間房用自己的座標擺家具
  const P = (x, y, z = 0) => (x += SX, y += SY, [Math.round(OX + (x - y) * 16), Math.round(OY + (x + y) * 8 - z)]);
  let cur;

  // ── 斜角基本形 ──
  const strip = (c, x, y, w, h) => { cur.fillStyle = c; cur.fillRect(x, y, w, h); };
  function iso(x, y, w, d, z, h, hex, op = {}) { // 三面立體方塊
    const R = ramp(hex), wn = Math.round(w * 16), dn = Math.round(d * 16), [lx, ly] = P(x, y + d, z + h), [bx, by] = P(x, y, z + h), top = op.top ? ramp(op.top) : R;
    const n = wn + dn; for (let i = 0; i < n; i++) { const a = i < dn ? ly - (i >> 1) : ly - (dn >> 1) + ((i - dn) >> 1), b = i < wn ? ly + (i >> 1) : ly + (wn >> 1) - ((i - wn) >> 1); strip(top[4], lx + i, a, 1, Math.max(1, b - a + 1)); if (i >= dn) strip(top[5], lx + i, a, 1, 1); }
    if (h > 0) { for (let i = 0; i < wn; i++) { const y0 = ly + (i >> 1) + 1; strip(R[3], lx + i, y0, 1, h); strip(R[1], lx + i, y0 + h - 1, 1, 1); } for (let i = 0; i < dn; i++) { const y0 = ly + (wn >> 1) - (i >> 1) + 1; strip(R[2], lx + wn + i, y0, 1, h); strip(R[1], lx + wn + i, y0 + h - 1, 1, 1); } strip(R[5], lx + wn, ly + (wn >> 1) + 1, 1, h); strip(R[0], lx, ly, 1, h + 1); strip(R[0], lx + n, ly + (wn >> 1) - (dn >> 1), 1, h + 1); }
    if (!op.soft) { for (let i = 0; i < n; i++) { const a = i < dn ? ly - (i >> 1) : ly - (dn >> 1) + ((i - dn) >> 1), b = i < wn ? ly + (i >> 1) : ly + (wn >> 1) - ((i - wn) >> 1); strip(R[0], lx + i, a - 1, 1, 1); strip(R[0], lx + i, b + h + 1, 1, 1); } }
    if (op.left) desc(face(wn, h, op.left), lx, ly + 1); if (op.right) asc(face(dn, h, op.right), lx + wn, ly + (wn >> 1) + 1);
  }
  const face = (w, h, f) => { const c = Art.make(Math.max(1, w), Math.max(1, h)); Art.on(c.getContext('2d'), () => f(w, h)); return c; };
  const desc = (c, x, y) => { for (let i = 0; i < c.width; i++) cur.drawImage(c, i, 0, 1, c.height, x + i, y + (i >> 1), 1, c.height); }; // 沿 x 往右下
  const asc = (c, x, y) => { for (let i = 0; i < c.width; i++) cur.drawImage(c, i, 0, 1, c.height, x + i, y - (i >> 1), 1, c.height); }; // 沿 y 往右上
  const wallY = (x, z, c) => { const [a, b] = P(x, 0, z + c.height); desc(c, a, b); }, wallX = (y, z, c) => { const [a, b] = P(0, y + c.width / 16, z + c.height); asc(c, a, b); }; // 兩面牆的掛飾
  const at2 = (x, y, z, f) => { const [a, b] = P(x, y, z); Art.on(cur, () => f(a, b)); };
  const shadow = (x, y, rx, ry) => at2(x, y, 0, (a, b) => { for (let j = -ry; j <= ry; j++) { const q = Math.round(rx * Math.sqrt(1 - j * j / (ry * ry + .1))); px('#1a162630', a - q, b + j, q * 2); } });

  // ── 地板材質（逐點上色）──
  const rgbs = {}, probe = Art.make(1, 1).getContext('2d', { willReadFrequently: true });
  const rgb = hex => rgbs[hex] ||= ramp(hex).map(c => { probe.fillStyle = c; probe.fillRect(0, 0, 1, 1); return [...probe.getImageData(0, 0, 1, 1).data]; });
  const fl = n => Math.floor(n), MAT = {
    plank: (x, y) => { const r = fl(y * 3), s = (r * 7 % 5) * .9; if (y * 3 % 1 < .13 || (x + s) % 3.2 < .06) return 2; return ((fl((x + s) / 3.2) * 3 + r * 5) % 7) < 2 ? 4 : 3; },
    herring: (x, y) => { const a = fl(x * 2), b = fl(y * 2), v = (a + b) % 4 < 2, u = v ? x * 6 % 3 : y * 6 % 3; return (v ? y * 2 % 1 : x * 2 % 1) < .1 ? 2 : u < 1.5 ? 3 : 4; },
    carpet: (x, y) => (x % 1.6 < .05 || y % 1.6 < .05) ? 2 : (fl(x / 1.6) + fl(y / 1.6)) % 2 ? 3 : 4,
    check: (x, y) => (x % .8 < .05 || y % .8 < .05) ? 2 : (fl(x / .8) + fl(y / .8)) % 2 ? 5 : 3,
    terrazzo: (x, y) => { const q = (fl(x * 7) * 73 + fl(y * 7) * 151) % 41; return (x % 2 < .04 || y % 2 < .04) ? 2 : q === 0 ? 1 : q < 3 ? 2 : q < 5 ? 5 : 4; },
  };
  const THEME = [ // 每間工作室自己的配色與材質
    { floor: ['#b98254', 'plank'], wall: '#dfe3cf', wains: '#7f9a72', rug: '#5f8f6a', accent: '#e0a63a' }, { floor: ['#8e9db0', 'carpet'], wall: '#e9d6c0', wains: '#b9694a', rug: '#d8754a', accent: '#4f86a8' },
    { floor: ['#a8765a', 'herring'], wall: '#d6d3e4', wains: '#7a70a0', rug: '#8a6fb8', accent: '#e87a8a' }, { floor: ['#c9b48e', 'plank'], wall: '#cfe0e2', wains: '#4f8590', rug: '#3f8f98', accent: '#e8b83a' },
    { floor: ['#9a8f9c', 'carpet'], wall: '#ecdcb6', wains: '#a87f3c', rug: '#c9983f', accent: '#6f9a5a' }, { floor: ['#b87f62', 'herring'], wall: '#ecd2d4', wains: '#a86272', rug: '#c26a80', accent: '#5a9ac0' },
  ];
  const pos = i => ({ x: i % 2 ? C1 : C0, y: TD + D * (i >> 1) }), crew = pid => S.agents.filter(a => a.projectId === pid);
  function floorAt(x, y) {
    if (x > CW && x < C1) return Math.abs(x - AX) < .62 ? ['#5d7f86', 'carpet', Math.abs(x - AX) > .52 ? 2 : 0] : ['#e2dccb', 'terrazzo'];
    const L = x < CW, u0 = L ? x : x - C1, ell2 = (cx, cy, rx, ry, v) => ((u0 - cx) / rx) ** 2 + ((v - cy) / ry) ** 2;
    if (y < TD) { if (L) return x > 3 && x < 9.6 && y > 2 && y < 7 ? ['#a63c40', 'carpet', x < 3.2 || x > 9.4 || y < 2.2 || y > 6.8 ? 5 : 0] : ['#96583a', 'herring']; const e = ell2(4.8, 4.9, 3.9, 2.4, y); return e < 1 ? ['#5f7f9c', 'carpet', e > .88 ? 5 : 0] : ['#bfa27c', 'plank']; }
    if (y >= YB()) { const v = y - YB(); if (L) return x < 4.75 ? ['#b9d2da', 'check'] : ['#c98f62', 'herring']; const e = ell2(4.1, 5.1, 3.9, 2.3, v); return e < 1 ? ['#4f5f8e', 'carpet', e > .9 ? 5 : 0] : ['#6f5f88', 'carpet']; }
    if (y >= YA()) { const v = y - YA(); if (L) return ['#d9e2dc', 'check']; return u0 > 2 && u0 < 10.4 && v > 1.1 && v < 6.5 ? ['#c9a878', 'carpet', fl(x * 1.25) % 3 === 0 ? 5 : 4] : ['#a87650', 'plank']; }
    const i = fl((y - TD) / D) * 2 + (L ? 0 : 1), p = S.projects[i], q = pos(i), t = THEME[i % 6]; if (!p) return ['#a39c94', 'terrazzo'];
    if (crew(p.id).length <= 4) { const a = (x - q.x - 5.4) / 3.7, b = (y - q.y - 6.4) / 1.8, e = i % 3 === 1 ? Math.max(Math.abs(a), Math.abs(b)) : a * a + b * b; if (e < 1) return [t.rug, 'carpet', e > .86 ? 5 : 0]; } return t.floor;
  }
  function paintFloor(g) {
    const im = g.getImageData(0, 0, W, H), d = im.data, m = M(); for (let sy = 0; sy < H; sy++) for (let sx = 0; sx < W; sx++) { const a = (sx - OX) / 16, b = (sy - OY) / 8, x = (a + b) / 2, y = (b - a) / 2; if (x < 0 || y < 0 || x >= N || y >= m) continue; const [hex, mat, edge] = floorAt(x, y); let t = edge || MAT[mat](x, y); const ry = y < TD ? y : y < YA() ? (y - TD) % D : y < YB() ? y - YA() : y - YB(); if (x < .28 || y < .28 || (x < CW || x > C1) && ry < .22) t = Math.max(1, t - 1); const c = rgb(hex)[t], i = (sy * W + sx) * 4; d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255; } g.putImageData(im, 0, 0);
  }

  // ── 家具 ──
  const add = (x, y, z, draw, live) => { const a = SX, b = SY; items.push({ k: x + y + a + b, x: x + a, y: y + b, live, draw: t => { const p = SX, q = SY; SX = a; SY = b; draw(t); SX = p; SY = q; } }); }, WOOD = '#a86c42', DARK = '#6f4630';
  const plant = (x, y, s = 1) => add(x + .3, y + .3, 0, () => at2(x + .3, y + .3, 0, (a, b) => { shadow(x + .3, y + .3, 11, 4); Art.plant(a - 9, b + 4, s > 1); }));
  const planter = (x, y, w, d) => add(x + w / 2, y + d / 2, 0, () => { iso(x, y, w, d, 0, 9, '#e6e0d2'); const n = Math.max(2, Math.round((w + d) * 2)); for (let i = 0; i < n; i++) at2(x + .15 + (w - .3) * (w > d ? i / (n - 1) : .5), y + .15 + (d - .3) * (d >= w ? i / (n - 1) : .5), 10, (a, b) => { ell(a, b - 3, 4, 5 + i % 2 * 2, i % 3 === 1 ? '#6aa84f' : '#3f8f4f'); if (i % 3 === 0) ell(a + 1, b - 8, 1.6, 1.6, '#f08a9a', 1); }); });
  const chair = (x, y, c) => { iso(x - .3, y - .3, .6, .6, 3, 3, c, { soft: true }); iso(x - .3, y - .36, .6, .12, 5, 11, c); };
  function glass(x, y, len, along, hgt = 24, tint = '#a9dbe2') { add(along === 'x' ? x + len / 2 : x, along === 'x' ? y : y + len / 2, 0, () => { // 木框玻璃隔間
    const w = along === 'x' ? len : .12, d = along === 'x' ? .12 : len, n = Math.round(len * 16), [a, b] = along === 'x' ? P(x, y + .12, hgt) : P(x + .12, y + len, hgt); iso(x, y, w, d, 0, 5, WOOD, { soft: true });
    for (let i = 0; i < n; i++) { const yy = along === 'x' ? b + (i >> 1) : b - (i >> 1); strip(i % 22 < 2 || i > n - 3 ? ramp(DARK)[3] : tint + '4a', a + i, yy, 1, hgt - 5); if (i % 22 > 5 && i % 22 < 9) strip('#ffffff50', a + i, yy + 2, 1, hgt - 9); strip(ramp(WOOD)[4], a + i, yy - 1, 1, 2); } }); }
  function sign(x, y, w, hex, pw) { add(x + w / 2 - .5, y, 0, () => iso(x, y - .06, w, .16, 0, 15, hex)); add(x + pw / 2, y + .05, 0, () => iso(x + .3, y - .06, pw, .2, 15, 16, hex, { left: (a, b) => { px(ramp(hex)[2], 0, 0, a, b); px(ramp(hex)[4], 0, 0, a, 1); px('#f2d27a', 2, 2, 1, 1); px('#f2d27a', a - 3, 2, 1, 1); } })); } // 矮牆與名牌
  function side(x, y0, y1, doors, h) { let y = y0; for (const d of [...doors, 99]) { const e = Math.min(y1, d - .75); if (e - y > .4) glass(x, y, e - y, 'y', h); y = d + .75; } } // 玻璃隔間，留門口
  function desk(x, y, on, t, i) { // 桌面、筆電、雜物
    iso(x + .08, y + .08, .14, .7, 0, 12, DARK, { soft: true }); iso(x + 1.45, y + .08, .35, .7, 0, 12, '#8d99a6', { left: (w, h) => { px('#5d6875', 1, 4, w - 2, 1); px('#5d6875', 1, 8, w - 2, 1); } }); iso(x, y, 1.85, .86, 12, 3, ['#c99360', '#d8b483', '#b87a52'][i % 3]);
    at2(x + 1.45, y + .5, 15, (a, b) => { px('#2b2438', a - 6, b - 1, 12, 3); box(a - 6, b - 11, 12, 10, '#454d66'); px(on ? '#15384e' : '#232a3e', a - 4, b - 9, 8, 6); if (on) for (let j = 0; j < 3; j++) px(['#7ff0c8', '#8fd0ff', '#ffd873'][(j + fl(t * 3) + i) % 3], a - 3, b - 8 + j * 2, 1 + fl(t * 5 + j * 3 + i) % 6); });
    at2(x + .35, y + .55, 15, (a, b) => { if (i % 3 === 0) { px('#fbf6e6', a - 5, b - 2, 9, 3); px('#d9d0bc', a - 5, b + 1, 9); px('#7fa8c0', a - 3, b - 1, 5); } else if (i % 3 === 1) Art.clutter.mug(a - 3, b + 1, '#d85a4a'); else { box(a - 5, b - 5, 9, 3, '#4f8f5a'); box(a - 4, b - 8, 8, 3, '#d8a03a'); } }); at2(x + .85, y + .66, 15, (a, b) => { px('#e9e4d4', a - 6, b - 1, 12, 3); px('#b9b2a4', a - 6, b + 2, 12); });
  }
  const shelfX = (y, d, h, s) => add(.4, y + d / 2, 0, () => iso(0, y, .7, d, 0, h, '#7a4a2a', { right: (w, hh) => Art.shelf(0, hh, w, hh, s) })), shelfY = (x, w, h, s, y = 0) => add(x + w / 2, y + .4, 0, () => iso(x, y, w, .7, 0, h, '#7a4a2a', { left: (a, b) => Art.shelf(0, b, a, b, s) }));
  const shelfFree = (x, y, s) => add(x + .9, y + .4, 0, () => { shadow(x + .9, y + .5, 22, 8); iso(x, y, 1.8, .6, 0, 32, '#7a4a2a', { left: (a, b) => Art.shelf(0, b, a, b, s + 9) }); });
  const sofa = (x, y, w, c) => add(x + w / 2, y - .1, 0, () => { shadow(x + w / 2, y + .6, w * 14, 6); iso(x, y, w, .35, 0, 19, c); iso(x, y + .3, w, .9, 0, 9, c); const n = Math.round(w / 1.3); for (let i = 1; i < n; i++) at2(x + w * i / n, y + .35, 9, (a, b) => { for (let q = 0; q < 14; q++) px(ramp(c)[2], a - q, b + (q >> 1)); }); iso(x - .25, y, .3, 1.25, 0, 14, c); iso(x + w, y, .3, 1.25, 0, 14, c); });
  const cushion = (x, y, z, c) => at2(x, y, z, (a, b) => { ell(a, b - 5, 6, 5, c); }), bean = (x, y, c) => add(x, y, 0, () => { shadow(x, y, 13, 5); at2(x, y, 0, (a, b) => { ell(a, b - 5, 12, 7, c); ell(a - 1, b - 11, 8, 6, c); px(ramp(c)[1], a - 5, b - 8, 9); }); });
  const table = (x, y, w, d, h, c, f) => add(x + w / 2, y + d / 2, 0, () => { shadow(x + w / 2, y + d / 2, (w + d) * 7, (w + d) * 3); for (const [a, b] of [[.1, .1], [w - .22, .1], [.1, d - .22], [w - .22, d - .22]]) iso(x + a, y + b, .12, .12, 0, h, DARK, { soft: true }); iso(x, y, w, d, h, 3, c); f && f(h + 3); });
  const stool = (x, y, c) => add(x, y, 0, () => { iso(x - .06, y - .06, .12, .12, 0, 9, '#4b4658', { soft: true }); at2(x, y, 9, (a, b) => ell(a, b, 6, 3, c)); });
  const floorLamp = (x, y) => add(x, y, 0, () => at2(x, y, 0, (a, b) => { ell(a, b, 5, 2.4, '#4b4658'); px('#4b4658', a, b - 38, 1, 38); if (night) for (let i = 0; i < 26; i++) px('#ffdf8a26', a - 6 - (i >> 1), b - 34 + i, 13 + i); tri(a - 7, b - 46, 15, 11, '#f0d9a0'); px('#fff6c8', a - 6, b - 35, 13, 2); }));

  const row = n => n ? 5.7 : 2.3, arcade = (x, c, m) => add(x + .6, 1, 0, t => iso(x, .35, 1.2, 1, 0, 42, c, { left: (w, h) => { px(m, 1, 2, w - 2, 5); px('#ffe27a', 4, 3, w - 8, 3); px('#20183a', 2, 10, w - 4, 13); for (let i = 0; i < 4; i++) px(['#ffd23c', '#7ff0c8', '#ff7a9a', '#8fd0ff'][i], 3 + (t * (3 + i) + i * 5 + x) % (w - 7), 12 + i * 2, 2, 2); px('#2b2438', 1, 25, w - 2, 3); px('#e84a4a', 4, 25, 2, 2); px('#7ff0c8', 10, 25, 2, 2); px('#e8b83a', 6, 33, 6, 6); } }), true);
  function furnish() { // 平面配置：每間房各自擺家具
    items = [];
    // 老闆室
    shift(1.7, 1.2, () => {
      add(4.6, 4.2, 0, () => { iso(3.3, 3.5, 2.9, 1.15, 0, 15, '#7d4630', { left: (w, h) => { for (const a of [3, 25]) { px('#9c5c40', a, 3, 18, 9); px('#5e3222', a, 11, 18, 1); } } }); iso(3.15, 3.38, 3.2, 1.35, 15, 3, '#9c5a3a'); at2(5.7, 3.9, 18, (a, b) => { box(a - 8, b - 14, 16, 12, '#454d66'); px('#8fd0ff', a - 6, b - 12, 12, 8); px('#d8f0fa', a - 5, b - 11, 4, 2); }); at2(3.9, 4.2, 18, (a, b) => { px('#fbf6e6', a - 6, b - 2, 12, 4); px('#cf4038', a + 1, b - 1, 4, 2); }); at2(4.8, 4.35, 18, (a, b) => { px('#e8b83a', a - 6, b - 1, 12, 3); px('#8a6a20', a - 6, b + 2, 12); }); });
      add(4.5, 2.3, 0, () => { iso(4.1, 2.15, .95, .2, 6, 24, '#7a3038'); iso(4.1, 2.2, .95, .8, 5, 4, '#7a3038'); });
    });
    shelfX(1, 3, 44, 4); add(8.9, .4, 0, () => iso(7.6, 0, 2.6, .7, 0, 17, '#8d5836', { left: (w, h) => { for (let i = 0; i < 3; i++) { px('#a86c44', 2 + i * 13, 3, 11, 11); px('#e8c87a', 10 + i * 13, 8, 1, 2); } } })); add(8.9, .5, 0, () => { for (const [a, c] of [[8.1, '#e8b83a'], [8.9, '#c9d2dc'], [9.7, '#cf8a4a']]) at2(a, .4, 17, (q, b) => { ell(q, b - 7, 4, 5, c); px(ramp(c)[1], q - 1, b - 3, 3, 3); box(q - 4, b - 1, 9, 3, '#4b3428'); }); });
    plant(.4, .2, 2); plant(10.9, .3, 2); floorLamp(.7, 4.8); add(1, 6, 0, () => { iso(.3, 5.4, 1.2, 1.5, 0, 9, '#c9a06a'); iso(.3, 5.4, .3, 1.5, 0, 19, '#c9a06a'); cushion(1.05, 6.2, 10, '#a63c40'); }); side(CW - .1, .3, TD - .2, [4.6]);
    // 大主管會議室
    shift(C1, 0, () => {
      table(2.9, 4, 3.8, 1.6, 10, '#d8b483', z => { for (const x of [3.6, 5.8]) at2(x, 4.7, z, (a, b) => { px('#fbf6e6', a - 7, b - 3, 10, 4); px('#7fa8c0', a - 5, b - 2, 6); }); at2(4.8, 5, z, (a, b) => Art.clutter.mug(a, b + 1, '#5a9ac0')); }); for (const [x, y] of [[2.2, 4.8], [3.7, 6.3], [5.9, 6.3], [7.4, 4.8]]) stool(x, y, '#e0a63a');
      add(11.3, .5, 0, () => { iso(10.8, .05, 1.1, .8, 0, 32, '#9aa6b0', { left: (w, h) => { for (let i = 0; i < 3; i++) { box(1, 2 + i * 10, w - 2, 9, '#b4bfc8'); px('#5a6470', 6, 5 + i * 10, 5); } } }); at2(11.4, .4, 32, (a, b) => { box(a - 6, b - 5, 12, 5, '#4f8f5a'); box(a - 5, b - 9, 11, 4, '#d8a03a'); }); }); plant(11, 7); plant(.5, 6.9, 2); side(0, .3, TD - .2, [1.8]);
    });
    // 專案工作室：前半辦公、後半是各組自己的角落
    for (let i = 0; i < rows() * 2; i++) { const p = S.projects[i], q = pos(i), t = THEME[i % 6]; shift(q.x, q.y, () => {
      sign(.1, .02, CW - .2, p ? t.wains : '#8a857e', p ? 6.6 : 5); side(i % 2 ? 0 : CW - .1, .3, D - .2, [row(0), row(1)]);
      if (!p) { const b = (a, c, s) => add(a, c, 0, () => iso(a, c, 1.3 * s, 1.2 * s, 0, 17 * s, '#c4935a', { left: (w, h) => px('#e8d2a0', w / 2 - 1, 0, 3, h) })); b(2, 3.4, 1); b(3.8, 3.7, .8); b(8.6, 6, 1); add(2.6, 4.2, 0, () => iso(2.2, 3.5, .8, .8, 17, 10, '#d3a56c')); add(6.4, 5.4, 0, () => { iso(6.1, 5, .1, 1.1, 0, 26, '#c4935a'); iso(6.9, 5, .1, 1.1, 0, 26, '#c4935a', { soft: true }); for (const z of [6, 13, 20]) iso(6.1, 5.5, .9, .12, z, 2, '#d8a868', { soft: true }); }); return; }
      plant(11, 7.9); plant(.4, 7.9);
      if (crew(p.id).length <= 4) [() => { sofa(3.8, 5.3, 3.2, t.accent); table(4.5, 7.1, 1.9, .9, 6, WOOD, z => at2(5.4, 7.5, z, (a, b) => { px('#fbf6e6', a - 6, b - 2, 9, 4); Art.clutter.mug(a + 5, b, '#e87a6a'); })); floorLamp(2.9, 5.6); shelfFree(8.7, 5.4, i); },
        () => { bean(3.2, 6, t.accent); bean(4.9, 7.6, '#e8b83a'); bean(7.4, 5.8, '#6fae6a'); table(4.8, 5.8, 1.2, 1, 6, '#d8b483', z => at2(5.3, 6.2, z, (a, b) => { px('#cf4038', a - 5, b - 2, 5, 3); px('#5fb0d8', a + 1, b, 5, 3); })); shelfFree(9, 5.4, i); },
        () => { table(3.3, 5.5, 4.2, 2, 10, '#c99360', z => { at2(4.4, 6.3, z, (a, b) => { px('#4f8f6a', a - 8, b - 3, 15, 6); px('#fbf6e6', a - 5, b - 1, 4, 2); }); for (const [x, c] of [[5.7, '#e87a8a'], [6.2, '#5fb0d8'], [6.6, '#e8b83a']]) at2(x, 6.6, z, (a, b) => box(a - 3, b - 6, 6, 6, c)); }); stool(4.2, 8.1, t.accent); stool(6.4, 8.1, t.accent); shelfFree(9, 5.4, i); }][i % 3]();
    }); }
    // 茶水間
    shift(0, YA(), () => {
      sign(.1, .02, CW - .2, '#d99a5e', 3.6); side(CW - .1, .3, KD - .2, [2.7]);
      add(.4, 1.3, 0, () => { iso(0, .9, .8, .8, 0, 22, '#e6ecec', { left: (w, h) => { px('#d1504a', 3, 5, 2, 3); px('#3f7fb0', 7, 5, 2, 3); px('#b9c4c8', 2, 10, w - 4, 6); } }); at2(.4, 1.3, 22, (a, b) => { ell(a, b - 8, 8, 9, '#8fd0ee'); px('#e2f6ff', a - 5, b - 13, 2, 6); }); });
      add(.4, 4.2, 0, () => iso(0, 3.3, .9, 1.7, 0, 44, '#cf4038', { right: (w, h) => { box(2, 3, w - 9, h - 14, '#26304a'); for (let i = 0; i < 20; i++) box(4 + (i % 4) * 4, 5 + fl(i / 4) * 5, 3, 5, ['#f2bd2e', '#5fb0d8', '#7cc06a', '#f08a9a', '#f4efe2'][i * 7 % 5], false); px('#f4efe2', w - 5, 6, 3, 7); px('#26304a', 3, h - 8, w - 11, 5); } }));
      add(7.4, .5, 0, () => { iso(4.8, .16, 5.2, .8, 0, 14, '#e9c394', { left: (w, h) => { for (let i = 0; i < 6; i++) { px('#c98a52', i * 14 + 13, 1, 1, h); px('#7a4a2a', i * 14 + 10, 5, 1, 3); } } }); iso(4.75, .1, 5.3, .92, 14, 2, '#f4efe4'); iso(5.1, .25, .9, .6, 16, 13, '#4b5265', { left: (w, h) => { px('#1f2536', 2, 6, 7, 5); px('#7a4a2a', 4, 9, 3, 2); px('#e84a4a', 11, 3, 2, 2); } }); at2(7.2, .6, 16, (a, b) => { px('#b9c4c8', a - 9, b - 1, 18, 4); px('#8a98a0', a - 7, b, 14, 2); px('#8a98a0', a, b - 8, 1, 8); px('#8a98a0', a, b - 8, 5, 1); }); at2(9, .6, 16, (a, b) => { box(a - 8, b - 3, 16, 5, '#e8d9b0'); ell(a - 4, b - 5, 3, 3, '#e8743a'); ell(a + 1, b - 6, 3, 3, '#cf4038'); ell(a + 5, b - 5, 3, 3, '#7cc06a'); }); });
      add(11, .6, 0, () => iso(10.4, .1, 1.3, 1, 0, 42, '#dfe8ea', { left: (w, h) => { px('#a9b8bc', 0, 15, w, 1); px('#8a98a0', w - 4, 5, 1, 7); px('#8a98a0', w - 4, 19, 1, 12); px('#cf4038', 4, 6, 3, 3); px('#f2bd2e', 9, 9, 3, 3); px('#fbf6e6', 5, 20, 6, 7); } }));
      add(6.6, 5.2, 0, () => { shadow(6.6, 5.5, 60, 20); iso(4, 4.7, 5.2, 1.1, 0, 13, '#4f8590', { left: (w, h) => { for (let i = 0; i < w; i += 4) px(ramp('#4f8590')[2], i, 0, 1, h); } }); iso(3.85, 4.55, 5.5, 1.4, 13, 3, '#e6d3ac'); }); for (const x of [4.7, 6.2, 7.7]) stool(x, 6.7, '#e0a63a'); plant(.4, 7.4, 2); plant(10.9, 7.4); add(.6, 6.5, 0, () => { iso(.1, 6.3, .7, .7, 0, 13, '#6fae6a'); iso(.1, 5.5, .7, .7, 0, 13, '#5a9ac0'); });
    });
    // 休息區
    shift(C1, YA(), () => {
      sign(.1, .02, CW - .2, '#5f7f9c', 3.6); side(0, .3, KD - .2, [3.4]); sofa(4.9, 1.5, 4.5, '#4f86a8'); add(5.7, 2, 0, () => { cushion(5.3, 1.95, 10, '#f2bd2e'); cushion(9, 1.95, 10, '#e87a6a'); }); floorLamp(4.3, 1.8);
      table(5.6, 4.4, 3, 1.3, 6, '#c99360', z => at2(7, 5, z, (a, b) => { px('#f7a9b0', a - 14, b - 3, 9, 5); px('#5fb0d8', a - 12, b - 4, 9, 4); box(a + 6, b - 4, 9, 5, '#e8743a'); })); bean(3, 4.9, '#d8754a'); bean(10.6, 5.4, '#6fae6a');
      add(10.9, .8, 0, () => iso(9.9, .35, 1.9, .8, 0, 13, DARK)); add(10.91, .8, 0, t => iso(9.9, .35, 1.9, .8, 13, 20, '#4fb0d8', { left: (w, h) => { px('#3f9ccc', 0, 0, w, h); px('#8fdcf4', 0, 0, w, 2); px('#e0c88a', 0, h - 3, w, 3); for (const [a, c] of [[4, 8], [8, 5], [24, 10]]) px('#4fa860', a, h - 3 - c, 1, c); for (const [v, y, c] of [[4, 6, '#ff9a3c'], [3, 11, '#ffe27a'], [2.5, 14, '#f08a9a']]) { const q = (t * v + y * 3) % 40, l = q > 20, x = 3 + (l ? 40 - q : q); px(c, x, y, 4, 2); px(c, l ? x + 4 : x - 1, y - 1, 1, 4); } px('#e8fbff', 26, h - 6 - fl(t * 5) % 12, 1, 1); } }), true); plant(.4, 7.4); plant(11, 7.4, 2);
    });
    // 廁所：三間隔間、洗手台
    shift(0, YB(), () => {
      sign(.1, .02, 4.5, '#5a9ac0', 2.4); for (let j = 0; j < 3; j++) add(.75, 2.5 + j * 1.8, 0, () => { const busy = [...sim.values()].some(s => s.mode === 'toilet' && Math.abs(s.y - YB() - 2.6 - j * 1.8) < .3); iso(0, 1.7 + j * 1.8, 1.5, 1.7, 0, 34, '#a9c4cf', { right: (w, h) => { box(5, 4, w - 9, h - 4, '#7fa3b4'); px(busy ? '#cf4038' : '#5fc07a', 8, 14, 5, 3); px('#e8f0f2', w - 8, 17, 2, 2); } }); }, true);
      add(3.7, .5, 0, () => { iso(2.9, .15, 1.6, .8, 0, 13, '#e6ecec'); at2(3.7, .55, 13, (a, b) => { ell(a, b, 8, 3.4, '#b9d2da'); px('#8a98a0', a, b - 7, 1, 6); px('#8a98a0', a, b - 7, 4, 1); }); }); plant(3.6, 7.2);
    }); side(4.7, YB() + .1, YB() + BD - .2, [YB() + 2.2]);
    // 用餐區
    shift(4.9, YB(), () => {
      sign(0, .02, CW - 5, '#a8503a', 3.4); add(5.9, .5, 0, () => { iso(4.4, .15, 2.4, .8, 0, 14, '#c99360'); iso(4.7, .25, 1, .6, 14, 10, '#dfe4e4', { left: (w, h) => { px('#2b3348', 2, 2, 9, 6); px('#7ff0c8', 13, 3, 2, 1); } }); at2(6.3, .6, 14, (a, b) => { box(a - 6, b - 8, 12, 9, '#d8483e'); px('#f4efe2', a - 6, b - 9, 12, 3); px('#2b2438', a - 1, b - 11, 3, 2); }); });
      add(3.4, 5, 0, () => { shadow(3.4, 5.3, 64, 22); for (const [a, b] of [[1.1, 4.5], [5.6, 4.5], [1.1, 5.6], [5.6, 5.6]]) iso(a, b, .14, .14, 0, 12, DARK, { soft: true }); iso(.9, 4.3, 5, 1.6, 12, 3, '#d8a468'); }); for (const x of [1.7, 3.4, 5.1]) stool(x, 6.7, '#c8603a'); plant(5.9, 7.1);
    }); side(CW - .1, YB() + .3, M() - .2, [YB() + 2.2]);
    // 遊戲區
    shift(C1, YB(), () => {
      sign(.1, .02, CW - .2, '#7a4aa8', 3.6); side(0, .3, BD - .2, [2.9]); arcade(4.8, '#7a4aa8', '#c2356a'); arcade(7.6, '#2f7f8a', '#d8702a');
      add(11, .9, 0, t => iso(10.3, .3, 1.4, 1.2, 0, 40, '#e07a9a', { left: (w, h) => { px('#bfe8f4', 2, 4, w - 4, 21); for (let i = 0; i < 5; i++) ell(5 + i * 3.4, 22 - i % 2 * 3, 2.6, 2.6, ['#f2c84a', '#7fc0dc', '#a868d8', '#7cc06a', '#e8743a'][i], 1); const x = 5 + Math.abs(fl(t * 3) % 22 - 11); px('#5a6470', x, 4, 1, 6); px('#5a6470', x - 1, 10, 3, 2); px('#ffe27a', 3, 28, 4, 2); px('#2b2438', w - 9, 30, 6, 6); } }), true);
      table(1.8, 4.1, 4.6, 2, 11, '#2f7a68', z => { iso(1.95, 5.05, 4.3, .08, z, 0, '#f4efe2', { soft: true }); iso(4.05, 4.1, .08, 2, z, 5, '#f4efe2', { soft: true }); }); table(8.6, 4.8, 1.8, 1.5, 7, '#c99360', z => at2(9.5, 5.4, z, (a, b) => { px('#f4efe2', a - 7, b - 3, 14, 6); for (let i = 0; i < 6; i++) px(i % 2 ? '#2b2438' : '#cf4038', a - 6 + i * 2, b - 2 + i % 3 * 2, 1, 1); })); bean(8, 6.6, '#e8b83a'); bean(11, 5.2, '#c2356a'); plant(.4, 7.2, 2); plant(11, 7.2);
    });
    for (let r = 0; r < rows(); r++) { planter(CW + .06, TD + r * D + 2.9, .4, 1.5); planter(C1 - .46, TD + r * D + 6.4, .4, 1.5); } add(AX, .55, 0, t => at2(AX, .75, 0, (a, b) => { shadow(AX, .75, 18, 6); centre(a, b, t); }), true); // 走道端景
  }

  const SNOW = ['xmas', 'newyear', 'winter'], FALL = ['autumn', 'halloween'];
  const LOOK = () => { const s = Cast.season(), snow = SNOW.includes(s), fall = FALL.includes(s); return { shade: night ? '#1c2c3a' : snow ? '#a9bfce' : fall ? '#8f7f42' : '#6a9c50', g: night ? snow ? ['#48546c', '#505d76', '#414c63'] : fall ? ['#3d3a44', '#4a434a', '#35333f'] : ['#22404a', '#284a50', '#1d3742'] : snow ? ['#dbe6ec', '#eaf1f4', '#c8d7e1'] : fall ? ['#b9a55e', '#c4b06a', '#a99552'] : ['#8cbf6a', '#98c974', '#7fb260'], snow, tree: night ? snow ? ['#35586a'] : s === 'spring' ? ['#8a5a80'] : fall ? ['#7a4a40', '#6a4a30'] : ['#2f6a56'] : snow ? ['#4a7f66', '#3f7460'] : s === 'spring' ? ['#efb0c0', '#e79ab0', '#6fae6a'] : fall ? ['#d8843a', '#c8603a', '#e0a83e'] : ['#4f9a55', '#5aa65c'] }; };
  // 節慶擺設：走道盡頭的主景（t 會動）與門口草地的小景
  const dots = (a, b, list) => { for (const [x, y, w, h, c] of list) px(c, a + x, b + y, w, h); };
  function centre(a, b, t) {
    const s = Cast.season(), on = i => (fl(t * 2) + i) % 3;
    if (s === 'xmas') { box(a - 9, b - 5, 18, 7, '#8a3a34'); box(a - 2, b - 10, 5, 6, '#6a4630'); for (const [w, y, h] of [[36, -26, 18], [28, -38, 17], [18, -48, 15]]) tri(a - w / 2, b + y, w, h, '#2f7050'); for (let i = 0; i < 16; i++) { const y = -46 + i * 2.4, w = 4 + (i % 6) * 2 + i * .5; px(['#ffd35a', '#e8483e', '#7fd0e8', '#f4efe2'][(i + on(i)) % 4], a + Math.sin(i * 2.4) * w, b + y, 2, 2); } dots(a, b, [[-1, -53, 3, 7, '#ffe27a'], [-3, -51, 7, 3, '#ffe27a']]); box(a - 20, b - 6, 11, 9, '#c8332e'); px('#f2c84a', a - 15, b - 6, 2, 9); box(a + 9, b - 4, 10, 8, '#4a6aa0'); px('#f4efe2', a + 13, b - 4, 2, 8); }
    else if (s === 'cny') { box(a - 9, b - 10, 18, 12, '#c8332e'); px('#f2c84a', a - 4, b - 7, 8, 6); px('#c8332e', a - 2, b - 5, 4, 2); ell(a, b - 26, 17, 17, '#3f7f4a'); for (let i = 0; i < 15; i++) ell(a + Math.sin(i * 2.4) * (3 + i * .85), b - 26 + Math.cos(i * 2.4) * (3 + i * .85), 2.2, 2.2, '#f09a2e', 1); for (const [x, y] of [[-11, -20], [8, -32], [5, -17]]) { px('#d8242e', a + x, b + y, 4, 7); px('#f2c84a', a + x + 1, b + y + 2, 2, 2); } }
    else if (s === 'newyear') { [['#e8b23a', -13, -38], ['#c8d0dc', 0, -46], ['#c8483e', 12, -36], ['#4a6aa0', -5, -30]].forEach(([c, x, y], i) => { const w = Math.round(Math.sin(t + i)); px('#8a8698', a + Math.round(x * .6), b + y + 8, 1, -y - 12); ell(a + x + w, b + y, 7, 8, c); }); box(a - 13, b - 8, 27, 10, '#2e2a48'); T('Happy New Year', a, b - .5, 8, '#ffe27a', 'center'); }
    else if (s === 'halloween') { for (const [x, y, w] of [[-10, -6, 10], [10, -5, 9], [0, -20, 9]]) { ell(a + x, b + y, w, w * .85, '#d8702a'); px('#4a6a3a', a + x - 1, b + y - w, 3, 4); const c = fl(t * 6 + x) % 4 ? '#ffe27a' : '#ffb03a'; tri(a + x - 6, b + y - 4, 4, 4, c); tri(a + x + 2, b + y - 4, 4, 4, c); } box(a + 17, b - 11, 4, 11, '#e8dcc8'); px('#ffb03a', a + 18, b - 14 + fl(t * 5) % 2, 2, 3); }
    else if (s === 'midautumn') { px('#6a4630', a - 1, b - 14, 2, 14); ell(a, b - 28, 15, 15, '#f2d27a'); ell(a - 5, b - 32, 3, 2.4, '#e0b860'); ell(a + 5, b - 24, 4, 3, '#e0b860'); box(a - 12, b - 5, 24, 7, '#8a3a34'); ell(a - 17, b - 4, 5, 5, '#a8b84a'); ell(a + 17, b - 4, 5, 5, '#b8c25a'); }
    else if (s === 'summer') { box(a - 7, b - 3, 14, 5, '#4a8a7a'); box(a - 1, b - 18, 3, 16, '#4a8a7a'); ell(a, b - 28, 13, 13, '#3a6a62'); ell(a, b - 28, 11, 11, '#b8d8cc'); const q = fl(t * 12) % 4; for (let i = 0; i < 4; i++) { const z = i * 1.57 + q * .4; ell(a + Math.cos(z) * 5, b - 28 + Math.sin(z) * 5, 4, 3, '#5fa8a0'); } ell(a, b - 28, 2.5, 2.5, '#d8483e'); }
    else if (s === 'dragonboat') { px('#8a5a3a', a - 14, b - 38, 29, 3); px('#8a5a3a', a - 13, b - 38, 2, 40); px('#8a5a3a', a + 13, b - 38, 2, 40); for (let i = 0; i < 5; i++) { const x = -9 + i * 5, y = -30 + i % 2 * 8; px('#e0cfa8', a + x, b - 36, 1, y + 36); tri(a + x - 4, b + y, 9, 9, '#5f7a3e'); px('#e0cfa8', a + x - 3, b + y + 5, 6, 1); } }
    else if (s === 'spring') { box(a - 6, b - 13, 13, 15, '#7fa8b8'); px('#d8e8ea', a - 4, b - 10, 2, 8); for (const [x, y] of [[-14, -34], [0, -44], [13, -32], [6, -26], [-7, -24]]) { for (let i = 0; i < 12; i++) px('#6a4a3a', a + x * i / 12, b - 12 + (y + 12) * i / 12, 2, 2); ell(a + x, b + y, 6, 5, '#efb0c0'); px('#fff0f2', a + x - 2, b + y - 2, 2, 2); } }
    else { box(a - 11, b - 22, 22, 24, '#4a4454'); px('#1c1722', a - 7, b - 17, 14, 12); for (let i = 0; i < 4; i++) { const h = 4 + fl(t * 6 + i * 2.3) % 5; px('#e8602a', a - 6 + i * 3, b - 5 - h, 3, h); px('#ffd35a', a - 5 + i * 3, b - 4 - h / 2, 1, h / 2); } box(a - 2, b - 46, 5, 24, '#5a5464'); if (s === 'autumn') for (const [x, c] of [[-16, '#d8702a'], [15, '#c8603a']]) ell(a + x, b - 3, 6, 5, c); }
  }
  function lawn(a, b, t) {
    const s = Cast.season();
    if (SNOW.includes(s)) { ell(a, b - 6, 12, 10, '#f4f8fa'); ell(a, b - 21, 8, 8, '#f4f8fa'); dots(a, b, [[-3, -23, 2, 2, '#1b1524'], [3, -23, 2, 2, '#1b1524'], [0, -20, 6, 2, '#e07a30'], [-1, -9, 2, 2, '#1b1524'], [-1, -5, 2, 2, '#1b1524'], [-8, -15, 16, 3, '#b8323a'], [4, -14, 3, 8, '#b8323a']]); box(a - 9, b - 30, 18, 3, '#2e2a38'); box(a - 6, b - 38, 12, 9, '#2e2a38'); }
    else if (s === 'midautumn') { for (const x of [-9, 8]) px('#3a3444', a + x, b - 9, 2, 10); box(a - 13, b - 14, 26, 6, '#3a3444'); px('#e8602a', a - 11, b - 13, 22, 2); for (let i = 0; i < 5; i++) px(['#a8602a', '#d8a04a', '#c8483e'][i % 3], a - 10 + i * 5, b - 16, 3, 2); for (let i = 0; i < 4; i++) ell(a + Math.sin(t * 1.5 + i) * 3 + i, b - 21 - (t * 7 + i * 7) % 26, 2 + i % 2, 2, '#e4e0dc', 1); }
    else if (s === 'summer') { ell(a, b - 2, 26, 12, '#e0607a'); ell(a, b - 5, 22, 9, '#7fd0e8'); px('#d8f4fa', a - 12, b - 8, 9); const x = Math.round(Math.sin(t * .7) * 9); ell(a + x, b - 7, 5, 3, '#f2c84a'); ell(a + x + 3, b - 11, 3, 3, '#f2c84a'); dots(a + x, b, [[4, -12, 1, 1, '#1b1524'], [6, -11, 2, 1, '#e07a30']]); }
    else if (s === 'halloween') { for (const [x, w] of [[-11, 11], [9, 9]]) { box(a + x - w / 2, b - 15, w, 16, '#6a6878'); ell(a + x, b - 15, w / 2, 4, '#6a6878'); px('#3a3848', a + x - 2, b - 11, 5, 1); px('#3a3848', a + x, b - 13, 1, 6); } const y = Math.sin(t * 2) * 2; ell(a - 1, b - 26 + y, 5, 6, '#dcd8ea', 1); px('#1b1524', a - 3, b - 28 + y, 2, 2); px('#1b1524', a + 1, b - 28 + y, 2, 2); }
    else if (s === 'cny') { px('#8a5a3a', a - 1, b - 40, 2, 41); px('#8a5a3a', a - 1, b - 40, 12, 2); for (let i = 0; i < 9; i++) { box(a + 6, b - 37 + i * 3, 4, 3, '#d8242e', false); box(a + 11, b - 36 + i * 3, 4, 3, '#c81e28', false); } if (fl(t * 3) % 3) dots(a, b, [[9, -8, 3, 3, '#ffe27a'], [6, -6, 2, 2, '#ffb03a'], [13, -5, 2, 2, '#ffb03a']]); }
    else { ell(a, b - 2, 15, 6, s === 'autumn' ? '#c8603a' : '#5f8a4a'); for (let i = 0; i < 9; i++) ell(a - 12 + i * 3, b - 5 - i % 3 * 2, 2.4, 2.2, (s === 'autumn' ? ['#e0a83e', '#d8843a', '#a8443a'] : ['#f08aa0', '#ffe27a', '#f4f0e8'])[i % 3], 1); }
  }
  function garland(t) { // 沿兩面牆頂的掛飾
    const s = Cast.season(), m = M(), put = (x, y, i) => { const sw = Math.abs(i % 6 - 3) * 1.6, [a, b] = P(x, y, WH - 9 + sw), q = fl(t * 2) + i, C = { xmas: ['#ffd35a', '#e8483e', '#7fd0e8', '#7cc06a'], newyear: ['#ffe27a', '#e8ecf4', '#e8b23a'], winter: ['#e8f4fa', '#9fd0e8'], halloween: ['#f08a2e', '#a868d8'], spring: ['#efb0c0', '#f8dce2', '#9ac07a'], summer: ['#e8604a', '#f2c84a', '#4fb0c8', '#f4efe2'], dragonboat: ['#6f9a4a', '#c8332e'], autumn: ['#d8843a', '#a8443a', '#e0a83e'], midautumn: ['#f2d27a'], cny: ['#f2c84a'] }[s];
      px(['xmas', 'spring', 'autumn'].includes(s) ? '#3a6a44' : '#4a3a44', a - 4, b - 1, 9, s === 'xmas' ? 2 : 1); const c = C[i % C.length];
      if (['cny', 'midautumn'].includes(s)) { if (i % 6 === 3) { const k = s === 'cny' ? '#d8242e' : '#f0b03a'; ell(a, b + 7, 5, 5.5, k); px('#f2d27a', a - 2, b + 1, 5, 1); px('#f2d27a', a - 2, b + 12, 5, 1); px('#f2d27a', a, b + 13, 1, 4); } } else if (['summer', 'spring', 'dragonboat', 'autumn'].includes(s)) { for (let j = 0; j < 5; j++) px(c, a - 2 + (j >> 1), b + 1 + j, 5 - (j >> 1) * 2); } else { px(q % 3 ? c : '#fffbe8', a, b + 1, 2, 3); if (q % 3 === 0) px(c, a - 1, b + 2, 4, 1); } };
    for (let i = 0, x = .4; x < N - .2; x += .55, i++) if (x < C1 + .5 || x > C1 + 7.4) put(x, 0, i); for (let i = 0, y = .4; y < m - .2; y += .55, i++) put(0, y, i);
  }
  const outside = (a, b) => { const m = M(); for (const z of [0, WH / 2, WH]) { const u = (a - OX) / 16, v = (b + z - OY) / 8, x = (u + v) / 2, y = (v - u) / 2; if (x > -.7 && x < N + .3 && y > -.7 && y < m + .3) return false; } return true; };
  function weather(t) {
    const s = Cast.season(), fall = (n, cs, v, sz, dr) => { for (let i = 0; i < n; i++) { const x = (i * 97.3 + Math.sin(t * .8 + i) * dr + t * dr * .4) % W, y = (i * 61.7 + t * (v + i % 5 * 2)) % H; if (outside(x, y)) px(cs[i % cs.length], x, y, sz + i % 2, sz); } };
    if (SNOW.includes(s)) fall(W / 5, ['#ffffff', night ? '#ffffff' : '#9db8cc', night ? '#c8d8f0' : '#b4cad8'], 12, 2, 5); else if (s === 'spring') fall(W / 14, ['#efb0c0', '#f8dce2', '#e08aa4'], 10, 2, 14); else if (FALL.includes(s)) fall(W / 20, ['#d8743a', '#b84a34', '#e8b23a'], 12, 2, 16);
    if (s === 'halloween') for (let i = 0; i < 4; i++) { const x = (t * (22 + i * 5) + i * 190) % (W + 40) - 20, y = 30 + i * 26 + Math.sin(t * 2 + i) * 8, f = fl(t * 7 + i) % 2; dots(x, y, [[0, 0, 3, 3, '#2a2038'], [-5, f ? -2 : 1, 5, 2, '#2a2038'], [3, f ? -2 : 1, 5, 2, '#2a2038']]); }
    if (s === 'newyear' || s === 'cny' && night) for (let i = 0; i < 4; i++) { const q = (t * .55 + i * .27) % 1, n = fl(t * .55 + i * .27), side = (n + i) % 2, x = side ? W - 50 - (n * 53 + i * 37) % (W * .2) : 50 + (n * 71 + i * 31) % (W * .2), y = 34 + (n * 29 + i * 17) % 50; for (let j = 0; j < 14; j++) { const e = j / 14 * 6.283; if (q < .85) px(['#ffd35a', '#ff7a6a', '#7fd8f0', '#c89aff'][(n + i) % 4], x + Math.cos(e) * q * 24, y + Math.sin(e) * q * 20 + q * q * 8, 2, 2); } }
  }
  function scenery() { // 戶外、地板、牆
    const r = Art.rnd(51), g = cur, m = M(), look = LOOK(), G = look.g;
    px(G[0], 0, 0, W, H); for (let i = 0; i < W * H / 260; i++) { const x = r() * W, y = r() * H; px(G[1 + (r() * 2 | 0)], x, y, 2 + r() * 5, 1); if (r() < .05 && !night && !look.snow) px(['#fff', '#ffe27a', '#f7a9b0'][r() * 3 | 0], x, y - 1, 2, 2); }
    // 戶外植栽：在屋後的先畫，才不會蓋到牆
    const tree = (x, y, s) => at2(x, y, -8, (a, b) => { ell(a, b, 11 * s, 4 * s, look.shade); box(a - 2, b - 14 * s, 5, 14 * s, '#7a5236'); for (const [q, w, e] of [[-7, -18, 9], [7, -19, 9], [0, -28, 10], [0, -17, 9]]) { ell(a + q * s, b + w * s, e * s, e * s * .85, look.tree[Math.abs(fl(x * 3 + y)) % look.tree.length]); if (look.snow) ell(a + q * s - 1, b + (w - e * .5) * s, e * s * .7, e * s * .32, night ? '#a8bcd8' : '#f4f8fa', 1); } });
    const hedge = (x, y) => at2(x, y, -8, (a, b) => { ell(a, b - 4, 8, 6, look.tree[look.tree.length - 1]); if (look.snow) ell(a, b - 8, 6, 2.5, night ? '#a8bcd8' : '#f4f8fa', 1); else { px('#f08a9a', a - 3, b - 6, 2, 2); px('#ffe27a', a + 3, b - 3, 2, 2); } });
    const wild = []; for (let i = 0; i < 400 && wild.length < W * H / 15000; i++) { const a = r() * W, b = r() * H, u = (a - OX) / 16, v = (b - OY) / 8, x = (u + v) / 2, y = (v - u) / 2; if ((x > -4.6 && x < N + 3.4 && y > -4.6 && y < m + 3.4) || Math.hypot((x - N - 5.4), (y - m * .8)) < 4.4 || Math.hypot(a - OX, (b - OY + 70) * 2) < 120) continue; if (wild.some(q => Math.hypot(q[0] - x, q[1] - y) < 2.1)) continue; wild.push([x, y, .8 + r() * .5]); }
    wild.push(...[[N + 2.9, 1.5, 1], [N + 3.2, m * .45, 1.15], [N + 2.8, m - 3, 1], [3, m + 2.9, 1.1], [N - 3, m + 3.1, 1], [-2.4, 6, 1], [6, -2.4, 1], [-2.6, m - 2, 1.15], [N - 2, -2.6, 1.1]].map(q => [...q, 1])); wild.sort((p, q) => p[0] + p[1] - q[0] - q[1]); const plantAll = back => wild.forEach(([x, y, s, must], i) => (x < 0 || y < 0) === back && (!must && i % 4 === 3 ? hedge(x, y) : tree(x, y, s))); plantAll(true);
    iso(-1.1, -1.1, N + 2.6, m + 2.6, -9, 3, '#c9c2b4', { soft: true }); for (let i = 0; i < N + 1; i += 1.5) at2(i, m + 1.5, -6, (a, b) => { for (let q = 0; q < 14; q++) px('#a59d8e', a + q, b - (q >> 1)); }); for (let i = 0; i < m + 1; i += 1.5) at2(N + 1.5, i, -6, (a, b) => { for (let q = 0; q < 14; q++) px('#a59d8e', a - q, b - (q >> 1)); });
    iso(-.4, -.4, N + .4, m + .4, -6, 6, '#8a7f78'); paintFloor(g);
    // 牆體
    iso(-.4, -.4, N + .4, .4, 0, WH, '#d8cfc0', { top: '#f2ece0' }); iso(-.4, -.4, .4, m + .4, 0, WH, '#d8cfc0', { top: '#f2ece0' });
    const wy = (x, w, c, pat, wa) => wallY(x, 0, face(Math.round(w * 16), WH, (a, b) => Art.wall(0, 0, a, b, c, pat, wa))), wx = (y, d, c, pat, wa) => wallX(y, 0, face(Math.round(d * 16), WH, (a, b) => { Art.wall(0, 0, a, b, c, pat, wa); px('#1a162618', 0, 0, a, b); }));
    const hangY = (x, z, w, h, f) => wallY(x, z, face(w, h, f)), hangX = (y, z, w, h, f) => wallX(y, z, face(w, h, f)), win = (s, w, h) => (a, b) => Art.windowPane(5, 3, w, h, night, s);
    wy(0, CW, '#d9b98a', 'stripe', '#8d5836'); wy(CW, C1 - CW, '#4f7a68', 'plain'); wy(C1, N - C1, '#ccd3d6', 'plain', '#6f8490'); wx(0, TD, '#cfac7c', 'stripe', '#8d5836');
    hangY(1.4, 24, 58, 31, win(5, 46, 22)); hangY(8, 27, 40, 26, () => Art.frame(0, 0, 40, 26, 1)); hangX(4.8, 26, 28, 24, () => Art.frame(0, 0, 28, 24, 0)); hangY(C1 + 7.9, 22, 50, 31, win(8, 38, 22));
    for (let i = 0; i < rows(); i++) { const y = TD + D * i, p = S.projects[i * 2], t = THEME[i * 2 % 6]; wx(y, D, p ? t.wall : '#c9c5bd', p ? ['plain', 'dot', 'stripe'][i % 3] : 'plain', p ? t.wains : null); if (!p) continue; hangX(y + 1.2, 23, 50, 31, win(i + 11, 38, 22)); hangX(y + 5.4, 23, 50, 31, win(i + 21, 38, 22)); hangX(y + 4.4, 29, 15, 20, () => Art.clutter.calendar(0, 1)); }
    const ya = YA(), yb = YB(); wx(ya, KD, '#ecd9a8', 'tile', '#d99a5e'); wx(yb, BD, '#cfe0e6', 'tile', '#6f9fb4'); hangX(ya + 5.6, 24, 30, 16, () => { box(0, 0, 30, 14, '#8a5b38'); for (let i = 0; i < 4; i++) { px('#5a3824', 2 + i * 7, 2, 6, 10); Art.clutter.mug(2 + i * 7, 11, ['#d85a4a', '#5a9ac0', '#e8b83a', '#6fae6a'][i]); } });
    // 黑板
    hangY(C1 + .7, 6, 104, 50, () => { box(0, 0, 104, 48, '#a8693a'); px('#2f5648', 3, 3, 98, 42); px('#28493d', 3, 34, 98, 11); for (const [x, y, w] of [[60, 40, 30], [74, 9, 20]]) px('#3b6354', x, y, w, 2); box(2, 44, 100, 4, '#c4884c'); px('#fff', 12, 43, 7, 2); px('#f7a9b0', 23, 43, 5, 2); px('#4a6aa0', 80, 41, 11, 4); });
    // 戶外小物
    const scooter = (x, y, c) => at2(x, y, -6, (a, b) => { ell(a - 7, b, 4, 4, '#2b2438'); ell(a + 7, b, 4, 4, '#2b2438'); ell(a, b - 5, 9, 4, c); px(c, a + 5, b - 13, 3, 9); px('#2b2438', a + 3, b - 14, 7, 2); px('#3a3348', a - 9, b - 9, 9, 2); px('#ffe9a0', a + 9, b - 10, 2, 2); });
    const bench = (x, y) => { iso(x, y, 2.2, .7, -2, 2, WOOD); iso(x, y - .1, 2.2, .15, 0, 8, WOOD); };
    at2(N + 5.4, m * .8, -8, (a, b) => { ell(a, b, 46, 20, look.snow ? night ? '#6a86ac' : '#b8dcea' : night ? '#2a4a78' : '#5fb4d8'); for (let j = -20; j <= 20; j++) { const q = Math.round(46 * Math.sqrt(1 - j * j / 401)); px(night ? '#1d3742' : '#d9c89a', a - q - 1, b + j, 3); px(night ? '#1d3742' : '#d9c89a', a + q - 1, b + j, 3); } px('#bfe8f4', a - 22, b - 5, 14); px('#bfe8f4', a + 4, b + 6, 18); if (!look.snow) { ell(a - 14, b + 7, 6, 3, '#5fae62'); ell(a + 20, b - 6, 5, 2.6, '#5fae62'); ell(a + 20, b - 8, 2, 2, '#f7a9c0'); } });
    posts(); plantAll(false); for (let i = 1; i < N; i += 1.1) if (Math.abs(i - AX) > 1.8) hedge(i, m + 2.35); bench(N + 2.4, m * .3 - 1); at2(AX, m + .9, -6, (a, b) => { for (let j = -9; j < 9; j++) px(j % 3 ? '#a63c40' : '#8a2f34', a - 18 + Math.abs(j) * 2, b + j, 36 - Math.abs(j) * 4); });
    ['#e8743a', '#5fb0d8', '#f4efe2', '#6fae6a'].forEach((c, i) => scooter(AX + 3 + i * 1.8, m + .9, c));
  }

  // ── 動線：每個位置都有自己的通道，走通道進主走道，不會穿過桌子 ──
  // 沒有專案的固定員工各有一個老位子：懶骨頭（bean）或站著
  const NOOK = () => { const ya = YA(), yb = YB(); return [[C1 + 3, ya + 4.9, ya + 3.4, 1], [C1 + 11, yb + 5.2, yb + 2.9, 1], [C1 + 10.6, ya + 5.4, ya + 3.4, 1], [C1 + 8, yb + 6.6, yb + 2.9, 1], [10.7, ya + 2, ya + 2.7], [10.9, yb + 1.7, yb + 2.2]]; };
  function seat(a) { if (a.role === 'manager') return { x: C1 + 9.4, y: 2.6, lane: 1.8 }; if (!a.projectId) { const l = NOOK(), [x, y, lane, bean] = l[Math.max(0, S.agents.filter(b => b.regular).findIndex(b => b.id === a.id)) % l.length]; return { x, y, lane, free: true, bean: !!bean }; } const i = S.projects.findIndex(p => p.id === a.projectId), n = crew(a.projectId).findIndex(b => b.id === a.id), q = pos(Math.max(0, i)), b = n > 3 ? 1 : 0; return { x: q.x + 1.55 + (n % 4) * 2.65, y: q.y + (b ? 6.7 : 3.3), lane: q.y + row(b), n }; }
  const deskAt = a => { const s = seat(a); return [s.x - .95, s.y + .42]; }, FUN = ['drink', 'eat', 'toilet', 'chat', 'sleep', 'fish', 'daze', 'game', 'stroll', 'slump', 'tea', 'snack', 'party', 'roomba', 'pong'], LOW = ['sleep', 'slump', 'daze'];
  function pickIdle(a) {
    const ya = YA(), yb = YB(), hr = new Date().getHours(), c = (act, x, y, lane, d) => ({ act, x, y, lane, d: d * (.7 + Math.random() * .6) }), home = (act, d) => ({ ...seat(a), act: act !== 'daze' && seat(a).free && !seat(a).bean ? 'daze' : act, d: d * (.7 + Math.random() * .6) }), taken = (x, y) => [...sim.values()].some(s => Math.abs(s.goal.x - x) < .3 && Math.abs(s.goal.y - y) < .3), pick = (act, xs, y, lane, d) => { const f = xs.filter(x => !taken(x, y)); return f.length ? c(act, f[Math.random() * f.length | 0], y, lane, d) : home('daze', 8); };
    if (Math.random() < .4) for (const [act, xs, y, lane] of [['chat', [C1 + 5.8, C1 + 7.2, C1 + 8.6], ya + 2.35, ya + 3.4], ['eat', [6.6, 8.3, 10], yb + 3.5, yb + 2.2], ['tea', [4.9, 6.6, 8.3], ya + 3.8, ya + 2.7], ['pong', [C1 + 1, C1 + 7.2], yb + 5.1, yb + 2.9]]) { const on = [...sim.values()].filter(s => s.goal.act === act); if (on.length === 1 && on[0] !== sim.get(a.id)) { on[0].goal.d = Math.max(on[0].goal.d, 16); return pick(act, xs, y, lane, 22); } } // 看到有人落單就過去湊一桌
    if (Math.random() < .05 && ![...sim.values()].some(s => s.goal.act === 'roomba')) return c('roomba', bot.x, ya + 7.3, ya + 7.3, 16);
    if ((hr >= 19 || hr < 6) && Math.random() < .3) return home('slump', 22);
    if (hr >= 14 && hr < 17 && Math.random() < .25) return pick('tea', [4.9, 6.6, 8.3], ya + 3.8, ya + 2.7, 20); if (Math.random() < .13) return pick('snack', [1.7, 2.9], ya + 4.1, ya + 2.7, 9);
    const r = Math.random(); if (r < .13) return pick('drink', [1.7], ya + 1.6, ya + 2.7, 9); if (r < .29) return pick('eat', [6.6, 8.3, 10], yb + 3.5, yb + 2.2, 20); if (r < .39) { const y = [2.6, 4.4, 6.2].map(v => yb + v).filter(v => !taken(2.3, v)); return y.length ? c('toilet', 2.3, y[Math.random() * y.length | 0], yb + 2.2, 10) : home('daze', 6); }
    if (r < .59) return pick('chat', [C1 + 5.8, C1 + 7.2, C1 + 8.6], ya + 2.35, ya + 3.4, 18); if (r < .66) return home('sleep', 18); if (r < .73) return pick('fish', [C1 + 10.9], ya + 2.2, ya + 3.4, 10); if (r < .82) return pick('pong', [C1 + 1, C1 + 7.2], yb + 5.1, yb + 2.9, 18);
    if (r < .91) return pick('game', [C1 + 6.8, C1 + 9.5], yb + 1.6, yb + 2.9, 14); if (r < .96) { const y = 1 + Math.random() * (M() - 2); return c('stroll', AX, y, y, 3); } return home('daze', 12);
  }
  const same = (a, b) => a && a.act === b.act && Math.abs(a.x - b.x) < .01 && Math.abs(a.y - b.y) < .01;
  function go(s, g) { if (same(s.goal, g)) return; const onAisle = Math.abs(s.x - AX) < .05, L = s.lane; s.goal = g; s.path = []; if (onAisle) s.path.push([AX, g.lane]); else if (L === g.lane) s.path.push([s.x, L]); else s.path.push([s.x, L], [AX, L], [AX, g.lane]); s.path.push([g.x, g.lane, 1], [g.x, g.y]); }
  function step(dt) {
    const n = Date.now(), pa = S.partyAt || 0; if (pa !== seen) { if (seen !== null && n - pa < 3e4) party = { end: n + 26e3, why: '結案啦' }; seen = pa; }
    if (n > nextParty) { party = { end: n + 26e3, why: ['披薩到了', '壽星出來切蛋糕', '有人請喝飲料', '尾牙抽獎'][Math.random() * 4 | 0] }; nextParty = n + 48e4 + Math.random() * 6e5; } if (party && n > party.end) party = null;
    bot.x += bot.d * .8 * dt; if (bot.x > C1 + 10.8) bot.d = -1; if (bot.x < C1 + .8) bot.d = 1;
    const ids = new Set(S.agents.map(a => a.id)), ya = YA(), yb = YB(); for (const i of sim.keys()) if (!ids.has(i)) sim.delete(i); let pi = 0;
    for (const a of S.agents) {
      let s = sim.get(a.id); const h = seat(a); if (!s) sim.set(a.id, s = { x: h.x, y: h.y, lane: h.lane, path: [], seed: Math.random() * 9, goal: { ...h, act: 'daze', d: 2 + Math.random() * 6 } });
      const lay = S.projects.length + ':' + rows(), at = h.x + ':' + h.y; if (s.lay !== lay) { if (s.lay) Object.assign(s, { x: h.x, y: h.y, lane: h.lane, path: [], goal: { ...h, act: 'daze', d: 3 } }); } else if (s.at !== at && a.status === 'idle') go(s, { ...h, act: 'daze', d: 4 }); s.lay = lay; s.at = at; // 專案增減時房間會搬位置，直接就位；只是換座位就走過去
      const i = pi++; if (a.status !== 'idle') { const nx = { ...h, act: a.status, d: 0 }; if (Math.abs(s.x - h.x) < .05 && Math.abs(s.y - h.y) < .05) { s.goal = nx; s.path = []; } else go(s, nx); }
      else if (party) { if (s.goal.act !== 'party') { const q = i % 10, f = q < 5; go(s, { act: 'party', x: 5.8 + (q % 5) * 1.25, y: yb + (f ? 3.5 : 7), lane: yb + 2.2, d: 99 }); } }
      else if (s.goal.act === 'party' || s.goal.d <= 0 || !FUN.includes(s.goal.act)) go(s, pickIdle(a));
      let mv = (a.status !== 'idle' ? 4.4 : 1.9) * dt; if (still) while (s.path.length) { const p = s.path.shift(); s.x = p[0]; s.y = p[1]; s.lane = s.goal.lane; }
      s.mode = 'walk'; while (s.path.length && mv > 0) { const [x, y, l] = s.path[0], dx = x - s.x, dy = y - s.y, d = Math.hypot(dx, dy); if (Math.abs(dx - dy) > .02) s.flip = dx - dy < 0; if (d <= mv) { s.x = x; s.y = y; mv -= d; if (l) s.lane = s.goal.lane; s.path.shift(); } else { s.x += dx / d * mv; s.y += dy / d * mv; mv = 0; } }
      if (!s.path.length) { s.mode = s.goal.act; if (a.status === 'idle') s.goal.d -= dt; s.flip = s.mode === 'chat' && s.x > C1 + 7 || s.mode === 'snack' || s.mode === 'game' || s.mode === 'pong' && s.x > C1 + 4; if (s.mode === 'roomba') { s.x = bot.x; s.y = ya + 7.3; s.flip = bot.d < 0; } }
    }
  }

  // ── 文字與泡泡 ──
  const dpr = () => devicePixelRatio || 1, font = (p, b) => `${b ? 700 : 500} ${p * dpr() / k}px "Microsoft JhengHei UI",sans-serif`, fit = (s, w, p) => { o.font = font(p, true); if (o.measureText(s).width <= w) return s; while (s && o.measureText(s + '…').width > w) s = s.slice(0, -1); return s + '…'; };
  const T = (s, x, y, p, c, al = 'left', skew = 0) => texts.push([s, x, y, p, c, al, skew]);
  let placed = []; const bubble = (txt, x, y, hot) => { const s = fit(txt, 170, 12), d = dpr() / k; o.font = font(12, true); const w = Math.ceil(o.measureText(s).width) + 10, h = Math.ceil(19 * d), bx = Math.round(Math.max(2, Math.min(W - w - 2, x - w / 2))), free = v => !placed.some(p => bx < p[0] + p[2] + 3 && bx + w + 3 > p[0] && v < p[1] + p[3] + 6 && v + h + 6 > p[1]); let by = Math.round(y - h - 2); for (let i = 0; i < 6 && !free(by); i++) by -= 4; if (!free(by) && !hot) return; placed.push([bx, by, w, h]); const R = (c, a, b, q, e) => { o.fillStyle = c; o.fillRect(a, b, q, e); }, ink = '#2b2438', bg = hot ? '#cf4038' : '#fffaf0'; R(ink, bx + 1, by - 1, w - 2, h + 2); R(ink, bx - 1, by + 1, w + 2, h - 2); R(ink, bx, by, w, h); R(bg, bx + 1, by, w - 2, h); R(bg, bx, by + 1, w, h - 2); R(ink, x - 2, by + h, 6, 2); R(ink, x - 1, by + h + 2, 4, 1); R(bg, x - 1, by + h - 1, 4, 3); o.fillStyle = hot ? '#fff' : ink; o.textAlign = 'center'; o.textBaseline = 'middle'; o.fillText(s, bx + w / 2, by + h / 2 + .5); o.textBaseline = 'alphabetic'; };
  // 頭上的泡泡講白話，詳細內容在「員工」分頁
  const plain = d => !d ? '在忙' : /^執行 .*(test|jest|pytest)/i.test(d) ? '在跑測試' : /^執行 git/.test(d) ? '在對改了什麼' : d.startsWith('執行 ') ? '在跑程式' : d.startsWith('查文件 ') ? '在查官方文件' : d.startsWith('在找 ') ? '在找線索' : d.startsWith('在翻檔案') ? '在翻檔案' : d.replace(/^(在看|在改|在寫) .*[\\/]/, '$1 ');
  const LINES = ['訂便當加一', '冷氣誰調 18 度', '半糖少冰謝謝', '我布丁咧？', '老闆來了老闆來了', '這會可以用信講吧', '在我電腦上會動啊', '昨天夢到在改 bug', '我沒睡，我在想事情', '你到底有幾隻腳', '集點卡借我一下', '印表機又卡紙', '等等，先存檔', '這杯子誰的啦'];
  const DUO = [ // 坐在一起時一人一句
    ['你在幹嘛', '在等下班', '現在才十點', '所以要等很久'], ['中午吃什麼', '都可以', '那吃麵', '不要吃麵'], ['你有聽到嗎', '聽到什麼', '印表機在嘆氣', '它一直都這樣'], ['借我五分鐘', '你上次也這樣說', '這次是真的', '計時開始'],
    ['這杯是你的？', '不是', '那我喝囉', '等一下是我的'], ['你昨天幾點走', '我沒走', '……', '椅子其實滿好睡'], ['會議說什麼', '說要再開一次', '結論呢', '那就是結論'], ['我有個想法', '先寫下來', '寫好了', '那明天再說'],
    ['你會飛嗎', '不會，你會嗎', '電梯壞了我才問', '那走樓梯'], ['老闆在看這邊', '假裝在討論', '這個架構很好', '對，很有架構'], ['誰把燈關了', '省電', '我在看書', '你在睡覺'], ['我減肥了', '那塊蛋糕呢', '那是昨天的我', '昨天的你吃兩塊'],
    ['有人動我桌子', '怎麼看出來的', '變乾淨了', '太過分了'], ['你相信直覺嗎', '相信', '那這題選哪個', '我直覺是問別人'], ['下雨了', '你怎麼知道', '我剛剛在外面', '難怪地板濕濕的'], ['要不要換位子', '為什麼', '這邊風水比較好睡', '成交'],
  ], BALL = [['讓你先發', '別後悔', '出界', '那是藝術'], ['幾比幾', '我贏', '你剛才也贏', '我一直都贏'], ['手滑', '你有手嗎', '……', '再來一局']];
  let duo = {}; function pair(t) { // 每 16 秒換一段；每三段空一段，讓大家講自己的事
    duo = {}; for (const act of ['chat', 'tea', 'eat', 'pong']) { const on = S.agents.filter(a => a.status === 'idle' && sim.get(a.id)?.mode === act); if (on.length < 2) continue; const u = t + act.length * 5.3, b = fl(u / 16), i = fl(u % 16 / 3.2); if (b % 3 === 2) continue;
      const set = act === 'pong' ? BALL : DUO, s = set[(b * 7 + act.length * 3) % set.length], x = on[b % on.length], y = on[(b + 1) % on.length]; for (const a of on) duo[a.id] = ''; if (s[i]) duo[i % 2 ? y.id : x.id] = s[i]; }
  }
  const TALK = { // 節慶與季節的閒聊
    xmas: ['交換禮物上限多少', '誰抽到我的襪子', '這棵樹是誰搬進來的', '鹿角會卡到螢幕', '聖誕節要上班嗎', '禮物是滑鼠墊吧', '燈一直閃我想睡', '薑餅人好像在看我'], newyear: ['跨年要去哪看煙火', '倒數完先存檔', '新年新希望：少開會', '去年的待辦還在', '明年再說', '誰把彩帶丟鍵盤'],
    cny: ['紅包拿來', '恭喜發財', '年終呢？', '開工第一天就想放假', '誰吃掉我的鳳梨酥', '初五才開工吧', '別問我存多少', '橘子一人兩顆'], winter: ['暖暖包借我一個', '手太冰打不了字', '誰又把門打開', '中午吃火鍋好嗎', '不想離開被窩', '熱可可還有嗎'],
    spring: ['花粉讓我一直哈啾', '春天就是想睡', '外面花開了欸', '要不要去賞花', '雨下到什麼時候', '換季衣服好難'], dragonboat: ['你吃南部粽還北部粽', '甜的鹹的別吵了', '粽葉不能吃喔', '划船我只會喊加油', '這是第四顆了', '今天來立蛋'],
    summer: ['冰箱那支冰是我的', '冷氣再低一度', '好想去海邊', '西瓜切好了', '我快融化了', '午後雷陣雨又來', '剉冰要加什麼', '防曬擦了沒'], midautumn: ['烤肉醬帶了嗎', '柚子皮很適合你', '蛋黃酥一人一個', '今晚月亮好大', '木炭誰負責', '吐司夾肉最好吃'],
    autumn: ['終於有點涼了', '這天氣好舒服', '地瓜好香', '落葉掃不完', '早晚溫差好大', '適合散步不適合開會'], halloween: ['不給糖就不合併', '你今天扮誰', '南瓜燈在瞪我', '我本來就長這樣', '最恐怖的是沒存檔', '誰在天花板走路', '糖果少了一包', '繃帶纏到滑鼠了'],
  };

  // 重複的東西先畫成小圖存起來，動畫只在內容變了才重畫
  const pre = new Map();
  // ── 燈光：外面是夜色，有人在用的房間才開燈。先算一張「光」的圖，再跟畫面相乘 ──
  const inRoom = (x0, y0, x1, y1) => S.agents.some(a => { const s = sim.get(a.id); return s && s.x >= x0 && s.x <= x1 && s.y >= y0 && s.y <= y1 && (s.mode !== 'walk' || Math.abs(s.x - AX) > 1.4); });
  function rooms() { // [x, y, 寬, 深, 亮度 0–2, 色]
    const ya = YA(), yb = YB(), R = [[0, 0, CW, TD, 2, 'w'], [C1, 0, N - C1, TD, 2, 'w']], use = (x, y, w, d, c = 'w') => R.push([x, y, w, d, inRoom(x, y, x + w, y + d) ? 2 : 0, c]);
    for (let i = 0; i < rows() * 2; i++) { const p = S.projects[i], q = pos(i); R.push([q.x, q.y, CW, D, !p ? 0 : crew(p.id).some(a => a.status !== 'idle') ? 2 : 1, 'w']); }
    use(0, ya, CW, KD); use(C1, ya, N - C1, KD); use(0, yb, 4.75, BD, 'c'); use(4.8, yb, CW - 4.8, BD); use(C1, yb, N - C1, BD, 'p'); return R;
  }
  const TONE = { w: ['#444a80', ['#6d6488', '#8a7587'], ['#a88a88', '#cfa990', '#eccb9f', '#ffe6bd', '#fff6df']], c: ['#444a80', ['#6d7c9c', '#8396ac'], ['#8fa6b8', '#a9c4cc', '#c6dede', '#e0f2ec', '#f2fcf6']], p: ['#444a80', ['#6d6494', '#8472a4'], ['#8a74b4', '#a98ac8', '#cba4d2', '#e8c2da', '#fbe2e4']] };
  function light() {
    const R = rooms(), key = 'light' + R.map(r => r[4]).join(''); let c = pre.get(key); if (c) return c; c = Art.make(W, H); const g = c.getContext('2d'), poly = (pts, f) => { g.fillStyle = f; g.beginPath(); pts.forEach(([a, b], i) => i ? g.lineTo(a, b) : g.moveTo(a, b)); g.fill(); };
    const pool = (x, y, z, rx, cs) => { const [a, b] = P(x, y, z), n = cs.length; cs.forEach((f, i) => { const q = rx * (1 - i / n), h = q / 2; g.fillStyle = f; for (let j = -Math.round(h); j <= h; j++) { const w = Math.round(q * Math.sqrt(Math.max(0, 1 - (j / (h + .5)) ** 2)) / 2) * 2; g.fillRect(a - w, b + j, w * 2, 1); } }); };
    g.fillStyle = '#6a7396'; g.fillRect(0, 0, W, H); const m = M(), wall = (x, y, w, d, f) => { if (y < .1) poly([P(x, 0), P(x + w, 0), P(x + w, 0, WH), P(x, 0, WH)], f); if (x < .1) poly([P(0, y), P(0, y + d), P(0, y + d, WH), P(0, y, WH)], f); };
    pool(AX, m + 2.4, -6, 120, ['#8b8cae', '#a394a2', '#c2a493', '#dcb98f']); for (const [x, y] of LAMPS()) pool(x, y, -8, 62, ['#8f8fae', '#ad9aa0', '#d0ad8c', '#efcb94']);
    poly([P(0, 0), P(N, 0), P(N, m), P(0, m)], '#7f7690'); wall(0, 0, N, m, '#6c6888'); poly([P(CW, 0), P(C1, 0), P(C1, 0, WH), P(CW, 0, WH)], '#d8b694');
    for (const [x, y, w, d, on, tone] of R) { const [off, dim, lit] = TONE[tone], cs = [off, dim, lit][on], z = 0, shape = [P(x, y), P(x + w, y), P(x + w, y + d), P(x, y + d)]; if (!on) { poly(shape, off); wall(x, y, w, d, off); continue; }
      poly(shape, cs[0]); wall(x, y, w, d, cs[0]); g.save(); g.beginPath(); shape.forEach(([a, b], i) => i ? g.lineTo(a, b) : g.moveTo(a, b)); if (y < .1) { [P(x, 0), P(x + w, 0), P(x + w, 0, WH), P(x, 0, WH)].forEach(([a, b], i) => i ? g.lineTo(a, b) : g.moveTo(a, b)); } if (x < .1) { [P(0, y), P(0, y + d), P(0, y + d, WH), P(0, y, WH)].forEach(([a, b], i) => i ? g.lineTo(a, b) : g.moveTo(a, b)); } g.clip('nonzero'); pool(x + w / 2, y + d / 2, x < .1 || y < .1 ? 14 : 4, w > 8 ? 210 : 130, cs); g.restore(); }
    pre.set(key, c); return c;
  }
  const LAMPS = () => { const m = M(); return [[AX - 3.4, m + 2.2], [N + 2.2, m * .62], [N + 2.2, 2.6]]; };
  function posts() { for (const [x, y] of LAMPS()) at2(x, y, -8, (a, b) => { px('#1a1c2c', a, b - 30, 2, 31); px('#1a1c2c', a - 3, b, 8, 2); box(a - 4, b - 38, 9, 9, '#ffd98a'); px('#fff6d8', a - 2, b - 36, 5, 5); px('#1a1c2c', a - 5, b - 39, 12, 2); }); } // 路燈
  function cached(key, x, y, f) { const [a, b] = P(x, y), ox = a - 90, oy = b - 110; let c = pre.get(key); if (!c) { const old = cur; if (pre.size > 900) pre.clear(); c = Art.make(180, 170); cur = c.getContext('2d'); cur.translate(-ox, -oy); Art.on(cur, f); cur = old; pre.set(key, c); } cur.drawImage(c, ox, oy); }
  function draw(t) {
    night = true; hits = []; placed = []; texts.length = 0; const front = [], ya = YA(), yb = YB(), sea = Cast.season(), key = [W, H, night, sea, S.projects.map(p => p.id + (crew(p.id).length > 4)).join()].join('|');
    if (key !== statKey) { statKey = key; stat = Art.make(W, H); cur = stat.getContext('2d', { willReadFrequently: true }); Art.on(cur, scenery); { const c = Art.make(W, H); c.getContext('2d').drawImage(stat, 0, 0); stat = c; } pre.clear(); furnish(); items.forEach((it, i) => it.ph = i); for (const it of items) if (!it.live) { const [a, b] = P(it.x, it.y); it.ox = a - 130; it.oy = b - 130; it.img = Art.make(260, 220); cur = it.img.getContext('2d'); cur.translate(-it.ox, -it.oy); Art.on(cur, () => it.draw(0)); } cv.parentElement.style.background = LOOK().snow ? '#1e263f' : '#0f1b2a'; }
    cur = buf.getContext('2d'); const g = cur; g.drawImage(stat, 0, 0);
    const list = items.map(it => [it.k, it.live ? () => { const q = fl(t * 6) + it.ph; if (it.at !== q) { it.at = q; const [a, b] = P(it.x, it.y), old = cur; it.ox = a - 60; it.oy = b - 80; it.img ||= Art.make(130, 120); cur = it.img.getContext('2d'); cur.setTransform(1, 0, 0, 1, 0, 0); cur.clearRect(0, 0, 130, 120); cur.translate(-it.ox, -it.oy); it.say = []; const n = texts.length; Art.on(cur, () => it.draw(q / 6)); it.say = texts.splice(n); cur = old; } g.drawImage(it.img, it.ox, it.oy); texts.push(...it.say); } : () => g.drawImage(it.img, it.ox, it.oy)]);
    const skewY = (s, x, y, z, p, c, al) => { const [a, b] = P(x, y, z); T(s, a, b, p, c, al, .5); };
    // 黑板、名牌
    const [bx, by] = P(C1 + .7, 0, 56); skewY('專案黑板', C1 + 1.2, 0, 44, 13, '#ffe9a0'); const gap = Math.max(9.5, 14 * dpr() / k), rows = Math.max(1, Math.min(3, fl(20 / gap) + 1)); S.projects.slice(0, rows).forEach((p, i) => skewY(`${i + 1}. ${fit(p.name, S.projects.length > rows && i === rows - 1 ? 60 : 84, 12)}`, C1 + 1.2, 0, 44 - (i + 1) * Math.max(gap, 11), 12, '#eef5e8')); if (!S.projects.length) skewY('點我寫上第一個專案', C1 + 3.95, 0, 28, 12, '#eef5e8', 'center'); if (S.projects.length > rows) skewY(`+${S.projects.length - rows}`, C1 + 6.6, 0, 14, 12, '#ffe9a0', 'center');
    hits.push([(x, y) => x >= bx && x < bx + 104 && y >= by + (x - bx) / 2 && y < by + (x - bx) / 2 + 50, { board: 1 }]); if (hover?.board) for (let i = 0; i < 104; i++) { strip('#ffe27a', bx + i, by + (i >> 1) - 1, 1, 2); strip('#ffe27a', bx + i, by + (i >> 1) + 48, 1, 2); }
    for (let i = 0; i < rows() * 2; i++) { const p = S.projects[i], q = pos(i), tk = p && S.tasks.find(e => e.projectId === p.id && !['done', 'cancelled'].includes(e.stage)); skewY(p ? fit(p.name + (tk ? '｜' + tk.title : ''), 98, 13) : '空房間', q.x + .55, q.y + .15, 19, 13, '#fffaf0'); const [a, b] = P(q.x + .4, q.y + .15, 31); if (p) hits.push([(x, y) => x >= a && x < a + 106 && y >= b + (x - a) / 2 && y < b + (x - a) / 2 + 17, { project: p.id }]); }
    for (const [n, x, y] of [['茶水間', 0, ya], ['休息區', C1, ya], ['廁所', 0, yb], ['用餐區', 4.8, yb], ['遊戲區', C1, yb]]) skewY(n, x + .6, y + .15, 19, 13, '#fffaf0');
    // 老闆
    list.push([-99, () => { const q = fl(t * 2) % 12; let c = pre.get('g' + q); if (!c) { c = Art.make(W, H); const old = cur; cur = c.getContext('2d'); Art.on(cur, () => garland(q / 2)); cur = old; pre.set('g' + q, c); } g.drawImage(c, 0, 0); }], [M() + 11, () => at2(AX - 5, M() + 3.3, -8, (a, b) => { px('#1a162630', a - 12, b, 24, 2); lawn(a, b, t); })]);
    list.push([4.2 + 6.25, () => at2(6.25, 4.2, 0, (a, b) => { g.drawImage(Cast.draw('boss', fl(t * 1.4) % 2, (t * 1000 % 4100) < 140), a - 24, b - 8 - Cast.foot); })]); { const [a, b] = P(6.25, 4.5); hits.push([(x, y) => Math.abs(x - a) < 26 && y > b - 56 && y < b + 26, { boss: 1 }]); if (hover?.boss) front.push(() => bubble('老闆就是你', a, b - 60)); }
    // 桌子與員工
    pair(t); for (const a of S.agents) {
      const s = sim.get(a.id), [dx, dy] = deskAt(a), h = seat(a), home = !s.path.length && Math.abs(s.x - h.x) < .05 && Math.abs(s.y - h.y) < .05, tt = t + s.seed, at0 = h.x + ':' + h.y, work = ['working', 'meeting', 'reviewing'].includes(s.mode), n = Math.round(h.x * 3 + h.y), hue = a.role === 'manager' ? '#4f86a8' : THEME[Math.max(0, S.projects.findIndex(p => p.id === a.projectId)) % 6].accent;
      if (!h.free) list.push([h.x + h.y - .35, () => { cached('c' + a.id + at0, h.x, h.y, () => { shadow(h.x, h.y, 11, 4); chair(h.x, h.y, hue); }); }], [dx + dy + 1.35, () => { const lit = home && a.status !== 'idle'; cached('d' + a.id + at0 + (lit ? fl(tt * 5) % 12 : '-'), dx, dy, () => { shadow(dx + .9, dy + .5, 26, 11); desk(dx, dy, lit, fl(tt * 5) % 12 / 5, n); }); }]);
      if (s.mode === 'toilet') continue; const slow = ['sleep', 'slump'].includes(s.mode), f = s.mode === 'walk' ? fl(t * 8) % 4 : s.mode === 'party' || work || s.mode === 'game' ? fl(tt * 6) % 4 : fl(tt * 1.6) % 4, blink = slow || (tt * 1000 % 3700) < 130;
      const lift = home && h.free ? (h.bean ? 6 : 0) : home ? (s.mode === 'slump' ? 5 : 10) + (work && fl(tt * 6) % 2 ? 1 : 0) : s.mode === 'chat' ? 10 : ['eat', 'tea'].includes(s.mode) ? 6 : s.mode === 'roomba' ? 7 : s.mode === 'party' ? fl(Math.abs(Math.sin(tt * 6)) * 7) : s.mode === 'walk' ? f % 2 : 0, [X, Y0] = P(s.x, s.y), Y = Y0 - lift;
      list.push([s.x + s.y + (s.mode === 'chat' || home && h.bean ? .6 : 0), () => { if ((!home || h.free && !h.bean) && s.mode !== 'chat') shadow(s.x, s.y, 10, 4); if (sel === a.id || hover?.agent === a.id) at2(s.x, s.y, 0, (q, b) => { for (let i = -12; i <= 12; i++) { const e = Math.round(5 * Math.sqrt(1 - i * i / 150)); px('#ffe27a', q + i, b + e); px('#ffe27a', q + i, b - e); } });
        const im = Cast.draw(a.species, f, blink, s.mode === 'walk'), tp = Y + 1 - Cast.foot; if (s.flip) { g.save(); g.translate(X + 24, tp); g.scale(-1, 1); g.drawImage(im, 0, 0); g.restore(); } else g.drawImage(im, X - 24, tp);
        Art.on(g, () => { if (s.mode === 'drink') Art.clutter.mug(X + 9, Y - 6 - fl(t) % 2 * 3, '#5a9ac0'); if (s.mode === 'tea') Art.clutter.mug(X + 9, Y - 8, '#f4c9d0'); if (s.mode === 'snack') { box(X + (s.flip ? -17 : 8), Y - 14, 9, 11, '#e8743a'); px('#ffe27a', X + (s.flip ? -15 : 10), Y - 10, 5, 3); } }); }]);
      if (['eat', 'tea'].includes(s.mode)) list.push([s.x + s.y + 2.6, () => at2(s.x + .1, s.y + 1.4, 15, (q, b) => { if (s.mode === 'eat') { box(q - 9, b - 5, 18, 8, '#b8382e'); px('#fbf6e6', q - 7, b - 4, 7, 4); px('#6fae4a', q + 1, b - 4, 3, 3); px('#f2a93a', q + 4, b - 4, 3, 3); px('#d1404a', q - 4, b - 3); } else { box(q - 7, b - 2, 13, 4, '#fbf6e6'); tri(q - 5, b - 8, 9, 6, '#f7c9d0'); ell(q, b - 9, 1.8, 1.8, '#d1404a', 1); } })]);
      hits.push([(x, y) => Math.abs(x - X) < 15 && y > Y - 42 && y < Y + 2, { agent: a.id }]);
      front[a.status === 'waiting' ? 'unshift' : 'push'](() => { const x = X, y = Y - 45, q = fl(t / 4 + s.seed), mates = S.agents.filter(b => b.projectId === a.projectId && !['idle', 'waiting'].includes(b.status));
        if (a.status === 'waiting') bubble('老闆，這個要你批', x, y + fl(t * 3) % 2, true); else if (hover?.agent === a.id || sel === a.id) bubble(`${a.name}（${a.title}）${a.status !== 'idle' && a.doing ? ' ' + a.doing : ''}`, x, y); else if (work && (mates.length < 2 ? fl(t / 4) % 2 : mates[fl(t / 4) % mates.length].id === a.id)) bubble(plain(a.doing), x, y);
        else if (duo[a.id] != null) { if (duo[a.id]) bubble(duo[a.id], x, y); }
        else if ((s.mode === 'chat' && fl(t / 4 + s.x * 2) % 3 === 0) || (['stroll', 'tea', 'fish', 'pong'].includes(s.mode) && q % 4 === 0)) { const m = (S.lines || []).filter(l => l.agentId === a.id); const e = TALK[Cast.season()]; const z = q + fl(s.seed * 97); bubble(z % 5 < 2 ? e[z % e.length] : m.length && z % 5 < 4 ? m[z % m.length].text : LINES[z % LINES.length], x, y); }
        else if (s.mode === 'snack' && q % 2) bubble([...sim.values()].filter(e => e.mode === 'snack').length > 1 ? '那包是我的' : '最後一包', x, y); else if (s.mode === 'roomba') bubble('出發', x, y); else if (s.mode === 'slump' && q % 3 === 0) bubble('加班…', x, y); else if (slow) bubble('Z z z'.slice(0, 1 + fl(t) % 3 * 2), x + 8, y); else if (s.mode === 'game' && q % 2) bubble('差一點', x, y); else if (s.mode === 'daze' && q % 4 === 0) bubble('…', x, y); });
    }
    list.push([bot.x + ya + 7, () => { shadow(bot.x, ya + 7.4, 10, 4); at2(bot.x, ya + 7.3, 0, (a, b) => { ell(a, b - 1, 9, 4.5, '#4b5468'); ell(a, b - 3, 8, 3.6, '#8a95a8'); px(fl(t * 2) % 2 ? '#7ff0c8' : '#2f6a58', a - 1, b - 5, 3, 1); }); }]);
    if ([...sim.values()].some(e => e.mode === 'pong')) list.push([C1 + yb + 10.5, () => { const q = (t * .9) % 2, u = q < 1 ? q : 2 - q; at2(C1 + 1.9 + u * 4.4, yb + 5.1, 16 + Math.abs(Math.sin(u * 6.283)) * 9, (a, b) => { px('#1a1626', a - 1, b - 1, 4, 4); px('#fff', a, b, 2, 2); }); }]); // 桌球
    if (party) { list.push([yb + 14, () => at2(8.3, yb + 5.1, 15, (a, b) => { ell(a, b, 14, 6, '#fbf6e6'); box(a - 11, b - 12, 22, 12, '#f4c9d0'); px('#fffaf0', a - 10, b - 12, 20, 4); for (const q of [-7, 0, 6]) { px('#5fb0d8', a + q, b - 18, 2, 6); px(fl(t * 8) % 2 ? '#ffd23c' : '#ff9a3c', a + q, b - 20, 2, 2); } })]); const [a, b] = P(8.3, yb + 4.6), w = party.why; front.push(() => bubble(w, a, b - 62)); list.push([999, () => Art.on(g, () => { for (let i = 0; i < 60; i++) px(['#f2bd2e', '#e84a4a', '#5fb0d8', '#a98ad8', '#7cc06a'][i % 5], a - 110 + (i * 47 + Math.sin(t + i) * 5) % 220, b - 80 + (t * 18 + i * 17) % 110, 2, 2); })]); }
    list.sort((p, q) => p[0] - q[0]).forEach(e => e[1]());
    g.globalCompositeOperation = 'multiply'; g.drawImage(light(), 0, 0); g.globalCompositeOperation = 'lighter'; // 夜色與燈
    for (const [x, y] of LAMPS()) { const [a, b] = P(x, y, 24); for (const q of [16, 10, 6]) { g.fillStyle = '#2a1a08'; g.fillRect(a - q + 1, b - q / 2, q * 2, q); g.fillRect(a - q / 2 + 1, b - q, q, q * 2); } } g.globalCompositeOperation = 'source-over';
    Art.on(g, () => { weather(t); // 招牌與天上飛的
      { const [a, b] = P(-.4, -.4, WH); box(a - 74, b - 42, 148, 36, '#7a4a2e'); box(a - 71, b - 39, 142, 30, '#28483c'); px('#5a3826', a - 50, b - 6, 4, 14); px('#5a3826', a + 46, b - 6, 4, 14); for (let i = 0; i < 10; i++) for (const y of [41, 9]) px((i + fl(t * 2)) % 2 ? '#ffd873' : '#f4efe2', a - 68 + i * 15, b - y, 2, 2); T('夜行事務所', a, b - 24, 16, '#ffe9b0', 'center'); T('Nocturne', a, b - 13, 10, '#b9d3bd', 'center'); }
      const q = (t + 60) % 170, x = q * (W + 160) / 45 - 80, y = 20 + Math.sin(t * 1.4) * 2; if (q < 45) { if (fl(t / 170) % 2) { ell(x + 24, y, 26, 9, '#d97757'); tri(x - 6, y - 7, 9, 12, '#b85a3c'); box(x + 16, y + 8, 16, 6, '#7a4a3a'); T('準時下班', x + 25, y + 3, 12, '#fff', 'center'); } else { ell(x + 22, y, 20, 10, '#5f8ec4'); ell(x + 24, y + 5, 15, 5, '#e3edf5'); ell(x - 1, y - 6 + fl(t * 3) % 2, 6, 3, '#5f8ec4'); px('#1a1626', x + 34, y - 1, 2, 3); px('#d8f0fa', x + 24, y - 15 - fl(t * 4) % 3, 1, 5); } }
    });
    const z = Math.max(1, Math.ceil(k - .01)); if (big.width !== W * z || big.height !== H * z) { big.width = W * z; big.height = H * z; } const q = big.getContext('2d'); q.imageSmoothingEnabled = false; q.drawImage(buf, 0, 0, W * z, H * z);
    o.setTransform(1, 0, 0, 1, 0, 0); o.imageSmoothingEnabled = true; o.imageSmoothingQuality = 'high'; o.drawImage(big, 0, 0, cv.width, cv.height);
    for (const [s, x, y, p, c, al, sk] of texts) { o.setTransform(k, k * sk, 0, k, k * x, k * y); o.font = font(p * Math.min(1, scale / 1.25), true); o.textAlign = al; o.fillStyle = c; o.fillText(s, 0, 0); } o.setTransform(k, 0, 0, k, 0, 0); front.forEach(f => f());
  }
  let last = 0, need = true, view = '', moved = false;
  let zoom = 0, scale = 1, drag = null; // zoom=0 表示自動；scale 是一個像素畫成幾個螢幕像素
  const fitScale = () => { const st = cv.parentElement, m = M(); return .994 * Math.min(st.clientWidth / ((N + m) * 16 + MX * 2), st.clientHeight / ((N + m) * 8 + MT + MB)); };
  function size() {
    const st = cv.parentElement, m = M(), d = dpr(), cx = (st.scrollLeft + st.clientWidth / 2) / scale - OX, cy = (st.scrollTop + st.clientHeight / 2) / scale - OY, first = !view0, W0 = Math.round((N + m) * 16) + MX * 2, H0 = Math.round((N + m) * 8) + MT + MB; view0 = true;
    scale = Math.max(fitScale(), Math.min(3, zoom)); W = Math.max(W0, Math.floor(st.clientWidth / scale)); H = Math.max(H0, Math.floor(st.clientHeight / scale)); OX = MX + Math.round(m * 16) + ((W - W0) >> 1); OY = MT + Math.round((H - H0) * .5);
    const css = W * scale; cv.style.width = css + 'px'; k = css * d / W; cv.width = Math.round(css * d); cv.height = Math.round(H * k); buf.width = W; buf.height = H; o = cv.getContext('2d');
    const [tx, ty] = first ? [(N - m) * 8, (N + m) * 4 - 44] : [cx, cy]; st.scrollLeft = (tx + OX) * scale - st.clientWidth / 2; st.scrollTop = (ty + OY) * scale - st.clientHeight / 2;
  }
  let view0 = false; const setZoom = z => { if (z === zoom) return; zoom = z; view = ''; need = true; };
  function frame(ms) { if (ms - last > 50 && (!still || need || ms - last > 1000)) { const dt = Math.min(.2, (ms - last) / 1000); last = ms; need = false; const v = [cv.parentElement.clientWidth, cv.parentElement.clientHeight, dpr(), rows(), zoom].join(); if (cv.parentElement.clientWidth && cv.parentElement.clientHeight) { if (v !== view) { view = v; size(); } step(dt); draw(ms / 1000); } } requestAnimationFrame(frame); }
  const at = e => { const r = cv.getBoundingClientRect(), x = (e.clientX - r.left) * W / r.width, y = (e.clientY - r.top) * W / r.width; for (let i = hits.length - 1; i >= 0; i--) if (hits[i][0](x, y)) return hits[i][1]; return null; };
  return {
    init(c, cb) { cv = c; onPick = cb; buf = Art.make(W, H); big = Art.make(1, 1); c.addEventListener('pointerdown', e => { const st = c.parentElement; if (e.pointerType === 'mouse' && e.button === 0) drag = { x: e.clientX, y: e.clientY, l: st.scrollLeft, t: st.scrollTop, on: false }; }); window.addEventListener('pointermove', e => { if (!drag) return; const st = c.parentElement, dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (!drag.on && Math.hypot(dx, dy) < 5) return; drag.on = true; st.scrollLeft = drag.l - dx; st.scrollTop = drag.t - dy; }); window.addEventListener('pointerup', e => { if (drag && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) >= 5) { const st = c.parentElement; drag.on = true; st.scrollLeft = drag.l - e.clientX + drag.x; st.scrollTop = drag.t - e.clientY + drag.y; } if (drag?.on) { moved = true; setTimeout(() => moved = false, 0); } drag = null; });
      c.parentElement.addEventListener('wheel', e => { if (!e.ctrlKey) return; e.preventDefault(); setZoom(Math.max(fitScale(), Math.min(3, scale * (e.deltaY < 0 ? 1.15 : .87)))); }, { passive: false }); c.addEventListener('mousemove', e => { hover = at(e); c.style.cursor = hover ? 'pointer' : ''; need = true; }); c.addEventListener('mouseleave', () => hover = null); c.addEventListener('click', e => { if (moved) return; const h = at(e); sel = h?.agent || null; need = true; if (h) onPick(h); }); requestAnimationFrame(frame); },
    set(s) { S = s; need = true; }, select(i) { sel = i; need = true; },
    icon(c, sp) { c.width = 48; c.height = 56; c.getContext('2d').drawImage(Cast.draw(sp), 0, 4 - 8); }, refresh() { need = true; }, zoomBy(f) { setZoom(Math.max(fitScale(), Math.min(3, scale * f))); }, zoomFit() { setZoom(0); }, debug: { sim, party: () => { nextParty = 0; }, go, seat },
  };
})();
