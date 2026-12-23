const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');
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
