// 做到一半停下來再接著做：額度用完、突然關掉、老闆中途改檔或切分支。用假的 Claude，不花額度。
const test = require('node:test'), { describe } = test, assert = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), { spawn, execFileSync } = require('child_process');
const snap = require('../lib/snap'), { failure, sweep, MARK } = require('../lib/claude');
const CSC = 'C:/Windows/Microsoft.NET/Framework64/v4.0.30319/csc.exe';
const alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
const wait = ms => new Promise(r => setTimeout(r, ms));
const till = async (f, why) => { for (let i = 0; i < 2400; i++) { if (f()) return; await wait(50); } throw new Error('等不到：' + why); }; // 等不到一定要報錯。默默往下走的話，要測的情況根本沒發生，測試還是會過

function repo(src) {
  fs.mkdirSync(src, { recursive: true }); const g = (...a) => execFileSync('git', a, { cwd: src, stdio: 'pipe' }).toString().trim(), put = (f, s) => { fs.mkdirSync(path.dirname(path.join(src, f)), { recursive: true }); fs.writeFileSync(path.join(src, f), s); }, get = f => { try { return fs.readFileSync(path.join(src, f), 'utf8'); } catch { return null; } };
  g('init', '-qb', 'main'); g('config', 'user.name', 't'); g('config', 'user.email', 't@t'); put('a.txt', '1\n2\n3\n4\n5\n6\n7\n8\n9\n'); put('b.txt', 'b\n'); put('.gitignore', 'docs/\n'); g('add', '-A'); g('commit', '-qm', 'i'); return { g, put, get };
}
const lines = (...c) => { const l = '123456789'.split(''); for (const [i, s] of c) l[i - 1] = s; return l.join('\n') + '\n'; };

test('老闆中途的修改算老闆的：差異看不到、還原也不蓋掉', async t => {
  const top = fs.mkdtempSync(path.join(os.tmpdir(), 'office-adopt-')), src = path.join(top, '專案 a'), dir = path.join(top, 'b'), { put, get } = repo(src); t.after(() => fs.rmSync(top, { recursive: true, force: true, maxRetries: 5 }));
  put('docs/x.md', '原本'); put('docs/y.md', '原本'); let { base } = await snap.begin(src, dir);
  for (const f of ['a.txt', 'new.txt', 'docs/y.md']) snap.touch(src, dir, f); put('a.txt', lines([2, '員工'])); put('new.txt', '員工\n'); put('docs/y.md', '員工'); const mark = await snap.seal(src, dir);
  put('a.txt', lines([2, '員工'], [8, '老闆'])); put('b.txt', '老闆\n'); put('mine.txt', '老闆\n'); put('docs/x.md', '老闆');
  const c = await snap.compare(src, dir, base, mark); assert.deepEqual([c.moved.sort(), c.both, c.loose], [['a.txt', 'b.txt', 'mine.txt'], ['a.txt'], ['docs/x.md']]);
  const r = await snap.adopt(src, dir, base, mark, c); assert.deepEqual(r.mixed, []); const end = await snap.seal(src, dir);
  assert.deepEqual([...(await snap.list(src, dir, r.base, end)).keys()].sort(), ['a.txt', 'new.txt']);
  await snap.restore(src, dir, r.base, end); assert.deepEqual([get('a.txt'), get('b.txt'), get('mine.txt'), get('new.txt'), get('docs/x.md'), get('docs/y.md')], [lines([8, '老闆']), '老闆\n', '老闆\n', null, '老闆', '原本']);
});
test('改到同一段分不開時，整個檔案當成老闆的，並列出來', async t => {
  const top = fs.mkdtempSync(path.join(os.tmpdir(), 'office-adopt-')), src = path.join(top, 'a'), dir = path.join(top, 'b'), { put, get } = repo(src); t.after(() => fs.rmSync(top, { recursive: true, force: true, maxRetries: 5 }));
  const { base } = await snap.begin(src, dir); put('a.txt', lines([5, '員工'])); put('new.txt', '員工\n'); const mark = await snap.seal(src, dir); put('a.txt', lines([5, '員工和老闆'])); put('new.txt', '員工\n老闆\n');
  const r = await snap.adopt(src, dir, base, mark, await snap.compare(src, dir, base, mark)); assert.deepEqual(r.mixed.sort(), ['a.txt', 'new.txt']);
  await snap.restore(src, dir, r.base, await snap.seal(src, dir)); assert.deepEqual([get('a.txt'), get('new.txt')], [lines([5, '員工和老闆']), '員工\n老闆\n']);
});
test('突然關掉：關掉前改的算員工的；之後改的算老闆的；指令改的分不出來就要問', async t => {
  const top = fs.mkdtempSync(path.join(os.tmpdir(), 'office-crash-')), src = path.join(top, 'a'), dir = path.join(top, 'b'), { put } = repo(src); t.after(() => fs.rmSync(top, { recursive: true, force: true, maxRetries: 5 }));
  const { base } = await snap.begin(src, dir), mark = await snap.seal(src, dir); put('b.txt', '員工\n'); const alive = Date.now(); await wait(3300); put('a.txt', '老闆\n');
  let c = await snap.compare(src, dir, base, mark, alive); assert.deepEqual([c.moved, c.both], [['a.txt'], []]); snap.shell(dir); c = await snap.compare(src, dir, base, mark, alive); assert.deepEqual([c.both, c.unsure], [['a.txt'], ['a.txt']]);
  fs.rmSync(path.join(dir, 'shell.txt')); await snap.seal(src, dir); snap.touch(src, dir, 'a.txt'); c = await snap.compare(src, dir, base, mark, alive); assert.deepEqual(c.unsure, ['a.txt']);
});
test('清理殘留：只收命令列裡有自己資料夾的程序', async () => {
  const mine = MARK(path.join(os.tmpdir(), 'office-sweep-' + process.pid)), run = x => spawn(process.execPath, ['-e', 'setTimeout(() => {}, 30000)', x], { stdio: 'ignore', windowsHide: true }), a = run(mine + '-own.json'), b = run('別的 Claude'); await wait(500);
  try { assert.equal(await sweep(mine, path.join(os.tmpdir(), 'office-none-' + process.pid), Date.now() - 60000), 0, '開門之後才開工的不能收'); assert.equal(await sweep(mine, path.join(os.tmpdir(), 'office-none-' + process.pid)), 1); await wait(300); assert.ok(a.exitCode !== null || a.signalCode); assert.ok(alive(b.pid)); } finally { a.kill(); b.kill(); }
});
test('停下來的原因說得清楚，員工寫的字不會誤判', () => {
  const at = Date.now() / 1000 + 3600, l = failure("You've hit your session limit · resets 3:45pm", { status: 'rejected', resetsAt: at });
  assert.equal(l.kind, 'limit'); assert.equal(l.until, at * 1000); assert.match(l.message, /額度用完了，預計 .+ 恢復/); assert.equal(failure('x', { status: 'allowed', resetsAt: at }).kind, undefined);
  assert.equal(failure('Login expired · Please run /login').kind, 'auth'); assert.equal(failure('API Error: Unable to connect to API (ECONNREFUSED)').kind, 'net'); assert.equal(failure('API Error: Repeated 529 Overloaded errors').kind, 'busy'); assert.equal(failure('程式錯誤').kind, undefined);
  for (const [x, kind, re] of [['OAuth access token has been revoked', 'auth', /重新登入/], ['This organization has been disabled.', 'auth', /登入/], ['API Error: 500 Internal server error', 'busy', /忙線/], ['API Error: Request timed out.', 'net', /網路/], ['Unable to connect to API: SSL certificate has expired', 'net', /網路/], ["You've hit your monthly spend limit · /usage-credits to raise it", 'limit', /額度/],
    ['Prompt is too long · automatic compaction failed', undefined, /拆小/], ["There's an issue with the selected model (claude-x). It may not exist or you may not have access to it.", undefined, /更新 Claude Code/], ["error: unknown option '--restricted'", undefined, /更新 Claude Code/], ['error_max_structured_output_retries', undefined, /照格式/], ['Failed to provide valid structured output after maximum retries', undefined, /照格式/], ['Something odd', undefined, /沒看過的錯誤：Something odd/]]) { const e = failure(x); assert.equal(e.kind, kind, x); assert.match(e.message, re, x); }
  assert.match(failure('some new wording', undefined, 'error_max_structured_output_retries').message, /照格式/);
});

