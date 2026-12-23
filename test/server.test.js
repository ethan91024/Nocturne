// 開一個暫時的辦公室來測：來源檢查、輸入檢查、取消時機。不會呼叫 Claude。
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), { spawn, execFileSync } = require('child_process');
const PORT = 4897, top = fs.mkdtempSync(path.join(os.tmpdir(), 'office-srv-')), data = path.join(top, 'data'), src = path.join(top, 'src');
const g = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: src, stdio: 'pipe' });
const call = (p, { m = 'GET', h = {}, b } = {}) => new Promise((ok, no) => { const r = http.request({ host: '127.0.0.1', port: PORT, path: p, method: m, headers: { host: 'localhost:' + PORT, ...h } }, x => { let s = ''; x.on('data', d => { s += d; if (p === '/api/events') { ok({ c: x.statusCode, s }); r.destroy(); } }).on('end', () => ok({ c: x.statusCode, s })); }); r.on('error', no); r.end(b); });
let srv, T; const api = (n, b) => call('/api/' + n, { m: 'POST', h: T, b: typeof b === 'string' ? b : JSON.stringify(b) }), state = async () => JSON.parse((await call('/api/events')).s.slice(6));
test.before(async () => {
  fs.mkdirSync(src); g('init', '-qb', 'main'); fs.writeFileSync(path.join(src, 'a.txt'), 'a'); g('add', '-A'); g('commit', '-qm', 'i');
  fs.mkdirSync(data); fs.writeFileSync(path.join(data, 'state.json'), JSON.stringify({ projects: [{ id: 'p1', name: 'x', path: src, testCommands: [] }], tasks: [{ id: 't1', projectId: 'p1', title: 'x', brief: '', stage: 'queued', feedback: [], steps: [], copy: path.join(data, 'copies', 't1') }], settings: { gossip: false } }));
  srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js'), '--tray'], { env: { ...process.env, USERPROFILE: top, OFFICE_WEB_PORT: PORT, OFFICE_DATA: data }, windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'] });
  await new Promise(r => srv.stdout.once('data', r)); T = { 'x-office-token': (await call('/')).s.match(/office-token" content="(\w+)/)[1] };
});
test.after(async () => { const end = new Promise(r => srv.once('exit', r)); srv.stdin.end(); await end; fs.rmSync(top, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); });
test('別的網頁拿不到頁面、狀態，也不能下指令', async () => {
  for (const h of [{ host: 'evil.test' }, { origin: 'http://localhost:3000' }, { 'sec-fetch-site': 'cross-site', 'sec-fetch-dest': 'empty' }, { 'sec-fetch-site': 'same-site' }]) for (const p of ['/', '/api/events']) assert.equal((await call(p, { h })).c, 403, p + JSON.stringify(h));
  assert.equal((await call('/api/chat', { m: 'POST', b: '{"text":"x"}' })).c, 403); assert.equal((await call('/hook', { m: 'POST', b: '{}' })).c, 403); assert.equal((await call('/', { h: { origin: 'http://localhost:' + PORT } })).c, 200);
  for (const p of ['/../server.js', '/data/state.json', '/%2e%2e/lib/guard.js']) assert.equal((await call(p)).c, 404);
});
test('格式不對的內容不收', async () => { for (const b of ['null', '1', '{', '{"text":{"a":1}}', '{"text":" "}']) assert.equal((await api('chat', b)).c, 400, b); assert.equal((await api('__proto__', {})).c, 404); assert.equal((await state()).chat.filter(c => c.from === 'boss').length, 0); });
test('複製專案途中取消，任務不會復活，副本會清掉', async () => {
  assert.equal((await state()).tasks[0].paused, true); assert.equal((await api('resume', { id: 't1' })).c, 200); await new Promise(r => setTimeout(r, 250)); assert.equal((await state()).tasks[0].stage, 'queued'); assert.equal((await api('cancel', { id: 't1' })).c, 200);
  await new Promise(r => setTimeout(r, 6000)); assert.equal((await state()).tasks[0].stage, 'cancelled'); assert.ok(!fs.existsSync(path.join(data, 'copies', 't1')));
});
test('上傳附檔：要有權杖、檢查內容、可拿掉，沒送出的不出現在狀態裡', async () => {
  const up = (n, b, h = T) => call('/api/upload', { m: 'POST', h: { ...h, 'x-file-name': encodeURIComponent(n) }, b }), dir = path.join(data, 'files');
  assert.equal((await up('a.txt', 'x', {})).c, 403); assert.equal((await up('.env', 'A=1')).c, 400); assert.equal((await up('a.txt', '')).c, 400); assert.equal(fs.readdirSync(dir).length, 0);
  const r = JSON.parse((await up('../../說明.txt', '內容')).s); assert.equal(r.name, '說明.txt'); assert.equal(fs.readFileSync(path.join(dir, r.id, '說明.txt'), 'utf8'), '內容'); assert.equal((await state()).files.length, 0);
  assert.equal((await call('/api/image/' + r.id, { h: T })).c, 404); const png = JSON.parse((await up('a.png', Buffer.from('\x89PNG\r\n\x1a\n1234', 'latin1'))).s); assert.equal((await call('/api/image/' + png.id, { h: T })).c, 200); assert.equal((await call('/api/image/' + png.id)).c, 403);
  assert.equal((await api('chat', { text: 'x', files: ['nope'] })).c, 400); assert.equal((await api('chat', { text: 'x', files: [{}] })).c, 400); assert.equal((await state()).chat.filter(c => c.from === 'boss').length, 0);
  for (const f of [r, png]) await api('dropFile', { id: f.id }); assert.equal(fs.readdirSync(dir).length, 0);
});
