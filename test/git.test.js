const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');
const git = require('../lib/git');
const g = (d, ...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: d, stdio: 'pipe' }).toString();
function setup(t) {
  const top = fs.mkdtempSync(path.join(os.tmpdir(), 'office-git-')), src = path.join(top, 'src'), copy = path.join(top, 'copy'); fs.mkdirSync(src); t.after(() => fs.rmSync(top, { recursive: true, force: true, maxRetries: 5 }));
  g(src, 'init', '-qb', 'main'); g(src, 'config', 'user.name', 't'); g(src, 'config', 'user.email', 't@t'); g(src, 'config', 'core.autocrlf', 'false'); g(src, 'remote', 'add', 'origin', 'https://example.invalid/x.git');
  fs.writeFileSync(path.join(src, 'a.txt'), 'one\n'); fs.writeFileSync(path.join(src, '中文.txt'), 'x\n'); fs.writeFileSync(path.join(src, '.env'), 'K=1'); fs.writeFileSync(path.join(src, 'app.json'), '{"c":"Server=x;Password=hunter22"}'); fs.writeFileSync(path.join(src, 'ok.json'), '{"name":"shop"}'); g(src, 'add', '-A'); g(src, 'commit', '-qm', 'init'); return { src, copy };
}
test('副本沒有遠端、金鑰被藏、交付不會刪掉金鑰檔也不動原專案', async t => {
  const { src, copy } = setup(t), i = await git.makeCopy(src, copy); assert.equal(g(copy, 'remote'), ''); assert.deepEqual(i.hidden.sort(), ['.env', 'app.json']); assert.ok(!fs.existsSync(path.join(copy, '.env'))); assert.ok(fs.existsSync(path.join(copy, 'ok.json')));
  fs.writeFileSync(path.join(copy, 'a.txt'), 'two\n'); fs.rmSync(path.join(copy, '中文.txt')); assert.ok(await git.commit(copy, 'x')); const c = await git.changes(copy, i.base); assert.deepEqual(c.files.map(f => f.f).sort(), ['a.txt', '中文.txt'].sort()); assert.match(c.warnings.join(), /刪除了 1/);
  await git.deliver(src, copy, 'task-t'); assert.equal(fs.readFileSync(path.join(src, 'a.txt'), 'utf8'), 'one\n'); assert.equal(g(src, 'branch', '--show-current').trim(), 'main'); assert.equal(g(src, 'status', '--porcelain'), '');
  assert.equal(await git.isMerged(src, 'task-t'), false); await git.merge(src, 'task-t', 'main'); assert.equal(fs.readFileSync(path.join(src, 'a.txt'), 'utf8'), 'two\n'); assert.equal(await git.isMerged(src, 'task-t'), true); assert.equal(await git.isMerged(src, 'task-none'), true); assert.ok(fs.existsSync(path.join(src, '.env')));
});
test('合併衝突會完整還原；分支不對或有未提交變更都不合併', async t => {
  const { src, copy } = setup(t); await git.makeCopy(src, copy); fs.writeFileSync(path.join(copy, 'a.txt'), 'theirs\n'); await git.commit(copy, 'x'); await git.deliver(src, copy, 'task-t');
  fs.writeFileSync(path.join(src, 'a.txt'), 'mine\n'); await assert.rejects(git.merge(src, 'task-t', 'main'), /還沒提交/); assert.equal(fs.readFileSync(path.join(src, 'a.txt'), 'utf8'), 'mine\n');
  g(src, 'commit', '-qam', 'mine'); const head = g(src, 'rev-parse', 'HEAD'); await assert.rejects(git.merge(src, 'task-t', 'main'), /衝突/); assert.equal(g(src, 'rev-parse', 'HEAD'), head); assert.equal(g(src, 'status', '--porcelain'), ''); assert.equal(fs.readFileSync(path.join(src, 'a.txt'), 'utf8'), 'mine\n');
  g(src, 'checkout', '-qb', 'other'); await assert.rejects(git.merge(src, 'task-t', 'main'), /切回/);
});
test('不是專案根目錄、不存在、沒有 commit 都不收', async t => { const { src } = setup(t); fs.mkdirSync(path.join(src, 'sub')); await assert.rejects(git.inspect(path.join(src, 'sub')), /最上層/); await assert.rejects(git.inspect(src + 'zz'), /找不到/); await assert.rejects(git.inspect('relative'), /完整/); });
test('副本被換到別的分支，成果還是交得出來', async t => { const { src, copy } = setup(t), i = await git.makeCopy(src, copy); g(copy, 'checkout', '-qb', 'other'); fs.writeFileSync(path.join(copy, 'a.txt'), 'new\n'); assert.ok(await git.commit(copy, 'x')); assert.equal((await git.changes(copy, i.base)).files.length, 1); await git.deliver(src, copy, 'task-t'); assert.equal(g(src, 'show', 'task-t:a.txt'), 'new\n'); });
test('提交紀錄用專案自己的作者，看不到辦公室字樣', async t => {
  const { src, copy } = setup(t); g(src, 'config', 'user.name', '小明'); g(src, 'config', 'user.email', 'ming@example.invalid'); await git.makeCopy(src, copy); fs.writeFileSync(path.join(copy, 'a.txt'), 'new\n'); await git.commit(copy, '調整文字'); await git.deliver(src, copy, 'task-t'); await git.merge(src, 'task-t', 'main');
  const all = execFileSync('git', ['log', '-2', '--format=%an|%ae|%cn|%ce|%B'], { cwd: src }).toString(); assert.doesNotMatch(all, /office/i); assert.match(all, /小明\|ming@example\.invalid\|小明\|ming@example\.invalid\|調整文字/); assert.match(all, /Merge branch 'task-t'/); for (const f of ['HEAD', 'refs/heads/main', 'refs/heads/task-t']) assert.doesNotMatch(fs.readFileSync(path.join(src, '.git/logs', f), 'utf8'), /office|copy/i, f);
});
test('檔案內容留下辦公室字樣會提醒', async t => { const { src, copy } = setup(t), i = await git.makeCopy(src, copy); fs.writeFileSync(path.join(copy, 'a.txt'), '規則待老闆確認\n'); await git.commit(copy, 'x'); assert.match((await git.changes(copy, i.base, /老闆/)).warnings.join(), /看得出/); fs.writeFileSync(path.join(copy, 'a.txt'), '規則待確認\n'); await git.commit(copy, 'y'); assert.deepEqual((await git.changes(copy, i.base, /老闆/)).warnings, []); });

test('貼外層資料夾會找到裡面唯一的 Git 專案，有多個或沒有時說清楚', async () => {
  const fs = require('fs'), path = require('path'), os = require('os'), { execFileSync } = require('child_process'), { locate } = require('../lib/git');
  const top = fs.mkdtempSync(path.join(os.tmpdir(), 'loc-')), mk = d => { fs.mkdirSync(path.join(top, d), { recursive: true }); execFileSync('git', ['init', '-q'], { cwd: path.join(top, d) }); };
  try {
    fs.mkdirSync(path.join(top, 'tools')); await assert.rejects(locate(top), /找不到 Git 專案/);
    mk('外層/WEB'); assert.equal(await locate(top), path.join(top, '外層', 'WEB')); assert.equal(await locate(path.join(top, '外層', 'WEB')), path.join(top, '外層', 'WEB'));
    mk('b'); await assert.rejects(locate(top), /有 2 個 Git 專案/);
  } finally { fs.rmSync(top, { recursive: true, force: true }); }
});
