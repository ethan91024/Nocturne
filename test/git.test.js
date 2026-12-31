const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');
const git = require('../lib/git');
const g = (d, ...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: d, stdio: 'pipe' }).toString();
function setup(t) {
  const top = fs.mkdtempSync(path.join(os.tmpdir(), 'office-git-')), src = path.join(top, 'src'), copy = path.join(top, 'copy'); fs.mkdirSync(src); t.after(() => fs.rmSync(top, { recursive: true, force: true, maxRetries: 5 }));
  g(src, 'init', '-qb', 'main'); g(src, 'config', 'user.name', 't'); g(src, 'config', 'user.email', 't@t'); g(src, 'config', 'core.autocrlf', 'false'); g(src, 'remote', 'add', 'origin', 'https://example.invalid/x.git');
  fs.writeFileSync(path.join(src, 'a.txt'), 'one\n'); fs.writeFileSync(path.join(src, '中文.txt'), 'x\n'); fs.writeFileSync(path.join(src, '.env'), 'K=1'); fs.writeFileSync(path.join(src, 'app.json'), '{"c":"Server=x;Password=hunter22"}'); fs.writeFileSync(path.join(src, 'ok.json'), '{"name":"shop"}'); g(src, 'add', '-A'); g(src, 'commit', '-qm', 'init'); return { src, copy };
}
test('不是專案根目錄、不存在、沒有 commit 都不收', async t => { const { src } = setup(t); fs.mkdirSync(path.join(src, 'sub')); await assert.rejects(git.inspect(path.join(src, 'sub')), /最上層/); await assert.rejects(git.inspect(src + 'zz'), /找不到/); await assert.rejects(git.inspect('relative'), /完整/); });test('差異會提醒：刪檔、密碼、辦公室字樣', async t => { const { src } = setup(t), base = g(src, 'rev-parse', 'HEAD').trim(); fs.rmSync(path.join(src, '中文.txt')); fs.writeFileSync(path.join(src, 'a.txt'), '規則待老闆確認\nPassword=hunter2222\n'); g(src, 'add', '-A'); g(src, 'commit', '-qm', 'x'); const c = await git.changes(src, base, /老闆/); assert.deepEqual(c.files.map(f => f.s + f.f).sort(), ['Ma.txt', 'D中文.txt'].sort()); const w = c.warnings.join(); assert.match(w, /刪除了 1/); assert.match(w, /密碼/); assert.match(w, /看得出/); });

test('貼外層資料夾會找到裡面唯一的 Git 專案，有多個或沒有時說清楚', async () => {
  const fs = require('fs'), path = require('path'), os = require('os'), { execFileSync } = require('child_process'), { locate } = require('../lib/git');
  const top = fs.mkdtempSync(path.join(os.tmpdir(), 'loc-')), mk = d => { fs.mkdirSync(path.join(top, d), { recursive: true }); execFileSync('git', ['init', '-q'], { cwd: path.join(top, d) }); };
  try {
    fs.mkdirSync(path.join(top, 'tools')); await assert.rejects(locate(top), /找不到 Git 專案/);
    mk('外層/WEB'); assert.equal(await locate(top), path.join(top, '外層', 'WEB')); assert.equal(await locate(path.join(top, '外層', 'WEB')), path.join(top, '外層', 'WEB'));
    mk('b'); await assert.rejects(locate(top), /有 2 個 Git 專案/);
  } finally { fs.rmSync(top, { recursive: true, force: true }); }
});
test('開新專案：空白提交、作者只在專案裡，有東西的資料夾不碰', async t => {
  const fs = require('fs'), path = require('path'), os = require('os'), { execFileSync } = require('child_process'), git = require('../lib/git'), top = fs.mkdtempSync(path.join(os.tmpdir(), 'office-new-')), who = { name: '小明', email: 'me@home.test' }; t.after(() => fs.rmSync(top, { recursive: true, force: true }));
  const p = path.join(top, '我的 app'), g = (...a) => execFileSync('git', a, { cwd: p, encoding: 'utf8' }).trim(), global = () => { try { return execFileSync('git', ['config', '--global', '--list'], { encoding: 'utf8' }); } catch { return ''; } }, was = global();
  await git.create(p, who); assert.equal(g('log', '--format=%an|%ae|%cn|%ce|%s'), '小明|me@home.test|小明|me@home.test|初始提交'); assert.equal(g('config', '--local', 'user.email'), who.email); assert.equal(global(), was); assert.deepEqual(fs.readdirSync(p), ['.git']);
  assert.equal((await git.inspect(p)).branch, 'main'); assert.equal(await git.blank(p), true); fs.writeFileSync(path.join(p, 'a.txt'), 'a'); assert.equal(await git.blank(p), false);
  await assert.rejects(git.create(p, who), /已經有東西/); assert.equal(fs.readFileSync(path.join(p, 'a.txt'), 'utf8'), 'a'); await assert.rejects(git.create(path.join(p, 'in'), who), /另一個 Git 專案/); assert.ok(!fs.existsSync(path.join(p, 'in')));
  for (const [x, w, re] of [['app', who, /完整/], ['\\\\nas\\x', who, /完整/], ['D:\\', who, /名稱/], [path.join(top, 'no', 'x'), who, /外層/], [path.join(top, 'a?b'), who, /不能用/], [path.join(top, 'con'), who, /不能用/], [path.join(top, 'z'), { name: '', email: 'a@b' }, /作者名稱/], [path.join(top, 'z'), { name: 'a', email: 'x' }, /信箱/]]) await assert.rejects(git.create(x, w), re, x);
  assert.deepEqual(fs.readdirSync(top), ['我的 app']); const e = path.join(top, 'empty'); fs.mkdirSync(e); await git.create(e, who); assert.equal(await git.blank(e), true);
});

