// 最上面那條：像素夜空、Iris 的眼球，還有桌面程式的視窗按鈕
(() => {
  const bar = document.querySelector('header'), sky = document.querySelector('#sky'), eye = document.querySelector('#eye'), host = window.chrome?.webview, still = matchMedia('(prefers-reduced-motion: reduce)');
  const rnd = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const PX = 2; let tick = 0;
  function paint() {
    const w = Math.ceil(bar.clientWidth / PX), h = Math.ceil(bar.clientHeight / PX); if (!w || !h) return; if (sky.width !== w || sky.height !== h) { sky.width = w; sky.height = h; }
    const g = sky.getContext('2d'), R = (c, x, y, a, b) => { g.fillStyle = c; g.fillRect(x, y, a, b); };
    R('#1b2233', 0, 0, w, h); const b1 = Math.round(h * .4), b2 = Math.round(h * .72); R('#212a40', 0, b1, w, h); R('#2a3450', 0, b2, w, h);
    for (let x = 0; x < w; x += 2) { R('#212a40', x, b1 - 1, 1, 1); R('#2a3450', x + 1, b2 - 1, 1, 1); } // 色塊交界用網點
    const words = document.createRange(); words.selectNodeContents(document.querySelector('#status')); const textEnd = (words.getBoundingClientRect().right - bar.getBoundingClientRect().left) / PX + 4; // 字的後面不放星星，免得像標點
    for (let i = 0; i * 13 < w; i++) { const x = Math.floor(i * 13 + rnd(i) * 11), y = 2 + Math.floor(rnd(i + 90) * (x > 20 && x < textEnd ? 4 : h * .5)), k = Math.floor(rnd(i + 40) * 7), u = still.matches ? 3 : (performance.now() / 700 + k) % 7, dim = u < 1.6 ? Math.sin(u / 1.6 * Math.PI) : 0; g.globalAlpha = 1 - dim * .75; R(k % 3 ? '#a9b8d6' : '#fff1c4', x, y, 1, 1); g.globalAlpha = 1 - dim; if (k === 2) { R('#6f7fa3', x - 1, y, 1, 1); R('#6f7fa3', x + 1, y, 1, 1); R('#6f7fa3', x, y - 1, 1, 1); R('#6f7fa3', x, y + 1, 1, 1); } g.globalAlpha = 1; }
    const mx = Math.round(w * .62), my = 4; if (bar.clientWidth > 900) for (let y = 0; y < 13; y++) for (let x = 0; x < 13; x++) { const a = (x - 6) ** 2 + (y - 6) ** 2 <= 38, c = (x - 10) ** 2 + (y - 4) ** 2 <= 30; if (a && !c) R((x + y) % 7 === 3 && y > 5 ? '#e0c275' : '#ffe9a8', mx + x, my + y, 1, 1); }
    for (let x = -3, i = 0; x < w; i++) { const bw = 9 + Math.floor(rnd(i + 7) * 13), bh = 3 + Math.floor(rnd(i + 21) * 6), top = h - 1 - bh; R('#141a29', x, top, bw, bh); if (i % 3 === 0) R('#141a29', x + 2, top - 2, 2, 2); if (i % 4 === 1) for (let k = 0; k < 3; k++) R('#141a29', x + 2 + k, top - 1 - k, Math.max(1, bw - 4 - k * 2), 1); for (let c = x + 2; c < x + bw - 2; c += 4) if (bh > 4 && rnd(c + i * 3) > .5) R((Math.floor(tick / 9) + c) % 11 ? '#ffd873' : '#4a4a4a', c, top + 2, 2, 1); x += bw + 1; }
    R('#0f141f', 0, h - 1, w, 1);
  }
  const ART = ['................', 'p...wwwwwwww...p', 'pp.wwwwwwwwww.pp', 'pppwwwwwwwwwwppp', 'pppwwwwwwwwwwppp', '.ppwwwwwwwwwwpp.', '.pwwwwwwwwwwwwp.', '..wwwwwwwwwwww..', '..wwwwwwwwwwww..', '..wwwwwwwwwwww..', '...wwwwwwwwsw...', '...wwwwwwwwws...', '....wwwwwwww....', '.....wwwwww.....', '.....pp..pp.....', '....ppp..ppp....'];
  const IRIS = ['..gggg..', '.grrrrg.', 'grrkkrrg', 'grwkkrrg', 'grrkkrrg', 'grrkkrrg', '.grrrrg.', '..gggg..'], C = { p: '#8a5a92', w: '#f1e8ea', s: '#cdbcc4', g: '#e8b83a', r: '#d8543e', k: '#1a1626' };
  let lx = 0, ly = 0, lid = 0;
  function look() { const g = eye.getContext('2d'); g.clearRect(0, 0, 16, 16); const put = (rows, ox, oy) => rows.forEach((r, y) => [...r].forEach((c, x) => { if (C[c]) { g.fillStyle = C[c]; g.fillRect(x + ox, y + oy, 1, 1); } })); put(ART, 0, 0); put(IRIS, 4 + lx, 3 + ly); if (lid) for (let y = 1, end = 2 + lid; y <= end; y++) for (let x = 0; x < 16; x++) if (ART[y][x] === 'w' || ART[y][x] === 's') { g.fillStyle = y === end ? C.k : '#b796bb'; g.fillRect(x, y, 1, 1); } } // 眼皮 0–6，一列一列往下蓋
  addEventListener('pointermove', e => { const r = eye.getBoundingClientRect(), x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2, d = v => Math.abs(v) < 24 ? 0 : Math.sign(v); if (d(x) !== lx || d(y) !== ly) { lx = d(x); ly = d(y); look(); } });
  setInterval(() => { if (document.hidden || still.matches) return; tick = performance.now() / 700; paint(); }, 50);
  setInterval(() => { if (document.hidden || still.matches) return; const v = Math.round(Cast.lid(performance.now() / 1000) / Cast.LIDS * 6); if (v !== lid) { lid = v; look(); } }, 33);
  new ResizeObserver(paint).observe(bar); paint(); look(); eye.addEventListener('contextrestored', look);

  if (!host) return; // 用瀏覽器開時沒有視窗按鈕
  document.body.classList.add('desk'); const win = document.querySelector('#win'), max = document.querySelector('#winMax'); win.hidden = false;
  const act = el => host.postMessage(el.dataset.win); for (const b of win.children) b.onclick = () => act(b);
  bar.addEventListener('pointerdown', e => { if (e.button === 0 && !e.target.closest('button')) host.postMessage('drag'); });
  bar.addEventListener('contextmenu', e => { e.preventDefault(); if (!e.target.closest('button')) host.postMessage('menu'); });
  // 對話框開著時，視窗按鈕和拖曳照樣能用
  document.querySelector('#dlg').addEventListener('pointerdown', e => { if (e.target.id !== 'dlg' || e.button) return; const r = e.target.getBoundingClientRect(); if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) return; const b = [...win.children].find(x => { const q = x.getBoundingClientRect(); return e.clientX >= q.left && e.clientX < q.right && e.clientY >= q.top && e.clientY < q.bottom; }); if (b) act(b); else if (e.clientY < bar.getBoundingClientRect().bottom) host.postMessage('drag'); });
  host.addEventListener('message', e => { if (!['max', 'normal'].includes(e.data)) return; const big = e.data === 'max'; document.body.classList.toggle('big', big); max.title = big ? '還原' : '放大'; max.setAttribute('aria-label', max.title); }); host.postMessage('state');
})();
