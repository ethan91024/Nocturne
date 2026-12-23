// 掌機式正俯視辦公室。地圖單位是「格」，一格 16x16 像素；x 往右、y 往下、z 是高度（往上畫）。
// 整棟樓的寬和深依視窗算出來，所以永遠填滿畫面，不用畫屋外。
const Office = (() => {
  const { px, ell, tri, box, ramp } = Art, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const U = 16, WH = 42, F = WH / U, AW = 2.6, RIM = 6, MINW = 13, MIN = { top: 7.5, room: 8.5, pub: 9.7 }; // 牆高、走道寬、外牆、各排最小深度
  let CW = 13, AX = 14.3, C1 = 15.6, N = 28.6, TD = 7.5, D = 8.5, KD = 9.7, SIT = 1.75; const WC = 4.4; // 房寬、走道中線、右欄起點、總寬、三種排深、廁所寬
  let S = { projects: [], agents: [], tasks: [] }, sim = new Map(), hits = [], onPick = () => {}, cv, o, buf, big, stat, items = [], wins = [], statKey = '', k = 1, W = 480, H = 420, hover = null, sel = null;
  let party = null, seen = null, nextParty = Date.now() + 12e4 + Math.random() * 2e5, bot = { x: 18, d: 1 }; const texts = [], plates = [];
  const rows = () => Math.max(1, Math.ceil(S.projects.length / 2)), YA = () => TD + D * rows(), M = () => YA() + KD; // 前排主管、中間專案室、後排公共空間
  let SX = 0, SY = 0; const shift = (x, y, f) => { SX += x; SY += y; f(); SX -= x; SY -= y; }; // 每間房用自己的座標擺家具
  const P = (x, y, z = 0) => [Math.round(RIM + (x + SX) * U), Math.round(RIM + (y + SY) * U - z)];
  let cur;

  // ── 基本形：看得到頂面和正面的方塊 ──
  const strip = (c, x, y, w, h) => { cur.fillStyle = c; cur.fillRect(x, y, w, h); };
  function cube(x, y, w, d, z, h, hex, op = {}) {
    const R = ramp(hex), T0 = op.top ? ramp(op.top) : R, wn = Math.max(1, Math.round(w * U)), dn = Math.max(1, Math.round(d * U)), [a, b] = P(x, y, z + h);
    if (!op.soft) { strip(R[0], a - 1, b, wn + 2, dn + h); strip(R[0], a, b - 1, wn, dn + h + 2); }
    strip(T0[4], a, b, wn, dn); strip(T0[5], a, b, wn, 1); strip(T0[3], a, b + dn - 1, wn, 1);
    if (h > 0) { strip(R[3], a, b + dn, wn, h); if (h > 5) strip(R[2], a, b + dn + Math.ceil(h * .7), wn, h - Math.ceil(h * .7)); strip(R[2], a + wn - 1, b + dn, 1, h); strip(R[1], a, b + dn + h - 1, wn, 1); }
    if (op.front) cur.drawImage(face(wn, h, op.front), a, b + dn);
  }
  const face = (w, h, f) => { const c = Art.make(Math.max(1, w), Math.max(1, h)); Art.on(c.getContext('2d'), () => f(w, h)); return c; };
  const at2 = (x, y, z, f) => { const [a, b] = P(x, y, z); Art.on(cur, () => f(a, b)); };
  const shadow = (x, y, rx, ry) => at2(x, y, 0, (a, b) => { for (let j = -ry; j <= ry; j++) { const q = Math.round(rx * Math.sqrt(1 - j * j / (ry * ry + .1))); px('#1a162630', a - q, b + j, q * 2); } });

  // ── 地板材質（逐點上色）──
  const rgbs = {}, probe = Art.make(1, 1).getContext('2d', { willReadFrequently: true });
  const rgb = hex => rgbs[hex] ||= ramp(hex).map(c => { probe.fillStyle = c; probe.fillRect(0, 0, 1, 1); return [...probe.getImageData(0, 0, 1, 1).data]; });
  const fl = n => Math.floor(n), MAT = {
    plank: (x, y) => { const r = fl(y * 2), s = (r * 7 % 5) * .9; if (y * 2 % 1 < .1 || (x + s) % 3.2 < .06) return 2; return ((fl((x + s) / 3.2) * 3 + r * 5) % 7) < 2 ? 4 : 3; },
    herring: (x, y) => { const a = fl(x), b = fl(y), v = (a + b) % 2, u = v ? x * 4 % 4 : y * 4 % 4; return u % 1 < .2 ? 2 : (a * 3 + b * 5 + fl(u)) % 5 < 2 ? 4 : 3; },
    carpet: (x, y) => { const q = (fl(x * U) + fl(y * U) * 2) % 4; return q === 0 ? 4 : 3; },
    check: (x, y) => (x % 1 < .05 || y % 1 < .05) ? 3 : (fl(x) + fl(y)) % 2 ? 5 : 4,
    terrazzo: (x, y) => { const q = (fl(x * 8) * 73 + fl(y * 8) * 151) % 41; return (x % 2 < .05 || y % 2 < .05) ? 2 : q === 0 ? 2 : q < 3 ? 5 : 4; },
  };
  const THEME = [ // 每間工作室自己的配色與材質
    { floor: ['#b98254', 'plank'], wall: '#dfe3cf', wains: '#7f9a72', rug: '#5f8f6a', accent: '#e0a63a' }, { floor: ['#8e9db0', 'carpet'], wall: '#e9d6c0', wains: '#b9694a', rug: '#d8754a', accent: '#4f86a8' },
    { floor: ['#a8765a', 'herring'], wall: '#d6d3e4', wains: '#7a70a0', rug: '#8a6fb8', accent: '#e87a8a' }, { floor: ['#c9b48e', 'plank'], wall: '#cfe0e2', wains: '#4f8590', rug: '#3f8f98', accent: '#e8b83a' },
    { floor: ['#9a8f9c', 'carpet'], wall: '#ecdcb6', wains: '#a87f3c', rug: '#c9983f', accent: '#6f9a5a' }, { floor: ['#b87f62', 'herring'], wall: '#ecd2d4', wains: '#a86272', rug: '#c26a80', accent: '#5a9ac0' },
  ];
  const pos = i => ({ x: i % 2 ? C1 : 0, y: TD + D * (i >> 1) }), crew = pid => S.agents.filter(a => a.projectId === pid);
  const rug = (u, v, x0, y0, x1, y1, hex) => u > x0 && u < x1 && v > y0 && v < y1 ? [hex, 'carpet', u < x0 + .2 || u > x1 - .2 || v < y0 + .2 || v > y1 - .2 ? 5 : u < x0 + .32 || u > x1 - .32 || v < y0 + .32 || v > y1 - .32 ? 2 : 0] : null;
  const oval = (u, v, cx, cy, rx, ry, hex) => { const e = ((u - cx) / rx) ** 2 + ((v - cy) / ry) ** 2; return e < 1 ? [hex, 'carpet', e > .9 ? 5 : e > .82 ? 2 : 0] : null; };
  function floorAt(x, y) {
    if (x > CW && x < C1) return rug(x, y, AX - .75, 0, AX + .75, 99, '#5d7f86') || ['#d8d0bd', 'terrazzo'];
    const L = x < CW, u = L ? x : x - C1;
    if (y < TD) return L ? rug(u, y, CW / 2 - 3.4, F + .7, CW / 2 + 3.4, TD - .5, '#a63c40') || ['#96583a', 'herring'] : oval(u, y, CW - 6.6, TD - 1.8, 3.7, 1.7, '#5f7f9c') || ['#bfa27c', 'plank'];
    if (y >= YA()) { const v = y - YA(); if (!L) return (v < 4.9 ? rug(u, v, .8, F + .5, 7.2, 5.1, '#7a8f98') : null) || oval(u, v, 4.2, KD - 2.3, 3.8, 1.9, '#4f5f8e') || oval(u, v, CW - 2.7, KD - 1.9, 2.5, 1.7, '#7a5a86') || ['#a87650', 'plank']; return u < WC ? ['#b9d2da', 'check'] : ['#d9d3c2', 'check']; }
    const i = fl((y - TD) / D) * 2 + (L ? 0 : 1), p = S.projects[i], v = (y - TD) % D, t = THEME[i % 6]; if (!p) return ['#a39c94', 'terrazzo'];
    return crew(p.id).length <= 4 && (i % 3 === 1 ? rug(u, v, 1.4, D - 2.9, CW * .62, D - .5, t.rug) : oval(u, v, CW * .36, D - 1.6, CW * .27, 1.35, t.rug)) || t.floor;
  }
  function paintFloor(g) {
    const im = g.getImageData(0, 0, W, H), d = im.data, m = M(), ya = YA(); for (let sy = RIM; sy < H - RIM; sy++) for (let sx = RIM; sx < W - RIM; sx++) { const x = (sx - RIM) / U, y = (sy - RIM) / U; if (x >= N || y >= m) continue; const [hex, mat, edge] = floorAt(x, y), ry = y < TD ? y : y < ya ? (y - TD) % D : y - ya; let t = edge || MAT[mat](x, y); if ((x < CW || x > C1 || y < TD) && ry < F + .28) t = Math.max(1, t - 1); const c = rgb(hex)[t], i = (sy * W + sx) * 4; d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255; } g.putImageData(im, 0, 0);
  }

  // ── 家具。add 的 y 是「腳」的位置，越下面越後畫 ──
  const add = (x, y, draw, live) => { const a = SX, b = SY; items.push({ k: y + b, x: x + a, y: y + b, live, draw: t => { const p = SX, q = SY; SX = a; SY = b; draw(t); SX = p; SY = q; } }); }, WOOD = '#a86c42', DARK = '#6f4630';
  const plant = (x, y, big) => add(x, y, () => at2(x, y, 0, (a, b) => { shadow(x, y, 10, 3); Art.plant(a - 9, b + 2, big); }));
  const chair = (x, y, c) => { cube(x - .42, y - .42, .84, .16, 6, 13, c); cube(x - .4, y - .3, .8, .5, 4, 3, c, { soft: true }); };
  const shadowed = (x, y, w, d) => at2(x, y + d, 0, (a, b) => px('#1a162630', a - 1, b, Math.round(w * U) + 3, 2));
  function desk(x, y, on, t, i) { // 桌面、筆電、雜物
    shadowed(x, y, 1.9, .72); cube(x, y, 1.9, .72, 0, 13, ['#c99360', '#d8b483', '#b87a52'][i % 3], { front: (w, h) => { px('#00000022', 3, 3, w - 6, h - 4); px('#00000022', w - 12, 5, 8, 1); px('#00000022', w - 12, 9, 8, 1); } });
    at2(x + 1.42, y + .5, 13, (a, b) => { px('#2b2438', a - 6, b - 1, 12, 3); box(a - 6, b - 11, 12, 10, '#454d66'); px(on ? '#15384e' : '#232a3e', a - 4, b - 9, 8, 6); if (on) for (let j = 0; j < 3; j++) px(['#7ff0c8', '#8fd0ff', '#ffd873'][(j + fl(t * 3) + i) % 3], a - 3, b - 8 + j * 2, 1 + fl(t * 5 + j * 3 + i) % 6); });
    at2(x + .4, y + .5, 13, (a, b) => { if (i % 3 === 0) { px('#fbf6e6', a - 5, b - 5, 9, 6); px('#7fa8c0', a - 3, b - 4, 5); px('#7fa8c0', a - 3, b - 2, 4); } else if (i % 3 === 1) Art.clutter.mug(a - 3, b + 1, '#d85a4a'); else { box(a - 5, b - 4, 9, 4, '#4f8f5a'); box(a - 4, b - 7, 8, 4, '#d8a03a'); } });
  }
  const shelf = (x, w, h, s, y = F) => add(x + w / 2, y + .45, () => { shadowed(x, y, w, .45); cube(x, y, w, .45, 0, h, '#7a4a2a', { front: (a, b) => Art.shelf(0, b, a, b, s) }); });
  const sofa = (x, y, w, c) => add(x + w / 2, y + .95, () => { shadowed(x - .3, y, w + .6, 1); cube(x, y, w, .3, 0, 19, c); cube(x, y + .3, w, .65, 0, 8, c); const n = Math.round(w / 1.7); for (let i = 1; i < n; i++) at2(x + w * i / n, y + .3, 8, (a, b) => px(ramp(c)[2], a, b, 1, 10)); cube(x - .3, y + .05, .32, .95, 0, 13, c); cube(x + w - .02, y + .05, .32, .95, 0, 13, c); });
  const bean = (x, y, c) => add(x, y, () => { shadow(x, y, 13, 4); at2(x, y, 0, (a, b) => { ell(a, b - 5, 12, 7, c); ell(a - 1, b - 11, 8, 6, c); px(ramp(c)[1], a - 5, b - 8, 9); }); });
  const table = (x, y, w, d, h, c, f) => add(x + w / 2, y + d, () => { shadowed(x + .1, y, w - .2, d); for (const a of [.1, w - .24]) cube(x + a, y + d - .16, .14, .14, 0, h, DARK, { soft: true }); at2(x + .3, y + d, h, (a, b) => px('#1a162650', a, b, Math.round((w - .6) * U), Math.max(2, h - 4))); cube(x, y, w, d, h, 3, c); f && f(h + 3); });
  const stool = (x, y, c) => add(x, y, () => { shadow(x, y, 7, 2); at2(x, y, 0, (a, b) => { px('#4b4658', a - 4, b - 7, 2, 7); px('#4b4658', a + 3, b - 7, 2, 7); ell(a, b - 8, 7, 4, c); }); });
  const floorLamp = (x, y) => add(x, y, () => at2(x, y, 0, (a, b) => { ell(a, b, 5, 2.4, '#4b4658'); px('#4b4658', a, b - 34, 1, 34); tri(a - 7, b - 42, 15, 11, '#f0d9a0'); px('#fff6c8', a - 6, b - 31, 13, 2); }));
  const mugs = z => (x, y, c) => at2(x, y, z, (a, b) => Art.clutter.mug(a - 3, b, c));
  const arcade = (x, c, m) => add(x + .65, F + .75, t => { cube(x, F, 1.3, .75, 0, 38, c, { front: (w, h) => { px(m, 1, 2, w - 2, 5); px('#ffe27a', 4, 3, w - 8, 3); px('#20183a', 2, 9, w - 4, 13); for (let i = 0; i < 4; i++) px(['#ffd23c', '#7ff0c8', '#ff7a9a', '#8fd0ff'][i], 3 + (t * (3 + i) + i * 5 + x) % (w - 7), 11 + i * 2, 2, 2); px('#2b2438', 1, 24, w - 2, 3); px('#e84a4a', 4, 24, 2, 2); px('#7ff0c8', 10, 24, 2, 2); px('#e8b83a', 7, 31, 6, 4); } }); }, true);

  // 各房間共用的位置，家具和走位都看這裡，才不會對不上
  const LANE = F + .75, DOOR = [F + .1, F + 2.1], KL = 5.35;
  const deskX = n => 1.75 + (n % 4) * Math.min(3.5, (CW - 3.6) / 3), dine = () => { const a = WC + .7, b = CW - 1.9, w = (b - a - .5) / 2; return { w, xa: a, xb: a + w + .5, eat: [a + w * .25, a + w * .75], tea: [a + w * 1.25 + .5, a + w * 1.75 + .5], y: 6.5 }; };
  const PONG = () => ({ x: 1.9, y: KD - 2.9, w: 4.6 }), SEATS = () => [C1 + 2, C1 + 3.9, C1 + 5.8], FISH = () => 7.9, ARC = () => [CW - 3.05, ...(CW > 14.6 ? [CW - 4.6] : [])];
  function furnish() {
    items = [];
    // 老闆室
    const bx = CW / 2;
    shelf(.5, 3, 36, 4); add(CW - 1.9, F + .5, () => { const x = CW - 3.3; shadowed(x, F, 2.8, .5); cube(x, F, 2.8, .5, 0, 16, '#8d5836', { front: (w, h) => { for (let i = 0; i < 3; i++) { px('#a86c44', 2 + i * 14, 3, 12, 10); px('#e8c87a', 11 + i * 14, 7, 1, 2); } } }); for (const [a, c] of [[.5, '#e8b83a'], [1.4, '#c9d2dc'], [2.3, '#cf8a4a']]) at2(x + a, F + .35, 16, (q, b) => { ell(q, b - 7, 4, 5, c); px(ramp(c)[1], q - 1, b - 3, 3, 3); box(q - 4, b - 1, 9, 3, '#4b3428'); }); });
    add(bx, 4.3, () => { cube(bx - .55, 4.05, 1.1, .2, 6, 28, '#7a3038'); });
    add(bx, 5.75, () => { shadowed(bx - 1.75, 4.85, 3.5, .9); cube(bx - 1.75, 4.85, 3.5, .9, 0, 15, '#8a4e36', { front: (w, h) => { for (const a of [3, w - 23]) { px('#9c5c40', a, 3, 20, 9); px('#5e3222', a, 11, 20, 1); } px('#e8b83a', w / 2 - 6, 4, 12, 4); } }); at2(bx + 1.05, 5.5, 15, (a, b) => { box(a - 8, b - 13, 16, 12, '#454d66'); px('#8fd0ff', a - 6, b - 11, 12, 8); px('#d8f0fa', a - 5, b - 10, 4, 2); }); at2(bx - 1, 5.4, 15, (a, b) => { px('#fbf6e6', a - 7, b - 6, 11, 8); px('#cf4038', a + 1, b - 3, 3, 3); px('#7fa8c0', a - 5, b - 4, 5); }); });
    plant(.8, TD - .5, 1); plant(CW - 1, TD - .5); floorLamp(1.1, 4.8); add(CW - 1.6, 5.5, () => { shadowed(CW - 2.2, 4.6, 1.4, .9); cube(CW - 2.2, 4.6, 1.4, .3, 0, 18, '#c9a06a'); cube(CW - 2.2, 4.9, 1.4, .6, 0, 8, '#c9a06a'); at2(CW - 1.5, 5.3, 8, (a, b) => ell(a, b - 5, 6, 5, '#a63c40')); });
    // 大主管會議室
    shift(C1, 0, () => {
      const y = TD - 2.6, c = CW - 6.6; table(c - 2, y, 4, 1.3, 10, '#d8b483', z => { for (const x of [c - 1.2, c + 1]) at2(x, y + .7, z, (a, b) => { px('#fbf6e6', a - 7, b - 4, 10, 6); px('#7fa8c0', a - 5, b - 2, 6); }); mugs(z)(c, y + .9, '#5a9ac0'); }); for (const [a, b] of [[-1.1, TD - .55], [1.1, TD - .55], [-2.8, y + 1], [2.8, y + 1]]) stool(c + a, b, '#e0a63a');
      add(CW - .75, F + .6, () => { shadowed(CW - 1.35, F, 1.1, .6); cube(CW - 1.35, F, 1.1, .6, 0, 28, '#9aa6b0', { front: (w, h) => { for (let i = 0; i < 3; i++) { box(1, 1 + i * 9, w - 2, 8, '#b4bfc8'); px('#5a6470', 6, 4 + i * 9, 5); } } }); at2(CW - .8, F + .5, 28, (a, b) => { box(a - 6, b - 5, 12, 5, '#4f8f5a'); box(a - 5, b - 9, 11, 4, '#d8a03a'); }); }); plant(CW - .8, TD - .5, 1); plant(.8, TD - .5);
    });
    // 專案工作室：前半辦公、後半是各組自己的角落
    for (let i = 0; i < rows() * 2; i++) { const p = S.projects[i], q = pos(i), t = THEME[i % 6]; shift(q.x, q.y, () => {
      if (!p) { const b = (a, c, s) => add(a, c + s, () => { shadowed(a, c, 1.4 * s, s); cube(a, c, 1.4 * s, s, 0, 14 * s, '#c4935a', { front: (w, h) => px('#e8d2a0', w / 2 - 2, 0, 4, h) }); }); b(2, 4.6, 1.2); b(4, 5, .9); b(CW - 4, 6.2, 1.2); b(CW - 2.4, 3.6, 1); add(CW / 2 + .5, 4, () => { cube(CW / 2, 3.7, .12, .12, 0, 34, '#c4935a'); cube(CW / 2 + 1, 3.7, .12, .12, 0, 34, '#c4935a'); for (const z of [6, 14, 22, 30]) cube(CW / 2, 3.75, 1.1, .1, z, 2, '#d8a868', { soft: true }); }); return; }
      const y = D - 2.6, r = CW - 3.3; if (crew(p.id).length <= 4) { [() => { sofa(2, y, 3.6, t.accent); table(6.4, y + .3, 1.8, .9, 6, WOOD, z => { at2(7, y + .9, z, (a, b) => px('#fbf6e6', a - 4, b - 4, 8, 5)); mugs(z)(7.8, y + .9, '#e87a6a'); }); },
        () => { bean(2.6, y + 1.4, t.accent); bean(6.8, y + 1.1, '#6fae6a'); table(3.9, y + .5, 1.6, .9, 6, '#d8b483', z => at2(4.7, y + 1, z, (a, b) => { px('#cf4038', a - 6, b - 2, 5, 3); px('#5fb0d8', a + 1, b, 5, 3); px('#f2bd2e', a - 2, b - 5, 5, 3); })); },
        () => { table(2.3, y + .1, 4.4, 1.3, 10, '#c99360', z => { at2(3.4, y + .8, z, (a, b) => { px('#4f8f6a', a - 8, b - 4, 15, 8); px('#fbf6e6', a - 5, b - 2, 4, 2); }); for (const [x, c] of [[4.8, '#e87a8a'], [5.4, '#5fb0d8'], [6, '#e8b83a']]) at2(x, y + 1, z, (a, b) => box(a - 3, b - 6, 6, 6, c)); }); stool(3.4, D - .45, t.accent); stool(5.4, D - .45, t.accent); }][i % 3](); floorLamp(i % 2 ? CW - 1 : 1, y + .9); add(r + 1, y + 1, () => { shadowed(r, y + .5, 2, .5); cube(r, y + .5, 2, .5, 0, 26, '#7a4a2a', { front: (a, b) => Art.shelf(0, b, a, b, i + 9) }); }); }
      plant(i % 2 ? CW - .8 : .8, D - .4);
    }); }
    // 茶水間：左邊設備、下面兩張餐桌
    shift(0, YA(), () => {
      const x0 = WC + .5, d = dine(), cw = CW - WC - 6.1; add(x0 + .4, F + .55, () => { shadowed(x0, F, .85, .55); cube(x0, F, .85, .55, 0, 20, '#e6ecec', { front: (w, h) => { px('#d1504a', 3, 4, 2, 3); px('#3f7fb0', 8, 4, 2, 3); px('#b9c4c8', 2, 9, w - 4, 5); } }); at2(x0 + .42, F + .4, 20, (a, b) => { ell(a, b - 7, 6, 8, '#8fd0ee'); px('#e2f6ff', a - 4, b - 11, 2, 6); }); });
      add(x0 + 2, F + .6, () => { shadowed(x0 + 1.15, F, 1.75, .6); cube(x0 + 1.15, F, 1.75, .6, 0, 38, '#cf4038', { front: (w, h) => { box(2, 3, w - 9, h - 13, '#26304a'); for (let i = 0; i < 20; i++) box(4 + (i % 4) * 4, 4 + fl(i / 4) * 5, 3, 5, ['#f2bd2e', '#5fb0d8', '#7cc06a', '#f08a9a', '#f4efe2'][i * 7 % 5], false); px('#f4efe2', w - 5, 6, 3, 7); px('#26304a', 3, h - 7, w - 11, 4); } }); });
      const c = x0 + 3.2; add(c + cw / 2, F + .7, () => { shadowed(c, F, cw, .7); cube(c, F, cw, .7, 0, 14, '#e9c394', { top: '#f4efe4', front: (w, h) => { for (let i = 13; i < w; i += 14) { px('#c98a52', i, 1, 1, h); px('#7a4a2a', i - 3, 5, 1, 3); } } }); cube(c + .15, F + .05, .9, .45, 14, 12, '#4b5265', { front: (w, h) => { px('#1f2536', 2, 5, 7, 5); px('#7a4a2a', 4, 8, 3, 2); px('#e84a4a', 11, 3, 2, 2); } }); if (cw > 2) at2(c + 1.7, F + .5, 14, (a, b) => { px('#b9c4c8', a - 7, b - 3, 14, 6); px('#8a98a0', a - 5, b - 2, 10, 4); px('#8a98a0', a, b - 9, 1, 7); px('#8a98a0', a, b - 9, 4, 1); }); if (cw > 3.4) at2(c + cw - .7, F + .5, 14, (a, b) => { box(a - 8, b - 3, 16, 5, '#e8d9b0'); ell(a - 4, b - 5, 3, 3, '#e8743a'); ell(a + 1, b - 6, 3, 3, '#cf4038'); ell(a + 5, b - 5, 3, 3, '#7cc06a'); }); });
      const f = CW - 1.95; add(f + .65, F + .7, () => { shadowed(f, F, 1.35, .7); cube(f, F, 1.35, .7, 0, 36, '#dfe8ea', { front: (w, h) => { px('#a9b8bc', 0, 13, w, 1); px('#8a98a0', w - 4, 4, 1, 6); px('#8a98a0', w - 4, 17, 1, 10); px('#cf4038', 4, 5, 3, 3); px('#f2bd2e', 9, 8, 3, 3); px('#fbf6e6', 5, 18, 6, 7); } }); });
      for (const [x, col, xs] of [[d.xa, '#d8a468', d.eat], [d.xb, '#4f8590', d.tea]]) { table(x, d.y + .25, d.w, 1.15, 10, col, z => mugs(z)(x + d.w / 2, d.y + 1, '#e8b83a')); for (const q of xs) { add(q, d.y - .1, () => chair(q, d.y, '#c8603a')); stool(q, d.y + 2.1, '#c8603a'); } }
      plant(CW - .8, KD - .4, 1); plant(WC + .7, KD - .4);
      // 廁所
      for (let j = 0; j < 2; j++) add(1.15 + j * 1.75, F + .4, () => { const busy = [...sim.values()].some(s => s.mode === 'toilet' && Math.abs(s.x - 1.15 - j * 1.75) < .3); cube(.35 + j * 1.75, F, 1.6, .4, 0, 34, '#a9c4cf', { front: (w, h) => { box(4, 3, w - 8, h - 3, '#7fa3b4'); px(busy ? '#cf4038' : '#5fc07a', 7, 13, 5, 3); px('#e8f0f2', w - 8, 17, 2, 2); } }); }, true);
      add(2.1, 7.4, () => { shadowed(.6, 6.5, 3, .9); cube(.6, 6.5, 3, .9, 0, 12, '#e6ecec'); for (const x of [1.4, 2.8]) at2(x, 7, 12, (a, b) => { ell(a, b, 7, 4, '#b9d2da'); px('#8a98a0', a, b - 8, 1, 5); px('#8a98a0', a, b - 8, 1, 6); }); }); plant(.8, KD - .4);
    });
    // 休息區：沙發、魚缸、大型電玩、桌球、懶骨頭
    shift(C1, YA(), () => {
      sofa(1.05, F + .12, 5.7, '#4f86a8'); const fx = FISH(), g = PONG();
      add(fx, F + .7, t => { cube(fx - .95, F, 1.9, .7, 0, 12, DARK); cube(fx - .95, F + .05, 1.9, .6, 12, 19, '#4fb0d8', { front: (w, h) => { px('#3f9ccc', 0, 0, w, h); px('#8fdcf4', 0, 0, w, 2); px('#e0c88a', 0, h - 3, w, 3); for (const [a, c] of [[4, 8], [8, 5], [24, 10]]) px('#4fa860', a, h - 3 - c, 1, c); for (const [v, y, c] of [[4, 5, '#ff9a3c'], [3, 9, '#ffe27a'], [2.5, 13, '#f08a9a']]) { const q = (t * v + y * 3) % 40, l = q > 20, x = 3 + (l ? 40 - q : q); px(c, x, y, 4, 2); px(c, l ? x + 4 : x - 1, y - 1, 1, 4); } px('#e8fbff', 26, h - 5 - fl(t * 5) % 12, 1, 1); } }); }, true);
      ARC().forEach((x, i) => arcade(x, i ? '#2f7f8a' : '#7a4aa8', i ? '#d8702a' : '#c2356a')); const c = CW - 1.6; add(c + .7, F + .8, t => cube(c, F, 1.4, .8, 0, 38, '#e07a9a', { front: (w, h) => { px('#bfe8f4', 2, 4, w - 4, 20); for (let i = 0; i < 5; i++) ell(5 + i * 3.4, 21 - i % 2 * 3, 2.6, 2.6, ['#f2c84a', '#7fc0dc', '#a868d8', '#7cc06a', '#e8743a'][i], 1); const x = 5 + Math.abs(fl(t * 3) % 22 - 11); px('#5a6470', x, 4, 1, 6); px('#5a6470', x - 1, 10, 3, 2); px('#ffe27a', 3, 27, 4, 2); px('#2b2438', w - 9, 28, 6, 6); } }), true);
      table(g.x, g.y, g.w, 1.7, 11, '#2f7a68', z => at2(g.x, g.y, z, (a, b) => { const w = g.w * U; px('#f4efe2', a + 2, b + 2, w - 4, 1); px('#f4efe2', a + 2, b + 24, w - 4, 1); px('#f4efe2', a + 2, b + 2, 1, 23); px('#f4efe2', a + w - 3, b + 2, 1, 23); px('#f4efe2', a + 2, b + 13, w - 4, 1); px('#f4efe2', a + w / 2 - 1, b - 4, 2, 28); px('#c9d2dc', a + w / 2 + 1, b - 3, 1, 27); }));
      BEANS().forEach(([x, y], i) => bean(x - C1, y - YA(), ['#d8754a', '#6fae6a', '#e8b83a', '#c2356a'][i])); plant(.8, KD - .4, 1);
    });
    add(AX, 4, t => at2(AX, 4, 0, (a, b) => { shadow(AX, 4, 18, 4); centre(a, b, t); }), true); // 走道盡頭
  }
  const BX = () => N - 8.7; // 黑板
  const BEANS = () => { const y = YA() + KD; return [[N - 4.3, y - 2.6], [N - 1.4, y - 2.6], [N - 2.6, y - .7], [N - 5.1, y - .7]]; };
  const SNOW = ['xmas', 'newyear', 'winter'], FALL = ['autumn', 'halloween'], night = true;
  // 節慶擺設：走道盡頭的主景（t 會動）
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
  // ── 牆：每排房間上緣一面，看得到正面 ──
  function scenery() {
    const g = cur, m = M(), ya = YA(); wins = []; px('#1d1a2a', 0, 0, W, H); paintFloor(g);
    const CAP = '#4a4260', wall = (x, y, w, c, pat, wa) => { const [a, b] = P(x, y), q = Math.round(w * U); g.drawImage(face(q, WH, (s, h) => { Art.wall(0, 0, s, h, c, pat); if (wa) { px(ramp(wa)[3], 0, h - 11, s, 11); px(ramp(wa)[5], 0, h - 12, s, 1); px(ramp(wa)[1], 0, h - 1, s, 1); for (let i = 5; i < s - 14; i += 20) { px(ramp(wa)[2], i, h - 8, 15, 1); px(ramp(wa)[2], i, h - 8, 1, 5); px(ramp(wa)[4], i, h - 3, 15, 1); } } else px(ramp(c)[1], 0, h - 2, s, 2); }), a, b); px(ramp(CAP)[3], a, b, q, 5); px(ramp(CAP)[5], a, b, q, 1); px(ramp(CAP)[1], a, b + 5, q, 1); };
    const hang = (x, z, w, h, f) => { const [a, b] = P(x, F, z + h); if (x + w / U < (x < CW ? CW : N)) g.drawImage(face(w, h, f), a, b); }, win = (x, w, s) => { const [a, b] = P(x, F, 36); hang(x, 9, w + 10, 27, () => Art.windowPane(5, 3, w, 18, true, s)); wins.push([a + 5, b + 3, w, 18]); };
    // 前排
    wall(0, 0, CW, '#d9b98a', 'stripe', '#8d5836'); wall(CW, 0, AW, '#4f7a68', 'plain'); wall(C1, 0, CW, '#ccd3d6', 'plain', '#6f8490');
    win(CW / 2 - 2.6, 34, 5); win(CW / 2 + .1, 34, 9); if (CW > 16) hang(CW / 2 - 4.4, 14, 20, 18, () => Art.frame(0, 0, 20, 18, 0)); win(C1 + 1, CW > 14.4 ? 48 : 34, 8);
    { const [a, b] = P(BX(), F, 38); g.drawImage(face(110, 34, () => { box(0, 0, 110, 33, '#a8693a'); px('#2f5648', 3, 3, 104, 26); px('#28493d', 3, 22, 104, 7); for (const [x, y, w] of [[62, 25, 32], [80, 8, 18]]) px('#3b6354', x, y, w, 2); box(2, 29, 106, 4, '#c4884c'); px('#fff', 12, 28, 7, 2); px('#f7a9b0', 23, 28, 5, 2); px('#4a6aa0', 86, 26, 11, 4); }), a, b); }
    // 專案室
    for (let i = 0; i < rows() * 2; i++) { const p = S.projects[i], q = pos(i), t = THEME[i % 6]; wall(q.x, q.y, CW, p ? t.wall : '#b9b5ad', p ? ['plain', 'dot', 'stripe'][i % 3] : 'plain', p ? t.wains : null); if (!p) continue; shift(0, q.y, () => { const x = q.x + CW * .56; hang(x, 13, 34, 22, () => Art.clutter.notes(0, 0, i + 3)); hang(x + 2.5, 13, 17, 20, () => Art.clutter.calendar(0, 1)); if (CW > 13.5) hang(x + 3.9, 12, 28, 22, () => Art.frame(0, 0, 28, 22, i % 2)); }); }
    // 公共區
    wall(0, ya, WC, '#cfe0e6', 'tile', '#6f9fb4'); wall(WC, ya, CW - WC, '#ecd9a8', 'tile', '#d99a5e'); wall(C1, ya, CW, '#a9a4cf', 'dot', '#6a5f9a');
    shift(0, ya, () => { hang(CW - 5, 26, 30, 13, () => { box(0, 0, 30, 12, '#8a5b38'); for (let i = 0; i < 4; i++) { px('#5a3824', 2 + i * 7, 2, 6, 8); Art.clutter.mug(2 + i * 7, 9, ['#d85a4a', '#5a9ac0', '#e8b83a', '#6fae6a'][i]); } }); hang(C1 + 4.6, 22, 30, 16, () => Art.frame(0, 0, 30, 16, 1)); });
    // 隔間矮牆，留門口
    const side = (x, y0, y1, gaps) => { let y = y0; for (const [a, b] of [...gaps, [y1, 99]]) { if (Math.min(a, y1) - y > .15) cube(x - .13, y, .26, Math.min(a, y1) - y, 0, 9, WOOD, { top: '#c08a58' }); y = b; } };
    const both = (y, d, gaps) => { for (const x of [CW, C1]) side(x, y + F, y + d, gaps.map(q => q.map(v => v + y))); }; both(0, TD, [DOOR]); for (let r = 0; r < rows(); r++) both(TD + r * D, D, [DOOR, [D - 3.35, D - 1.7]]); both(ya, KD, [[F + 1.1, KL + 1.3]]); side(WC, ya + F, ya + KD, [[ya + F + 1.1, ya + KL + 1.3]]); at2(WC - .13, ya + F, WH, (a, b) => { px(ramp(CAP)[3], a, b, 5, WH); px(ramp(CAP)[1], a + 4, b, 1, WH); });
    at2(AX, m, 0, (a, b) => { box(a - 17, b - 13, 34, 12, '#a63c40'); px('#e8c87a', a - 14, b - 10, 28, 1); px('#e8c87a', a - 14, b - 5, 28, 1); px('#c9a06a', a - 20, b, 40, 6); px('#8fd0ff', a - 17, b + 1, 15, 4); px('#8fd0ff', a + 2, b + 1, 15, 4); }); // 門口
  }
  const DOTS = { xmas: ['#fff', '#c8d8f0'], spring: ['#efb0c0', '#f8dce2'], autumn: ['#d8743a', '#e8b23a'], halloween: ['#a868d8', '#d8702a'], cny: ['#ffd35a', '#ff7a6a'], midautumn: ['#ffe9a0'], summer: ['#c8f07a'], dragonboat: ['#8fb8d8'] };
  function weather(t) { // 天氣只在窗外
    const s = Cast.season(), cs = DOTS[SNOW.includes(s) ? 'xmas' : s] || DOTS.xmas, boom = s === 'newyear' || s === 'cny';
    wins.forEach(([x, y, w, h], n) => { for (let i = 0; i < w / 4; i++) { const a = (i * 17.3 + n * 7 + Math.sin(t + i) * 2 + t * 1.5) % (w - 1), b = (i * 7.7 + t * (3 + i % 3 * 1.5)) % (h - 1); px(cs[i % cs.length], x + a, y + b, 1, 1); } if (boom) { const q = (t * .5 + n * .37) % 1, u = fl(t * .5 + n * .37); for (let j = 0; j < 8; j++) if (q < .7) px(['#ffd35a', '#ff7a6a', '#7fd8f0', '#c89aff'][(u + n) % 4], Math.max(x, Math.min(x + w - 1, x + 8 + u * 11 % (w - 14) + Math.cos(j * .785) * q * 8)), y + 5 + Math.sin(j * .785) * q * 5, 1, 1); } });
  }
  function garland(t) { // 沿牆頂的掛飾
    const s = Cast.season(), C = { xmas: ['#ffd35a', '#e8483e', '#7fd0e8', '#7cc06a'], newyear: ['#ffe27a', '#e8ecf4', '#e8b23a'], winter: ['#e8f4fa', '#9fd0e8'], halloween: ['#f08a2e', '#a868d8'], spring: ['#efb0c0', '#f8dce2', '#9ac07a'], summer: ['#e8604a', '#f2c84a', '#4fb0c8', '#f4efe2'], dragonboat: ['#6f9a4a', '#c8332e'], autumn: ['#d8843a', '#a8443a', '#e0a83e'], midautumn: ['#f2d27a'], cny: ['#f2c84a'] }[s];
    const put = (x, y, i) => { const [a, b] = P(x, y), v = b + 7 + Math.round((9 - (i % 6 - 3) ** 2) * .35), q = fl(t * 2) + i, c = C[i % C.length]; px(['xmas', 'spring', 'autumn'].includes(s) ? '#3a6a44' : '#4a3a44', a - 4, v, 9, s === 'xmas' ? 2 : 1);
      if (['cny', 'midautumn'].includes(s)) { if (i % 6 === 3) { ell(a, v + 6, 4, 4.5, s === 'cny' ? '#d8242e' : '#f0b03a'); px('#f2d27a', a - 2, v + 1, 5, 1); px('#f2d27a', a, v + 11, 1, 3); } } else if (['summer', 'spring', 'dragonboat', 'autumn'].includes(s)) { for (let j = 0; j < 4; j++) px(c, a - 2 + (j >> 1), v + 1 + j, 5 - (j >> 1) * 2); } else { px(q % 3 ? c : '#fffbe8', a, v + 2, 2, 3); if (q % 3 === 0) px(c, a - 1, v + 3, 4, 1); } };
    const n = Math.floor(N / .55); for (let i = 0; i < n; i++) { const x = .3 + i * .55; if (x < BX() - .3 || x > BX() + 7.1) put(x, 0, i); if (x < CW - .2 || x > C1 + .2) for (let r = 0; r <= rows(); r++) put(x, TD + D * r, i); }
  }

  // ── 動線：每個位置都有自己的橫向通道，走通道進主走道，不會穿過桌子 ──
  // 沒有專案的固定員工各有一個老位子：懶骨頭（bean）或站著
  const NOOK = () => { const ya = YA(), b = BEANS(); return [[...b[0], ya + KL, 1], [...b[1], ya + KL, 1], [...b[2], ya + KL, 1], [...b[3], ya + KL, 1], [CW - .95, ya + 7.8, ya + KL], [N - 1.1, TD - 2, LANE]]; };
  function seat(a) { if (a.role === 'manager') return { x: C1 + 2.5, y: F + SIT, lane: LANE }; if (!a.projectId) { const l = NOOK(), [x, y, lane, bean] = l[Math.max(0, S.agents.filter(b => b.regular).findIndex(b => b.id === a.id)) % l.length]; return { x, y, lane, free: true, bean: !!bean }; } const i = S.projects.findIndex(p => p.id === a.projectId), n = crew(a.projectId).findIndex(b => b.id === a.id), q = pos(Math.max(0, i)); return { x: q.x + deskX(n), y: q.y + (n > 3 ? D - 1.5 : F + SIT), lane: q.y + (n > 3 ? D - 2.5 : LANE), n }; }
  const deskAt = a => { const s = seat(a); return [s.x - .95, s.y + .18]; }, FUN = ['drink', 'eat', 'toilet', 'chat', 'sleep', 'fish', 'daze', 'game', 'stroll', 'slump', 'tea', 'snack', 'party', 'roomba', 'pong'];
  const spots = () => { const ya = YA(), d = dine(), g = PONG(), lane = ya + KL, back = ya + F + 1.25; return { chat: [SEATS(), ya + F + 1.15, lane], eat: [d.eat, ya + d.y, ya + d.y - .75], tea: [d.tea, ya + d.y, ya + d.y - .75], pong: [[C1 + g.x - .9, C1 + g.x + g.w + .9], ya + g.y + 1.1, lane], drink: [[WC + .9], back, lane], snack: [[WC + 2.1, WC + 3.4], back, lane], fish: [[C1 + FISH() + .1], back, lane], game: [ARC().map(x => C1 + x + .65), back, lane], toilet: [[1.15, 2.9], back, lane] }; };
  function pickIdle(a) {
    const hr = new Date().getHours(), sp = spots(), h = seat(a), c = (act, x, y, lane, d) => ({ act, x, y, lane, d: d * (.7 + Math.random() * .6) }), home = (act, d) => ({ ...h, act: act !== 'daze' && h.free && !h.bean ? 'daze' : act, d: d * (.7 + Math.random() * .6) }), taken = (x, y) => [...sim.values()].some(s => Math.abs(s.goal.x - x) < .3 && Math.abs(s.goal.y - y) < .3), pick = (act, d) => { const [xs, y, lane] = sp[act], f = xs.filter(x => !taken(x, y)); return f.length ? c(act, f[Math.random() * f.length | 0], y, lane, d) : home('daze', 8); };
    if (Math.random() < .4) for (const act of ['chat', 'eat', 'tea', 'pong']) { const on = [...sim.values()].filter(s => s.goal.act === act); if (on.length === 1 && on[0] !== sim.get(a.id)) { on[0].goal.d = Math.max(on[0].goal.d, 16); return pick(act, 22); } } // 看到有人落單就過去湊一桌
    if (Math.random() < .05 && ![...sim.values()].some(s => s.goal.act === 'roomba')) return c('roomba', bot.x, YA() + KL, YA() + KL, 16);
    if ((hr >= 19 || hr < 6) && Math.random() < .3) return home('slump', 22); if (hr >= 14 && hr < 17 && Math.random() < .25) return pick('tea', 20);
    const r = Math.random(); for (const [p, act, d] of [[.13, 'snack', 9], [.24, 'drink', 9], [.38, 'eat', 20], [.46, 'toilet', 10], [.63, 'chat', 18], [.69, 'sleep', 18], [.75, 'fish', 10], [.84, 'pong', 18], [.92, 'game', 14]]) if (r < p) return act === 'sleep' ? home(act, d) : pick(act, d);
    if (r < .96) { const y = 4.6 + Math.random() * (M() - 6); return c('stroll', AX, y, y, 3); } return home('daze', 12);
  }
  const same = (a, b) => a && a.act === b.act && Math.abs(a.x - b.x) < .01 && Math.abs(a.y - b.y) < .01;
  function go(s, g) { if (same(s.goal, g)) return; const onAisle = Math.abs(s.x - AX) < .05, L = s.lane; s.goal = g; s.path = []; if (onAisle) s.path.push([AX, g.lane]); else if (Math.abs(L - g.lane) < .01 && (s.x < CW) === (g.x < CW)) s.path.push([s.x, L]); else s.path.push([s.x, L], [AX, L], [AX, g.lane]); s.path.push([g.x, g.lane, 1], [g.x, g.y]); }
  function step(dt) {
    const n = Date.now(), pa = S.partyAt || 0; if (pa !== seen) { if (seen !== null && n - pa < 3e4) party = { end: n + 26e3, why: '結案啦' }; seen = pa; }
    if (n > nextParty) { party = { end: n + 26e3, why: ['披薩到了', '壽星出來切蛋糕', '有人請喝飲料', '尾牙抽獎'][Math.random() * 4 | 0] }; nextParty = n + 48e4 + Math.random() * 6e5; } if (party && n > party.end) party = null;
    bot.x += bot.d * .8 * dt; if (bot.x > N - 1) bot.d = -1; if (bot.x < C1 + .9) bot.d = 1;
    const ids = new Set(S.agents.map(a => a.id)), ya = YA(); for (const i of sim.keys()) if (!ids.has(i)) sim.delete(i); let pi = 0;
    for (const a of S.agents) {
      let s = sim.get(a.id); const h = seat(a); if (!s) sim.set(a.id, s = { x: h.x, y: h.y, lane: h.lane, path: [], seed: Math.random() * 9, goal: { ...h, act: 'daze', d: 2 + Math.random() * 6 } });
      const lay = [S.projects.length, W, H].join(':'), at = h.x + ':' + h.y; if (s.lay !== lay) { if (s.lay) Object.assign(s, { x: h.x, y: h.y, lane: h.lane, path: [], goal: { ...h, act: 'daze', d: 3 } }); } else if (s.at !== at && a.status === 'idle') go(s, { ...h, act: 'daze', d: 4 }); s.lay = lay; s.at = at; // 專案增減或視窗大小改變時房間會搬位置，直接就位；只是換座位就走過去
      const i = pi++; if (a.status !== 'idle') { const nx = { ...h, act: a.status, d: 0 }; if (Math.abs(s.x - h.x) < .05 && Math.abs(s.y - h.y) < .05) { s.goal = nx; s.path = []; } else go(s, nx); }
      else if (party) { if (s.goal.act !== 'party') { const q = i % 10, w = CW - WC - 2; go(s, { act: 'party', x: WC + 1 + (q % 5 + (q > 4 ? .5 : 0)) * w / 4.6, y: ya + (q < 5 ? 4.35 : KL + .75), lane: ya + KL, d: 99 }); } }
      else if (s.goal.act === 'party' || s.goal.d <= 0 || !FUN.includes(s.goal.act)) go(s, pickIdle(a));
      let mv = (a.status !== 'idle' ? 4.4 : 2.1) * dt; if (still) while (s.path.length) { const p = s.path.shift(); s.x = p[0]; s.y = p[1]; s.lane = s.goal.lane; }
      s.mode = 'walk'; while (s.path.length && mv > 0) { const [x, y, l] = s.path[0], dx = x - s.x, dy = y - s.y, d = Math.hypot(dx, dy); if (Math.abs(dx) > .02) s.flip = dx < 0; if (d <= mv) { s.x = x; s.y = y; mv -= d; if (l) s.lane = s.goal.lane; s.path.shift(); } else { s.x += dx / d * mv; s.y += dy / d * mv; mv = 0; } }
      if (!s.path.length) { s.mode = s.goal.act; if (a.status === 'idle') s.goal.d -= dt; s.flip = s.mode === 'chat' && s.x > C1 + 3 || s.mode === 'pong' && s.x > C1 + 4 || ['eat', 'tea'].includes(s.mode) && s.x === spots()[s.mode][0][1]; if (s.mode === 'roomba') { s.x = bot.x; s.y = ya + KL; s.flip = bot.d < 0; } }
    }
  }
  // ── 文字與泡泡 ──
  const dpr = () => devicePixelRatio || 1, tiny = () => Math.max(.7, Math.min(1, scale / .9)), font = (p, b) => `${b ? 700 : 500} ${p * tiny() * dpr() / k}px "Microsoft JhengHei UI",sans-serif`, fit = (s, w, p) => { o.font = font(p, true); if (o.measureText(s).width <= w) return s; while (s && o.measureText(s + '…').width > w) s = s.slice(0, -1); return s + '…'; };
  const T = (s, x, y, p, c, al = 'left', skew = 0) => texts.push([s, x, y, p, c, al, skew]);
  let placed = []; const bubble = (txt, x, y, hot) => { const d = tiny() * dpr() / k, s = fit(txt, Math.max(170, 130 * d), 12); o.font = font(12, true); const w = Math.ceil(o.measureText(s).width) + 10, h = Math.ceil(19 * d), bx = Math.round(Math.max(2, Math.min(W - w - 2, x - w / 2))), free = v => !placed.some(p => bx < p[0] + p[2] + 3 && bx + w + 3 > p[0] && v < p[1] + p[3] + 6 && v + h + 6 > p[1]); let by = Math.round(y - h - 2); for (let i = 0; i < 9 && !free(by); i++) by -= 3; if (!free(by) && !hot) return; placed.push([bx, by, w, h]); const R = (c, a, b, q, e) => { o.fillStyle = c; o.fillRect(a, b, q, e); }, ink = '#2b2438', bg = hot ? '#cf4038' : '#fffaf0'; R(ink, bx + 1, by - 1, w - 2, h + 2); R(ink, bx - 1, by + 1, w + 2, h - 2); R(ink, bx, by, w, h); R(bg, bx + 1, by, w - 2, h); R(bg, bx, by + 1, w, h - 2); R(ink, x - 2, by + h, 6, 2); R(ink, x - 1, by + h + 2, 4, 1); R(bg, x - 1, by + h - 1, 4, 3); o.fillStyle = hot ? '#fff' : ink; o.textAlign = 'center'; o.textBaseline = 'middle'; o.fillText(s, bx + w / 2, by + h / 2 + .5); o.textBaseline = 'alphabetic'; };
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
  // ── 燈光：有人在用的房間才開燈。先算一張「光」的圖，再跟畫面相乘 ──
  const inRoom = (x0, y0, x1, y1) => S.agents.some(a => { const s = sim.get(a.id); return s && s.x >= x0 && s.x <= x1 && s.y >= y0 && s.y <= y1; });
  function rooms() { // [x, y, 寬, 深, 亮度 0–2, 色]
    const ya = YA(), R = [[0, 0, CW, TD, 2, 'w'], [CW, 0, AW, M(), 1, 'h'], [C1, 0, CW, TD, 2, 'w']], use = (x, y, w, d, c = 'w') => R.push([x, y, w, d, inRoom(x, y, x + w, y + d) ? 2 : 0, c]);
    for (let i = 0; i < rows() * 2; i++) { const p = S.projects[i], q = pos(i); R.push([q.x, q.y, CW, D, !p ? 0 : crew(p.id).some(a => a.status !== 'idle') ? 2 : 1, 'w']); }
    use(0, ya, WC, KD, 'c'); use(WC, ya, CW - WC, KD); use(C1, ya, CW, KD, 'p'); return R;
  }
  const TONE = { w: ['#575d94', ['#7d7498', '#a08c96'], ['#b0928e', '#d2ac94', '#edcca2', '#ffe6bd', '#fff6df']], h: ['', ['#a18ea0', '#c4a89a', '#d8bd9c'], []], c: ['#575d94', [], ['#8fa6b8', '#a9c4cc', '#c6dede', '#e0f2ec', '#f2fcf6']], p: ['#575d94', [], ['#9a82bc', '#b796c8', '#d4b0d2', '#ecccd8', '#fbe6e2']] };
  function light() {
    const R = rooms(), key = 'light' + R.map(r => r[4]).join(''); let c = pre.get(key); if (c) return c; c = Art.make(W, H); const g = c.getContext('2d'); g.fillStyle = '#6a7396'; g.fillRect(0, 0, W, H);
    for (const [x, y, w, d, on, tone] of R) { const [a, b] = P(x, y), wn = Math.round(w * U), dn = Math.round(d * U), T0 = TONE[tone], cs = on ? T0[on] : [T0[0]]; g.save(); g.beginPath(); g.rect(a, b, wn, dn); g.clip(); g.fillStyle = cs[0]; g.fillRect(a, b, wn, dn);
      if (cs.length > 1) for (let i = 1; i < cs.length; i++) { const rx = wn * (.66 - i * .085), ry = dn * (.68 - i * .085), cx = a + wn / 2, cy = b + dn * .54; g.fillStyle = cs[i]; for (let j = -Math.round(ry); j <= ry; j += 2) { const q = Math.round(rx * Math.sqrt(Math.max(0, 1 - (j / ry) ** 2)) / 2) * 2; g.fillRect(Math.round(cx) - q, Math.round(cy + j), q * 2, 2); } } g.restore(); }
    pre.set(key, c); return c;
  }
  function cached(key, x, y, f) { const [a, b] = P(x, y), ox = a - 40, oy = b - 60; let c = pre.get(key); if (!c) { const old = cur; if (pre.size > 900) pre.clear(); c = Art.make(90, 90); cur = c.getContext('2d'); cur.translate(-ox, -oy); Art.on(cur, f); cur = old; pre.set(key, c); } cur.drawImage(c, ox, oy); }
  const plate = (s, x, y, hex, max) => { const d = tiny() * dpr() / k, t = fit(s, max, 12), w = Math.ceil(o.measureText(t).width + 12 * d), h = Math.ceil(19 * d), [a, b] = P(x, y); plates.push([t, a, b + 9, w, h, hex]); return [a, b + 9, w, h]; }; // 門牌
  function draw(t) {
    hits = []; placed = []; texts.length = 0; plates.length = 0; const front = [], ya = YA(), sea = Cast.season(), key = [W, H, sea, S.projects.map(p => p.id + (crew(p.id).length > 4)).join()].join('|'), rect = (a, b, w, h) => (x, y) => x >= a && x < a + w && y >= b && y < b + h;
    if (key !== statKey) { statKey = key; stat = Art.make(W, H); cur = stat.getContext('2d', { willReadFrequently: true }); Art.on(cur, scenery); { const c = Art.make(W, H); c.getContext('2d').drawImage(stat, 0, 0); stat = c; } pre.clear(); furnish(); items.forEach((it, i) => it.ph = i); for (const it of items) if (!it.live) { const [a, b] = P(it.x, it.y); it.ox = a - 160; it.oy = b - 80; it.img = Art.make(320, 100); cur = it.img.getContext('2d'); cur.translate(-it.ox, -it.oy); Art.on(cur, () => it.draw(0)); } }
    cur = buf.getContext('2d'); const g = cur; g.drawImage(stat, 0, 0); Art.on(g, () => weather(t)); { const q = fl(t * 2) % 12; let c = pre.get('g' + q); if (!c) { c = Art.make(W, H); const old = cur; cur = c.getContext('2d'); Art.on(cur, () => garland(q / 2)); cur = old; pre.set('g' + q, c); } g.drawImage(c, 0, 0); }
    const list = items.map(it => [it.k, it.live ? () => { const q = fl(t * 6) + it.ph; if (it.at !== q) { it.at = q; const [a, b] = P(it.x, it.y), old = cur; it.ox = a - 60; it.oy = b - 80; it.img ||= Art.make(130, 100); cur = it.img.getContext('2d'); cur.setTransform(1, 0, 0, 1, 0, 0); cur.clearRect(0, 0, 130, 100); cur.translate(-it.ox, -it.oy); const n = texts.length; Art.on(cur, () => it.draw(q / 6)); it.say = texts.splice(n); cur = old; } g.drawImage(it.img, it.ox, it.oy); texts.push(...it.say); } : () => g.drawImage(it.img, it.ox, it.oy)]);
    // 黑板、門牌
    { const [bx, by] = P(BX(), F, 38), z = dpr() / k * Math.min(1, scale / 1.25), first = 2.5 + 10.5 * z, gap = Math.max(11.5 * z, 5), n = S.projects.length, room = Math.max(1, Math.min(4, fl((30 - first) / gap))), over = n > room; T('專案黑板', bx + 6, by + first - z, 11, '#ffe9a0'); if (!n) T('點我寫上第一個專案', bx + 6, by + first + gap - z, 11, '#eef5e8'); S.projects.slice(0, room).forEach((p, i) => T(`${i + 1}. ${fit(p.name, over && i === room - 1 ? 78 : 96, 11)}`, bx + 6, by + first + gap * (i + 1) - z, 11, '#eef5e8')); if (over) T(`+${n - room}`, bx + 104, by + first + gap * room - z, 11, '#ffe9a0', 'right');
      hits.push([rect(bx, by, 110, 34), { board: 1 }]); if (hover?.board) for (const [a, b, w, h] of [[-1, -1, 112, 1], [-1, 33, 112, 1], [-1, -1, 1, 35], [110, -1, 1, 35]]) strip('#ffe27a', bx + a, by + b, w, h); }
    for (let i = 0; i < rows() * 2; i++) { const p = S.projects[i], q = pos(i), tk = p && S.tasks.find(e => e.projectId === p.id && !['done', 'cancelled'].includes(e.stage)), r = plate(p ? p.name + (tk ? '｜' + tk.title : '') : '空房間', q.x + .3, q.y, p ? THEME[i % 6].wains : '#6d6878', CW * U * .5 - 10); if (p) hits.push([rect(...r), { project: p.id }]); }
    plate('茶水間', WC + .3, ya, '#a8683a', 90); plate('休息區', C1 + .3, ya, '#6a5f9a', 90); plate('廁所', .3, ya, '#4f86a8', 60);
    // 老闆
    list.push([4.75, () => at2(CW / 2, 4.7, 0, (a, b) => { g.drawImage(Cast.draw('boss', fl(t * 1.4) % 2, (t * 1000 % 4100) < 140), a - 24, b - 7 - Cast.foot); })]); { const [a, b] = P(CW / 2, 4.7); hits.push([rect(a - 28, b - 48, 56, 66), { boss: 1 }]); if (hover?.boss) front.push(() => bubble('老闆就是你', a, b - 50)); }
    // 桌子與員工
    placed = plates.map(p => p.slice(1, 5)); pair(t); for (const a of S.agents) {
      const s = sim.get(a.id), [dx, dy] = deskAt(a), h = seat(a), home = !s.path.length && Math.abs(s.x - h.x) < .05 && Math.abs(s.y - h.y) < .05, tt = t + s.seed, at0 = h.x + ':' + h.y, work = ['working', 'meeting', 'reviewing'].includes(s.mode), n = Math.round(h.x * 3 + h.y), hue = a.role === 'manager' ? '#4f86a8' : THEME[Math.max(0, S.projects.findIndex(p => p.id === a.projectId)) % 6].accent;
      if (!h.free) list.push([h.y - .05, () => { cached('c' + a.id + at0, h.x, h.y, () => { shadow(h.x, h.y, 10, 3); chair(h.x, h.y, hue); }); }], [dy + .72, () => { const lit = home && a.status !== 'idle'; cached('d' + a.id + at0 + (lit ? fl(tt * 5) % 12 : '-'), dx, dy, () => desk(dx, dy, lit, fl(tt * 5) % 12 / 5, n)); }]);
      if (s.mode === 'toilet') continue; const slow = ['sleep', 'slump'].includes(s.mode), f = s.mode === 'walk' ? fl(t * 8) % 4 : s.mode === 'party' || work || s.mode === 'game' ? fl(tt * 6) % 4 : fl(tt * 1.6) % 4, blink = slow || (tt * 1000 % 3700) < 130;
      const lift = home && h.free ? (h.bean ? 6 : 0) : home ? (s.mode === 'slump' ? 1 : 5) + (work && fl(tt * 6) % 2 ? 1 : 0) : s.mode === 'chat' ? 6 : ['eat', 'tea'].includes(s.mode) ? 4 : s.mode === 'roomba' ? 7 : s.mode === 'party' ? fl(Math.abs(Math.sin(tt * 6)) * 7) : s.mode === 'walk' ? f % 2 : 0, [X, Y0] = P(s.x, s.y), Y = Y0 - lift;
      list.push([s.y + (home && h.bean ? .05 : 0), () => { if ((!home || h.free && !h.bean) && s.mode !== 'chat') shadow(s.x, s.y, 10, 3); if (sel === a.id || hover?.agent === a.id) at2(s.x, s.y, 0, (q, b) => { for (let i = -13; i <= 12; i++) { const e = Math.round(4 * Math.sqrt(1 - i * i / 175)); px('#ffe27a', q + i, b + e); px('#ffe27a', q + i, b - e); } });
        const im = Cast.draw(a.species, f, blink, s.mode === 'walk'), tp = Y + 1 - Cast.foot; if (s.flip) { g.save(); g.translate(X + 24, tp); g.scale(-1, 1); g.drawImage(im, 0, 0); g.restore(); } else g.drawImage(im, X - 24, tp);
        Art.on(g, () => { if (s.mode === 'drink') Art.clutter.mug(X + 9, Y - 6 - fl(t) % 2 * 3, '#5a9ac0'); if (s.mode === 'tea') Art.clutter.mug(X + 9, Y - 14, '#f4c9d0'); if (s.mode === 'snack') { box(X + (s.flip ? -17 : 8), Y - 14, 9, 11, '#e8743a'); px('#ffe27a', X + (s.flip ? -15 : 10), Y - 10, 5, 3); } }); }]);
      if (['eat', 'tea'].includes(s.mode)) list.push([s.y + 1.6, () => at2(s.x, s.y + .85, 13, (q, b) => { if (s.mode === 'eat') { box(q - 9, b - 4, 18, 8, '#b8382e'); px('#fbf6e6', q - 7, b - 3, 7, 4); px('#6fae4a', q + 1, b - 3, 3, 3); px('#f2a93a', q + 4, b - 3, 3, 3); px('#d1404a', q - 4, b - 2); } else { box(q - 7, b - 1, 13, 4, '#fbf6e6'); tri(q - 5, b - 7, 9, 6, '#f7c9d0'); ell(q, b - 8, 1.8, 1.8, '#d1404a', 1); } })]);
      hits.push([rect(X - 15, Y - 42, 30, 44), { agent: a.id }]);
      front[a.status === 'waiting' ? 'unshift' : 'push'](() => { const x = X, y = Y - 45, q = fl(t / 4 + s.seed), mates = S.agents.filter(b => b.projectId === a.projectId && !['idle', 'waiting'].includes(b.status));
        if (a.status === 'waiting') bubble('老闆，這個要你批', x, y + fl(t * 3) % 2, true); else if (hover?.agent === a.id || sel === a.id) bubble(`${a.name}（${a.title}）${a.status !== 'idle' && a.doing ? ' ' + a.doing : ''}`, x, y); else if (work && (mates.length < 2 ? fl(t / 4) % 2 : mates[fl(t / 4) % mates.length].id === a.id)) bubble(plain(a.doing), x, y);
        else if (duo[a.id] != null) { if (duo[a.id]) bubble(duo[a.id], x, y); }
        else if ((s.mode === 'chat' && fl(t / 4 + s.x * 2) % 3 === 0) || (['stroll', 'tea', 'fish', 'pong'].includes(s.mode) && q % 4 === 0)) { const m = (S.lines || []).filter(l => l.agentId === a.id); const e = TALK[sea]; const z = q + fl(s.seed * 97); bubble(z % 5 < 2 ? e[z % e.length] : m.length && z % 5 < 4 ? m[z % m.length].text : LINES[z % LINES.length], x, y); }
        else if (s.mode === 'snack' && q % 2) bubble([...sim.values()].filter(e => e.mode === 'snack').length > 1 ? '那包是我的' : '最後一包', x, y); else if (s.mode === 'roomba') bubble('出發', x, y); else if (s.mode === 'slump' && q % 3 === 0) bubble('加班…', x, y); else if (slow) bubble('Z z z'.slice(0, 1 + fl(t) % 3 * 2), x + 8, y); else if (s.mode === 'game' && q % 2) bubble('差一點', x, y); else if (s.mode === 'daze' && q % 4 === 0) bubble('…', x, y); });
    }
    list.push([ya + KL - .02, () => { shadow(bot.x, ya + KL + .05, 10, 3); at2(bot.x, ya + KL, 0, (a, b) => { ell(a, b - 1, 9, 4.5, '#4b5468'); ell(a, b - 3, 8, 3.6, '#8a95a8'); px(fl(t * 2) % 2 ? '#7ff0c8' : '#2f6a58', a - 1, b - 5, 3, 1); }); }]);
    if ([...sim.values()].filter(e => e.mode === 'pong').length > 1) { const p = PONG(), y = ya + p.y; list.push([y + 1.75, () => { const q = (t * .9) % 2, u = q < 1 ? q : 2 - q; at2(C1 + p.x + .1 + u * (p.w - .2), y + .85, 15 + Math.abs(Math.sin(u * 6.283)) * 9, (a, b) => { px('#1a1626', a - 1, b - 1, 4, 4); px('#fff', a, b, 2, 2); }); }]); } // 桌球
    if (party) { const d = dine(), cx = d.xa + d.w / 2; list.push([ya + d.y + 1.45, () => at2(cx, ya + d.y + 1, 13, (a, b) => { ell(a, b, 14, 6, '#fbf6e6'); box(a - 11, b - 12, 22, 12, '#f4c9d0'); px('#fffaf0', a - 10, b - 12, 20, 4); for (const q of [-7, 0, 6]) { px('#5fb0d8', a + q, b - 18, 2, 6); px(fl(t * 8) % 2 ? '#ffd23c' : '#ff9a3c', a + q, b - 20, 2, 2); } })]); const [a, b] = P((WC + CW) / 2, ya + 4), w = party.why; front.push(() => bubble(w, a, b - 50)); list.push([999, () => Art.on(g, () => { for (let i = 0; i < 60; i++) px(['#f2bd2e', '#e84a4a', '#5fb0d8', '#a98ad8', '#7cc06a'][i % 5], a - 70 + (i * 47 + Math.sin(t + i) * 5) % 140, b - 30 + (t * 18 + i * 17) % 110, 2, 2); })]); }
    list.sort((p, q) => p[0] - q[0]).forEach(e => e[1]());
    g.globalCompositeOperation = 'multiply'; g.drawImage(light(), 0, 0); g.globalCompositeOperation = 'source-over';
    o.setTransform(1, 0, 0, 1, 0, 0); const z = Math.max(1, Math.ceil(k - .01)); // 整數倍直接放大；不是整數倍就先放大再縮，像素才不會忽大忽小
    if (cv.width === W * z) { o.imageSmoothingEnabled = false; o.drawImage(buf, 0, 0, cv.width, cv.height); } else { if (big.width !== W * z || big.height !== H * z) { big.width = W * z; big.height = H * z; } const q = big.getContext('2d'); q.imageSmoothingEnabled = false; q.drawImage(buf, 0, 0, W * z, H * z); o.imageSmoothingEnabled = true; o.imageSmoothingQuality = 'high'; o.drawImage(big, 0, 0, cv.width, cv.height); }
    o.setTransform(k, 0, 0, k, 0, 0);
    for (const [s, a, b, w, h, hex] of plates) { const R = ramp(hex); o.fillStyle = R[0]; o.fillRect(a, b, w, h); o.fillStyle = R[2]; o.fillRect(a + 1, b + 1, w - 2, h - 2); o.fillStyle = R[4]; o.fillRect(a + 1, b + 1, w - 2, 1); o.font = font(12, true); o.textAlign = 'center'; o.textBaseline = 'middle'; o.fillStyle = '#fffaf0'; o.fillText(s, a + w / 2, b + h / 2 + .7); o.textBaseline = 'alphabetic'; }
    for (const [s, x, y, p, c, al] of texts) { o.font = font(p * Math.min(1, scale / 1.25), true); o.textAlign = al; o.fillStyle = c; o.fillText(s, x, y); } front.forEach(f => f());
  }
  let last = 0, need = true, view = '', moved = false;
  let zoom = 0, scale = 1, base = 1, drag = null; // zoom=0 表示剛好填滿；scale 是一個像素畫成幾個螢幕像素
  const most = () => Math.max(3, base * 2.5);
  function size() { // 先決定放大幾倍（盡量整數，像素才銳利），再把樓的寬深撐到剛好填滿
    const st = cv.parentElement, d = dpr(), sw = st.clientWidth * d, sh = st.clientHeight * d, mw = (MINW * 2 + AW) * U + RIM * 2, need0 = MIN.top + MIN.room * rows() + MIN.pub, mh = Math.ceil(need0 * U) + RIM * 2, q = Math.min(sw / mw, sh / mh), f = Math.floor(q), k0 = q < 1 ? q : q < 2 ? Math.floor(q * 4) / 4 : q - f >= .5 ? f + .5 : f;
    const old = [W, H, scale], mid = [(st.scrollLeft + st.clientWidth / 2) / scale / W, (st.scrollTop + st.clientHeight / 2) / scale / H]; W = Math.floor(sw / k0 + .001); H = Math.floor(sh / k0 + .001); W = Math.max(mw, Math.min(W, Math.round(H * 2.4))); H = Math.max(mh, Math.min(H, Math.round(W * 1.5)));
    N = (W - RIM * 2) / U; CW = (N - AW) / 2; C1 = CW + AW; AX = CW + AW / 2; const ex = ((H - RIM * 2) / U - need0) / (rows() + 2); TD = MIN.top + ex; D = MIN.room + ex; KD = MIN.pub + ex; SIT = 1.75 + Math.min(.5, ex * .5); bot.x = Math.max(C1 + 1, Math.min(N - 1, bot.x));
    base = k0 / d; scale = zoom > base * 1.01 ? Math.min(most(), zoom) : base; k = scale * d; cv.width = Math.round(W * k); cv.height = Math.round(H * k); cv.style.width = cv.width / d + 'px'; cv.style.height = cv.height / d + 'px'; cv.style.left = Math.max(0, Math.floor((st.clientWidth - cv.width / d) / 2)) + 'px'; cv.style.top = Math.max(0, Math.floor((st.clientHeight - cv.height / d) / 2)) + 'px'; buf.width = W; buf.height = H; o = cv.getContext('2d');
    if (old[2] !== scale || old[0] !== W || old[1] !== H) { st.scrollLeft = mid[0] * W * scale - st.clientWidth / 2; st.scrollTop = mid[1] * H * scale - st.clientHeight / 2; }
  }
  const setZoom = z => { z = z && Math.max(base, Math.min(most(), z)); if (z === zoom) return; zoom = z; view = ''; need = true; };
  function frame(ms) { if (ms - last > 50 && (!still || need || ms - last > 1000)) { const dt = Math.min(.2, (ms - last) / 1000); last = ms; need = false; const v = [cv.parentElement.clientWidth, cv.parentElement.clientHeight, dpr(), rows(), zoom].join(); if (cv.parentElement.clientWidth && cv.parentElement.clientHeight) { if (v !== view) { view = v; size(); } step(dt); draw(ms / 1000); } } requestAnimationFrame(frame); }
  const at = e => { const r = cv.getBoundingClientRect(), x = (e.clientX - r.left) * W / r.width, y = (e.clientY - r.top) * W / r.width; for (let i = hits.length - 1; i >= 0; i--) if (hits[i][0](x, y)) return hits[i][1]; return null; };
  return {
    init(c, cb) { cv = c; onPick = cb; buf = Art.make(W, H); big = Art.make(1, 1); c.addEventListener('pointerdown', e => { const st = c.parentElement; if (e.pointerType === 'mouse' && e.button === 0) drag = { x: e.clientX, y: e.clientY, l: st.scrollLeft, t: st.scrollTop, on: false }; }); window.addEventListener('pointermove', e => { if (!drag) return; const st = c.parentElement, dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (!drag.on && Math.hypot(dx, dy) < 5) return; drag.on = true; st.scrollLeft = drag.l - dx; st.scrollTop = drag.t - dy; }); window.addEventListener('pointerup', e => { if (drag && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) >= 5) { const st = c.parentElement; drag.on = true; st.scrollLeft = drag.l - e.clientX + drag.x; st.scrollTop = drag.t - e.clientY + drag.y; } if (drag?.on) { moved = true; setTimeout(() => moved = false, 0); } drag = null; });
      c.parentElement.addEventListener('wheel', e => { if (!e.ctrlKey) return; e.preventDefault(); setZoom(scale * (e.deltaY < 0 ? 1.15 : .87)); }, { passive: false }); c.addEventListener('mousemove', e => { hover = at(e); c.style.cursor = hover ? 'pointer' : ''; need = true; }); c.addEventListener('mouseleave', () => hover = null); c.addEventListener('click', e => { if (moved) return; const h = at(e); sel = h?.agent || null; need = true; if (h) onPick(h); }); requestAnimationFrame(frame); },
    set(s) { S = s; need = true; }, select(i) { sel = i; need = true; },
    icon(c, sp) { c.width = 48; c.height = 56; c.getContext('2d').drawImage(Cast.draw(sp), 0, 4 - 8); }, refresh() { need = true; }, zoomBy(f) { setZoom(scale * f); }, zoomFit() { setZoom(0); }, debug: { sim, party: () => { nextParty = 0; }, go, seat },
  };
})();
