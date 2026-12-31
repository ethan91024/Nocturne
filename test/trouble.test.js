// 平常測不到的意外：存檔失敗、做到一半被關掉、資料夾不見、電腦睡眠、事情多到超過上限
const { test, describe } = require('node:test'), CSC = 'C:/Windows/Microsoft.NET/Framework64/v4.0.30319/csc.exe', assert = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), { spawn, execFileSync } = require('child_process');
const snap = require('../lib/snap'), wait = ms => new Promise(r => setTimeout(r, ms));
const LEAD = { id: 'l1', name: 'Quill', species: 'owl', role: 'lead', title: '小組長', projectId: 'p1' }, IRIS = { id: 'manager', name: 'Iris', species: 'eyeball', role: 'manager', title: '大主管', projectId: null };
async function office(t, PORT, make, code = 'System.Threading.Thread.Sleep(20000);') { // 這裡的 claude 是一支只會等待的程式，不會連到真的 Claude
  const top = fs.mkdtempSync(path.join(os.tmpdir(), 'office-trouble-')), data = path.join(top, 'data'), src = path.join(top, 'src'), bin = path.join(top, '.local', 'bin'); for (const d of [data, src, bin]) fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(top, 'f.cs'), `class P{static void Main(){string bin=System.AppDomain.CurrentDomain.BaseDirectory;${code}}}`); execFileSync(CSC, ['/nologo', '/out:' + path.join(bin, 'claude.exe'), path.join(top, 'f.cs')], { stdio: 'pipe', windowsHide: true });
  const g = (...a) => execFileSync('git', ['-c', 'user.name=x', '-c', 'user.email=x@x', '-c', 'core.autocrlf=false', ...a], { cwd: src, stdio: 'pipe' }).toString().trim(), put = (f, s) => fs.writeFileSync(path.join(src, f), s), get = f => { try { return fs.readFileSync(path.join(src, f), 'utf8'); } catch { return null; } };
  g('init', '-q', '-b', 'main'); put('a.txt', '1\n2\n3\n'); put('b.txt', '原本\n'); g('add', '-A'); g('commit', '-qm', 'x');
  const file = path.join(data, 'state.json'), state = await make({ data, src, put, get, g }); fs.writeFileSync(file, JSON.stringify({ projects: [{ id: 'p1', name: 'x', path: src }], agents: [IRIS, LEAD], tasks: [], settings: { gossip: false }, ...state }));
  const call = (p, b, h = {}) => new Promise((ok, no) => { const r = http.request({ host: '127.0.0.1', port: PORT, path: p, method: b ? 'POST' : 'GET', headers: { host: 'localhost:' + PORT, ...h } }, x => { let s = ''; x.setEncoding('utf8').on('data', d => { s += d; if (p === '/api/events' && s.includes('\n\n')) { ok(JSON.parse(s.slice(6, s.indexOf('\n\n')))); r.destroy(); } }).on('end', () => ok(s)); }); r.on('error', no); r.end(b && JSON.stringify(b)); });
  let srv, T; const open = async () => { srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js'), '--tray'], { env: { ...process.env, USERPROFILE: top, OFFICE_WEB_PORT: PORT, OFFICE_DATA: data }, windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'] }); await new Promise(r => srv.stdout.once('data', r)); T = { 'x-office-token': (await call('/')).match(/office-token" content="(\w+)/)[1] }; };
  const crash = async () => { const end = new Promise(r => srv.once('exit', r)); srv.kill('SIGKILL'); await end; };
  t.after(async () => { if (srv && srv.exitCode === null && !srv.signalCode) { const end = new Promise(r => srv.once('exit', r)); srv.stdin.end(); await end; } await wait(300); fs.rmSync(top, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); });
  await open(); const view = () => call('/api/events'), until = async (f, why) => { for (let i = 0; i < 300; i++) { const v = await view(); if (f(v)) return v; await wait(100); } throw new Error('等太久：' + why); };
  return { data, file, open, crash, view, until, act: (n, b = {}) => call('/api/' + n, b, T), saved: () => JSON.parse(fs.readFileSync(file, 'utf8')), put, get, g, src };
}
const lines = (...l) => l.map(x => x + '\n').join('');

