// 附檔過期清理：開門時就會清一次。不會呼叫 Claude。
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), { spawn } = require('child_process');
test('附檔 30 天後刪除，任務還在用的留著，沒送出的留一天', async () => {
  const PORT = 4895, top = fs.mkdtempSync(path.join(os.tmpdir(), 'office-tidy-')), D = path.join(top, 'files'), ago = d => Date.now() - d * 864e5;
  const f = (id, days, sent) => { fs.mkdirSync(path.join(D, id), { recursive: true }); fs.writeFileSync(path.join(D, id, 'a.txt'), 'x'); return { id, name: 'a.txt', size: 1, kind: 'text', at: ago(days), sent }; };
  const files = [f('00000001', 31, true), f('00000002', 31, true), f('00000003', 29, true), f('00000004', 2, false), f('00000005', .5, false), f('00000006', 31, true)]; f('0000000f', 0); fs.mkdirSync(path.join(D, '別的資料夾'));
  fs.writeFileSync(path.join(top, 'state.json'), JSON.stringify({ files, chat: [{ from: 'boss', text: 'x', at: 1, seen: true, files: ['00000001', '00000002', '00000003'] }], tasks: [{ id: 't', projectId: 'p', title: 'x', stage: 'delivery', refs: ['00000002'], steps: [] }], settings: { gossip: false } }));
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js'), '--tray'], { env: { ...process.env, USERPROFILE: top, OFFICE_WEB_PORT: PORT, OFFICE_DATA: top }, windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'] });
  try {
    await new Promise(r => srv.stdout.once('data', r)); assert.deepEqual(fs.readdirSync(D).sort(), ['00000002', '00000003', '00000005', '別的資料夾']);
    const s = await new Promise((ok, no) => http.get({ host: '127.0.0.1', port: PORT, path: '/api/events', headers: { host: 'localhost:' + PORT } }, r => { let b = ''; r.on('data', d => { b += d; if (b.includes('\n\n')) { ok(JSON.parse(b.slice(6))); r.destroy(); } }); }).on('error', no));
    assert.deepEqual(s.files.map(x => [x.id, !!x.gone]), [['00000001', true], ['00000002', false], ['00000003', false]]);
  } finally { const end = new Promise(r => srv.once('exit', r)); srv.stdin.end(); await end; fs.rmSync(top, { recursive: true, force: true, maxRetries: 15, retryDelay: 300 }); }
});
