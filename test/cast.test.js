// 背景畫好前「沿用上一張」：每個位置只能沿用自己的，而且不能倒退。以前共用一份，兩個 Iris 互相搶，眼珠就一直抽動
const test = require('node:test'), assert = require('node:assert/strict'), path = require('path');
function load() { // 假的畫布和背景執行緒；背景的回覆由測試決定何時、照什麼順序送到
  const queue = []; global.ImageData = class { constructor(w, h) { this.data = new Uint8ClampedArray(w * h * 4); } }; global.document = { createElement: () => ({ getContext: () => ({ putImageData() {}, fillRect() {} }) }) };
  global.Worker = class { postMessage(m) { queue.push(() => this.onmessage({ data: [m[0], ...(m.length > 2 ? [m[1]] : []), { key: m[0] }] })); } }; const f = path.join(__dirname, '../public/cast.js'); delete require.cache[require.resolve(f)]; return { Cast: require(f), queue };
}
const gazeOf = im => im.key?.split(',').slice(-2).join() ?? 'sync';

test('面板和辦公室的 Iris 各看各的，不會互搶', () => {
  const { Cast, queue } = load(), office = [], panel = []; Cast.live(true); const ask = (f, gaze, who) => Cast.draw('eyeball', f, 0, false, 'none', '', '', 0, gaze, who);
  for (let i = 0; i < 400; i++) { const f = i * .027; panel.push(ask(f + 1, null, 'desk')); office.push(ask(f, [3, -1], 'office')); while (queue.length > 3) queue.shift()(); }
  assert.ok(office.slice(5).some(im => im.key)); for (const im of office) assert.ok(['3,-1', 'sync'].includes(gazeOf(im)), '辦公室拿到別人的圖：' + im.key); for (const im of panel) assert.notEqual(gazeOf(im), '3,-1');
});

test('晚到的舊圖不會蓋掉新的，動作不會倒退', () => {
  const { Cast, queue } = load(); Cast.live(true); let last = -1, moved = 0, n = 7; const rnd = () => (n = n * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < 240; i++) { const im = Cast.draw('cat', i / 60, 0, false, 'none', '', '', 0, null, 'me'); if (im.key) { const f = +im.key.split(',')[1]; assert.ok(f >= last, `倒退：${last} → ${f}`); if (f > last) moved++; last = f; } while (queue.length > 5) queue.splice(Math.floor(rnd() * queue.length), 1)[0](); }
  assert.ok(moved > 20, '有在動');
});

test('換方向或沒說是誰，一律當場畫對', () => {
  const { Cast, queue } = load(); Cast.live(true); Cast.draw('cat', 0, 0, false, 'none', '', '', 0, null, 'me'); Cast.draw('cat', 1, 0, false, 'none', '', '', 0, null, 'me'); assert.equal(queue.length, 1);
  const front = Cast.slots.me.img; assert.notEqual(Cast.draw('cat', 1, 0, true, 'none', 'side', '', 0, null, 'me'), front); Cast.draw('owl', 1, 0, false, 'none'); assert.equal(queue.length, 1);
});

test('背景交出去的圖不能再拿來用：同一格要第二次也不能是空白', () => { // 以前交出去後把空白存起來，放久了角色會越閃越快、最後消失
  class Off { constructor(w, h) { this.width = w; this.height = h; this.ink = 0; } getContext() { return { putImageData: im => { this.ink = im.data.some(v => v) ? 1 : 0; }, fillRect: () => {} }; } transferToImageBitmap() { const r = { ink: this.ink }; this.ink = 0; return r; } }
  const out = [], box = { importScripts() {}, OffscreenCanvas: Off, ImageData: class { constructor(w, h) { this.data = new Uint8ClampedArray(w * h * 4); } }, postMessage: m => out.push(m[1]), Intl, console }; require('vm').runInNewContext(require('fs').readFileSync(path.join(__dirname, '../public/cast.js'), 'utf8'), box);
  for (let n = 0; n < 3; n++) for (const [blink, act] of [[0, 0], [5, 0], [0, 20]]) box.onmessage({ data: ['k' + blink + act, ['cat', 1, blink, false, 'none', '', '', act, null]] }); assert.equal(out.length, 9); out.forEach((im, i) => assert.equal(im?.ink, 1, `第 ${i + 1} 張是空白`));
});

test('換了一批重新開始後，上一批晚到的圖不能蓋掉新的', () => { // 顯示卡重置、人離職再來時，號碼如果從頭算，舊圖會因為號碼比較大而贏
  const { Cast, queue } = load(); Cast.live(true); const draw = f => Cast.draw('cat', f, 0, false, 'none', '', '', 0, null, 'me'); draw(1);
  for (let f = 2; f < 8; f++) draw(f); const late = queue.splice(0); assert.ok(late.length > 1); Cast.redo(); const now = draw(1); assert.ok(now); const at = Cast.slots.me.at; late.forEach(f => f()); assert.equal(Cast.slots.me.at, at); assert.ok(Cast.slots.me.img); Cast.live(false);
});
