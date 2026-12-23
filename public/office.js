// 掌機式正俯視辦公室。地圖單位是「格」，一格 16x16 像素；x 往右、y 往下、z 是高度（往上畫）。
// 整棟樓的寬和深依視窗算出來，所以永遠填滿畫面，不用畫屋外。
const Office = (() => {
  const { px, ell, tri, box, ramp } = Art, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const U = 16, WH = 42, F = WH / U, RIM = 6; // 牆高、外牆
  let S = { projects: [], agents: [], tasks: [] }, sim = new Map(), hits = [], onPick = () => {}, cv, o, buf, big, stat, items = [], wins = [], statKey = '', k = 1, W = 480, H = 420, hover = null, sel = null;
  let party = null, seen = null, nextParty = Date.now() + 12e4 + Math.random() * 2e5, bot = { x: 18, d: 1 }, itemsReady = false; const texts = [], plates = [];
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
    slab: (x, y) => { const q = x % 2 < .06 || y % 2 < .06; return q ? 2 : (fl(x / 2) * 7 + fl(y / 2) * 3) % 5 < 1 ? 3 : 4; },
    tile: (x, y) => x % .75 < .07 || y % .75 < .07 ? 2 : (fl(x / .75) * 5 + fl(y / .75) * 3) % 7 < 2 ? 4 : 3,
    terrazzo: (x, y) => { const q = (fl(x * 8) * 73 + fl(y * 8) * 151) % 41; return (x % 2 < .05 || y % 2 < .05) ? 2 : q === 0 ? 2 : q < 3 ? 5 : 4; },
  };
  // ── 平面圖。基準 43x37 格，實際大小依視窗等比撐開；多出來的空間就是留白 ──
  // 動線：正門 → 接待 → 開放大廳（中庭）→ 工作區；老闆室在角落，會議室隔玻璃，廁所藏在茶水間旁
  const BW = 43, BH = 37, EXT = 13, more = () => Math.max(0, Math.ceil((S.projects.length - 3) / 2)), crew = pid => S.agents.filter(a => a.projectId === pid);
  let N = BW, HM = BH, Z = {}, WALLS = [], POSTS = [], PT = {}, solids = [], grid = null, gw = 0, gh = 0, planKey = '';
  const M = () => HM, slots = () => 3 + more() * 2;
  function plan() { // 每個區域的範圍 [x, y, 寬, 深]，牆，走位點
    const u = N / BW, v = HM / (BH + EXT * more()), R = (x0, y0, x1, y1) => [x0 * u, y0 * v, (x1 - x0) * u, (y1 - y0) * v];
    Z = { boss: R(0, 0, 12.5, 10.5), meet: R(12.5, 0, 24.5, 9.5), pantry: R(24.5, 0, 37, 10.3), wc: R(37, 0, 43, 10.3), p0: R(0, 10.5, 17, 24), p1: R(29.5, 10.3, 43, 22.6), p2: R(32, 22.6, 43, 37), lounge: R(0, 24, 20, 37), front: R(22, 25, 30, 37), hall: R(17, 10, 29.5, 25) };
    for (let r = 0; r < more(); r++) { Z['p' + (3 + r * 2)] = R(0, BH + r * EXT, 21, BH + (r + 1) * EXT); Z['p' + (4 + r * 2)] = R(31, BH + r * EXT, 43, BH + (r + 1) * EXT); }
    const h = (z, a, b, kind = '') => WALLS.push([a, z, b - a, kind]), X = q => q * u, Y = q => q * v; WALLS = []; POSTS = [];
    h(0, 0, N, 'out'); h(Y(10.5), 0, X(12.5) - 3.2); h(Y(10.5), X(12.5) - 1.1, X(12.5) + .2); h(Y(9.5), X(12.5), X(12.5) + 1, 'glass'); h(Y(9.5), X(12.5) + 3.3, X(24.5), 'glass'); h(Y(10.3), X(29.5), N); h(Y(24), 0, X(14.2)); h(Y(25), X(22), X(30), 'brand'); h(Y(22.6), X(32), N);
    for (let r = 0; r < more(); r++) { h(Y(BH + r * EXT), 0, X(19)); h(Y(BH + r * EXT), X(33), N); }
    const p = (x, a, b, free, kind = '') => POSTS.push([x, a, b, free, kind]); p(X(12.5), 0, Y(10.5), false); p(X(24.5), 0, Y(9.5), true); p(X(37), 0, 3.3, true); p(X(37), 7.7, Y(10.3), false); p(X(32), Y(22.6), Y(22.6) + 2.6, true);
    const pa = Z.pantry, lo = Z.lounge, wc = Z.wc, ha = Z.hall, fr = Z.front, lb = Z.p2;
    PT = { island: [pa[0] + pa[2] / 2 - 3.3, 6.5, 6.6], pong: [lo[0] + lo[2] - 6.6, lo[1] + lo[3] - 3.4, 4.6], sofa: [lo[0] + 4.6, lo[1] + F + .15, 5.7], bot: lo[1] - .7, tree: [ha[0] + ha[2] / 2 + .1, ha[1] + 6.2], cafe: [ha[0] + ha[2] / 2 - 1.5, ha[1] + ha[3] - 3.6], desk: [fr[0] + fr[2] / 2 - 2.1, fr[1] + F + 2.3] };
    PT.fish = PT.sofa[0] + 7.4; PT.arc = [PT.fish + 1.25]; PT.beans = [[lo[0] + 2.4, lo[1] + lo[3] - 3.9], [lo[0] + 5.4, lo[1] + lo[3] - 4.5], [lo[0] + 4, lo[1] + lo[3] - 1.5], [lo[0] + 7.4, lo[1] + lo[3] - 2.1]];
    const back = F + 1.35, I = PT.island, C = PT.cafe, G = PT.pong, so = PT.sofa, at = (y, ...xs) => xs.map(x => [x, y]);
    PT.spot = { chat: at(so[1] + 1, so[0] + .95, so[0] + 2.85, so[0] + 4.75), eat: at(I[1] - .3, I[0] + 1.2, I[0] + 3.3, I[0] + 5.4), tea: at(C[1] - .25, C[0] + .55, C[0] + 2.45), pong: at(G[1] + 1.1, G[0] - 1, G[0] + G[2] + 1), drink: at(back, pa[0] + 3.5), snack: at(back + .1, pa[0] + 5, pa[0] + 6.9), fish: at(lo[1] + back, PT.fish), game: PT.arc.map(x => [x + .65, lo[1] + F + 1.5]), toilet: at(back, wc[0] + 1.3, wc[0] + 3.1) };
    if (S.projects.length < 3) PT.spot.read = [[lb[0] + lb[2] / 2 - 1.1, lb[1] + 8.2], [lb[0] + lb[2] / 2 + 1.7, lb[1] + 8.2]];
    PT.nook = [...PT.beans.map(b => [...b, 1]), [PT.desk[0] + 2.1, PT.desk[1] - .3], [PT.tree[0] + 3.3, PT.tree[1] + 1.2]];
  }
  const SEATS = [ // 各區的桌位：第一個是組長，其餘併成一組長桌。[x, y]，y 從牆頂算
    [[13.2, 5.6], [3, 5.6], [5.3, 5.6], [3, 9.2], [5.3, 9.2], [7.6, 5.6], [7.6, 9.2], [10.2, 9.2]], [[2.6, 6], [6.9, 5.4], [9.2, 5.4], [6.9, 9], [9.2, 9], [11.5, 5.4], [11.5, 9], [3.4, 9.6]], [[8.4, 5.4], [2.8, 8.2], [5.1, 8.2], [2.8, 11.5], [5.1, 11.5], [7.4, 8.8], [7.4, 11.9], [3, 5]],
  ];
  const slotKind = i => i < 3 ? i : i % 2 ? 0 : 2, place = (i, n) => { const z = Z['p' + i], l = SEATS[slotKind(i)], [x, y] = l[n % l.length]; return [z[0] + x + Math.max(0, z[2] - [17, 13.5, 11][slotKind(i)]) * .5, z[1] + y + (n >= l.length ? .5 : 0)]; };
  const THEME = [{ rug: '#6d8068', accent: '#d9a441' }, { rug: '#9c5b45', accent: '#4f7f98' }, { rug: '#4f6583', accent: '#c9705a' }, { rug: '#8a7440', accent: '#5f8f7a' }, { rug: '#75587f', accent: '#d9a441' }, { rug: '#50777a', accent: '#c9705a' }];
  const OAK = ['#b98556', 'plank'], WALNUT = '#7a4e36', CREAM = '#dccdae';

  const rug = (x, y, x0, y0, x1, y1, hex) => x > x0 && x < x1 && y > y0 && y < y1 ? [hex, 'carpet', (d => d < .13 ? 1 : d > .3 && d < .44 ? 5 : 0)(Math.min(x - x0, x1 - x, y - y0, y1 - y))] : null;
  const oval = (x, y, cx, cy, rx, ry, hex) => { const e = Math.sqrt(((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2); return e < 1 ? [hex, 'carpet', e > .96 ? 1 : e > .86 && e < .91 ? 5 : 0] : null; };
  const into = (x, y, z) => x >= z[0] && x < z[0] + z[2] && y >= z[1] && y < z[1] + z[3];
  function floorAt(x, y) {
    const { boss: b, meet: m, pantry: a, wc: w, lounge: l, hall: h, front: f } = Z, cx = z => z[0] + z[2] / 2;
    if (into(x, y, b)) return rug(x, y, cx(b) - 3.3, F + .9, cx(b) + 3.3, F + 5, '#7d3b3e') || ['#8a5a3e', 'herring'];
    if (into(x, y, m)) return ['#66757a', 'carpet', (x - m[0]) % 2 < .06 || y % 2 < .06 ? 2 : 0];
    if (into(x, y, w)) return ['#a9c0c0', 'tile'];
    if (into(x, y, a)) return ['#cfd2c2', 'slab'];
    if (into(x, y, l)) return rug(x, y, PT.sofa[0] - .9, l[1] + F + .7, PT.sofa[0] + 6.6, l[1] + F + 4, '#4f6a66') || oval(x, y, l[0] + 4.9, l[1] + l[3] - 3, 4.4, 2.7, '#8a6f8f') || OAK;
    for (let i = 0; i < slots(); i++) { const z = Z['p' + i]; if (!into(x, y, z) || !i && x > m[0] && y < m[1] + m[3] + F + .3) continue; const p = S.projects[i]; if (i === 2 && !p) return rug(x, y, cx(z) - 3.4, z[1] + 6.4, cx(z) + 4, z[1] + 10.6, '#7d4a45') || ['#8f6244', 'plank']; const t = p ? THEME[i % 6].rug : '#7f7f80', xs = SEATS[slotKind(i)].slice(1, Math.max(5, Math.min(7, p ? crew(p.id).length : 0))).map((_, n) => place(i, n + 1)), x0 = Math.min(...xs.map(q => q[0])), x1 = Math.max(...xs.map(q => q[0])), y0 = Math.min(...xs.map(q => q[1])), y1 = Math.max(...xs.map(q => q[1])); return rug(x, y, x0 - 1.5, y0 - 1.6, x1 + 1.5, y1 + 1.6, t) || (z[0] < 1 && x > z[0] + z[2] - .16 || z[0] > 1 && x < z[0] + .16 ? ['#6f4630', 'plank', 3] : OAK); }
    const [tx, ty] = PT.tree; return oval(x, y, tx, ty + .1, 3.5, 2.2, '#5f7a72') || (into(x, y, f) && y > f[1] + F ? rug(x, y, cx(f) - 1.6, PT.desk[1] + 2.1, cx(f) + 1.6, f[1] + f[3] - 1, '#5b3a48') : null) || ['#cdc2ab', 'terrazzo'];
  }
  function paintFloor(g) {
    const im = g.getImageData(0, 0, W, H), d = im.data; for (let sy = RIM; sy < H - RIM; sy++) for (let sx = RIM; sx < W - RIM; sx++) { const x = (sx - RIM) / U, y = (sy - RIM) / U; if (x >= N || y >= HM) continue; const [hex, mat, edge] = floorAt(x, y), c = rgb(hex)[edge || MAT[mat](x, y)], i = (sy * W + sx) * 4; d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255; } g.putImageData(im, 0, 0);
  }

  // ── 家具。add 的 y 是「腳」的位置，越下面越後畫 ──
  const add = (x, y, draw, live) => { const a = SX, b = SY; items.push({ k: y + b, x: x + a, y: y + b, live, draw: t => { const p = SX, q = SY; SX = a; SY = b; draw(t); SX = p; SY = q; } }); }, WOOD = '#a86c42', DARK = '#6f4630';
  const plant = (x, y, big) => solid(x - .4, y - .3, .8, .3) && add(x, y, () => at2(x, y, 0, (a, b) => { shadow(x, y, 10, 3); Art.plant(a - 9, b + 2, big); }));
  const chair = (x, y, c) => { cube(x - .42, y - .42, .84, .16, 6, 13, c); cube(x - .4, y - .3, .8, .5, 4, 3, c, { soft: true }); };
  const shadowed = (x, y, w, d) => at2(x, y + d, 0, (a, b) => px('#1a162630', a - 1, b, Math.round(w * U) + 3, 2));
  function desk(x, y, on, t, i) { // 桌面、筆電、雜物
    shadowed(x, y, 1.9, .72); cube(x, y, 1.9, .72, 0, 13, ['#c99360', '#d8b483', '#b87a52'][i % 3], { front: (w, h) => { px('#00000022', 3, 3, w - 6, h - 4); px('#00000022', w - 12, 5, 8, 1); px('#00000022', w - 12, 9, 8, 1); } });
    at2(x + 1.42, y + .5, 13, (a, b) => { px('#2b2438', a - 6, b - 1, 12, 3); box(a - 6, b - 11, 12, 10, '#454d66'); px(on ? '#15384e' : '#232a3e', a - 4, b - 9, 8, 6); if (on) for (let j = 0; j < 3; j++) px(['#7ff0c8', '#8fd0ff', '#ffd873'][(j + fl(t * 3) + i) % 3], a - 3, b - 8 + j * 2, 1 + fl(t * 5 + j * 3 + i) % 6); });
    at2(x + .4, y + .5, 13, (a, b) => { if (i % 3 === 0) { px('#fbf6e6', a - 5, b - 5, 9, 6); px('#7fa8c0', a - 3, b - 4, 5); px('#7fa8c0', a - 3, b - 2, 4); } else if (i % 3 === 1) Art.clutter.mug(a - 3, b + 1, '#d85a4a'); else { box(a - 5, b - 4, 9, 4, '#4f8f5a'); box(a - 4, b - 7, 8, 4, '#d8a03a'); } });
  }
  const sofa = (x, y, w, c) => add(x + w / 2, y + .95, () => { shadowed(x - .3, y, w + .6, 1); cube(x, y, w, .3, 0, 19, c); cube(x, y + .3, w, .65, 0, 8, c); const n = Math.round(w / 1.7); for (let i = 1; i < n; i++) at2(x + w * i / n, y + .3, 8, (a, b) => px(ramp(c)[2], a, b, 1, 10)); cube(x - .3, y + .05, .32, .95, 0, 13, c); cube(x + w - .02, y + .05, .32, .95, 0, 13, c); });
  const bean = (x, y, c) => solid(x - .3, y - .3, .6, .1) && add(x, y, () => { shadow(x, y, 13, 4); at2(x, y, 0, (a, b) => { ell(a, b - 5, 12, 7, c); ell(a - 1, b - 11, 8, 6, c); px(ramp(c)[1], a - 5, b - 8, 9); }); });
  const table = (x, y, w, d, h, c, f) => add(x + w / 2, y + d, () => { shadowed(x + .1, y, w - .2, d); for (const a of [.1, w - .24]) cube(x + a, y + d - .16, .14, .14, 0, h, DARK, { soft: true }); at2(x + .3, y + d, h, (a, b) => px('#1a162650', a, b, Math.round((w - .6) * U), Math.max(2, h - 4))); cube(x, y, w, d, h, 3, c); f && f(h + 3); });
  const stool = (x, y, c) => solid(x - .15, y - .2, .3, .1) && add(x, y, () => { shadow(x, y, 7, 2); at2(x, y, 0, (a, b) => { px('#4b4658', a - 4, b - 7, 2, 7); px('#4b4658', a + 3, b - 7, 2, 7); ell(a, b - 8, 7, 4, c); }); });
  const floorLamp = (x, y) => solid(x - .1, y - .2, .2, .1) && add(x, y, () => at2(x, y, 0, (a, b) => { ell(a, b, 5, 2.4, '#4b4658'); px('#4b4658', a, b - 34, 1, 34); tri(a - 7, b - 42, 15, 11, '#f0d9a0'); px('#fff6c8', a - 6, b - 31, 13, 2); }));
  const mugs = z => (x, y, c) => at2(x, y, z, (a, b) => Art.clutter.mug(a - 3, b, c));
  const arcade = (x, c, m) => add(x + .65, F + .75, t => { cube(x, F, 1.3, .75, 0, 38, c, { front: (w, h) => { px(m, 1, 2, w - 2, 5); px('#ffe27a', 4, 3, w - 8, 3); px('#20183a', 2, 9, w - 4, 13); for (let i = 0; i < 4; i++) px(['#ffd23c', '#7ff0c8', '#ff7a9a', '#8fd0ff'][i], 3 + (t * (3 + i) + i * 5 + x) % (w - 7), 11 + i * 2, 2, 2); px('#2b2438', 1, 24, w - 2, 3); px('#e84a4a', 4, 24, 2, 2); px('#7ff0c8', 10, 24, 2, 2); px('#e8b83a', 7, 31, 6, 4); } }); }, true);

  const solid = (x, y, w, d) => solids.push([x + SX, y + SY, w, d]);
  // 靠牆或獨立的櫃體：正面 front(寬, 高) 畫細節
  const cab = (x, y, w, d, h, c, front, top) => { solid(x, y, w, d); add(x + w / 2, y + d, () => { shadowed(x, y, w, d); cube(x, y, w, d, 0, h, c, { front }); top && top(h); }); };
  const drawers = (n, a = '#00000030') => (w, h) => { for (let i = 0; i < n; i++) { const q = w / n; px(a, i * q + 2, 3, 1, h - 5); px(a, (i + 1) * q - 2, 3, 1, h - 5); px(a, i * q + 2, 3, q - 3, 1); px('#d9b25c', i * q + q / 2 - 2, 6, 4, 1); } };
  const books = (x, y, w, h, s) => cab(x, y, w, .5, h, WALNUT, (a, b) => Art.shelf(0, b, a, b, s));
  const armchair = (x, y, c) => { solid(x - .9, y - .9, 1.8, .9); add(x, y, () => { shadowed(x - 1.1, y - .9, 2.2, .95); cube(x - .85, y - .9, 1.7, .3, 0, 20, c); cube(x - .85, y - .6, 1.7, .55, 0, 8, c, { top: '#d8c3a0' }); for (const a of [-1.08, .82]) cube(x + a, y - .85, .26, .9, 0, 13, c); }); };
  const planterBox = (x, y, w, d = .7) => cab(x, y, w, d, 9, '#5c4a48', null, z => { const n = Math.round(w * 2.2); for (let i = 0; i < n; i++) at2(x + .25 + (w - .5) * i / Math.max(1, n - 1), y + .5, z, (a, b) => { const c = ['#3f7f56', '#5b9a5c', '#35694c'][i % 3]; ell(a, b - 5 - i % 3, 5, 7 + i % 2 * 2, c); px(ramp(c)[5], a - 1, b - 9, 1, 5); }); });
  function deskSet(i, n, k0) { const [x, y] = place(i, n); solid(x - .95, y + .18, 1.9, .72); if (!k0) return; add(x, y - .05, () => { shadow(x, y, 10, 3); chair(x, y, S.projects[i] ? THEME[i % 6].accent : '#8a8a90'); }); add(x, y + .9, () => desk(x - .95, y + .18, false, 0, n + i)); }
  function furnish() {
    items = []; solids = []; const inn = (z, f) => shift(z[0], z[1], () => f(z[2], z[3]));
    for (const [x, y, w, kind] of WALLS) solid(x, y + (y ? .1 : 0), w, F); for (const [x, a, b, free] of POSTS) solid(x - .2, a, .4, b - a + (free ? F : 0));
    // 老闆室：書牆、書桌、一對單椅
    inn(Z.boss, (w, d) => { const c = w / 2; books(.35, F, 2.6, 37, 4); cab(w - 3.1, F, 2.7, .5, 15, WALNUT, drawers(3), z => { for (const [a, h] of [[.5, '#e8b83a'], [1.35, '#c9d2dc'], [2.2, '#cf8a4a']]) at2(w - 3.1 + a, F + .35, z, (q, b) => { ell(q, b - 7, 4, 5, h); px(ramp(h)[1], q - 1, b - 3, 3, 3); box(q - 4, b - 1, 9, 3, '#4b3428'); }); });
      add(c, F + 1.6, () => cube(c - .55, F + 1.4, 1.1, .2, 6, 28, '#6a2f35')); solid(c - 1.8, F + 2.2, 3.6, .95); add(c, F + 3.15, () => { const y = F + 2.2; shadowed(c - 1.8, y, 3.6, .95); cube(c - 1.8, y, 3.6, .95, 0, 15, '#8a5136', { front: (w, h) => { px('#6a3a28', 4, 3, w - 8, h - 5); px('#9c6244', 5, 4, w - 10, h - 7); px('#d9b25c', w / 2 - 7, 5, 14, 3); } }); at2(c + 1.1, y + .7, 15, (a, b) => { box(a - 8, b - 13, 16, 12, '#454d66'); px('#8fd0ff', a - 6, b - 11, 12, 8); }); at2(c - 1, y + .7, 15, (a, b) => { px('#fbf6e6', a - 7, b - 7, 11, 8); px('#cf4038', a + 1, b - 4, 3, 3); }); });
      armchair(1.9, d - 1.3, '#7a4a3c'); armchair(4.5, d - 1.3, '#7a4a3c'); plant(.8, d - 3.2);floorLamp(3.2, d - 2); plant(w - 1, F + 1.6, 1); });
    // 會議室：大主管的位子、長桌
    inn(Z.meet, (w, d) => { const c = w - 4.2, y = F + 2.7; solid(c - 2.4, y, 4.8, 1.5); table(c - 2.4, y, 4.8, 1.5, 10, '#a8744a', z => { for (const x of [c - 1.4, c + 1.3]) at2(x, y + .8, z, (a, b) => { px('#fbf6e6', a - 6, b - 4, 10, 6); px('#7fa8c0', a - 4, b - 2, 6); }); mugs(z)(c, y + 1, '#d9a441'); }); for (const a of [-1.5, 0, 1.5]) { add(c + a, y - .35, () => chair(c + a, y - .35, '#4f6a66')); stool(c + a, y + 2.4, '#4f6a66'); } plant(1, d - .5, 1); plant(w - .8, d - .5); });
    // 茶水間：靠牆一整排廚具，前面中島
    inn(Z.pantry, w => { cab(3, F, .9, .55, 20, '#e6ecec', (w, h) => { px('#d1504a', 3, 4, 2, 3); px('#3f7fb0', 8, 4, 2, 3); px('#b9c4c8', 2, 9, w - 4, 5); }, z => at2(3.45, F + .4, z, (a, b) => { ell(a, b - 7, 6, 8, '#8fd0ee'); px('#e2f6ff', a - 4, b - 11, 2, 6); }));
      cab(4.2, F, 1.75, .6, 36, '#a8433c', (w, h) => { box(2, 3, w - 9, h - 12, '#26304a'); for (let i = 0; i < 20; i++) box(4 + (i % 4) * 4, 4 + fl(i / 4) * 5, 3, 5, ['#f2bd2e', '#5fb0d8', '#7cc06a', '#f08a9a', '#f4efe2'][i * 7 % 5], false); px('#f4efe2', w - 5, 6, 3, 7); px('#26304a', 3, h - 6, w - 11, 4); });
      const c = 6.3, q = w - 8.2; solid(c, F, q, .7); add(c + q / 2, F + .7, () => { shadowed(c, F, q, .7); cube(c, F, q, .7, 0, 14, '#4d6b66', { top: '#ece6d6', front: drawers(Math.max(2, Math.round(q / 1.1))) }); cube(c + .2, F + .05, .9, .45, 14, 12, '#3f4456', { front: (w, h) => { px('#1f2536', 2, 5, 7, 5); px('#e84a4a', 11, 3, 2, 2); } }); at2(c + q * .55, F + .5, 14, (a, b) => { px('#b9c4c8', a - 7, b - 3, 14, 6); px('#8a98a0', a - 5, b - 2, 10, 4); px('#8a98a0', a, b - 9, 1, 7); px('#8a98a0', a, b - 9, 4, 1); }); at2(c + q - .7, F + .5, 14, (a, b) => { box(a - 8, b - 3, 16, 5, '#e8d9b0'); ell(a - 4, b - 5, 3, 3, '#e8743a'); ell(a + 1, b - 6, 3, 3, '#cf4038'); ell(a + 5, b - 5, 3, 3, '#7cc06a'); }); });
      cab(w - 1.8, F, 1.35, .7, 36, '#dfe6e2', (w, h) => { px('#a9b8bc', 0, 13, w, 1); px('#8a98a0', w - 4, 4, 1, 6); px('#8a98a0', w - 4, 17, 1, 10); px('#cf4038', 4, 5, 3, 3); px('#fbf6e6', 5, 18, 6, 7); }); });
    { const [x, y, w] = PT.island; cab(x, y, w, 1.1, 14, '#6b4a36', (a, h) => { for (let i = 0; i < a; i += 5) px('#00000028', i, 0, 1, h); }, z => { cube(x - .15, y - .08, w + .3, 1.25, z, 3, '#ece6d6'); at2(x + w / 2, y + .7, z + 3, (a, b) => { box(a - 4, b - 6, 8, 7, '#7d9a92'); ell(a - 2, b - 10, 3, 4, '#5b9a5c'); ell(a + 3, b - 11, 3, 5, '#3f7f56'); }); }); for (let i = 0; i < 4; i++) stool(x + .9 + i * (w - 1.8) / 3, y + 2, '#d9a441'); }
    // 廁所
    inn(Z.wc, (w, d) => { solid(.4, F, 3.6, .4); for (let j = 0; j < 2; j++) add(1.3 + j * 1.8, F + .4, () => { const busy = [...sim.values()].some(s => s.mode === 'toilet' && Math.abs(s.x - Z.wc[0] - 1.3 - j * 1.8) < .3); cube(.45 + j * 1.8, F, 1.7, .4, 0, 34, '#8fa8a6', { front: (w, h) => { box(4, 3, w - 8, h - 3, '#5f7f80'); px(busy ? '#cf4038' : '#5fc07a', 7, 13, 5, 3); px('#e8f0f2', w - 8, 17, 2, 2); } }); }, true); cab(2.2, d - 2.4, 3.2, .8, 12, '#5f7f80', drawers(3), z => { cube(2.1, d - 2.45, 3.4, .9, z, 2, '#ece6d6'); for (const x of [3, 4.6]) at2(x, d - 2, z + 2, (a, b) => { ell(a, b, 7, 4, '#c9dadc'); px('#8a98a0', a, b - 7, 1, 6); }); }); plant(w - .7, 4.6); });
    // 中庭與咖啡座
    { const [x, y] = PT.tree; solid(x - 1.7, y - .8, 3.4, 1.1); add(x, y - .85, () => { shadow(x, y, 32, 12); at2(x, y - .3, 0, (a, b) => { ell(a, b + 5, 31, 12, '#6b4a36'); ell(a, b + 1, 31, 12, '#a8744a'); ell(a, b, 22, 8, '#4a3a34'); }); }); add(x, y + .1, t => at2(x, y - .25, 4, (a, b) => centre(a, b, t)), true); const [c, d] = PT.cafe; solid(c, d, 3, .9); table(c, d, 3, .9, 10, '#a8744a', z => mugs(z)(c + 1.5, d + .6, '#ece6d6')); for (const q of [.55, 2.45]) add(c + q, d - .3, () => chair(c + q, d - .2, '#d9a441')); }
    // 接待：櫃台、等候椅、傘架
    { const [x, y] = PT.desk; cab(x, y, 4.2, .9, 17, '#6b4a36', (a, h) => { for (let i = 0; i < a; i += 4) px('#00000030', i, 0, 1, h); px('#d9b25c', 0, 2, a, 1); }, z => { cube(x - .1, y - .05, 4.4, 1, z, 2, '#ece6d6'); at2(x + 3.3, y + .7, z + 2, (a, b) => { ell(a, b - 3, 4, 3, '#d9b25c'); px('#d9b25c', a - 5, b, 11, 1); }); at2(x + .8, y + .7, z + 2, (a, b) => { box(a - 4, b - 5, 7, 6, '#7d4a45'); ell(a, b - 9, 4, 5, '#5b9a5c'); }); }); const f = Z.front, e = f[1] + F; plant(f[0] + .5, e + 1, 1); plant(f[0] + f[2] - .5, e + 1, 1); }
    // 工作區
    for (let i = 0; i < slots(); i++) { const p = S.projects[i], z = Z['p' + i], k = slotKind(i), used = p ? crew(p.id).length : 0; if (i === 2 && !p) continue; for (let n = 0; n < Math.max(5, used); n++) deskSet(i, n, n >= used);
      inn(z, (w, d) => { if (k === 0) { cab(w * .5 - .6, F, 2.6, .5, 15, WALNUT, drawers(3), h => { at2(w * .5 + .1, F + .4, h, (a, b) => { box(a - 9, b - 9, 18, 10, '#b9bec4'); px('#5a6470', a - 6, b - 4, 12, 2); px('#7ff0c8', a + 4, b - 7, 2, 1); }); at2(w * .5 + 1.5, F + .4, h, (a, b) => { px('#fbf6e6', a - 5, b - 4, 10, 5); }); }); planterBox(w - 4.4, d - 1.7, 3.4); plant(.8, d - .5, 1); }
        else if (k === 1) { books(w - 3, F, 2.6, 30, i + 6); plant(.8, F + 1, 1); planterBox(1, d - 1.1, 3); }
        else { books(1, F, 2.4, 30, i + 6); plant(w - .8, d - .5, 1); } }); }
    // 圖書角（第三個專案進來前）
    if (S.projects.length < 3) inn(Z.p2, (w, d) => { const c = w / 2 + .3; books(3.2, F, 3, 38, 21); books(6.3, F, Math.min(4, w - 6.8), 38, 34); for (const x of [c - 1.4, c + 1.4]) armchair(x, 8, '#8f5a45'); solid(c - .8, 9.2, 1.6, .8); table(c - .8, 9.2, 1.6, .8, 6, '#a8744a', z => at2(c, 9.8, z, (a, b) => { box(a - 6, b - 4, 11, 4, '#4f6583'); box(a - 5, b - 7, 10, 4, '#b9853e'); })); floorLamp(c - 3, 7.6); plant(w - .9, d - .6, 1); books(1, d - 2.2, 3.4, 24, 71); });
    // 休息區：沙發、魚缸、遊戲機、桌球、懶骨頭
    { const l = Z.lounge, [sx, sy, sw] = PT.sofa, [gx, gy, g] = PT.pong, wy = l[1] + F, tx = PT.fish; books(l[0] + .4, wy, 2.9, 38, 12); solid(sx - .3, sy, sw + .6, .95); sofa(sx, sy, sw, '#5a7a86'); solid(sx + 1.4, sy + 2.2, 2.9, .9); table(sx + 1.4, sy + 2.2, 2.9, .9, 6, '#a8744a', z => { mugs(z)(sx + 2.2, sy + 2.8, '#d9a441'); at2(sx + 3.4, sy + 2.8, z, (a, b) => { px('#c9705a', a - 6, b - 4, 9, 5); px('#fbf6e6', a - 4, b - 3, 5, 1); }); });
      solid(tx - .95, wy, 1.9, .7); add(tx, wy + .7, t => { cube(tx - .95, wy, 1.9, .7, 0, 12, WALNUT); cube(tx - .95, wy + .05, 1.9, .6, 12, 19, '#4fb0d8', { front: (w, h) => { px('#3f9ccc', 0, 0, w, h); px('#8fdcf4', 0, 0, w, 2); px('#e0c88a', 0, h - 3, w, 3); for (const [a, c] of [[4, 8], [8, 5], [24, 10]]) px('#4fa860', a, h - 3 - c, 1, c); for (const [v, y, c] of [[4, 5, '#ff9a3c'], [3, 9, '#ffe27a'], [2.5, 13, '#f08a9a']]) { const q = (t * v + y * 3) % 40, l = q > 20, x = 3 + (l ? 40 - q : q); px(c, x, y, 4, 2); px(c, l ? x + 4 : x - 1, y - 1, 1, 4); } px('#e8fbff', 26, h - 5 - fl(t * 5) % 12, 1, 1); } }); }, true);
      PT.arc.forEach(x => { solid(x, wy, 1.3, .75); shift(0, l[1], () => arcade(x, '#4d3f6b', '#b8506a')); });
      solid(gx, gy, g, 1.7); table(gx, gy, g, 1.7, 11, '#2f6a5c', z => at2(gx, gy, z, (a, b) => { const w = g * U; for (const [x, y, q, h] of [[2, 2, w - 4, 1], [2, 24, w - 4, 1], [2, 2, 1, 23], [w - 3, 2, 1, 23], [2, 13, w - 4, 1], [w / 2 - 1, -4, 2, 28]]) px('#ece6d6', a + x, b + y, q, h); })); PT.beans.forEach(([x, y], i) => { bean(x, y, ['#b9654a', '#6d8068', '#d9a441', '#75587f'][i]); }); plant(l[0] + .8, l[1] + l[3] - .4, 1); floorLamp(l[0] + 1, l[1] + l[3] - 5.4); }
    planterBox(Z.hall[0] + 1, Z.hall[1] + Z.hall[3] - .9 - .6, 3);
    // 哪裡能走：半格一點，家具和牆周圍留一點身體的寬度
    gw = Math.ceil(N * 2); gh = Math.ceil(HM * 2); grid = new Uint8Array(gw * gh); for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) { const x = (i + .5) / 2, y = (j + .5) / 2; if (x < .7 || x > N - .7 || y > HM - .3 || solids.some(([a, b, w, d]) => x > a - .5 && x < a + w + .5 && y > b - .12 && y < b + d + .3)) grid[j * gw + i] = 1; }
  }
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
  // ── 牆 ──
  function wallFace(w, kind, seed) { return face(w, WH, (s, h) => {
    if (kind === 'glass') { px('#9fd0d62e', 0, 0, s, h); for (let i = 0; i < s; i += 24) { for (let j = 0; j < 12; j++) px('#ffffff1c', i + 6 + (j >> 1), h - 8 - j * 2, 5, 2); } for (let i = 0; i <= s; i += 24) px('#3d2c2a', Math.min(i, s - 2), 0, 2, h); px('#3d2c2a', 0, 14, s, 1); px('#5a3f34', 0, h - 4, s, 4); px('#7a5a44', 0, h - 4, s, 1); return; }
    if (kind === 'brand') { px('#2f5249', 0, 0, s, h); for (let i = 0; i < s; i += 4) { px('#274339', i, 0, 1, h); px('#3a6257', i + 1, 0, 1, h); } px('#d9b25c', 0, h - 3, s, 1); px('#1f372f', 0, h - 2, s, 2); return; }
    if (kind === 'tile') { px('#c3cfc4', 0, 0, s, h); for (let j = 0; j < h; j += 6) { px('#a9bab0', 0, j, s, 1); for (let i = (j / 6 % 2) * 6; i < s; i += 12) px('#a9bab0', i, j, 1, 6); } px('#6f8a84', 0, h - 3, s, 3); return; }
    const R = ramp(CREAM), D = ramp(WALNUT); px(R[3], 0, 0, s, h); const r = Art.rnd(seed + 7); for (let i = 0; i < s / 3; i++) px(R[r() < .5 ? 2 : 4], r() * s, 7 + r() * (h - 24), 2 + r() * 3, 1); px(D[3], 0, h - 14, s, 14); px(D[5], 0, h - 14, s, 1); px(D[1], 0, h - 13, s, 1); for (let i = 3; i < s; i += 9) px(D[2], i, h - 12, 1, 9); px(D[1], 0, h - 3, s, 3); px(D[4], 0, h - 3, s, 1); }); }
  const cap = (a, b, w, h) => { const C = ramp('#4a3a40'); strip(C[3], a, b, w, h); strip(C[5], a, b, w, 1); strip(C[1], a, b + h - 1, w, 1); };
  function scenery() {
    const g = cur; wins = []; px('#1d1a2a', 0, 0, W, H); paintFloor(g);
    const X = q => RIM + Math.round(q * U), tiled = x => [Z.pantry, Z.wc].some(z => x >= z[0] - .1 && x < z[0] + z[2] - .1);
    // 地上的影子：牆腳與隔牆旁
    for (const [x, y, w, k] of WALLS) { if (k === 'glass') continue; const a = X(x), b = X(y + F), q = Math.round(w * U); strip('#1a162638', a, b, q, 3); strip('#1a162620', a, b + 3, q, 3); }
    for (const [x, a, b, free] of POSTS) strip('#1a162630', X(x) + 3, X(a + F), 4, Math.round((b - a - (free ? 0 : F)) * U));
    const wall = (x, y, w, k, seed = 1) => { const a = X(x), b = X(y), q = Math.round((x + w) * U) - Math.round(x * U); g.drawImage(wallFace(q, k, seed), a, b); cap(a, b, q, 6); };
    WALLS.forEach(([x, y, w, k], i) => { if (k !== 'out') return wall(x, y, w, k, i); const p = Z.pantry; wall(0, 0, p[0], ''); wall(p[0], 0, N - p[0], 'tile'); });
    for (const [x, a, b, free] of POSTS) { const l = X(x) - 3, t = X(a); cap(l, t, 6, X(b) - t + 1); strip(ramp('#4a3a40')[5], l, t + 1, 1, X(b) - t - 1); if (free) { const c = wallFace(6, '', 3); g.drawImage(c, l, X(b)); strip(ramp('#4a3a40')[0], l, X(b), 6, 1); strip('#1a162640', l, X(b + F), 8, 3); } }
    // 掛上牆的東西：z 是離地高度
    const hang = (x, y, z, w, h, f) => { const a = X(x), b = X(y + F) - z - h; g.drawImage(face(w, h, f), a, b); return [a, b]; };
    const win = (x, w, s, z = 15, h = 18) => { const [a, b] = hang(x, 0, z, w, h, () => { const t = Art.make(w - 4, h - 4); Art.on(t.getContext('2d'), () => { px('#141a3c', 0, 0, w, h); Art.grad(0, 0, w - 4, h - 4, ['#141a3c', '#1f2a5c', '#3d3f7e']); const r = Art.rnd(s * 97); for (let i = 0; i < 9; i++) px('#cfd8ff', r() * w, r() * h * .5); for (let i = 0; i < w;) { const q = 5 + r() * 7 | 0, v = 4 + r() * h * .5 | 0; px('#0f1430', i, h - 4 - v, q, v); for (let c = 1; c < q - 1; c += 2) for (let e = 1; e < v - 1; e += 3) if (r() > .55) px('#ffd873', i + c, h - 4 - v + e); i += q; } }); px('#3d2c2a', 0, 0, w, h); cur = g; }); g.drawImage(winGlass(w - 4, h - 4, s), a + 2, b + 2); for (let i = 22; i < w - 8; i += 22) strip('#3d2c2a', a + i, b, 2, h); strip('#8a5f45', a - 2, b + h, w + 4, 2); wins.push([a + 2, b + 2, w - 4, h - 4]); };
    const frame = (x, y, z, w, h, kind) => hang(x, y, z, w, h, () => { px('#3d2c2a', 0, 0, w, h); px('#ece6d6', 1, 1, w - 2, h - 2); if (kind === 0) { px('#c9705a', 3, 3, w - 6, h - 6); ell(w / 2, h / 2, 4, 4, '#f0d9a0', 1); } else if (kind === 1) { px('#4f6583', 3, 3, w - 6, h - 6); tri(4, h - 11, w - 8, 8, '#8fa8b8'); } else { px('#6d8068', 3, 3, w - 6, h - 6); px('#d9a441', 5, 5, 4, h - 10); px('#ece6d6', 11, 5, 3, h - 10); } });
    const { boss: b, meet: m, pantry: p, wc, lounge: l, front: f } = Z;
    win(b[0] + 3.4, Math.round((b[2] - 7) * U), 5); win(m[0] + .9, 52, 8); win(p[0] + 7.4, Math.round((p[2] - 10) * U), 12, 20, 14);
    { const [bx, by] = BD(); g.drawImage(face(110, 34, () => { box(0, 0, 110, 33, WALNUT); px('#2f5648', 3, 3, 104, 26); px('#28493d', 3, 22, 104, 7); px('#3b6354', 70, 24, 30, 2); box(2, 29, 106, 4, '#a8744a'); px('#fff', 84, 28, 7, 2); px('#f7a9b0', 94, 28, 5, 2); }), bx, by); }
    for (let i = 0; i < slots(); i++) { const z = Z['p' + i], k = slotKind(i); if (i === 2 && !S.projects[2]) continue; if (k === 0) { if (!i) frame(z[0] + z[2] * .5 - 2, z[1], 17, 16, 16, 2); else frame(z[0] + 7, z[1], 17, 16, 16, 1); } if (k === 1) { hang(z[0] + z[2] - 5.6, z[1], 16, 34, 20, () => Art.clutter.notes(0, 0, i + 3)); } if (k === 2) frame(z[0] + z[2] - 3, z[1], 17, 24, 16, 0); }
    if (l) { for (let i = 0; i < 3; i++) frame(PT.sofa[0] + 2 + i * 1.3, l[1], 21, 16, 13, i); }
    // 正門
    { const x = f[0] + f[2] / 2; at2(x, HM, 0, (a, b) => { box(a - 22, b - 12, 44, 11, '#7d3b3e'); px('#d9b25c', a - 19, b - 9, 38, 1); px('#d9b25c', a - 19, b - 5, 38, 1); px('#d9b25c', a - 25, b, 50, 6); px('#9fd0e0', a - 22, b + 1, 21, 4); px('#9fd0e0', a + 1, b + 1, 21, 4); }); }
  }
  const winGlass = (w, h, s) => { const c = Art.make(w, h); Art.on(c.getContext('2d'), () => { Art.grad(0, 0, w, h, ['#141a3c', '#1f2a5c', '#3d3f7e']); const r = Art.rnd(s * 97); for (let i = 0; i < w / 6; i++) px('#cfd8ff', r() * w, r() * h * .5); if (w > 60) { ell(w * .78, 5, 3.5, 3.5, '#f4ecc4', 1); } for (let i = 0; i < w;) { const q = 5 + r() * 7 | 0, v = 3 + r() * h * .55 | 0; px('#0f1430', i, h - v, q, v); for (let a = 1; a < q - 1; a += 2) for (let e = 1; e < v - 1; e += 3) if (r() > .55) px('#ffd873', i + a, h - v + e); i += q; } }); return c; };
  const BD = () => { const m = Z.meet; return P(m[0] + m[2] - 7.4, F, 38); }; // 黑板
  const DOTS = { xmas: ['#fff', '#c8d8f0'], spring: ['#efb0c0', '#f8dce2'], autumn: ['#d8743a', '#e8b23a'], halloween: ['#a868d8', '#d8702a'], cny: ['#ffd35a', '#ff7a6a'], midautumn: ['#ffe9a0'], summer: ['#c8f07a'], dragonboat: ['#8fb8d8'] };
  function weather(t) { // 天氣只在窗外
    const s = Cast.season(), cs = DOTS[SNOW.includes(s) ? 'xmas' : s] || DOTS.xmas, boom = s === 'newyear' || s === 'cny';
    wins.forEach(([x, y, w, h], n) => { for (let i = 0; i < w / 4; i++) { const a = (i * 17.3 + n * 7 + Math.sin(t + i) * 2 + t * 1.5) % (w - 1), b = (i * 7.7 + t * (3 + i % 3 * 1.5)) % (h - 1); px(cs[i % cs.length], x + a, y + b, 1, 1); } if (boom) { const q = (t * .5 + n * .37) % 1, u = fl(t * .5 + n * .37); for (let j = 0; j < 8; j++) if (q < .7) px(['#ffd35a', '#ff7a6a', '#7fd8f0', '#c89aff'][(u + n) % 4], Math.max(x, Math.min(x + w - 1, x + 8 + u * 11 % (w - 14) + Math.cos(j * .785) * q * 8)), y + 5 + Math.sin(j * .785) * q * 5, 1, 1); } });
  }
  function garland(t) { // 沿牆頂的掛飾
    const s = Cast.season(), C = { xmas: ['#ffd35a', '#e8483e', '#7fd0e8', '#7cc06a'], newyear: ['#ffe27a', '#e8ecf4', '#e8b23a'], winter: ['#e8f4fa', '#9fd0e8'], halloween: ['#f08a2e', '#a868d8'], spring: ['#efb0c0', '#f8dce2', '#9ac07a'], summer: ['#e8604a', '#f2c84a', '#4fb0c8', '#f4efe2'], dragonboat: ['#6f9a4a', '#c8332e'], autumn: ['#d8843a', '#a8443a', '#e0a83e'], midautumn: ['#f2d27a'], cny: ['#f2c84a'] }[s];
    const put = (x, y, i) => { const [a, b] = P(x, y), v = b + 7 + Math.round((9 - (i % 6 - 3) ** 2) * .35), q = fl(t * 2) + i, c = C[i % C.length]; px(['xmas', 'spring', 'autumn'].includes(s) ? '#3a6a44' : '#4a3a44', a - 4, v, 9, s === 'xmas' ? 2 : 1);
      if (['cny', 'midautumn'].includes(s)) { if (i % 6 === 3) { ell(a, v + 6, 4, 4.5, s === 'cny' ? '#d8242e' : '#f0b03a'); px('#f2d27a', a - 2, v + 1, 5, 1); px('#f2d27a', a, v + 11, 1, 3); } } else if (['summer', 'spring', 'dragonboat', 'autumn'].includes(s)) { for (let j = 0; j < 4; j++) px(c, a - 2 + (j >> 1), v + 1 + j, 5 - (j >> 1) * 2); } else { px(q % 3 ? c : '#fffbe8', a, v + 2, 2, 3); if (q % 3 === 0) px(c, a - 1, v + 3, 4, 1); } };
    const bx = Z.meet[0] + Z.meet[2] - 7.4; for (const [x, y, w, k] of WALLS) if (!['glass', 'brand'].includes(k)) for (let i = 0; i < Math.floor((w - .3) / .55); i++) { const q = x + .3 + i * .55; if (y || q < bx - .4 || q > bx + 7.1) put(q, y, i); }
  }

  // ── 走位：在地圖上找路，繞開牆和家具 ──
  function seat(a) { if (a.role === 'manager') return { x: Z.meet[0] + 2.5, y: F + 2.2 }; if (!a.projectId) { const l = PT.nook, [x, y, bean] = l[Math.max(0, S.agents.filter(b => b.regular).findIndex(b => b.id === a.id)) % l.length]; return { x, y, free: true, bean: !!bean }; } const i = Math.max(0, S.projects.findIndex(p => p.id === a.projectId)), n = crew(a.projectId).findIndex(b => b.id === a.id), [x, y] = place(i, n); return { x, y, n }; }
  const deskAt = a => { const s = seat(a); return [s.x - .95, s.y + .18]; }, FUN = ['drink', 'eat', 'toilet', 'chat', 'sleep', 'fish', 'daze', 'game', 'stroll', 'slump', 'tea', 'snack', 'party', 'roomba', 'pong', 'read'];
  const open = (i, j) => i >= 0 && j >= 0 && i < gw && j < gh && !grid[j * gw + i], cell = (x, y) => [Math.max(0, Math.min(gw - 1, fl(x * 2))), Math.max(0, Math.min(gh - 1, fl(y * 2)))], mid = ([i, j]) => [(i + .5) / 2, (j + .5) / 2];
  function nearest(x, y) { const [a, b] = cell(x, y); let best = null, bd = 1e9; for (let r = 0; r < 9 && !(best && r > 2 + bd * 2); r++) for (let j = b - r; j <= b + r; j++) for (let i = a - r; i <= a + r; i++) { if (Math.max(Math.abs(i - a), Math.abs(j - b)) !== r || !open(i, j)) continue; const [p, q] = mid([i, j]), d = Math.hypot(p - x, (q - y) * (q > y ? 1.6 : 1)); if (d < bd) { bd = d; best = [i, j]; } } return best; } // 桌子後面優先，不從桌子前面穿過去
  const clear = (a, b) => { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 5); for (let i = 0; i <= n; i++) { const [c, d] = cell(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n); if (!open(c, d)) return false; } return true; };
  function route(x0, y0, x1, y1) {
    const s = nearest(x0, y0), e = nearest(x1, y1); if (!s || !e) return null; const from = new Int32Array(gw * gh).fill(-1), S0 = s[1] * gw + s[0], E0 = e[1] * gw + e[0], q = [E0]; from[E0] = E0;
    for (let h = 0; h < q.length && from[S0] < 0; h++) { const c = q[h], i = c % gw, j = (c - i) / gw; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) { const n = (j + b) * gw + i + a; if (!open(i + a, j + b) || from[n] >= 0 || a && b && !(open(i + a, j) && open(i, j + b))) continue; from[n] = c; q.push(n); } }
    if (from[S0] < 0) return null; const pts = []; for (let c = S0; ; c = from[c]) { pts.push(mid([c % gw, fl(c / gw)])); if (c === E0) break; }
    const out = [pts[0]]; for (let i = 0; i < pts.length - 1;) { let j = pts.length - 1; while (j > i + 1 && !clear(pts[i], pts[j])) j--; out.push(pts[j]); i = j; } out.push([x1, y1]); return out; // 拉直，走起來才自然
  }
  function pickIdle(a) {
    const hr = new Date().getHours(), h = seat(a), c = (act, x, y, d) => ({ act, x, y, d: d * (.7 + Math.random() * .6) }), home = (act, d) => c(act !== 'daze' && h.free && !h.bean ? 'daze' : act, h.x, h.y, d), taken = (x, y) => [...sim.values()].some(s => Math.abs(s.goal.x - x) < .3 && Math.abs(s.goal.y - y) < .3), pick = (act, d) => { const f = (PT.spot[act] || []).filter(q => !taken(...q)); return f.length ? c(act, ...f[Math.random() * f.length | 0], d) : home('daze', 8); };
    if (Math.random() < .4) for (const act of ['chat', 'eat', 'tea', 'pong']) { const on = [...sim.values()].filter(s => s.goal.act === act); if (on.length === 1 && on[0] !== sim.get(a.id)) { on[0].goal.d = Math.max(on[0].goal.d, 16); return pick(act, 22); } } // 看到有人落單就過去湊一桌
    if (Math.random() < .05 && ![...sim.values()].some(s => s.goal.act === 'roomba')) return c('roomba', bot.x, PT.bot, 16);
    if ((hr >= 19 || hr < 6) && Math.random() < .3) return home('slump', 22); if (hr >= 14 && hr < 17 && Math.random() < .25) return pick('tea', 20);
    const r = Math.random(); for (const [p, act, d] of [[.12, 'snack', 9], [.22, 'drink', 9], [.36, 'eat', 20], [.43, 'toilet', 10], [.58, 'chat', 18], [.64, 'sleep', 18], [.70, 'fish', 10], [.78, 'pong', 18], [.85, 'game', 14], [.91, 'read', 20]]) if (r < p) return act === 'sleep' ? home(act, d) : pick(act, d);
    if (r < .97) for (let i = 0; i < 20; i++) { const z = Z.hall, x = z[0] + 1 + Math.random() * (z[2] - 2), y = z[1] + F + Math.random() * (z[3] - 3); if (open(...cell(x, y))) return c('stroll', x, y, 4); } return home('daze', 12);
  }
  const same = (a, b) => a && a.act === b.act && Math.abs(a.x - b.x) < .01 && Math.abs(a.y - b.y) < .01;
  function go(s, g) { if (same(s.goal, g)) return; s.goal = g; s.path = route(s.x, s.y, g.x, g.y) || [[g.x, g.y]]; }
  function layout() { // 專案、人數或視窗變了才重排
    const key = [W, H, S.projects.map(p => p.id + crew(p.id).length)].join(); if (key === planKey) return; planKey = key; plan(); furnish(); itemsReady = false; const l = Z.lounge; bot.x = Math.max(l[0] + 13, Math.min(Z.front[0] + Z.front[2] - 1, bot.x));
    for (const s of sim.values()) if (s.path.length) s.path = route(s.x, s.y, s.goal.x, s.goal.y) || [[s.goal.x, s.goal.y]];
  }
  function step(dt) {
    const n = Date.now(), pa = S.partyAt || 0; if (pa !== seen) { if (seen !== null && n - pa < 3e4) party = { end: n + 26e3, why: '結案啦' }; seen = pa; }
    if (n > nextParty) { party = { end: n + 26e3, why: ['披薩到了', '壽星出來切蛋糕', '有人請喝飲料', '尾牙抽獎'][Math.random() * 4 | 0] }; nextParty = n + 48e4 + Math.random() * 6e5; } if (party && n > party.end) party = null;
    bot.x += bot.d * .8 * dt; if (bot.x > Z.front[0] + Z.front[2]) bot.d = -1; if (bot.x < Z.p0[2] + .5) bot.d = 1;
    const ids = new Set(S.agents.map(a => a.id)); for (const i of sim.keys()) if (!ids.has(i)) sim.delete(i); let pi = 0;
    for (const a of S.agents) {
      let s = sim.get(a.id); const h = seat(a); if (!s) sim.set(a.id, s = { x: h.x, y: h.y, path: [], seed: Math.random() * 9, goal: { ...h, act: 'daze', d: 2 + Math.random() * 6 } });
      const lay = [S.projects.length, W, H].join(':'), at = h.x + ':' + h.y; if (s.lay !== lay) { if (s.lay) Object.assign(s, { x: h.x, y: h.y, path: [], goal: { ...h, act: 'daze', d: 3 } }); } else if (s.at !== at && a.status === 'idle') go(s, { ...h, act: 'daze', d: 4 }); s.lay = lay; s.at = at; // 專案增減或視窗大小改變時房間會搬位置，直接就位；只是換座位就走過去
      const i = pi++; if (a.status !== 'idle') { const nx = { ...h, act: a.status, d: 0 }; if (Math.abs(s.x - h.x) < .05 && Math.abs(s.y - h.y) < .05) { s.goal = nx; s.path = []; } else go(s, nx); }
      else if (party) { if (s.goal.act !== 'party') { const q = i % 10, [x, y, w] = PT.island; go(s, { act: 'party', x: x - 1.6 + (q % 5 + (q > 4 ? .5 : 0)) * (w + 2.4) / 4, y: y + (q < 5 ? -.4 : 3.1), d: 99 }); } }
      else if (s.goal.act === 'party' || s.goal.d <= 0 || !FUN.includes(s.goal.act)) go(s, pickIdle(a));
      let mv = (a.status !== 'idle' ? 4.4 : 2.1) * dt; if (still) while (s.path.length) { const p = s.path.shift(); s.x = p[0]; s.y = p[1]; }
      s.mode = 'walk'; while (s.path.length && mv > 0) { const [x, y] = s.path[0], dx = x - s.x, dy = y - s.y, d = Math.hypot(dx, dy); if (Math.abs(dx) > .02) s.flip = dx < 0; if (d <= mv) { s.x = x; s.y = y; mv -= d; s.path.shift(); } else { s.x += dx / d * mv; s.y += dy / d * mv; mv = 0; } }
      if (!s.path.length) { s.mode = s.goal.act; if (a.status === 'idle') s.goal.d -= dt; s.flip = s.mode === 'chat' && s.x > PT.sofa[0] + 3 || s.mode === 'pong' && s.x > PT.pong[0] + 2 || s.mode === 'tea' && s.x > PT.cafe[0] + 1.5 || s.mode === 'eat' && s.x > PT.island[0] + 4 || s.mode === 'read' && s.x > Z.p2[0] + Z.p2[2] / 2 + .5; if (s.mode === 'roomba') { s.x = bot.x; s.y = PT.bot; s.flip = bot.d < 0; } }
    }
  }
  // ── 文字與泡泡 ──
  const dpr = () => devicePixelRatio || 1, tiny = () => Math.max(.7, Math.min(1, scale / .9)), font = (p, b) => `${b ? 700 : 500} ${p * tiny() * dpr() / k}px "Microsoft JhengHei UI",sans-serif`, fit = (s, w, p) => { o.font = font(p, true); if (o.measureText(s).width <= w) return s; while (s && o.measureText(s + '…').width > w) s = s.slice(0, -1); return s + '…'; };
  const T = (s, x, y, p, c, al = 'left', skew = 0) => texts.push([s, x, y, p, c, al, skew]);
  let placed = []; const bubble = (txt, x, y, hot) => { const d = tiny() * dpr() / k, s = fit(txt, Math.max(170, 130 * d), 12); o.font = font(12, true); const w = Math.ceil(o.measureText(s).width) + 10, h = Math.ceil(19 * d), bx = Math.round(Math.max(2, Math.min(W - w - 2, x - w / 2))), free = v => !placed.some(p => bx < p[0] + p[2] + 3 && bx + w + 3 > p[0] && v < p[1] + p[3] + 6 && v + h + 6 > p[1]); let by = Math.max(2, Math.round(y - h - 2)); for (let i = 0; i < 9 && !free(by) && by > 4; i++) by -= 3; if (!free(by) && !hot) return; placed.push([bx, by, w, h]); const R = (c, a, b, q, e) => { o.fillStyle = c; o.fillRect(a, b, q, e); }, ink = '#2b2438', bg = hot ? '#cf4038' : '#fffaf0'; R(ink, bx + 1, by - 1, w - 2, h + 2); R(ink, bx - 1, by + 1, w + 2, h - 2); R(ink, bx, by, w, h); R(bg, bx + 1, by, w - 2, h); R(bg, bx, by + 1, w, h - 2); R(ink, x - 2, by + h, 6, 2); R(ink, x - 1, by + h + 2, 4, 1); R(bg, x - 1, by + h - 1, 4, 3); o.fillStyle = hot ? '#fff' : ink; o.textAlign = 'center'; o.textBaseline = 'middle'; o.fillText(s, bx + w / 2, by + h / 2 + .5); o.textBaseline = 'alphabetic'; };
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
  // ── 燈光：外面是夜裡，有人在的地方才開燈。先算一張「光」的圖，柔化後跟畫面相乘 ──
  const inside = z => S.agents.some(a => { const s = sim.get(a.id); return s && into(s.x, s.y, z); });
  function lamps() { // [區域, 亮度 0–2]
    const R = [[Z.boss, 2], [Z.meet, 2], [Z.hall, 2], [[Z.lounge[2], Z.p2[1], Z.p2[0] - Z.lounge[2], HM - Z.p2[1]], 2], [[Z.meet[0], Z.meet[3], Z.hall[0] - Z.meet[0], F + .3], 2], [Z.pantry, inside(Z.pantry) ? 2 : 1], [Z.wc, inside(Z.wc) ? 2 : 0], [Z.lounge, inside(Z.lounge) ? 2 : 0]]; for (let i = 0; i < slots(); i++) { const p = S.projects[i]; R.push([Z['p' + i], p ? crew(p.id).some(a => a.status !== 'idle') ? 2 : 1 : i === 2 && inside(Z.p2) ? 2 : 0]); } R.push(R.splice(4, 1)[0]); return R;
  }
  function light() {
    const R = lamps(), key = 'light' + R.map(r => r[1]).join(''); let c = pre.get(key); if (c) return c; const q = 4, raw = Art.make(Math.ceil(W / q), Math.ceil(H / q)), g = raw.getContext('2d'); g.fillStyle = '#8d87a0'; g.fillRect(0, 0, raw.width, raw.height); const sc = U / q, o0 = RIM / q;
    for (const [z, on] of R) { g.fillStyle = ['#6f719c', '#b39f9c', '#d2b498'][on]; g.fillRect(o0 + z[0] * sc, o0 + z[1] * sc, z[2] * sc, z[3] * sc); }
    for (const [z, on] of R) if (on) { const x = o0 + (z[0] + z[2] / 2) * sc, y = o0 + (z[1] + z[3] * .55) * sc, r = Math.max(z[2], z[3]) * .62 * sc, G = g.createRadialGradient(x, y, 0, x, y, r); G.addColorStop(0, on > 1 ? '#fff4dcff' : '#d8c0a8ff'); G.addColorStop(.45, on > 1 ? '#ffe6c0e0' : '#c4ada2a0'); G.addColorStop(1, '#ffe6c000'); g.save(); g.beginPath(); g.rect(o0 + z[0] * sc - 3, o0 + z[1] * sc - 3, z[2] * sc + 6, z[3] * sc + 6); g.clip(); g.fillStyle = G; g.fillRect(0, 0, raw.width, raw.height); g.restore(); }
    c = Art.make(W, H); const h = c.getContext('2d'); h.imageSmoothingEnabled = true; h.imageSmoothingQuality = 'high'; h.filter = 'blur(7px)'; h.drawImage(raw, -8, -8, W + 16, H + 16); h.filter = 'none'; pre.set(key, c); return c;
  }
  function cached(key, x, y, f) { const [a, b] = P(x, y), ox = a - 40, oy = b - 60; let c = pre.get(key); if (!c) { const old = cur; if (pre.size > 900) pre.clear(); c = Art.make(90, 90); cur = c.getContext('2d'); cur.translate(-ox, -oy); Art.on(cur, f); cur = old; pre.set(key, c); } cur.drawImage(c, ox, oy); }
  const plate = (s, x, y, hex, max) => { const d = tiny() * dpr() / k, t = fit(s, max, 12), w = Math.ceil(o.measureText(t).width + 12 * d), h = Math.ceil(19 * d), [a0, b] = P(x, y), a = Math.min(a0, W - w - 3); plates.push([t, a, b + 9, w, h, hex]); return [a, b + 9, w, h]; }; // 門牌
  function draw(t) {
    hits = []; placed = []; texts.length = 0; plates.length = 0; const front = [], sea = Cast.season(), key = [W, H, sea, S.projects.map(p => p.id + Math.max(5, Math.min(7, crew(p.id).length))).join()].join('|'), rect = (a, b, w, h) => (x, y) => x >= a && x < a + w && y >= b && y < b + h;
    if (key !== statKey) { statKey = key; stat = Art.make(W, H); cur = stat.getContext('2d', { willReadFrequently: true }); Art.on(cur, scenery); { const c = Art.make(W, H); c.getContext('2d').drawImage(stat, 0, 0); stat = c; } pre.clear(); itemsReady = false; }
    if (!itemsReady) { itemsReady = true; pre.clear(); items.forEach((it, i) => it.ph = i); for (const it of items) if (!it.live) { const [a, b] = P(it.x, it.y); it.ox = a - 160; it.oy = b - 80; it.img = Art.make(320, 100); cur = it.img.getContext('2d'); cur.translate(-it.ox, -it.oy); Art.on(cur, () => it.draw(0)); } }
    cur = buf.getContext('2d'); const g = cur; g.drawImage(stat, 0, 0); Art.on(g, () => weather(t)); { const q = fl(t * 2) % 12; let c = pre.get('g' + q); if (!c) { c = Art.make(W, H); const old = cur; cur = c.getContext('2d'); Art.on(cur, () => garland(q / 2)); cur = old; pre.set('g' + q, c); } g.drawImage(c, 0, 0); }
    const list = items.map(it => [it.k, it.live ? () => { const q = fl(t * 6) + it.ph; if (it.at !== q) { it.at = q; const [a, b] = P(it.x, it.y), old = cur; it.ox = a - 60; it.oy = b - 80; it.img ||= Art.make(130, 100); cur = it.img.getContext('2d'); cur.setTransform(1, 0, 0, 1, 0, 0); cur.clearRect(0, 0, 130, 100); cur.translate(-it.ox, -it.oy); const n = texts.length; Art.on(cur, () => it.draw(q / 6)); it.say = texts.splice(n); cur = old; } g.drawImage(it.img, it.ox, it.oy); texts.push(...it.say); } : () => g.drawImage(it.img, it.ox, it.oy)]);
    // 黑板、門牌
    { const [bx, by] = BD(), z = dpr() / k * Math.min(1, scale / 1.25), first = 2.5 + 10.5 * z, gap = Math.max(11.5 * z, 5), n = S.projects.length, room = Math.max(1, Math.min(4, fl((30 - first) / gap))), over = n > room; T('專案黑板', bx + 6, by + first - z, 11, '#ffe9a0'); if (!n) T('點我寫上第一個專案', bx + 6, by + first + gap - z, 11, '#eef5e8'); S.projects.slice(0, room).forEach((p, i) => T(`${i + 1}. ${fit(p.name, over && i === room - 1 ? 78 : 96, 11)}`, bx + 6, by + first + gap * (i + 1) - z, 11, '#eef5e8')); if (over) T(`+${n - room}`, bx + 104, by + first + gap * room - z, 11, '#ffe9a0', 'right');
      hits.push([rect(bx, by, 110, 34), { board: 1 }]); if (hover?.board) for (const [a, b, w, h] of [[-1, -1, 112, 1], [-1, 33, 112, 1], [-1, -1, 1, 35], [110, -1, 1, 35]]) strip('#ffe27a', bx + a, by + b, w, h); }
    for (let i = 0; i < slots(); i++) { const p = S.projects[i], q = Z['p' + i], tk = p && S.tasks.find(e => e.projectId === p.id && !['done', 'cancelled'].includes(e.stage)), r = plate(p ? p.name + (tk ? '｜' + tk.title : '') : i === 2 ? '圖書角' : '空位', q[0] + (i === 2 || i > 3 && !(i % 2) ? .6 : i === 1 ? .9 : .5), q[1], '#4a3a40', Math.min(150, q[2] * U * .62)); if (p) hits.push([rect(...r), { project: p.id }]); }
    plate('茶水間', Z.pantry[0] + .35, 0, '#4a3a40', 90); plate('休息區', Z.lounge[0] + 3.5, Z.lounge[1], '#4a3a40', 90); plate('廁所', Z.wc[0] + 4.2, 0, '#4a3a40', 60);
    { const f = Z.front, [a, b] = P(f[0] + f[2] / 2, f[1] + F, 22); T('夜行事務所', a, b + 3, 17, '#f0cf86', 'center'); T('Nocturne', a, b + 11, 10, '#a9c4b4', 'center'); }
    // 老闆
    { const x = Z.boss[0] + Z.boss[2] / 2, y = F + 2.05, [a, b] = P(x, y); list.push([y, () => g.drawImage(Cast.draw('boss', fl(t * 1.4) % 2, (t * 1000 % 4100) < 140), a - 24, b - 7 - Cast.foot)]); hits.push([rect(a - 28, b - 48, 56, 66), { boss: 1 }]); if (hover?.boss) front.push(() => bubble('老闆就是你', a, b - 50)); }
    // 桌子與員工
    placed = plates.map(p => p.slice(1, 5)); pair(t); for (const a of S.agents) {
      const s = sim.get(a.id), [dx, dy] = deskAt(a), h = seat(a), home = !s.path.length && FUN.concat('working', 'meeting', 'reviewing', 'waiting').includes(s.mode) && Math.abs(s.x - h.x) < .05 && Math.abs(s.y - h.y) < .05, tt = t + s.seed, at0 = h.x + ':' + h.y, work = ['working', 'meeting', 'reviewing'].includes(s.mode), n = Math.round(h.x * 3 + h.y), hue = a.role === 'manager' ? '#4f86a8' : THEME[Math.max(0, S.projects.findIndex(p => p.id === a.projectId)) % 6].accent;
      if (!h.free) list.push([h.y - .05, () => { cached('c' + a.id + at0, h.x, h.y, () => { shadow(h.x, h.y, 10, 3); chair(h.x, h.y, hue); }); }], [dy + .72, () => { const lit = home && a.status !== 'idle'; cached('d' + a.id + at0 + (lit ? fl(tt * 5) % 12 : '-'), dx, dy, () => desk(dx, dy, lit, fl(tt * 5) % 12 / 5, n)); }]);
      if (s.mode === 'toilet') continue; const slow = ['sleep', 'slump'].includes(s.mode), f = s.mode === 'walk' ? fl(t * 8) % 4 : s.mode === 'party' || work || s.mode === 'game' ? fl(tt * 6) % 4 : fl(tt * 1.6) % 4, blink = slow || (tt * 1000 % 3700) < 130;
      const lift = home && h.free ? (h.bean ? 6 : 0) : home ? (s.mode === 'slump' ? 1 : 5) + (work && fl(tt * 6) % 2 ? 1 : 0) : s.mode === 'chat' ? 6 : s.mode === 'tea' ? 4 : s.mode === 'read' ? 6 : s.mode === 'roomba' ? 7 : s.mode === 'party' ? fl(Math.abs(Math.sin(tt * 6)) * 7) : s.mode === 'walk' ? f % 2 : 0, [X, Y0] = P(s.x, s.y), Y = Y0 - lift;
      list.push([s.y + (home && h.bean ? .05 : 0), () => { if ((!home || h.free && !h.bean) && !['chat', 'read'].includes(s.mode)) shadow(s.x, s.y, 10, 3); if (sel === a.id || hover?.agent === a.id) at2(s.x, s.y, 0, (q, b) => { for (let i = -13; i <= 12; i++) { const e = Math.round(4 * Math.sqrt(1 - i * i / 175)); px('#ffe27a', q + i, b + e); px('#ffe27a', q + i, b - e); } });
        const im = Cast.draw(a.species, f, blink, s.mode === 'walk'), tp = Y + 1 - Cast.foot; if (s.flip) { g.save(); g.translate(X + 24, tp); g.scale(-1, 1); g.drawImage(im, 0, 0); g.restore(); } else g.drawImage(im, X - 24, tp);
        Art.on(g, () => { if (s.mode === 'drink') Art.clutter.mug(X + 9, Y - 6 - fl(t) % 2 * 3, '#5a9ac0'); if (s.mode === 'read') { px('#2b2438', X - 8, Y - 14, 17, 9); px('#fbf6e6', X - 7, Y - 13, 7, 7); px('#fbf6e6', X + 1, Y - 13, 7, 7); px('#4f6583', X - 8, Y - 6, 17, 1); } if (s.mode === 'tea') Art.clutter.mug(X + 9, Y - 14, '#f4c9d0'); if (s.mode === 'snack') { box(X + (s.flip ? -17 : 8), Y - 14, 9, 11, '#e8743a'); px('#ffe27a', X + (s.flip ? -15 : 10), Y - 10, 5, 3); } }); }]);
      if (['eat', 'tea'].includes(s.mode)) list.push([s.y + 1.6, () => at2(s.x, s.y + .85, s.mode === 'eat' ? 17 : 13, (q, b) => { if (s.mode === 'eat') { box(q - 9, b - 4, 18, 8, '#b8382e'); px('#fbf6e6', q - 7, b - 3, 7, 4); px('#6fae4a', q + 1, b - 3, 3, 3); px('#f2a93a', q + 4, b - 3, 3, 3); px('#d1404a', q - 4, b - 2); } else { box(q - 7, b - 1, 13, 4, '#fbf6e6'); tri(q - 5, b - 7, 9, 6, '#f7c9d0'); ell(q, b - 8, 1.8, 1.8, '#d1404a', 1); } })]);
      hits.push([rect(X - 15, Y - 42, 30, 44), { agent: a.id }]);
      front[a.status === 'waiting' ? 'unshift' : 'push'](() => { const x = X, y = Y - 45, q = fl(t / 4 + s.seed), mates = S.agents.filter(b => b.projectId === a.projectId && !['idle', 'waiting'].includes(b.status));
        if (a.status === 'waiting') bubble('老闆，這個要你批', x, y + fl(t * 3) % 2, true); else if (hover?.agent === a.id || sel === a.id) bubble(`${a.name}（${a.title}）${a.status !== 'idle' && a.doing ? ' ' + a.doing : ''}`, x, y); else if (work && (mates.length < 2 ? fl(t / 4) % 2 : mates[fl(t / 4) % mates.length].id === a.id)) bubble(plain(a.doing), x, y);
        else if (duo[a.id] != null) { if (duo[a.id]) bubble(duo[a.id], x, y); }
        else if ((s.mode === 'chat' && fl(t / 4 + s.x * 2) % 3 === 0) || (['stroll', 'tea', 'fish', 'pong'].includes(s.mode) && q % 4 === 0)) { const m = (S.lines || []).filter(l => l.agentId === a.id); const e = TALK[sea]; const z = q + fl(s.seed * 97); bubble(z % 5 < 2 ? e[z % e.length] : m.length && z % 5 < 4 ? m[z % m.length].text : LINES[z % LINES.length], x, y); }
        else if (s.mode === 'snack' && q % 2) bubble([...sim.values()].filter(e => e.mode === 'snack').length > 1 ? '那包是我的' : '最後一包', x, y); else if (s.mode === 'roomba') bubble('出發', x, y); else if (s.mode === 'read' && q % 4 === 0) bubble(['噓', '這頁看過了', '原來兇手是他'][fl(q / 4) % 3], x, y); else if (s.mode === 'slump' && q % 3 === 0) bubble('加班…', x, y); else if (slow) bubble('Z z z'.slice(0, 1 + fl(t) % 3 * 2), x + 8, y); else if (s.mode === 'game' && q % 2) bubble('差一點', x, y); else if (s.mode === 'daze' && q % 4 === 0) bubble('…', x, y); });
    }
    list.push([PT.bot - .02, () => { shadow(bot.x, PT.bot + .05, 10, 3); at2(bot.x, PT.bot, 0, (a, b) => { ell(a, b - 1, 9, 4.5, '#4b5468'); ell(a, b - 3, 8, 3.6, '#8a95a8'); px(fl(t * 2) % 2 ? '#7ff0c8' : '#2f6a58', a - 1, b - 5, 3, 1); }); }]);
    if ([...sim.values()].filter(e => e.mode === 'pong').length > 1) { const [gx, y, w] = PT.pong; list.push([y + 1.75, () => { const q = (t * .9) % 2, u = q < 1 ? q : 2 - q; at2(gx + .1 + u * (w - .2), y + .85, 15 + Math.abs(Math.sin(u * 6.283)) * 9, (a, b) => { px('#1a1626', a - 1, b - 1, 4, 4); px('#fff', a, b, 2, 2); }); }]); } // 桌球
    if (party) { const [ix, iy, iw] = PT.island, cx = ix + iw / 2; list.push([iy + 1.2, () => at2(cx, iy + .7, 17, (a, b) => { ell(a, b, 14, 6, '#fbf6e6'); box(a - 11, b - 12, 22, 12, '#f4c9d0'); px('#fffaf0', a - 10, b - 12, 20, 4); for (const q of [-7, 0, 6]) { px('#5fb0d8', a + q, b - 18, 2, 6); px(fl(t * 8) % 2 ? '#ffd23c' : '#ff9a3c', a + q, b - 20, 2, 2); } })]); const [a, b] = P(cx, iy - 2), w = party.why; front.push(() => bubble(w, a, b - 50)); list.push([999, () => Art.on(g, () => { for (let i = 0; i < 60; i++) px(['#f2bd2e', '#e84a4a', '#5fb0d8', '#a98ad8', '#7cc06a'][i % 5], a - 70 + (i * 47 + Math.sin(t + i) * 5) % 140, b - 30 + (t * 18 + i * 17) % 110, 2, 2); })]); }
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
    const st = cv.parentElement, d = dpr(), sw = st.clientWidth * d, sh = st.clientHeight * d, ext = more(), mw = BW * U + RIM * 2, mh = (BH + EXT * ext) * U + RIM * 2, q = Math.min(sw / mw, sh / mh), f = Math.floor(q), k0 = q < 1 ? q : q < 2 ? Math.floor(q * 4) / 4 : q - f >= .5 ? f + .5 : f;
    const old = [W, H, scale], mid = [(st.scrollLeft + st.clientWidth / 2) / scale / W, (st.scrollTop + st.clientHeight / 2) / scale / H]; W = Math.floor(sw / k0 + .001); H = Math.floor(sh / k0 + .001); W = Math.max(mw, Math.min(W, Math.round(H * 2))); H = Math.max(mh, Math.min(H, Math.round(W * 1.35 + ext * EXT * U)));
    N = (W - RIM * 2) / U; HM = (H - RIM * 2) / U;
    base = k0 / d; scale = zoom > base * 1.01 ? Math.min(most(), zoom) : base; k = scale * d; cv.width = Math.round(W * k); cv.height = Math.round(H * k); cv.style.width = cv.width / d + 'px'; cv.style.height = cv.height / d + 'px'; cv.style.left = Math.max(0, Math.floor((st.clientWidth - cv.width / d) / 2)) + 'px'; cv.style.top = Math.max(0, Math.floor((st.clientHeight - cv.height / d) / 2)) + 'px'; buf.width = W; buf.height = H; o = cv.getContext('2d');
    if (old[2] !== scale || old[0] !== W || old[1] !== H) { st.scrollLeft = mid[0] * W * scale - st.clientWidth / 2; st.scrollTop = mid[1] * H * scale - st.clientHeight / 2; }
  }
  const setZoom = z => { z = z && Math.max(base, Math.min(most(), z)); if (z === zoom) return; zoom = z; view = ''; need = true; };
  function frame(ms) { if (ms - last > 50 && (!still || need || ms - last > 1000)) { const dt = Math.min(.2, (ms - last) / 1000); last = ms; need = false; const v = [cv.parentElement.clientWidth, cv.parentElement.clientHeight, dpr(), more(), zoom].join(); if (cv.parentElement.clientWidth && cv.parentElement.clientHeight) { if (v !== view) { view = v; size(); } layout(); step(dt); draw(ms / 1000); } } requestAnimationFrame(frame); }
  const at = e => { const r = cv.getBoundingClientRect(), x = (e.clientX - r.left) * W / r.width, y = (e.clientY - r.top) * W / r.width; for (let i = hits.length - 1; i >= 0; i--) if (hits[i][0](x, y)) return hits[i][1]; return null; };
  return {
    init(c, cb) { cv = c; onPick = cb; buf = Art.make(W, H); big = Art.make(1, 1); c.addEventListener('pointerdown', e => { const st = c.parentElement; if (e.pointerType === 'mouse' && e.button === 0) drag = { x: e.clientX, y: e.clientY, l: st.scrollLeft, t: st.scrollTop, on: false }; }); window.addEventListener('pointermove', e => { if (!drag) return; const st = c.parentElement, dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (!drag.on && Math.hypot(dx, dy) < 5) return; drag.on = true; st.scrollLeft = drag.l - dx; st.scrollTop = drag.t - dy; }); window.addEventListener('pointerup', e => { if (drag && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) >= 5) { const st = c.parentElement; drag.on = true; st.scrollLeft = drag.l - e.clientX + drag.x; st.scrollTop = drag.t - e.clientY + drag.y; } if (drag?.on) { moved = true; setTimeout(() => moved = false, 0); } drag = null; });
      c.parentElement.addEventListener('wheel', e => { if (!e.ctrlKey) return; e.preventDefault(); setZoom(scale * (e.deltaY < 0 ? 1.15 : .87)); }, { passive: false }); c.addEventListener('mousemove', e => { hover = at(e); c.style.cursor = hover ? 'pointer' : ''; need = true; }); c.addEventListener('mouseleave', () => hover = null); c.addEventListener('click', e => { if (moved) return; const h = at(e); sel = h?.agent || null; need = true; if (h) onPick(h); }); requestAnimationFrame(frame); },
    set(s) { S = s; need = true; }, select(i) { sel = i; need = true; },
    icon(c, sp) { c.width = 48; c.height = 56; c.getContext('2d').drawImage(Cast.draw(sp), 0, 4 - 8); }, refresh() { need = true; }, zoomBy(f) { setZoom(scale * f); }, zoomFit() { setZoom(0); }, debug: { sim, party: () => { nextParty = 0; }, go, seat, check() { const bad = [], all = Object.entries(PT.spot).flatMap(([k, l]) => l.map(q => [k, ...q])).concat(S.agents.map(a => { const h = seat(a); return [a.name, h.x, h.y]; }), [['bot', bot.x, PT.bot]]); for (const [n, x, y] of all) { const r = route(...PT.desk, x, y); if (!r) bad.push(n + ' 走不到'); else { const p = r.at(-2), d = Math.hypot(p[0] - x, p[1] - y); if (d > 1.5) bad.push(n + ' 最後一步太遠 ' + d.toFixed(1)); } if (x < .5 || y < F || x > N - .5 || y > HM) bad.push(n + ' 在外面'); } return bad; } },
  };
})();