const ECHO = `var i=new System.IO.StreamReader(System.Console.OpenStandardInput(),System.Text.Encoding.UTF8);System.IO.File.WriteAllText(bin+"in.txt",i.ReadToEnd());System.Console.WriteLine("{\\"type\\":\\"result\\",\\"subtype\\":\\"success\\",\\"structured_output\\":{\\"reply\\":\\"ok\\",\\"asks\\":[],\\"relay\\":[],\\"assignments\\":[{\\"project_id\\":\\"gone\\",\\"title\\":\\"T1\\",\\"brief\\":\\"b\\",\\"report_only\\":false,\\"plan\\":\\"default\\",\\"max_members\\":1}]}}");`; // 把 Iris 收到的整段提示詞存下來
describe('意外', { concurrency: true, skip: !fs.existsSync(CSC) }, () => {
test('取消到一半被關掉：之後還原，老闆自己後來改的不能被蓋掉', async t => {
  const o = await office(t, 4881, async ({ data, src, put }) => { const dir = path.join(data, 'backup', 'aaaaaaa1'), { base } = await snap.begin(src, dir); snap.touch(src, dir, 'a.txt'); put('a.txt', lines(1, '員工', 3)); const mark = await snap.seal(src, dir); put('b.txt', '老闆後來改的\n'); put('c.txt', '老闆新增的\n');
    return { tasks: [{ id: 'aaaaaaa1', projectId: 'p1', title: 'x', brief: 'x', stage: 'cancelled', direct: true, copy: src, base, mark, branch: 'main', busy: true, steps: [], feedback: [], at: Date.now(), doneAt: Date.now() }] }; });
  const v = await o.until(v => v.tasks[0].files?.length, '要列出改到一半的檔案，老闆才有還原的按鈕可以按'); assert.deepEqual(v.tasks[0].files.map(f => f.f), ['a.txt']);
  assert.match(await o.act('restore', { id: 'aaaaaaa1' }), /ok/); assert.equal(o.get('a.txt'), lines(1, 2, 3)); assert.equal(o.get('b.txt'), '老闆後來改的\n'); assert.equal(o.get('c.txt'), '老闆新增的\n');
});
test('從頭做、還原時有檔案收不回來：要停下來說清楚，不能重新備份或標成已還原；關掉那個程式再按一次就好', async t => {
  const id = 'aaaaaaa7', o = await office(t, 4900, async ({ data, src, put }) => { const dir = path.join(data, 'backup', id), { base } = await snap.begin(src, dir); for (const f of ['a.txt', 'b.txt']) { snap.touch(src, dir, f); put(f, '員工\n'); } const mark = await snap.seal(src, dir);
    return { tasks: [{ id, projectId: 'p1', title: 'x', brief: 'x', stage: 'work', paused: true, direct: true, copy: src, base, mark, branch: 'main', steps: [{ title: 'x' }], feedback: [], at: Date.now() }] }; });
  const base = (await o.view()).tasks[0].base ?? o.saved().tasks[0].base, hold = () => { const p = spawn('powershell', ['-NoProfile', '-c', `$s=[IO.File]::Open('${path.join(o.src, 'b.txt')}','Open','Read','Read');'ok';[void][Console]::In.ReadLine();$s.Close()`], { windowsHide: true }); t.after(() => p.kill()); return new Promise(ok => p.stdout.once('data', () => ok(() => new Promise(r => { p.once('exit', r); p.stdin.end('\n'); })))); };
  let free = await hold(); assert.match(await o.act('redo', { id }), /b\.txt.*關掉/); await wait(400); let k = o.saved().tasks[0]; assert.deepEqual([k.stage, k.paused, k.base], ['work', true, base]); assert.equal(o.get('a.txt'), lines(1, 2, 3));
  await o.act('cancel', { id }); await o.until(v => !v.tasks[0].busy && v.tasks[0].stage === 'cancelled', '取消'); assert.match(await o.act('restore', { id }), /b\.txt.*關掉/); assert.ok(!o.saved().tasks[0].restored);
  await free(); assert.match(await o.act('restore', { id }), /ok/); assert.ok((await o.view()).tasks[0].restored, '分兩次收完也要算已還原'); assert.equal(o.get('b.txt'), '原本\n');
});
test('從頭做：老闆說過的話要留著，之前同意的計畫不算數，要重新看過', async t => {
  const id = 'aaaaaa12', o = await office(t, 4907, async ({ data, src, put }) => { const dir = path.join(data, 'backup', id), { base } = await snap.begin(src, dir); snap.touch(src, dir, 'a.txt'); put('a.txt', '員工\n'); const mark = await snap.seal(src, dir);
    return { tasks: [{ id, projectId: 'p1', title: 'x', brief: 'x', stage: 'work', paused: true, direct: true, approved: true, copy: src, base, mark, branch: 'main', steps: [{ title: 'x' }], feedback: ['老闆退回：字大一點', '老闆同意計畫時決定：名稱不能重複'], at: Date.now() }] }; });
  assert.match(await o.act('redo', { id }), /ok/); await wait(400); assert.deepEqual(o.saved().tasks[0].feedback, ['老闆退回：字大一點']); assert.equal(o.get('a.txt'), lines(1, 2, 3));
});
test('跟 Iris 說到一半被關掉：重開後要說沒回到，不能當作已經回過', async t => {
  const o = await office(t, 4882, () => ({})); await o.act('chat', { text: '幫我看報表' }); await o.until(v => v.managerBusy, '開始回'); await wait(700); await o.crash(); await o.open();
  const c = (await o.view()).chat, mine = c.find(x => x.from === 'boss'); assert.ok(!mine.seen, '還沒回的不能標成看過'); assert.equal(c.at(-1).from, 'manager'); assert.match(c.at(-1).text, /還沒回/);
});
test('存不進硬碟：告訴老闆，好了以後自己補存', async t => {
  const o = await office(t, 4883, () => ({})), tmp = o.file + '.tmp'; await wait(600); fs.mkdirSync(tmp); await o.act('settings', { maxTeam: 2 });
  await o.until(v => v.trouble, '畫面要說存不進去'); fs.rmdirSync(tmp); await o.until(v => !v.trouble, '好了要收掉提醒'); assert.equal(o.saved().settings.maxTeam, 2, '不用等下一次操作就要補存');
});
test('任務很多時，還沒結束的舊任務不能從畫面上消失', async t => {
  const T = (i, stage) => ({ id: 'b' + String(i).padStart(7, '0'), projectId: 'p1', title: 't' + i, brief: 'x', stage, direct: true, noBackup: true, steps: [], feedback: [], files: [], warnings: [], unsure: [], at: Date.now(), doneAt: Date.now() });
  const o = await office(t, 4898, () => ({ tasks: [T(0, 'delivery'), ...Array.from({ length: 80 }, (_, i) => T(i + 1, 'done'))] })), v = await o.view(); assert.equal(v.tasks[0].id, 'b0000000'); assert.ok(v.tasks.length <= 61); assert.equal(v.tasks.at(-1).title, 't80');
});
test('Claude 一直沒照格式回報：只看不改的自動再試一次，還是不行就用白話停下來', async t => {
  const o = await office(t, 4901, async () => ({ tasks: [{ id: 'aaaaaaa8', projectId: 'p1', title: 'x', brief: 'x', stage: 'queued', copy: '', steps: [], feedback: [], at: Date.now() }] }), `System.IO.File.AppendAllText(bin+"n.txt","x");System.Console.In.ReadToEnd();System.Console.WriteLine("{\\"type\\":\\"result\\",\\"subtype\\":\\"error_max_structured_output_retries\\",\\"is_error\\":true}");`);
  await o.act('resume', { id: 'aaaaaaa8' }); const v = await o.until(v => v.tasks[0].paused && v.tasks[0].note.includes('遇到問題'), '停下來'); assert.match(v.tasks[0].note, /沒有照格式回報。按「繼續」/); assert.doesNotMatch(v.tasks[0].note, /error_/);
  assert.equal(fs.readFileSync(path.join(o.src, '..', '.local', 'bin', 'n.txt'), 'utf8'), 'xx');
});
test('換了分支才還原：看內容不看分支名稱；這裡沒東西可收就不能標成已還原', async t => {
  const id = 'aaaaaaa9', o = await office(t, 4902, async ({ data, src, put, g }) => { const dir = path.join(data, 'backup', id), { base } = await snap.begin(src, dir); snap.touch(src, dir, 'a.txt'); put('a.txt', lines(1, '員工', 3)); const end = await snap.seal(src, dir); g('checkout', '-qb', 'feature'); g('commit', '-qam', '老闆自己提交'); g('checkout', '-q', 'main');
    return { tasks: [{ id, projectId: 'p1', title: 'x', brief: 'x', stage: 'done', direct: true, copy: src, base, mark: end, end, branch: 'main', files: [{ s: 'M', f: 'a.txt' }], steps: [], feedback: [], at: Date.now(), doneAt: Date.now() }] }; });
  await o.act('restore', { id }); let v = await o.view(); assert.match(v.chat.at(-1).text, /沒有東西可以收回.*切過去後/); assert.ok(!v.tasks[0].restored); o.g('checkout', '-q', 'feature'); assert.equal(o.get('a.txt'), lines(1, '員工', 3)); assert.match(await o.act('restore', { id }), /ok/); assert.equal(o.get('a.txt'), lines(1, 2, 3)); await o.until(v => v.tasks[0].restored, '標成已還原');
});
test('還原連 .gitignore 也收回時：露出來的資料庫要講，老闆的檔案不動，空資料夾收掉', async t => {
  const id = 'aaaaaaad', o = await office(t, 4906, async ({ data, src, put }) => { put('draft.txt', '老闆\n'); const dir = path.join(data, 'backup', id), { base } = await snap.begin(src, dir); for (const [f, x] of [['.gitignore', 'data/\n*.db\n'], ['src/deep/a.js', '1\n'], ['both/b.js', '1\n'], ['prisma/s.js', '1\n']]) { snap.touch(src, dir, f); fs.mkdirSync(path.dirname(path.join(src, f)), { recursive: true }); put(f, x); } fs.rmSync(path.join(src, 'draft.txt')); const end = await snap.seal(src, dir); put('prisma/dev.db', 'x'); fs.mkdirSync(path.join(src, 'data')); put('data/stock.db', 'x'); put('both/mine.txt', '老闆\n');
    return { tasks: [{ id, projectId: 'p1', title: 'x', brief: 'x', stage: 'done', direct: true, copy: src, base, mark: end, end, branch: 'main', files: [{ s: 'A', f: '.gitignore' }], steps: [], feedback: [], at: Date.now(), doneAt: Date.now() }] }; });
  await o.act('restore', { id }); const v = await o.view(), said = v.chat.at(-1).text; assert.ok(v.tasks[0].restored); assert.match(said, /不要選到：.*data\//); assert.match(said, /prisma\/dev\.db/); assert.doesNotMatch(said, /both|draft/); assert.equal(o.get('draft.txt'), '老闆\n'); assert.equal(o.get('data/stock.db'), 'x'); assert.equal(o.get('both/mine.txt'), '老闆\n'); assert.ok(!fs.existsSync(path.join(o.src, 'src')), '空資料夾要收掉');
});
test('還原只收到一部分不能標成已還原；驗收時老闆自己先捨棄了，任務要能收掉', async t => {
  const id = 'aaaaaaab', two = 'aaaaaaac', o = await office(t, 4903, async ({ data, src, put, g }) => { const make = async (id, f) => { const dir = path.join(data, 'backup', id), { base } = await snap.begin(src, dir); for (const x of f) { snap.touch(src, dir, x); put(x, '員工\n'); } return { id, projectId: 'p1', title: id, brief: 'x', direct: true, copy: src, base, end: await snap.seal(src, dir), branch: 'main', files: f.map(f => ({ s: 'M', f })), steps: [], feedback: [], at: Date.now() }; };
    const a = await make(id, ['a.txt', 'b.txt']); g('checkout', '-q', '--', 'a.txt'); put('c.txt', '老闆\n'); const c = await make(two, ['c.txt']); put('c.txt', '老闆\n'); return { tasks: [{ ...a, stage: 'done', doneAt: Date.now() }, { ...c, stage: 'delivery' }] }; });
  await o.act('restore', { id }); let v = await o.view(); assert.match(v.chat.at(-1).text, /已還原 1 個檔案.*有 1 個檔案在這裡本來就是/); assert.ok(!v.tasks[0].restored); assert.equal(o.get('b.txt'), '原本\n');
  await o.act('restore', { id: two }); v = await o.view(); assert.equal(v.tasks[1].stage, 'cancelled'); assert.ok(!v.tasks[1].restored); assert.equal(o.get('c.txt'), '老闆\n');
});
test('Iris 用選項問、老闆直接打字回：她要看得到題目；分派到不存在的專案要講', async t => {
  const o = await office(t, 4905, async () => ({ chat: [{ from: 'boss', text: '改報表', at: 1, seen: true }, { from: 'manager', text: '先確認一下', at: 2, asks: [{ question: '日期用哪種', multi: false, options: [{ label: '民國年', note: '' }, { label: '西元年', note: '' }] }] }] }), ECHO);
  await o.act('chat', { text: '就第一個' }); const v = await o.until(v => v.chat.some(c => /沒有分派出去/.test(c.text)), '說沒有分派'); assert.match(v.chat.at(-1).text, /T1.*找不到那個專案/); assert.equal(v.tasks.length, 0);
  const got = fs.readFileSync(path.join(o.src, '..', '.local', 'bin', 'in.txt'), 'utf8'); assert.match(got, /日期用哪種.*\(1\) 民國年、\(2\) 西元年/); assert.match(got, /【還沒回】老闆：就第一個/);
});
test('老闆說「第二個先做」：成果、計畫、提問列的事，Iris 都要看得到；太舊的不用', async t => {
  const k = (id, stage, more) => ({ id, projectId: 'p1', title: id, brief: 'x', stage, direct: true, steps: [], feedback: [], files: [], warnings: [], at: 1, ...more });
  const o = await office(t, 4908, async () => ({ tasks: [k('aaaaaa21', 'done', { doneAt: 1, unsure: ['很久以前的事'] }), k('aaaaaa22', 'done', { doneAt: 2, unsure: ['資料要自己備份', '刪除功能下一版要不要加'] }), k('aaaaaa26', 'done', { doneAt: 3, restored: true, unsure: ['收回的那版'] }), k('aaaaaa27', 'delivery', { clash: { why: ['x'], files: [] }, unsure: ['畫面藏起來的'] }), k('aaaaaa23', 'delivery', { unsure: ['匯出沒實測', ...Array(13).fill('湊數')] }), k('aaaaaa24', 'planReview', { draft: { understanding: 'x', assumptions: ['名稱不能重複'], steps: [], files: [], team: [] } }), k('aaaaaa25', 'question', { asks: [{ question: '日期用哪種', multi: false, options: [] }] })] }), ECHO);
  await o.act('chat', { text: '第二個先做' }); await o.until(v => v.chat.some(c => /沒有分派出去/.test(c.text)), '回完'); const got = fs.readFileSync(path.join(o.src, '..', '.local', 'bin', 'in.txt'), 'utf8');
  for (const x of [/\(1\) 資料要自己備份 \(2\) 刪除功能下一版要不要加/, /\(1\) 匯出沒實測/, /\(1\) 名稱不能重複/, /\(1\) 日期用哪種/, /還有 2 條沒列/, /aaaaaa26.*已還原/]) assert.match(got, x); assert.doesNotMatch(got, /很久以前的事|收回的那版|畫面藏起來的/);
});
test('老闆問進度：Iris 要知道做到哪一步，暫停時不能說正在做', async t => {
  const o = await office(t, 4910, async () => ({ tasks: [{ id: 'aaaaaa31', projectId: 'p1', title: '改報表', brief: 'x', stage: 'work', direct: true, paused: true, note: '你按了暫停', steps: [{ title: '改日期格式', done: true }, { title: '加上顏色', done: true, undone: true }, { title: '補測試' }, { title: '寫說明' }], feedback: [], files: [], at: 1 }] }), ECHO);
  await o.act('chat', { text: '進度如何' }); await o.until(v => v.chat.some(c => /沒有分派出去/.test(c.text)), '回完'); const got = fs.readFileSync(path.join(o.src, '..', '.local', 'bin', 'in.txt'), 'utf8').split('對話紀錄：')[0];
  assert.match(got, /暫停，你按了暫停\n  做完：改日期格式；還沒做：補測試、寫說明；老闆退回的：加上顏色/); assert.doesNotMatch(got, /正在做/);
});
test('沒有變就不重寫硬碟，畫面用不到的不送', async t => {
  const o = await office(t, 4904, async () => ({ tasks: [{ id: 'aaaaaa10', projectId: 'p1', title: 'x', brief: '交代', report: '報告', stage: 'done', direct: true, copy: 'x', files: [{ s: 'M', f: 'a' }], steps: [{ title: '步', instructions: 'i', done: true }], at: Date.now(), doneAt: Date.now() }] })); await wait(600);
  const v = (await o.view()).tasks[0], k = o.saved().tasks[0]; assert.deepEqual([v.report, v.files.length, v.steps[0].title, v.brief, v.steps[0].instructions], ['報告', 1, '步', undefined, undefined]); assert.deepEqual([k.brief, k.steps[0].instructions], ['交代', 'i']);
  const at = () => fs.statSync(o.file).mtimeMs, was = at(); for (let i = 0; i < 3; i++) { await o.act('watching', { on: true }); await wait(400); } assert.equal(at(), was, '沒有變卻重寫了'); await o.act('settings', { maxTeam: 2 }); await wait(600); assert.notEqual(at(), was); assert.equal(o.saved().settings.maxTeam, 2);
});
test('專案資料夾不見了：停下來說清楚，還是能取消和移除', async t => {
  const o = await office(t, 4899, ({ data }) => ({ tasks: [{ id: 'aaaaaaa1', projectId: 'p1', title: 'x', brief: 'x', stage: 'queued', paused: true, copy: path.join(data, 'copies', 'aaaaaaa1'), steps: [], feedback: [], at: Date.now() }] })); fs.renameSync(o.src, o.src + '2');
  await o.act('resume', { id: 'aaaaaaa1' }); const v = await o.until(v => v.tasks[0].paused, '要停下來'); assert.match(v.tasks[0].note, /找不到|不見/); assert.match(v.tasks[0].note, /資料夾/); await o.act('cancel', { id: 'aaaaaaa1' }); assert.match(await o.act('removeProject', { id: 'p1' }), /ok/);
});
});
test('電腦睡一晚醒來，不能把員工當成太久沒反應', () => {
  const { patience } = require('../lib/claude'); let now = 0, out = 0; const p = patience(1800e3, () => out++, () => now); for (let i = 0; i < 60; i++) { now += 1e4; p.tick(); } now += 8 * 36e5; p.tick(); assert.equal(out, 0, '睡著的時間不算'); for (let i = 0; i < 130; i++) { now += 1e4; p.tick(); } assert.equal(out, 1, '醒著真的沒反應還是要停'); p.stop();
});
