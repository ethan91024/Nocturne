const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');
const { decide, testLine } = require('../lib/guard'), { review, prepare, NOJAVAC } = require('../lib/runner'), JAVAC = !require('child_process').spawnSync('javac', ['-version'], { windowsHide: true }).error;
const sh = (command, testCommands = ['run-tests.ps1'], mode = 'write') => decide('Bash', { command }, { root: os.tmpdir(), mode, hidden: [], testCommands }), L = testLine('run-tests.ps1');
test('只放行老闆填的那支 ps1，寫法固定', () => {
  assert.equal(sh(L).script, 'run-tests.ps1'); assert.equal(sh(L + ' -Filter SqlSecurity').d, 'allow'); assert.equal(sh(testLine('.\\tools\\t.ps1'), ['.\\tools\\t.ps1']).script, 'tools/t.ps1'); assert.equal(sh(L, undefined, 'tests').d, 'allow');
  for (const c of [L.replace('run-tests', 'other'), L + '; rm x', L + ' && git push', L + ' -Filter a;b', L + ' -Filter $(x)', L + ' -Command x', L + '\nrm x', L.replace('run-tests', '../run-tests')]) assert.notEqual(sh(c).d, 'allow', c); for (const c of [L + '; echo $?', 'cd x && ' + L, './run-tests.ps1']) assert.match(sh(c).reason, /單獨執行/, c); assert.equal(sh('cat run-tests.ps1').d, 'auto');
  assert.equal(sh(L, []).d, 'auto'); assert.notEqual(sh(L.replace('run-tests', '../x'), ['../x.ps1']).d, 'allow'); assert.equal(sh(L, undefined, 'read').d, 'deny'); assert.equal(sh(L, undefined, 'docs').d, 'deny');
  assert.equal(sh('npm test', ['npm test']).test, true); assert.equal(sh('git status', ['npm test']).d, 'auto');
});
test('腳本被改、或新增連線程式碼時要問；一般修改不用', async t => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'office-run-')); t.after(() => fs.rmSync(d, { recursive: true, force: true, maxRetries: 5 })); const g = (...a) => execFileSync('git', a, { cwd: d, stdio: 'pipe' }).toString().trim(), put = (f, s) => { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), s); };
  g('init', '-q'); g('config', 'user.name', 't'); g('config', 'user.email', 't@t'); g('config', 'core.autocrlf', 'false'); put('run-tests.ps1', "# 'build\\classes'\n"); put('.gitignore', '/build/\n'); put('src/A.java', '\ufeffclass A { Object c = java.sql.DriverManager.class; }\n'); g('add', '-A'); g('commit', '-qm', 'i'); const base = g('rev-parse', 'HEAD'), r = () => review(d, base, 'run-tests.ps1');
  assert.equal(await r(), null); put('test/B.java', 'class B {}\n'); assert.equal(await r(), null);
  if (JAVAC) { assert.equal(await prepare(d, 'run-tests.ps1'), ''); assert.ok(fs.existsSync(path.join(d, 'build/classes/A.class')));
    put('src/A.java', 'class A { int x = "a"; }\n'); assert.match(await prepare(d, 'run-tests.ps1'), /src\/A\.java:1: error/); assert.ok(!fs.existsSync(path.join(d, 'build/classes'))); } else t.diagnostic('這台電腦沒有 javac，跳過編譯的部分');
  put('src/A.java', 'class A {}\n');
  put('test/B.java', 'class B { Object c = DriverManager.getConnection("x"); }\n'); const a = await r(); assert.match(a.why, /連線/); g('add', '-A'); g('commit', '-qm', 'j'); assert.equal((await r()).sig, a.sig); put('test/B.java', 'class B {}\n'); assert.equal(await r(), null);
  put('run-tests.ps1', 'rm x'); assert.match((await r()).why, /不同/); assert.match((await review(d, base, 'new.ps1')).why, /不同/);
});
test('沒裝 JDK 時講清楚，不能說成程式編譯沒過', async t => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'office-run-')), was = process.env.PATH; t.after(() => { process.env.PATH = was; fs.rmSync(d, { recursive: true, force: true, maxRetries: 5 }); });
  fs.writeFileSync(path.join(d, 'run-tests.ps1'), "# 'build\\classes'\n"); fs.mkdirSync(path.join(d, 'src')); fs.writeFileSync(path.join(d, 'src', 'A.java'), 'class A {}\n');
  process.env.PATH = d; await assert.rejects(prepare(d, 'run-tests.ps1'), e => e.message === NOJAVAC); process.env.PATH = was;
});
