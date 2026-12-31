// 備份與還原遇到 Windows 上真的會發生的怪事：保留檔名、包在裡面的另一個 Git、檔案被別的程式開著
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path'), { execFileSync, spawn } = require('child_process'), snap = require('../lib/snap');
function setup(t) {
  const top = fs.mkdtempSync(path.join(os.tmpdir(), 'office-rescue-')), src = path.join(top, 'p'), dir = path.join(top, 'b'); t.after(() => fs.rmSync(top, { recursive: true, force: true, maxRetries: 8, retryDelay: 200 }));
  const at = f => path.join(src, f), put = (f, s) => { fs.mkdirSync(path.dirname(at(f)), { recursive: true }); fs.writeFileSync(at(f), s); }, get = f => { try { return fs.readFileSync(at(f), 'utf8'); } catch { return null; } };
  const repo = d => { for (const a of [['init', '-q'], ['add', '-A'], ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'i']]) execFileSync('git', a, { cwd: at(d), stdio: 'pipe' }); };
  for (const f of ['a.txt', 'b.txt', 'd/e.txt']) put(f, f); put('.gitignore', 'vendor/\n'); return { src, dir, at, put, get, repo };
}
const odd = p => '\\\\?\\' + p; // 一般寫法會被 Windows 當成裝置
function hold(t, file, share) { const p = spawn('powershell', ['-NoProfile', '-c', `$s=[IO.File]::Open('${file}','Open','Read','${share}');'ok';[void][Console]::In.ReadLine();$s.Close()`], { windowsHide: true }), over = new Promise(r => p.once('exit', r)); t.after(() => p.kill()); return { ready: new Promise(r => p.stdout.once('data', r)), end: () => { p.stdin.end('\n'); return over; } }; }

test('員工的指令留下叫 nul 的檔案：照樣能記錄和還原，檔案也收走', async t => {
  const { src, dir, at, put, get, repo } = setup(t); repo('.'); const { base } = await snap.begin(src, dir); put('a.txt', '改'); snap.shell(dir); fs.writeFileSync(odd(at('nul')), 'x'); fs.writeFileSync(odd(at('d\\NUL')), 'x');
  const end = await snap.seal(src, dir); assert.ok(!fs.readdirSync(src).includes('nul')); assert.ok(!fs.readdirSync(at('d')).includes('NUL')); const r = await snap.restore(src, dir, base, end); assert.equal(get('a.txt'), 'a.txt'); assert.deepEqual(r.stuck, []);
});
test('開工前就有的 nul 不會被刪，也不會讓備份失敗', async t => {
  const { src, dir, at, put, get, repo } = setup(t); repo('.'); fs.writeFileSync(odd(at('nul')), 'x'); const { base } = await snap.begin(src, dir); put('a.txt', '改'); snap.shell(dir); const end = await snap.seal(src, dir); assert.ok(fs.readdirSync(src).includes('nul')); await snap.restore(src, dir, base, end); assert.equal(get('a.txt'), 'a.txt');
});
for (const [name, sub] of [['沒被忽略', 'sub'], ['被忽略', 'vendor/lib']]) test(`專案裡包著另一個 Git（${name}）：員工用指令改的也還原得了，老闆中途新增的不會被刪`, async t => {
  const { src, dir, put, get, repo, at } = setup(t); repo('.'); put(sub + '/i.txt', '原本'); put(sub + '/gone.txt', '會被刪'); repo(sub); put(sub + '/draft.txt', '老闆沒提交的'); const { base, missed } = await snap.begin(src, dir); assert.equal(missed, 0);
  put(sub + '/i.txt', '員工'); put(sub + '/new.txt', '員工'); put(sub + '/draft.txt', '員工'); fs.rmSync(at(sub + '/gone.txt')); snap.shell(dir); const mark = await snap.seal(src, dir); assert.equal((await snap.loose(src, dir, base)).length, 3); assert.ok(snap.made(dir).includes(sub + '/new.txt'));
  put(sub + '/boss.txt', '老闆'); await snap.compare(src, dir, base, mark); snap.shell(dir); const end = await snap.seal(src, dir); const r = await snap.restore(src, dir, base, end);
  assert.deepEqual(['i.txt', 'gone.txt', 'draft.txt', 'new.txt', 'boss.txt'].map(f => get(sub + '/' + f)), ['原本', '會被刪', '老闆沒提交的', null, '老闆']); assert.deepEqual(r.stuck, []);
});
test('還原時有檔案被別的程式開著：其他照做、說出是哪個，關掉後再按一次就好', async t => {
  const { src, dir, at, put, get, repo } = setup(t); repo('.'); const { base } = await snap.begin(src, dir); for (const f of ['a.txt', 'b.txt', 'd/e.txt']) put(f, '改'); const end = await snap.seal(src, dir), h = hold(t, at('b.txt'), 'Read'); await h.ready;
  const r = await snap.restore(src, dir, base, end); assert.deepEqual(r.stuck, ['b.txt']); assert.deepEqual([get('a.txt'), get('d/e.txt')], ['a.txt', 'd/e.txt']); await h.end();
  const again = await snap.restore(src, dir, base, end); assert.deepEqual([again.stuck, again.kept], [[], []]); assert.equal(get('b.txt'), 'b.txt');
});
test('備份時檔案被鎖：只鎖一下會自己等，一直鎖著就用白話說是哪個檔案', async t => {
  const { src, dir, at, put, repo } = setup(t); repo('.'); put('l.txt', '1'); const h = hold(t, at('l.txt'), 'None'); await h.ready; await assert.rejects(snap.begin(src, dir), /「l\.txt」正被其他程式開著/); setTimeout(h.end, 500); assert.ok((await snap.begin(src, dir)).base);
});
