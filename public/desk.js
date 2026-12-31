// 右邊最上面那一小段場景，每個分頁一個：Iris 的桌子、老闆的桌子、任務板、員工排排站
const Desk = (() => {
  const cv = document.querySelector('#desk'), still = matchMedia('(prefers-reduced-motion: reduce)'), H = 54; let v = { tab: 'chat', busy: false, pile: 0, tasks: [], staff: [] };
  const rnd = n => { const x = Math.sin(n * 91.7 + 47.3) * 43758.5453; return x - Math.floor(x); };
  const wall = (R, W, a, b, dot) => { R(a, 0, 0, W, H); for (let x = 0; x < W; x += 12) { R(b, x, 0, 6, H); R(dot, x + 8, 6 + (x / 12 % 2) * 8, 2, 2); R(dot, x + 8, 24 + (x / 12 % 2) * 8, 2, 2); } R('#2b1d1a', 0, 0, W, 1); };
  const wood = (R, W) => { R('#7a4f35', 0, 36, W, 18); R('#a86c42', 0, 36, W, 2); for (let x = 4; x < W; x += 22) { R('#6a432d', x, 41, 16, 13); R('#8a5b3d', x + 1, 42, 14, 12); } };
  const table = (R, x, w) => { R('#2b1d1a', x - 1, 40, w + 2, 14); R('#c98a55', x, 41, w, 3); R('#a86c42', x, 44, w, 2); R('#7d4e31', x + 2, 46, w - 4, 8); R('#6f4630', x + 2, 46, w - 4, 1); };
  const now = () => performance.now() / 1000, actor = (g, look, who, i, x, y) => g.drawImage(Cast.draw(look, ...(still.matches ? [0, 0] : [now() * 1.6 + i, Cast.lid(now() + i * 1.3)]), false, undefined, '', '', 0, null, 'desk:' + who), x, y);
  const SCENE = {
    chat(g, R, W) { const { busy, pile } = v; wall(R, W, '#4a3550', '#543d5b', '#6b4f70'); wood(R, W);
    // 窗
    R('#2b1d1a', 5, 5, 34, 27); R('#8a5a3a', 6, 6, 32, 25); R('#1b2233', 8, 8, 28, 21); R('#2a3450', 8, 20, 28, 9);
    for (let i = 0; i < 9; i++) { const u = (now() / .6 + i) % 6; g.globalAlpha = still.matches || u > 2 ? 1 : 1 - .75 * Math.sin(u / 2 * Math.PI); R('#c9d6ee', 9 + Math.floor(rnd(i) * 25), 9 + Math.floor(rnd(i + 30) * 11), 1, 1); } g.globalAlpha = 1;
    R('#ffe9a8', 28, 10, 4, 5); R('#ffe9a8', 27, 11, 6, 3); R('#1b2233', 30, 10, 3, 3);
    R('#141a29', 8, 25, 9, 4); R('#141a29', 18, 23, 7, 6); R('#141a29', 26, 26, 10, 3); R('#ffd873', 20, 25, 1, 1); R('#ffd873', 11, 27, 1, 1); R('#8a5a3a', 21, 8, 2, 21); R('#a86c42', 5, 31, 34, 2);
    // 燈：在忙才亮
    const lx = 104; if (busy) { g.globalAlpha = .13; for (let i = 0; i < 5; i++) R('#ffe08a', lx - 8 - i * 3, 24 + i * 4, 18 + i * 6, 4); g.globalAlpha = 1; }
    // Iris，或正在單獨說話的員工
    actor(g, v.who || 'eyeball', 'iris:' + (v.who || 'eyeball'), 0, 49, busy && !still.matches ? -5 - Math.round(.5 + .5 * Math.sin(now() * 5)) : -5);
    // 桌
    R('#2b1d1a', 41, 40, 78, 14); R('#c98a55', 42, 41, 76, 3); R('#a86c42', 42, 44, 76, 2); R('#7d4e31', 44, 46, 72, 8); R('#6f4630', 44, 46, 72, 1); R('#8f5b39', 48, 49, 18, 5); R('#e2b04a', 56, 51, 3, 1); R('#8f5b39', 94, 49, 18, 5); R('#e2b04a', 102, 51, 3, 1);
    R('#2b1d1a', lx - 3, 39, 8, 2); R('#6c7689', lx, 28, 2, 11); R(busy ? '#ffd873' : '#4f7a68', lx - 5, 22, 12, 6); R(busy ? '#fff1c4' : '#5f8f7a', lx - 3, 20, 8, 2); if (busy) R('#fff1c4', lx - 4, 28, 10, 1);
    for (let i = 0; i < Math.min(pile, 6); i++) { R('#b9ae98', 45 + i % 2, 39 - i * 2, 12, 2); R('#fbf8ef', 45 + i % 2, 38 - i * 2, 12, 1); }
    if (v.who && v.who !== 'eyeball') return; // 名牌是 Iris 的，別人坐這裡時不放
    R('#2b1d1a', 69, 44, 24, 10); R('#e2b04a', 70, 45, 22, 8); g.fillStyle = '#3a2618'; const L = ['111 110 111 011', ' 1  1 1  1  1  ', ' 1  110  1   1 ', ' 1  1 1  1    1', '111 1 1 111 110']; L.forEach((r, y) => [...r].forEach((c, x) => c === '1' && g.fillRect(73 + x, 46 + y, 1, 1)));
    },
    decide(g, R, W) { wall(R, W, '#5a2f35', '#65363c', '#7b464b'); wood(R, W); const n = Math.min(v.pile, 9);
      R('#2b1d1a', 5, 5, 34, 26); R('#c98a55', 6, 6, 32, 24); R('#f3b765', 8, 8, 28, 20); R('#d8705a', 8, 18, 28, 5); R('#6b4468', 8, 22, 28, 6); R('#ffe9a8', 19, 14, 6, 5); // 掛畫
      actor(g, 'boss', 'boss', 0, 49, -5); table(R, 42, 118);
      R('#2b1d1a', 97, 36, 24, 5); R('#6c7689', 98, 37, 22, 3); for (let i = 0; i < n; i++) { R('#b9ae98', 99 + i % 2, 35 - i * 2, 18, 2); R('#fbf8ef', 99 + i % 2, 34 - i * 2, 18, 1); } if (n) { R('#b5341f', 110, 34 - (n - 1) * 2, 4, 1); }
      if (n) { R('#2b1d1a', 131, 30, 6, 10); R('#8f5b39', 132, 27, 4, 8); R('#b5341f', 130, 38, 8, 2); } else { R('#fbf8ef', 128, 33, 10, 7); R('#cdbcc4', 128, 38, 10, 2); R('#fbf8ef', 138, 34, 3, 4); R('#5a2f35', 138, 35, 2, 2); R('#7a4f35', 129, 33, 8, 1); if (!still.matches) { for (let i = 0; i < 4; i++) { const u = (now() * .6 + i / 4) % 1; g.globalAlpha = Math.sin(u * Math.PI); R('#e9dfe2', 130 + i * 2 + Math.round(Math.sin(u * 7 + i) * 1.3), 30 - Math.round(u * 11), 1, 3); } g.globalAlpha = 1; } } }, // 有件放印章，沒件放熱茶
    tasks(g, R, W) { wall(R, W, '#33473f', '#3a5047', '#4c665b'); R('#7a4f35', 0, 48, W, 6); R('#a86c42', 0, 48, W, 1);
      const w = Math.min(W - 104, 220); R('#2b1d1a', 5, 4, w + 2, 41); R('#8a5a3a', 6, 5, w, 39); R('#c79a62', 9, 8, w - 6, 33); for (let i = 0; i < 60; i++) R(i % 2 ? '#b5864f' : '#d9b07a', 10 + Math.floor(rnd(i) * (w - 9)), 9 + Math.floor(rnd(i + 70) * 31), 1, 1);
      const C = { q: '#ffe08a', d: '#a9d3a2', w: '#fbf8ef', p: '#c9cfda' }, max = Math.floor((w - 10) / 17) * 2; v.tasks.slice(-max).forEach((t, i) => { const x = 12 + Math.floor(i / 2) * 17, y = 10 + (i % 2) * 16; R('#8f6a3d', x + 1, y + 1, 13, 13); R(C[t] || C.w, x, y, 13, 13); R('#b5341f', x + 6, y - 1, 2, 2); for (let l = 0; l < 3; l++) R('#8c8574', x + 2, y + 4 + l * 3, 9 - Math.floor(rnd(i * 5 + l) * 5), 1); if (t === 'd') { R('#2f6b46', x + 8, y + 9, 1, 2); R('#2f6b46', x + 9, y + 10, 1, 1); R('#2f6b46', x + 10, y + 8, 1, 2); } }); },
    staff(g, R, W) { wall(R, W, '#34435e', '#3b4c69', '#50638a'); R('#8b94a3', 0, 45, W, 9); R('#a9b1bd', 0, 45, W, 1); for (let x = 0; x < W; x += 18) R('#7b8493', x, 46, 1, 8);
      const n = Math.max(1, Math.min(v.staff.length, Math.floor(W / 24))), step = n > 1 ? Math.min(46, (W - 48) / (n - 1)) : 0, x0 = Math.round((W - 48 - step * (n - 1)) / 2); v.staff.slice(0, n).forEach((a, i) => { const x = Math.round(x0 + i * step), on = a.status !== 'idle'; g.globalAlpha = .25; R('#000', x + 12, 49, 24, 2); g.globalAlpha = 1; actor(g, a.species, a.id, i, x, 51 - Cast.foot - (on && !still.matches ? Math.round(.5 + .5 * Math.sin(now() * 6 + i)) : 0)); }); },
  };
  function paint() {
    const W = Math.ceil(cv.clientWidth / 2); if (!W) return; if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const g = cv.getContext('2d'); Cast.live(!still.matches); try { SCENE[v.tab](g, (c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); }, W); } finally { Cast.live(false); }
  }
  setInterval(() => { if (document.hidden || still.matches || !cv.clientWidth) return; paint(); }, 33);
  new ResizeObserver(paint).observe(cv);
  // 頭像：只取臉，背後襯一塊底色
  const face = (sp, bg) => { const c = document.createElement('canvas'); c.width = c.height = 40; c.className = 'face'; c.setAttribute('aria-hidden', 'true'); const g = c.getContext('2d'); g.fillStyle = bg; g.fillRect(0, 0, 40, 40); g.drawImage(Cast.draw(sp), -4, -8); return c; };
  return { face, set(o) { v = o; paint(); } };
})();