test('差異很大時：自動產生的檔案不能把真正的程式擠掉，省略的要點名', async t => {
  const { src } = setup(t), base = g(src, 'rev-parse', 'HEAD').trim(), long = (n, w) => Array.from({ length: n }, (_, i) => `${w} ${i} ${'x'.repeat(60)}`).join('\n') + '\n';
  fs.mkdirSync(path.join(src, 'src')); fs.writeFileSync(path.join(src, 'package-lock.json'), long(6000, 'lock')); fs.writeFileSync(path.join(src, 'src', 'pay.js'), '真正的程式\n'); fs.writeFileSync(path.join(src, 'big1.txt'), long(3000, 'b')); fs.writeFileSync(path.join(src, 'zbig2.txt'), long(3000, 'z')); g(src, 'add', '-A'); g(src, 'commit', '-qm', 'x');
  const c = await git.changes(src, base), f = git.fit(c.parts, 150000), all = f.texts.join(''); assert.equal(c.add, 12001); assert.ok(all.length <= 150000, String(all.length)); assert.match(all, /真正的程式/); assert.deepEqual(f.cut, ['big1.txt', 'zbig2.txt']); assert.deepEqual(f.auto, ['package-lock.json']);
  c.files.forEach((x, i) => assert.ok(f.texts[i].includes(x.f), x.f)); assert.match(f.texts[0], /z? ?0 x+[\s\S]*big1\.txt 的差異太長/); assert.deepEqual(git.fit(c.parts, 1e7).cut, []);
  const many = Array.from({ length: 5000 }, (_, i) => ({ f: 'f' + i, text: 'y'.repeat(500), size: 500 })), m = git.fit(many, 150000); assert.equal(m.texts.length, 5000); assert.ok(m.texts.join('').length <= 150000); assert.equal(m.cut.length + m.texts.filter(x => x === many[0].text).length, 5000);
});
test('差異超過 64 MB 也讀得完，結尾的密碼一樣抓得到', async t => {
  const { src } = setup(t), base = g(src, 'rev-parse', 'HEAD').trim(); fs.writeFileSync(path.join(src, 'dump.txt'), ('x'.repeat(999) + '\n').repeat(70000) + 'Password=hunter2222\n'); g(src, 'add', '-A'); g(src, 'commit', '-qm', 'x');
  const c = await git.changes(src, base); assert.equal(c.add, 70001); assert.match(c.warnings.join(), /密碼/); assert.ok(c.parts[0].text.length < 1e6);
});