test('記錄到一半員工停手：那份作廢，不留下痕跡；沒進 Git 的檔案撞到，算分不清並提醒', async t => {
  const src = fs.mkdtempSync(path.join(os.tmpdir(), 'office-void-')), dir = src + '-b'; t.after(() => { for (const d of [src, dir]) fs.rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); }); const { put, get } = repo(src);
  put('docs/k.md', '原本'); const { base } = await snap.begin(src, dir), mark = await snap.seal(src, dir), after = () => fs.readFileSync(path.join(dir, 'after.json'), 'utf8'), had = after();
  snap.shell(dir); put('docs/k.md', '員工'); put('b.txt', '老闆\n'); assert.equal(await snap.seal(src, dir, mark, undefined, { valid: () => false }), null); assert.equal(after(), had);
  const since = Date.now() + 20; await wait(60); put('docs/k.md', '老闆'); const end = await snap.seal(src, dir, mark, since, { valid: () => true }); assert.deepEqual(snap.held(dir).filter(f => f === 'docs/k.md'), ['docs/k.md']);
  const c = await snap.compare(src, dir, base, end); assert.ok(c.both.includes('docs/k.md')); const r = await snap.adopt(src, dir, base, end, c); assert.ok(r.mixed.includes('docs/k.md')); assert.ok(!snap.held(dir).includes('docs/k.md'), '講過就不用再問'); assert.equal(get('docs/k.md'), '老闆'); assert.equal(fs.readFileSync(path.join(dir, 'first', 'docs', 'k.md'), 'utf8'), '原本', '原本的內容要另外留著');
  let b = r.base, m = c.cur; for (let i = 0; i < 3; i++) { m = await snap.seal(src, dir, m, Date.now(), { hold: false }); await wait(30); put('docs/k.md', '一直在寫' + i); const x = await snap.compare(src, dir, b, m); assert.ok(x.loose.includes('docs/k.md')); assert.deepEqual(x.both, [], '一直在寫的紀錄檔不能每次都問'); if (i === 2) { const real = fs.copyFileSync; fs.copyFileSync = (from, to, ...a) => { real(from, to, ...a); if (/loose.docs.k\.md$/.test(to)) put('docs/k.md', '老闆又存一次'); }; t.after(() => { fs.copyFileSync = real; }); } b = (await snap.adopt(src, dir, b, m, x)).base; m = x.cur; }
  await snap.restore(src, dir, b, m); assert.equal(get('docs/k.md'), '老闆又存一次', '併到一半又存的，還原不能蓋掉');
});

// ── 整個流程 ──
// 被拒絕就不能寫，跟真的 Claude Code 一樣：停在原地等著被關掉。不理會照樣寫的話，電腦忙時會誤報
const FAKE = String.raw`const fs = require('fs'), path = require('path'), a = process.argv.slice(2), v = k => a[a.indexOf(k) + 1], schema = JSON.parse(v('--json-schema')), P = schema.properties, home = process.env.USERPROFILE, how = fs.readFileSync(path.join(home, 'how.txt'), 'utf8');
const make = s => s.enum ? s.enum[0] : s.type === 'string' ? '測試' : s.type === 'boolean' ? true : s.type === 'integer' ? 1 : s.type === 'array' ? [] : Object.fromEntries(Object.entries(s.properties).map(([k, x]) => [k, make(x)]));
const ids = [], edit = (f, cmd, soft) => new Promise(ok => { const tool_use_id = 'toolu_' + Math.random().toString(36).slice(2); ids.push(tool_use_id); const x = JSON.parse(fs.readFileSync(v('--settings'), 'utf8')).hooks.PreToolUse[0].hooks[0], p = require('child_process').spawn(x.command, x.args, { stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true }); let o = ''; p.stdout.on('data', d => o += d).on('end', () => { if (soft || !/"permissionDecision":"deny"/.test(o)) ok(o); else setTimeout(() => process.exit(1), 30000); }); p.stdin.end(JSON.stringify({ hook_event_name: 'PreToolUse', tool_use_id, tool_name: cmd ? 'Bash' : 'Edit', tool_input: cmd ? { command: cmd, description: '重新產生檔案' } : { file_path: path.join(process.cwd(), f), old_string: 'a', new_string: 'b' } })); });
let prompt = ''; process.stdin.on('data', d => prompt += d).on('end', async () => { const r = make(schema), say = o => console.log(JSON.stringify(o));
  const done = async () => { for (const i of ids.splice(0)) say({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: i, content: 'ok' }] } }); await new Promise(r => setTimeout(r, 300)); }; // 跟真的一樣：每個動作做完會回報，再過一下才交件
  const talk = v(a.includes('--resume') ? '--resume' : '--session-id'), box = path.join(home, '.claude', 'projects', 'x'), file = path.join(box, talk + '.jsonl'); if (a.includes('--resume') && !fs.existsSync(file)) { console.error('No conversation found with session ID: ' + talk); process.exit(1); }
  fs.mkdirSync(box, { recursive: true }); fs.appendFileSync(file, 'x'); fs.appendFileSync(path.join(home, 'talks.txt'), JSON.stringify([P.plan ? 'lead' : P.summary ? 'member' : 'manager', a.includes('--resume'), talk, /插話 (\w{8})」/.exec(v('--append-system-prompt'))[1], prompt.includes('現在是審查')]) + '\n');
  if (how === 'gate' && !(P.manual_tests && P.summary)) { const at = P.plan ? prompt.includes('現在是規劃') ? 'plan' : 'review' : 'final'; fs.writeFileSync(path.join(home, 'at-' + at), ''); for (let i = 0; i < 600 && !fs.existsSync(path.join(home, 'go-' + at)); i++) await new Promise(r => setTimeout(r, 50)); }
  if (how === 'read' && P.manual_tests && P.summary) { fs.writeFileSync(path.join(home, 'at-read'), ''); for (let i = 0; i < 600 && !fs.existsSync(path.join(home, 'go-read')); i++) await new Promise(r => setTimeout(r, 50)); }
  if (P.plan && prompt.includes('現在是規劃')) { fs.appendFileSync(path.join(home, 'plans.txt'), prompt + '\n=====\n'); if (how === 'ask' && !prompt.includes('老闆答')) return say({ type: 'result', structured_output: { plan: { ...r.plan, status: 'question', questions: [{ question: '含當天嗎', multi: false, options: [{ label: '含當天', note: '多一天' }, { label: '不含', note: '' }] }, { question: '哪些欄位', multi: true, options: [{ label: '姓名', note: '' }, { label: '電話', note: '' }] }] } }, usage: {} }); }
  if (P.plan) Object.assign(r.plan, { status: 'ready', team: [{ key: 'a', job: 'backend', existing_id: '' }], steps: how === 'two' ? [{ member: 'a', title: '第一步', instructions: 'x' }, { member: 'a', title: '第二步', instructions: 'x' }] : how === 'slow' && prompt.includes('已完成') ? [] : [{ member: 'a', title: '改檔案', instructions: 'x' }], ...(how === 'big' ? { small: false, files: ['a.txt'], understanding: prompt.includes('你上次排的計畫') && prompt.includes('改短一點') ? '第二版' : '第一版' } : {}) });
  if (P.plan && how === 'many') r.plan.versions = ['清單', '卡片', '表格'].map((name, i) => ({ name, note: '看起來不同', steps: i ? [{ member: 'a', title: '改版面', instructions: 'x' }] : [] }));
  if (how === 'two' && P.manual_tests && P.summary) { const one = prompt.includes('你這次只做：第一步'); fs.appendFileSync(path.join(home, 'prompts.txt'), prompt + '\n=====\n'); await edit('a.txt'); await edit('new.txt'); let s = fs.readFileSync('a.txt', 'utf8'); s = one ? s.replace('2\n', '一\n') : s.replace('8\n', '二\n'); fs.writeFileSync('a.txt', s); if (one) fs.writeFileSync('new.txt', '一\n'); }
  else if (how === 'many' && P.manual_tests && P.summary) { const k = /改成另一版「(.+?)」/.exec(prompt)?.[1]; if (k === '卡片') { fs.writeFileSync(path.join(home, 'at-card'), ''); for (let i = 0; i < 1200 && !fs.existsSync(path.join(home, 'go-card')); i++) await new Promise(r => setTimeout(r, 50)); } const own = { 卡片: 'card.txt', 表格: 'table.txt' }[k] || 'new.txt'; if (k === '卡片' && fs.existsSync(path.join(home, 'wild'))) { await edit('', 'node gen.js'); fs.writeFileSync(path.join(home, 'at-run'), ''); for (let i = 0; i < 1200 && !fs.existsSync(path.join(home, 'go-run')); i++) await new Promise(r => setTimeout(r, 50)); await done(); fs.writeFileSync(path.join(home, 'no.txt'), await edit('docs/k.md', '', true) + await edit('', 'npm install left-pad', true)); await edit('.gitignore'); fs.writeFileSync('.gitignore', 'tmp/\n'); } await edit('a.txt'); await edit(own); const l = fs.readFileSync('a.txt', 'utf8').split('\n'); l[1] = '員工' + (k || ''); fs.writeFileSync('a.txt', l.join('\n')); fs.writeFileSync(own, '員工\n'); }
  else if (how === 'loose' && P.manual_tests && P.summary) { await edit('docs/k.md'); fs.writeFileSync('docs/k.md', '員工'); }
  else if (P.manual_tests && P.summary) { fs.appendFileSync(path.join(home, 'prompts.txt'), prompt + '\n=====\n'); await edit('a.txt'); await edit('new.txt'); const s = fs.readFileSync('a.txt', 'utf8'); if (!s.includes('員工')) fs.writeFileSync('a.txt', s.replace('2\n', '員工\n')); fs.writeFileSync('new.txt', '員工\n');
    if (how === 'limit') { say({ type: 'rate_limit_event', rate_limit_info: { status: 'rejected', resetsAt: Math.floor(Date.now() / 1000) + 3600, rateLimitType: 'five_hour' } }); say({ type: 'result', subtype: 'success', is_error: true, result: "You've hit your session limit", usage: {} }); return; }
    if (how === 'slow') { fs.writeFileSync(path.join(home, 'pid.txt'), '1'); for (let i = 0; i < 100; i++) { const o = JSON.parse(await edit('a.txt')).hookSpecificOutput?.additionalContext; if (o) { fs.writeFileSync(path.join(home, 'heard.txt'), o); break; } await new Promise(r => setTimeout(r, 100)); } }
    if (how === 'report') { await done(); fs.writeFileSync(path.join(home, 'at-report'), ''); for (let i = 0; i < 600 && !fs.existsSync(path.join(home, 'go-report')); i++) await new Promise(r => setTimeout(r, 50)); }
    if (how === 'shell') { await edit('', 'node gen.js'); fs.writeFileSync('docs/k.md', '員工'); await done(); fs.writeFileSync(path.join(home, 'at-report'), ''); for (let i = 0; i < 600 && !fs.existsSync(path.join(home, 'go-report')); i++) await new Promise(r => setTimeout(r, 50)); const o = await edit('a.txt'); if (o.includes('deny')) return; await done(); fs.writeFileSync(path.join(home, 'at-end'), ''); for (let i = 0; i < 600 && !fs.existsSync(path.join(home, 'go-end')); i++) await new Promise(r => setTimeout(r, 50)); }
    if (how === 'again') { await edit('log.txt'); fs.writeFileSync('log.txt', '1\n'); await new Promise(r => setTimeout(r, 1000)); await done(); fs.writeFileSync(path.join(home, 'at-report'), ''); for (let i = 0; i < 600 && !fs.existsSync(path.join(home, 'go-report')); i++) await new Promise(r => setTimeout(r, 50)); const o = await edit('a.txt'); if (o.includes('deny')) return; fs.writeFileSync('a.txt', fs.readFileSync('a.txt', 'utf8').replace('5\n', '又改\n')); await done(); }
    if (how === 'late') await done(); if (how === 'late') fs.writeFileSync(path.join(home, 'pid.txt'), String(process.pid));
    if (how === 'hang') { fs.writeFileSync(path.join(home, 'pid.txt'), String(process.pid)); await new Promise(r => setTimeout(r, 60000)); } }
  say({ type: 'result', structured_output: r, usage: {} }); });`;
const caller = PORT => (p, b, h = {}) => new Promise((ok, no) => { const r = http.request({ host: '127.0.0.1', port: PORT, path: p, method: b ? 'POST' : 'GET', headers: { host: 'localhost:' + PORT, ...h } }, x => { let s = ''; x.setEncoding('utf8').on('data', d => { s += d; if (p === '/api/events' && s.includes('\n\n')) { ok(JSON.parse(s.slice(6, s.indexOf('\n\n')))); r.destroy(); } }).on('end', () => ok(s)); }); r.on('error', no); r.end(b && JSON.stringify(b)); });
async function office(t, PORT, env) {
  const call = caller(PORT);
  const top = fs.mkdtempSync(path.join(os.tmpdir(), 'office-resume-')), data = path.join(top, 'data'), bin = path.join(top, '.local', 'bin'), src = path.join(top, 'src'), { g, put, get } = repo(src); fs.mkdirSync(bin, { recursive: true }); fs.mkdirSync(data); fs.writeFileSync(path.join(top, 'fake.js'), FAKE);
  fs.writeFileSync(path.join(top, 'f.cs'), 'using System;using System.Diagnostics;using System.Linq;class P{static int Main(string[] a){var s=new ProcessStartInfo(@"' + process.execPath + '","\\"' + path.join(top, 'fake.js').replace(/\\/g, '\\\\') + '\\" "+string.Join(" ",a.Select(x=>"\\""+x.Replace("\\\\\\"","\\\\\\\\\\"").Replace("\\"","\\\\\\"")+"\\"").ToArray())){UseShellExecute=false};var p=Process.Start(s);p.WaitForExit();return p.ExitCode;}}');
  execFileSync(CSC, ['/nologo', '/out:' + path.join(bin, 'claude.exe'), path.join(top, 'f.cs')], { stdio: 'pipe', windowsHide: true });
  const how = s => fs.writeFileSync(path.join(top, 'how.txt'), s), prompts = () => fs.readFileSync(path.join(top, 'prompts.txt'), 'utf8').split('\n=====\n').filter(Boolean);
  const task = id => ({ id, projectId: 'p1', title: id, brief: 'x', stage: 'queued', paused: true, feedback: [], steps: [], copy: path.join(data, 'copies', id) });
  fs.writeFileSync(path.join(data, 'state.json'), JSON.stringify({ projects: [{ id: 'p1', name: 'x', path: src }], agents: [{ id: 'manager', name: 'Iris', species: 'eyeball', role: 'manager', title: '大主管', projectId: null }, { id: 'l1', name: 'Quill', species: 'owl', role: 'lead', title: '小組長', projectId: 'p1' }], tasks: ['aaaaaaa1', 'aaaaaaa2', 'aaaaaaa3'].map(task), settings: { gossip: false } }));
  let srv, T; const open = async () => { srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js'), '--tray'], { env: { ...process.env, USERPROFILE: top, OFFICE_WEB_PORT: PORT, OFFICE_DATA: data, OFFICE_WATCH: 400, ...env }, windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'] }); await new Promise(r => srv.stdout.once('data', r)); T = { 'x-office-token': (await call('/')).match(/office-token" content="(\w+)/)[1] }; };
  const crash = async () => { const end = new Promise(r => srv.once('exit', r)); srv.kill('SIGKILL'); await end; };
  t.after(async () => { if (srv && srv.exitCode === null && !srv.signalCode) { const end = new Promise(r => srv.once('exit', r)); srv.stdin.end(); await end; } await wait(300); fs.rmSync(top, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); });
  const see = async id => (await call('/api/events')).tasks.find(x => x.id === id), until = async (id, f) => { for (let i = 0; i < 900; i++) { const x = await see(id); /* 電腦忙時開工會很慢，等久一點 */ if (f(x)) return x; await wait(80); } throw new Error('等太久：' + JSON.stringify(await see(id))); }, act = (n, b) => call('/api/' + n, b, T); // 不要自動重試，老闆按一次就要成功
  return { data, top, how, prompts, open, crash, see, until, act, call, g, put, get, pid: async () => { let n; await till(() => { try { return n = +fs.readFileSync(path.join(top, 'pid.txt'), 'utf8'); } catch {} }, '員工開始寫檔'); return n; } };
}
describe('整個流程', { concurrency: 6, /* 全部一起跑會塞滿電腦，每一項都等不到 */ skip: !fs.existsSync(CSC) }, () => {
test('額度用完接著做；退回前老闆改了同一個檔案', async t => {
  const { how, prompts, open, until, act, g, put, get } = await office(t, 4893); let x; how('limit'); await open();
  // 1. 額度用完：停下來等老闆，半成品留著；中途改別的檔案，續做不用問
  await act('resume', { id: 'aaaaaaa1' }); x = await until('aaaaaaa1', x => x.paused && x.steps.length); assert.match(x.note, /額度用完了，預計/); assert.equal(get('new.txt'), '員工\n'); assert.equal(x.clash, undefined);
  put('b.txt', '老闆\n'); g('commit', '-qam', '老闆提交'); how('ok'); await act('resume', { id: 'aaaaaaa1' }); x = await until('aaaaaaa1', x => x.stage === 'delivery' || x.clash);
  assert.equal(x.clash, undefined, JSON.stringify(x.clash)); assert.ok(!x.files.some(f => f.f === 'b.txt'), '老闆改的不能算成員工的'); const p = prompts().at(-1); assert.match(p, /上次做到一半中斷了，當時已經改到：.*new\.txt/); assert.match(p, /不要改回去：.*b\.txt/);

  // 2. 退回修改前，老闆自己改了同一個檔案：先問；選接著做，老闆的留著，還原也不蓋掉
  put('a.txt', get('a.txt').replace('8\n', '老闆\n')); await act('reject', { id: 'aaaaaaa1', text: '再改' }); x = await until('aaaaaaa1', x => x.clash); assert.deepEqual(x.clash.files, ['a.txt']); assert.match(await act('resume', { id: 'aaaaaaa1' }), /待你決定/);
  await act('resume', { id: 'aaaaaaa1', keep: true }); await until('aaaaaaa1', x => x.stage === 'delivery'); await act('restore', { id: 'aaaaaaa1' }); assert.equal(get('a.txt'), lines([8, '老闆'])); assert.equal(get('b.txt'), '老闆\n'); assert.equal(get('new.txt'), null);
});
test('較大的修改先給老闆看計畫，同意才動工', async t => {
  const { how, prompts, open, see, until, act, g, put, get } = await office(t, 4892); let x; how('big'); await open(); await act('resume', { id: 'aaaaaaa1' });
  x = await until('aaaaaaa1', x => x.stage === 'planReview'); assert.equal(x.draft.understanding, '第一版'); assert.equal(g('status', '--porcelain'), ''); assert.throws(prompts);
  const b = { id: 'aaaaaaa2' }; await act('resume', b); await act('pause', b); assert.equal((await see(b.id)).note, '你按了暫停'); await act('resume', b); assert.equal((await see(b.id)).note, '', '排隊中按了繼續，不能還寫著暫停'); await act('pause', b);
  await act('planChange', { id: 'aaaaaaa1', text: '改短一點' }); x = await until('aaaaaaa1', x => x.stage === 'planReview' && x.draft.understanding === '第二版'); assert.equal(g('status', '--porcelain'), ''); put('b.txt', '老闆\n');
  await act('planOk', { id: 'aaaaaaa1' }); x = await until('aaaaaaa1', x => x.stage === 'delivery'); assert.deepEqual(x.files.map(f => f.f), ['a.txt', 'new.txt'], '等計畫時老闆改的不能算進來'); assert.ok(x.warnings.some(w => /計畫沒有列到.*new\.txt/.test(w) && !w.includes('a.txt'))); assert.match(await act('planOk', { id: 'aaaaaaa1' }), /已經處理過/);
  await act('reject', { id: 'aaaaaaa1', text: '再調一下' }); await until('aaaaaaa1', x => x.stage === 'planReview'); await act('planOk', { id: 'aaaaaaa1' }); x = await until('aaaaaaa1', x => x.stage === 'delivery'); assert.ok(!x.warnings.some(w => /計畫沒有列到/.test(w)), '退回前老闆看過的檔案不能再說沒列到');
  await act('accept', { id: 'aaaaaaa1' }); await act('settings', { planAsk: 'never' }); await act('resume', { id: 'aaaaaaa2' }); x = await until('aaaaaaa2', x => x.stage === 'delivery' || x.stage === 'planReview'); assert.equal(x.stage, 'delivery'); assert.equal(x.approved, undefined);
});
test('選項回答；做到一半插話；叫停重排', async t => {
  const { top, how, open, see, until, act, pid, call, get } = await office(t, 4891); let x; how('ask'); await open(); await act('resume', { id: 'aaaaaaa1' });
  x = await until('aaaaaaa1', x => x.stage === 'question'); assert.equal(x.asks[0].options[0].label, '含當天'); const plans = () => fs.readFileSync(path.join(top, 'plans.txt'), 'utf8').split('\n=====\n').filter(Boolean);
  assert.match(await act('answer', { id: 'aaaaaaa1', picks: [{ pick: [0] }, { pick: [] }] }), /還有問題沒回答/); assert.match(await act('answer', { id: 'aaaaaaa1', picks: [{ pick: [9] }, { other: 'x' }] }), /還有問題沒回答/); assert.match(await act('nudge', { id: 'aaaaaaa1', text: 'x' }), /待你決定/);
  how('slow'); await act('answer', { id: 'aaaaaaa1', picks: [{ pick: [0] }, { pick: [0, 1], other: '還有生日' }] }); await pid(); assert.match(plans().at(-1), /含當天嗎\n老闆答：含當天\n小組長問：哪些欄位\n老闆答：姓名；電話；還有生日/);
  await act('nudge', { id: 'aaaaaaa1', text: '電話要遮罩' }); x = await until('aaaaaaa1', x => x.stage === 'delivery'); assert.match(fs.readFileSync(path.join(top, 'heard.txt'), 'utf8'), /^插話 \w{8}：老闆剛剛說「電話要遮罩」/); assert.match(x.nudges[0].to, /\w/); assert.match(plans().at(-1), /已完成：改檔案[\s\S]*已經改到的檔案.*a\.txt/); assert.equal(x.steps.length, 1);
  await act('accept', { id: 'aaaaaaa1' }); fs.rmSync(path.join(top, 'pid.txt')); how('hang'); await act('resume', { id: 'aaaaaaa2' }); const run = await pid(); how('ok'); await act('nudge', { id: 'aaaaaaa2', text: '方向錯了', stop: true }); for (let i = 0; i < 80 && alive(run); i++) await wait(100); assert.ok(!alive(run));
  x = await until('aaaaaaa2', x => x.stage === 'delivery' || x.paused); assert.equal(x.stage, 'delivery', x.note); assert.match(plans().at(-1), /老闆中途插話：方向錯了[\s\S]*原本還沒做完：改檔案/); assert.match(get('new.txt'), /員工/);
});
test('做完後單獨退回一步，再放回來；老闆自己改的留著', async t => {
  const { how, prompts, open, until, act, put, get, g } = await office(t, 4890), id = 'aaaaaaa1', w = (a, b, c) => ['1', a, '3', '4', c, '6', '7', b, '9', ''].join('\n'); how('two'); await open(); await act('settings', { planAsk: 'never' }); await act('resume', { id });
  let x = await until(id, x => x.stage === 'delivery'); assert.deepEqual(x.steps.map(s => s.n), [2, 1]); assert.equal(get('a.txt'), w('一', '二', '5')); put('a.txt', w('一', '二', '老闆'));
  const undo = (n, back) => act('undoStep', { id, n, to: x.steps[n].to, back }); assert.match(await act('undoStep', { id, n: 0, to: 'x' }), /不能退回/);
  await undo(0); x = await until(id, x => !x.busy); assert.equal(get('a.txt'), w('2', '二', '老闆')); assert.equal(get('new.txt'), null); assert.ok(x.steps[0].undone); assert.deepEqual(x.files.map(f => f.f), ['a.txt']); assert.match(await undo(0), /不能退回/);
  await undo(0, true); x = await until(id, x => !x.busy); assert.equal(get('a.txt'), w('一', '二', '老闆')); assert.equal(get('new.txt'), '一\n'); assert.equal(x.files.length, 2);
  put('new.txt', '老闆重寫\n'); assert.match(await undo(0), /new\.txt.*分不開/); assert.equal(get('a.txt'), w('一', '二', '老闆')); put('new.txt', '一\n');
  await undo(0); how('ok'); await act('reject', { id, text: '再改' }); x = await until(id, x => x.stage === 'delivery' || x.clash); assert.deepEqual(x.clash?.files, ['a.txt'], '老闆改過同一個檔案要先問'); assert.ok(!prompts().some(p => p.includes('中斷了')), '第一次做不能說成中斷過'); await act('resume', { id, keep: true }); x = await until(id, x => x.stage === 'delivery' || x.paused); assert.equal(x.stage, 'delivery', JSON.stringify(x.clash || x.note)); assert.match(prompts().at(-1), /不要補回來：第一步/); assert.match(get('a.txt'), /老闆/);
  await act('restore', { id }); assert.equal(get('a.txt'), w('2', '8', '老闆')); assert.equal(get('new.txt'), null); assert.equal(g('diff', '--stat', '--cached'), '');
});
test('同一個人接著原本的對話；對話不見就重新開始；用完只刪自己的紀錄', async t => {
  const { top, data, how, open, until, act } = await office(t, 4889), id = 'aaaaaaa1', talks = () => fs.readFileSync(path.join(top, 'talks.txt'), 'utf8').trim().split('\n').map(JSON.parse), box = path.join(top, '.claude', 'projects', 'x'); how('ok'); await open();
  fs.mkdirSync(box, { recursive: true }); fs.writeFileSync(path.join(box, '99999999-9999-4999-8999-999999999999.jsonl'), '老闆的'); await act('resume', { id }); let x = await until(id, x => x.stage === 'delivery'); assert.equal(x.talks, undefined, '代號不送到畫面');
  let l = talks(); assert.deepEqual(l.map(x => [x[0], x[1]]), [['lead', false], ['member', false], ['lead', true], ['manager', false]]); assert.deepEqual([l[2][2], l[2][3], l[2][4]], [l[0][2], l[0][3], true], '同一段對話、同一個插話代號'); assert.equal(new Set(l.map(x => x[3])).size, 3);
  fs.rmSync(path.join(box, l[0][2] + '.jsonl')); await act('reject', { id, text: '再改' }); x = await until(id, x => x.stage === 'delivery' || x.paused); assert.equal(x.stage, 'delivery', x.note); l = talks().slice(4); assert.deepEqual([l[0][0], l[0][1]], ['lead', false], '對話不見了就重新開始');
  await act('accept', { id }); for (let i = 0; i < 90 && fs.readdirSync(box).length > 1; i++) await wait(100); assert.deepEqual(fs.readdirSync(box), ['99999999-9999-4999-8999-999999999999.jsonl']);
});
test('沒有員工在寫檔的時候，老闆改的都算老闆的', async t => {
  const { data, top, how, open, crash, see, until, act, put, get, pid } = await office(t, 4911); let x; how('gate'); await open(); const at = async (k, f) => { for (let i = 0; i < 600 && !fs.existsSync(path.join(top, 'at-' + k)); i++) await wait(50); f(); fs.writeFileSync(path.join(top, 'go-' + k), ''); };
  await act('resume', { id: 'aaaaaaa1' }); await at('plan', () => { put('b.txt', '規劃時改的\n'); put('docs/p.md', '規劃時寫的'); }); await at('review', () => put('r.txt', '小組長審查時寫的\n')); await at('final', () => { put('f.txt', '大主管審核時寫的\n'); put('a.txt', get('a.txt').replace('8\n', '老闆\n')); });
  x = await until('aaaaaaa1', x => x.stage === 'delivery'); assert.deepEqual(x.files.map(f => f.f).sort(), ['a.txt', 'new.txt'], '老闆改的不能列在成果裡'); await act('restore', { id: 'aaaaaaa1' });
  assert.deepEqual([get('b.txt'), get('docs/p.md'), get('r.txt'), get('f.txt'), get('new.txt')], ['規劃時改的\n', '規劃時寫的', '小組長審查時寫的\n', '大主管審核時寫的\n', null]); assert.match(get('a.txt'), /老闆/);
  // 做到一半突然關掉，還沒比對完又關掉一次：兩次中間老闆改的也不能算員工的
  how('hang'); await act('resume', { id: 'aaaaaaa2' }); await pid(); await wait(2500); await crash(); await wait(3300); put('w.txt', '關著的時候寫的\n'); await open(); await wait(500); const f = path.join(data, 'state.json'), s = JSON.parse(fs.readFileSync(f, 'utf8')); await crash(); Object.assign(s.tasks.find(x => x.id === 'aaaaaaa2'), { paused: false, recall: true }); fs.writeFileSync(f, JSON.stringify(s)); fs.writeFileSync(path.join(data, 'alive.txt'), String(Date.now())); await open(); x = await see('aaaaaaa2'); assert.equal(x.stage, 'plan'); assert.ok(x.alive < Date.now() - 3000, '要留最早那次的時間');
  await act('cancel', { id: 'aaaaaaa2' }); await act('restore', { id: 'aaaaaaa2' }); assert.equal(get('w.txt'), '關著的時候寫的\n'); fs.rmSync(path.join(top, 'pid.txt'));
  // 剛按「照這個做」、員工還沒動手就突然關掉：之前老闆改的不能因為時間比較早就算員工的
  await crash(); const f2 = path.join(data, 'state.json'), s2 = JSON.parse(fs.readFileSync(f2, 'utf8')), t2 = s2.tasks.find(x => x.id === 'aaaaaaa1'); Object.assign(t2, { stage: 'ready', paused: false, hot: false, end: undefined, alive: undefined, restored: undefined, mark: t2.base }); put('v.txt', '批計畫前寫的\n'); fs.writeFileSync(f2, JSON.stringify(s2)); fs.writeFileSync(path.join(data, 'alive.txt'), String(Date.now() + 5000)); await open(); await act('cancel', { id: 'aaaaaaa1' }); await act('restore', { id: 'aaaaaaa1' }); assert.equal(get('v.txt'), '批計畫前寫的\n');
  // 剛按暫停、員工還在收尾時改的，也不能算員工的；看差異也不能把它記成員工的
  how('hang'); await act('resume', { id: 'aaaaaaa3' }); const run = await pid(); await act('pause', { id: 'aaaaaaa3' }); for (let i = 0; i < 100 && alive(run); i++) await wait(10); await wait(60); put('q.txt', '剛暫停時寫的\n'); await until('aaaaaaa3', x => x.paused); await act('cancel', { id: 'aaaaaaa3' }); await act('restore', { id: 'aaaaaaa3' });
  assert.equal(get('q.txt'), '剛暫停時寫的\n'); assert.equal(get('b.txt'), '規劃時改的\n');
});
test('剛按暫停還沒記好就關機，要用按下的時間分辨；只改沒進 Git 的檔案也算有改', async t => {
  const { data, how, open, crash, see, until, act, put, get, call } = await office(t, 4913); let x; put('docs/k.md', '原本'); how('loose'); await open(); await act('settings', { planAsk: 'never' }); await act('resume', { id: 'aaaaaaa1' }); x = await until('aaaaaaa1', x => x.stage === 'delivery' || x.paused);
  assert.equal(x.stage, 'delivery', x.note); assert.deepEqual([x.files, x.extra], [[], ['docs/k.md']]); assert.match((await call('/api/events')).chat.at(-1).text, /沒進 Git/); await act('accept', { id: 'aaaaaaa1' }); assert.match((await call('/api/events')).chat.at(-1).text, /都沒進 Git，不用提交/); await act('restore', { id: 'aaaaaaa1' }); assert.equal(get('docs/k.md'), '原本');
  await crash(); const f = path.join(data, 'state.json'), s = JSON.parse(fs.readFileSync(f, 'utf8')), w = s.tasks.find(x => x.id === 'aaaaaaa1'), at = Date.now() - 60000; Object.assign(w, { stage: 'work', paused: true, hot: true, halt: at, end: undefined, alive: undefined, restored: undefined }); fs.writeFileSync(f, JSON.stringify(s)); fs.writeFileSync(path.join(data, 'alive.txt'), String(Date.now())); await open(); x = await see('aaaaaaa1'); assert.equal(x.alive, at); assert.equal(x.halt, undefined, '不送到畫面');
});
test('員工開工後還在讀、還沒動手時，老闆改的算老闆的；改到同一個檔案要先問', async t => {
  const { top, how, open, until, act, put, get, prompts } = await office(t, 4915), id = 'aaaaaaa1', at = path.join(top, 'at-read'), go = path.join(top, 'go-read'), read = async () => { await till(() => fs.existsSync(at), at); fs.rmSync(at); }; let x; how('read'); await open(); await act('settings', { planAsk: 'never' }); await act('resume', { id });
  await read(); put('b.txt', '讀的時候寫的\n'); put('docs/w.md', '讀的時候寫的'); await wait(900); fs.writeFileSync(go, ''); x = await until(id, x => x.stage === 'delivery' || x.paused); assert.equal(x.stage, 'delivery', x.note); assert.deepEqual([x.files.map(f => f.f).sort(), x.extra], [['a.txt', 'new.txt'], []]); assert.deepEqual(x.steps[0].loose, [], '這一步沒動過的不能列進提醒');
  fs.rmSync(go); fs.rmSync(at, { force: true }); await act('reject', { id, text: '再改' }); await read(); put('new.txt', '老闆改了\n'); fs.writeFileSync(go, ''); x = await until(id, x => x.clash || x.stage === 'delivery'); assert.deepEqual(x.clash?.files, ['new.txt']); assert.equal(get('new.txt'), '老闆改了\n', '還沒問就不能動手');
  await act('resume', { id, keep: true }); await until(id, x => x.stage === 'delivery'); await act('restore', { id }); assert.deepEqual([get('b.txt'), get('docs/w.md')], ['讀的時候寫的\n', '讀的時候寫的']);
});
test('名額被別的專案佔滿：排隊時老闆改的算老闆的，也能馬上暫停和取消', async t => {
  const { top, data, how, open, until, see, act, call, put, get, pid } = await office(t, 4914), f = path.join(data, 'state.json'), s = JSON.parse(fs.readFileSync(f, 'utf8')), src2 = path.join(top, 'src2'); repo(src2); let x;
  s.projects.push({ id: 'p2', name: 'y', path: src2 }); s.agents.push({ id: 'l2', name: 'Moth', species: 'bat', role: 'lead', title: '小組長', projectId: 'p2' }); s.tasks[2].projectId = 'p2'; Object.assign(s.settings, { maxRuns: 1, planAsk: 'always' }); fs.writeFileSync(f, JSON.stringify(s));
  how('ok'); await open(); for (const id of ['aaaaaaa1', 'aaaaaaa3']) { await act('resume', { id }); await until(id, x => x.stage === 'planReview'); } how('hang'); await act('planOk', { id: 'aaaaaaa3' }); const run = await pid(); how('ok');
  await act('planOk', { id: 'aaaaaaa1' }); await until('aaaaaaa1', x => /其他專案正在忙/.test(x.note)); put('b.txt', '排隊時寫的\n'); put('docs/w.md', '排隊時寫的'); await wait(900); const quick = async (a, id) => { const at = Date.now(), r = await act(a, { id }); assert.ok(Date.now() - at < 4000, a + ' 太久'); assert.match(String(r), /ok/, a); };
  await quick('pause', 'aaaaaaa1'); await quick('resume', 'aaaaaaa1'); await until('aaaaaaa1', x => /其他專案正在忙/.test(x.note)); assert.ok(alive(run), '別的專案不能受影響');
  await act('cancel', { id: 'aaaaaaa3' }); x = await until('aaaaaaa1', x => x.stage === 'delivery' || x.clash); assert.equal(x.clash, undefined); assert.deepEqual(x.files.map(f => f.f).sort(), ['a.txt', 'new.txt']); assert.deepEqual(x.extra, []); await act('restore', { id: 'aaaaaaa1' }); assert.deepEqual([get('b.txt'), get('docs/w.md'), get('new.txt')], ['排隊時寫的\n', '排隊時寫的', null]);
  assert.equal(fs.readFileSync(path.join(src2, 'b.txt'), 'utf8'), 'b\n');
});
test('老闆剛好在員工停手時改了同一個檔案：分不開，但一定要講', async t => {
  const { how, open, until, act, call, get, put, pid } = await office(t, 4912); how('late'); await open(); await act('resume', { id: 'aaaaaaa1' }); const run = await pid(); while (alive(run)) await wait(5);
  const typing = setInterval(() => { try { put('new.txt', '員工\n老闆\n'); } catch {} }, 10); await wait(2500); clearInterval(typing); const x = await until('aaaaaaa1', x => x.stage === 'delivery' || x.clash);
  assert.equal(get('new.txt'), '員工\n老闆\n'); assert.ok(x.files.some(f => f.f === 'new.txt') || x.warnings.some(w => /分不清是誰改的.*new\.txt/.test(w)), JSON.stringify(x.warnings)); await act('restore', { id: 'aaaaaaa1' }); assert.equal(get('new.txt'), '員工\n老闆\n'); assert.match((await call('/api/events')).chat.at(-1).text, /我(也)?沒動：.*new\.txt/);
});
test('員工改完檔案、還在寫回報的時候，老闆改的算老闆的，還原不會收回', async t => {
  const { how, open, until, act, call, get, put, top } = await office(t, 4916); how('report'); await open(); await act('resume', { id: 'aaaaaaa1' }); await till(() => fs.existsSync(path.join(top, 'at-report')), 'at-report');
  await wait(300); put('new.txt', '員工\n老闆\n'); put('b.txt', '老闆\n'); put('docs/w.md', '老闆的筆記'); await wait(4000); fs.writeFileSync(path.join(top, 'go-report'), ''); // 等的時候會記錄好幾次進度，不能把老闆的一起收進去
  const x = await until('aaaaaaa1', x => x.stage === 'delivery' || x.clash); assert.equal(x.clash, undefined, JSON.stringify(x.clash)); assert.ok(!x.files.some(f => f.f === 'b.txt'), '老闆改的不能算成員工的'); assert.ok(x.files.some(f => f.f === 'a.txt'), '員工改的還是要算');
  await act('restore', { id: 'aaaaaaa1' }); assert.deepEqual([get('new.txt'), get('b.txt'), get('docs/w.md')], ['員工\n老闆\n', '老闆\n', '老闆的筆記']); assert.equal(get('a.txt'), lines([])); assert.match((await call('/api/events')).chat.at(-1).text, /我(也)?沒動：.*new\.txt/);
});
test('員工做到一半停一下，老闆改了別的檔案，員工接著寫：老闆的留著；改到同一個檔案就停下來問', async t => {
  const { how, open, until, act, get, put, top } = await office(t, 4917, { OFFICE_LAG: 1500 }), id = 'aaaaaaa1', at = path.join(top, 'at-report'), go = path.join(top, 'go-report'); how('again'); await open(); await act('resume', { id });
  const pause = async () => { await till(() => fs.existsSync(at), at); await wait(300); }; await pause(); put('b.txt', '老闆\n'); put('docs/w.md', '老闆的筆記'); fs.writeFileSync(go, '');
  let x = await until(id, x => x.stage === 'delivery' || x.paused || x.clash); assert.equal(x.stage, 'delivery', x.note + JSON.stringify(x.clash)); assert.deepEqual(x.files.map(f => f.f).sort(), ['a.txt', 'log.txt', 'new.txt']); assert.match(get('a.txt'), /員工[^]*又改/);
  fs.rmSync(at); fs.rmSync(go); await act('reject', { id, text: '再改' }); await pause(); put('a.txt', get('a.txt').replace('8\n', '老闆\n')); fs.writeFileSync(go, ''); x = await until(id, x => x.clash || x.stage === 'delivery'); assert.deepEqual(x.clash?.files, ['a.txt']); assert.match(get('a.txt'), /老闆/);
  fs.rmSync(at); await act('resume', { id, keep: true }); x = await until(id, x => x.stage === 'delivery'); await act('restore', { id }); assert.equal(get('a.txt'), lines([8, '老闆'])); assert.deepEqual([get('b.txt'), get('docs/w.md'), get('new.txt'), get('log.txt')], ['老闆\n', '老闆的筆記', null, null]);
});
test('員工跑過指令：沒進 Git 的檔案撞到不打斷，算老闆的並提醒；寫回報時老闆刪掉、新增的都算老闆的', async t => {
  const { how, open, until, act, see, get, put, top, data } = await office(t, 4918), id = 'aaaaaaa1', at = f => path.join(top, f); put('docs/k.md', '原本'); how('shell'); await open(); await act('resume', { id });
  const noted = () => { try { return JSON.parse(fs.readFileSync(path.join(data, 'state.json'), 'utf8')).tasks.some(t => t.hot === false && !t.paused && t.stage === 'work'); } catch {} }, pause = async f => { await till(() => fs.existsSync(at(f)), f); await till(noted, '停手後記好'); }; // 跑過指令時，停手後還沒記好的那一下，刪掉的檔案分不出是誰刪的，所以等記好
  await pause('at-report'); put('docs/k.md', '老闆'); fs.writeFileSync(at('go-report'), ''); fs.writeFileSync(at('go-end'), ''); let x = await until(id, x => x.stage === 'delivery' || x.clash); assert.equal(x.clash, undefined, JSON.stringify(x.clash)); assert.deepEqual(x.mixed, ['docs/k.md']); await act('restore', { id }); assert.equal(get('docs/k.md'), '老闆');
  for (const f of ['at-report', 'at-end', 'go-end']) fs.rmSync(at(f), { force: true }); await act('resume', { id: 'aaaaaaa2' }); await pause('at-end'); fs.rmSync(path.join(top, 'src', 'b.txt')); put('mine.txt', '老闆\n'); await wait(1200); fs.writeFileSync(at('go-end'), '');
  x = await until('aaaaaaa2', x => x.stage === 'delivery'); assert.ok(!x.files.some(f => ['b.txt', 'mine.txt'].includes(f.f)), JSON.stringify(x.files)); assert.ok(!x.mixed?.length, JSON.stringify(x.mixed)); await act('restore', { id: 'aaaaaaa2' }); assert.deepEqual([get('b.txt'), get('mine.txt')], [null, '老闆\n']);
});
test('前面的任務在做時，排隊的任務暫停後可以馬上繼續；剛按暫停就按繼續，系統自己等收尾', async t => {
  const { how, open, see, until, call, act, pid, top, g } = await office(t, 4919, { OFFICE_LAG: 1200 /* 收尾拖久一點，才一定看得到「在等」 */ }), a = { id: 'aaaaaaa1' }, b = { id: 'aaaaaaa2' }; how('hang'); await open(); await act('resume', a); await pid();
  await act('resume', b); await act('pause', b); assert.equal(await act('resume', b), '{"ok":true}', '前面那件在做，跟這件無關'); let x = await see(b.id); assert.deepEqual([x.paused, x.stage, x.note], [false, 'queued', '']);
  how('ok'); await act('pause', a); assert.equal(await act('resume', a), '{"ok":true}', '不能叫老闆再按一次'); await until(a.id, x => x.stage === 'delivery' || x.paused); assert.equal((await see(a.id)).stage, 'delivery');
  how('hang'); fs.rmSync(path.join(top, 'pid.txt'), { force: true }); await act('reject', { id: a.id, text: '再改' }); await pid(); await wait(1500); await act('pause', a); const twice = [0, 20, 40, 60, 80].map(ms => wait(ms).then(() => act('resume', a))); await until(a.id, x => !x.paused); await wait(300); await act('pause', a); await Promise.all(twice); await wait(1500); assert.equal((await see(a.id)).paused, true, '連按兩次繼續，不能蓋掉後來按的暫停');
  // 剛按暫停就按「退回」「從頭做」：一樣自己等，等的時候畫面要說在等什麼，等完真的有做
  const soon = w => until(a.id, x => x.soon === w), again = async () => { fs.rmSync(path.join(top, 'pid.txt'), { force: true }); await act('resume', a); await pid(); await wait(1500); await act('pause', a); }; await again(); x = await see(a.id); const n = x.steps.findIndex(s => s.to && s.n > 0); assert.ok(n >= 0, JSON.stringify(x.steps));
  let r1 = act('undoStep', { ...a, n, to: x.steps[n].to }); await soon('退回那一步'); assert.equal(await r1, '{"ok":true}'); x = await see(a.id); assert.deepEqual([!!x.steps[n].undone, x.soon], [true, undefined]);
  await again(); how('ok'); r1 = act('redo', a); await soon('從頭做'); assert.equal(await r1, '{"ok":true}'); x = await until(a.id, x => x.stage === 'delivery' || x.paused); assert.deepEqual([x.stage, x.steps.length], ['delivery', 1], '從頭規劃，舊的步驟不留');
  const two = path.join(top, 'two'); g('clone', '-q', '.', two); const r = await Promise.all([1, 2].map(() => act('addProject', { path: two }))); // 連點兩下「加入」
  assert.equal(r.filter(x => x === '{"ok":true}').length, 1, r.join()); assert.equal((await call('/api/events')).projects.filter(p => p.path.endsWith('two')).length, 1);
});
test('做成幾版讓老闆挑：做的時候、換版時老闆改的都留著，合不起來就不換', async t => {
  const { how, open, see, until, act, get, put, top } = await office(t, 4920), a = { id: 'aaaaaaa1' }, at = f => path.join(top, f), own = () => ['new.txt', 'card.txt', 'table.txt'].map(f => !!get(f)); how('many'); await open(); await act('settings', { planAsk: 'never' }); await act('resume', a);
  await till(() => fs.existsSync(at('at-card')), '開始做第二版'); put('b.txt', '老闆\n'); put('mine.txt', '老闆\n'); await wait(300); fs.writeFileSync(at('go-card'), ''); let x = await until(a.id, x => x.stage === 'delivery' || x.paused); assert.equal(x.stage, 'delivery', x.note);
  assert.deepEqual([x.versions.map(v => v.name), x.now, x.files.map(f => f.f).sort()], [['清單', '卡片', '表格'], 0, ['a.txt', 'new.txt']]); assert.deepEqual([get('a.txt'), own()], [lines([2, '員工']), [true, false, false]], '先放建議的那版'); assert.deepEqual([get('b.txt'), get('mine.txt')], ['老闆\n', '老闆\n'], '做別版時老闆改的，換回來不能弄丟');
  assert.match(await act('accept', a), /先挑一版/); assert.match(await act('undoStep', { ...a, n: 0, to: x.steps[0].to }), /先挑好一版/); assert.match(await act('swap', { ...a, v: 9 }), /不能換版/);
  assert.equal(await act('swap', { ...a, v: 1 }), '{"ok":true}'); x = await see(a.id); assert.deepEqual([x.now, get('a.txt'), own(), get('b.txt'), get('mine.txt')], [1, lines([2, '員工卡片']), [true, true, false], '老闆\n', '老闆\n']); assert.deepEqual(x.files.map(f => f.f).sort(), ['a.txt', 'card.txt', 'new.txt']);
  put('a.txt', lines([2, '員工卡片'], [8, '老闆'])); assert.equal(await act('swap', { ...a, v: 2 }), '{"ok":true}'); assert.deepEqual([get('a.txt'), own()], [lines([2, '員工表格'], [8, '老闆']), [true, false, true]], '合得起來就留著');
  put('a.txt', lines([2, '老闆改同一行'], [8, '老闆'])); assert.match(await act('swap', { ...a, v: 0 }), /沒有換.*a\.txt/); assert.deepEqual([(await see(a.id)).now, get('a.txt'), own()], [2, lines([2, '老闆改同一行'], [8, '老闆']), [true, false, true]], '合不起來就整個不動');
  put('a.txt', lines([2, '員工表格'], [8, '老闆'])); assert.equal(await act('swap', { ...a, v: 1 }), '{"ok":true}'); assert.match(await act('pick', { ...a, v: 0 }), /不是這一版/); assert.equal(await act('pick', { ...a, v: 1 }), '{"ok":true}'); x = await see(a.id); assert.deepEqual([x.versions, x.chose, x.steps.length], [undefined, '卡片', 2]);
  assert.match(await act('restore', a), /ok/); assert.deepEqual([own(), get('b.txt'), get('mine.txt')], [[false, false, false], '老闆\n', '老闆\n']); assert.match(get('a.txt'), /老闆/);
});
test('做別版時的意外：員工跑指令時老闆存檔、改到 .gitignore、想動沒進 Git 的檔案、換到一半被關掉', async t => {
  const { data, how, open, crash, see, until, act, get, put, top } = await office(t, 4923), a = { id: 'aaaaaaa1' }, at = f => path.join(top, f), state = path.join(data, 'state.json'); how('many'); fs.writeFileSync(at('wild'), ''); fs.writeFileSync(at('go-card'), ''); put('docs/k.md', '老闆唯一一份'); await open(); await act('settings', { planAsk: 'never' }); await act('resume', a);
  await till(() => fs.existsSync(at('at-run')), '第二版跑指令'); put('b.txt', '老闆\n'); put('mine.txt', '老闆\n'); await wait(300); fs.writeFileSync(at('go-run'), ''); let x = await until(a.id, x => x.stage === 'delivery' || x.paused || x.clash); assert.equal(x.stage, 'delivery', x.note);
  const all = () => [get('b.txt'), get('mine.txt'), get('docs/k.md')], safe = ['老闆\n', '老闆\n', '老闆唯一一份']; assert.deepEqual(all(), safe, '換回建議的那版，老闆的不能不見'); assert.match(x.warnings.join(), /分不清是不是你改的.*mine\.txt/); const no = fs.readFileSync(at('no.txt'), 'utf8'); assert.match(no, /沒進 Git，換版時不會跟著換/); assert.match(no, /不能安裝套件/);
  for (const v of [1, 2, 0]) { assert.equal(await act('swap', { ...a, v }), '{"ok":true}'); assert.deepEqual(all(), safe); }
  // 換到第二版，寫了一個檔案就突然關掉
  await wait(600); await crash(); const s = JSON.parse(fs.readFileSync(state, 'utf8')), k = s.tasks.find(x => x.id === a.id), rows = tr => new Map(execFileSync('git', ['--git-dir', path.join(data, 'backup', a.id, 'git'), 'ls-tree', '-r', tr], { stdio: 'pipe' }).toString().trim().split('\n').map(l => { const [m, , sha, f] = l.split(/\s+/); return [f, m + ' ' + sha]; })), [A, B] = [rows(k.versions[0].tree), rows(k.versions[1].tree)], files = [...new Set([...A.keys(), ...B.keys()])].filter(f => f !== 'docs/k.md' && A.get(f) !== B.get(f));
  k.swap = { put: files.map(f => [f, B.get(f) || '', A.get(f) || '']), set: { now: 1, end: k.versions[1].tree, mark: k.versions[1].tree } }; fs.writeFileSync(state, JSON.stringify(s)); put('a.txt', lines([2, '員工卡片'])); assert.equal(get('card.txt'), null); await open(); assert.match(await act('pick', { ...a, v: 0 }), /不是這一版/); assert.deepEqual([(await see(a.id)).now, get('card.txt')], [1, '員工\n'], '開門後要接著寫完');
  assert.match(await act('restore', a), /ok/); assert.deepEqual([get('a.txt'), get('card.txt'), get('new.txt'), get('.gitignore'), ...all()], [lines(), null, null, 'docs/\n', ...safe]);
});
test('做第二版時老闆叫停重排：先換回建議的那版，別版不留', async t => {
  const { how, open, until, act, get, top } = await office(t, 4921), a = { id: 'aaaaaaa1' }; how('many'); await open(); await act('settings', { planAsk: 'never' }); await act('resume', a); await till(() => fs.existsSync(path.join(top, 'at-card')), '開始做第二版');
  how('ok'); fs.writeFileSync(path.join(top, 'go-card'), ''); await till(() => get('card.txt'), '第二版改到檔案'); await act('nudge', { ...a, text: '不要做別版了', stop: true }); const x = await until(a.id, x => x.stage === 'delivery' || x.paused); assert.equal(x.stage, 'delivery', x.note);
  assert.deepEqual([x.versions, get('card.txt'), get('new.txt'), get('a.txt')], [undefined, null, '員工\n', lines([2, '員工'])]);
});
test('突然關掉、從頭做、切分支、存檔壞掉', async t => {
  const { data, top, how, open, crash, see, until, act, call, g, put, get, pid } = await office(t, 4894); let x; await open();
  const noted = async id => { for (let i = 0; i < 300; i++) { try { const m = JSON.parse(fs.readFileSync(path.join(data, 'state.json'), 'utf8')).tasks.find(x => x.id === id).mark, f = execFileSync('git', ['--git-dir', path.join(data, 'backup', id, 'git'), 'ls-tree', '--name-only', m], { stdio: 'pipe' }).toString(); if (f.includes('new.txt')) return; } catch {} await wait(100); } throw new Error('進度沒有寫進硬碟'); };
  await act('cancel', { id: 'aaaaaaa1' }); put('a.txt', lines([8, '老闆'])); g('commit', '-qam', '老闆提交');
  // 3. 突然被關掉：不留程序；重開後不自動做；之後改同一個檔案會問；從頭做會收回員工的、留下老闆的
  how('hang'); await act('resume', { id: 'aaaaaaa2' }); const left = await pid(); assert.ok(left); await noted('aaaaaaa2'); await crash(); t.diagnostic('剛被強制關掉時，員工程序還在：' + alive(left));
  await wait(3500); put('a.txt', get('a.txt').replace('5\n', '老闆又改\n')); await open(); for (let i = 0; i < 100 && alive(left); i++) await wait(100); assert.ok(!alive(left), '上次留下的程序要收掉');
  x = await see('aaaaaaa2'); assert.ok(x.paused); assert.match(x.note, /上次關門時還沒做完.*按「繼續」/); how('ok'); await act('resume', { id: 'aaaaaaa2' }); x = await until('aaaaaaa2', x => x.clash); assert.deepEqual(x.clash.files, ['a.txt']);
  how('limit'); await act('redo', { id: 'aaaaaaa2' }); x = await until('aaaaaaa2', x => x.paused && x.steps.length); assert.equal(get('a.txt'), lines([2, '員工'], [5, '老闆又改'], [8, '老闆'])); await act('cancel', { id: 'aaaaaaa2' }); await act('restore', { id: 'aaaaaaa2' }); assert.equal(get('a.txt'), lines([5, '老闆又改'], [8, '老闆'])); assert.equal(get('new.txt'), null);
  g('add', '-A'); g('commit', '-qm', '老闆提交3');

  // 4. 工作中切分支：馬上停下來問，員工程序也停；老闆在新分支的內容不會被還原弄壞
  fs.rmSync(path.join(top, 'pid.txt')); how('hang'); await act('resume', { id: 'aaaaaaa3' }); const run = await pid(); await noted('aaaaaaa3'); g('checkout', '-q', '-b', 'other'); x = await until('aaaaaaa3', x => x.clash); assert.match(x.clash.why[0], /分支從 main 換成了 other/); assert.ok(x.clash.branch); for (let i = 0; i < 50 && alive(run); i++) await wait(100); assert.ok(!alive(run));
  how('ok'); await act('resume', { id: 'aaaaaaa3', keep: true }); x = await until('aaaaaaa3', x => x.stage === 'delivery'); assert.equal(x.branch, 'other'); await act('restore', { id: 'aaaaaaa3' }); assert.equal(g('status', '--porcelain'), ''); assert.equal(g('rev-parse', '--abbrev-ref', 'HEAD'), 'other');

  // 5. 存檔壞掉（斷電）：用前一份，不會變成空的辦公室
  await crash(); assert.ok(fs.existsSync(path.join(data, 'state.json.prev'))); fs.writeFileSync(path.join(data, 'state.json'), Buffer.alloc(500)); await open(); assert.equal((await call('/api/events')).projects.length, 1);
});
});
