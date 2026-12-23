const { execFile } = require('child_process'), fs = require('fs'), path = require('path');
const { isSecretName, hasSecret, CONFIG_EXT } = require('./guard');
const run = (args, cwd, opt = {}) => new Promise((ok, no) => execFile('git', args, {
  cwd, maxBuffer: 64e6, windowsHide: true, timeout: opt.timeout || 300000,
  env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_LFS_SKIP_SMUDGE: '1', GIT_OPTIONAL_LOCKS: '0', ...opt.env },
}, (e, out, err) => e ? no(new Error((err || e.message).trim().slice(0, 800))) : ok(out)));
// 在員工的副本裡執行 git 時，停用 hooks 與外部程式
const SAFE = ['-c', 'core.hooksPath=NUL', '-c', 'core.fsmonitor=false', '-c', 'commit.gpgsign=false', '-c', 'core.longpaths=true', '-c', 'core.quotepath=false'];
const ws = (args, cwd, env) => run([...SAFE, ...args], cwd, { env });

// 貼到外層資料夾時，往下兩層找 Git 專案；只有一個就用它，有好幾個就請老闆選
async function locate(p) {
  if (!path.isAbsolute(p) || /^[\\/]{2}/.test(p) || !fs.existsSync(p) || !fs.statSync(p).isDirectory()) return p; // 路徑有問題的交給 inspect 說明
  if (await run(['rev-parse', '--show-toplevel'], p).then(() => true, () => false)) return p;
  const found = [], look = (d, n) => { let l = []; try { l = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of l) { if (!e.isDirectory() || e.name === 'node_modules' || e.name.startsWith('.')) continue; const x = path.join(d, e.name); if (fs.existsSync(path.join(x, '.git'))) found.push(x); else if (n > 1) look(x, n - 1); } };
  look(p, 2);
  if (found.length > 1) throw new Error(`這個資料夾裡有 ${found.length} 個 Git 專案，請貼其中一個的路徑：${found.slice(0, 6).join('、')}`);
  if (!found.length) throw new Error('這個資料夾和裡面兩層都找不到 Git 專案。員工的修改要靠 Git 才看得到差異，請先用 SourceTree 建立並提交一次');
  return found[0];
}
async function inspect(p) {
  if (!path.isAbsolute(p) || /^[\\/]{2}/.test(p)) throw new Error('請貼上完整的本機路徑，例如 D:\\work\\my-project');
  if (!fs.existsSync(p) || !fs.statSync(p).isDirectory()) throw new Error('找不到這個資料夾');
  let top; try { top = (await run(['rev-parse', '--show-toplevel'], p)).trim(); } catch (e) { throw new Error('這個資料夾不能當 Git 專案使用：' + e.message); }
  if (fs.realpathSync.native(top).toLowerCase() !== fs.realpathSync.native(p).toLowerCase()) throw new Error('請選專案最上層的資料夾：' + path.normalize(top));
  try { await run(['rev-parse', 'HEAD'], p); } catch { throw new Error('這個專案還沒有任何 commit，請先提交一次'); }
  return info(p);
}
async function info(p) {
  const branch = (await run(['rev-parse', '--abbrev-ref', 'HEAD'], p)).trim();
  const dirty = (await run(['status', '--porcelain'], p)).split('\n').filter(Boolean).length;
  return { branch, dirty };
}
async function unseen(p) { // 副本裡沒有的東西：改了沒提交的、沒進 Git 的
  return (await run(['-c', 'core.quotepath=false', 'status', '--porcelain', '--ignored'], p)).split('\n').filter(Boolean).map(l => (l[0] === '!' ? '沒進 Git ' : l[0] === '?' ? '還沒加入 ' : '改了沒提交 ') + l.slice(3)).slice(0, 60);
}
async function author(src) { // 提交用專案原本設定的作者，跟老闆自己提交時一樣
  const get = k => run(['config', '--get', k], src).then(s => s.trim(), () => '');
  const name = await get('user.name'), email = await get('user.email');
  if (!name || !email) throw new Error('這個專案還沒設定 Git 的名字和信箱，請先在 SourceTree 設定作者資訊');
  return { name, email };
}
async function makeCopy(src, dest) {
  const who = await author(src);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const base = (await run(['rev-parse', 'HEAD'], src)).trim(), branch = (await info(src)).branch;
  await run([...SAFE, 'clone', '--no-hardlinks', '--no-tags', '--no-checkout', '--', src, dest], path.dirname(dest));
  await ws(['config', 'core.longpaths', 'true'], dest);
  await ws(['checkout', '-B', 'office', base], dest);
  await ws(['config', 'user.name', who.name], dest); await ws(['config', 'user.email', who.email], dest);
  await ws(['remote', 'remove', 'origin'], dest); // 副本不知道團隊遠端在哪
  const hidden = [];
  for (const f of (await ws(['ls-files', '-z'], dest)).split('\0').filter(Boolean)) {
    const abs = path.join(dest, f); let hide = f.split('/').some(isSecretName);
    try {
      const st = fs.lstatSync(abs);
      if (st.isSymbolicLink()) hide = true;
      else if (!hide && CONFIG_EXT.test(f) && !/(^|\/)(package-lock|composer\.lock)/.test(f) && st.size < 2e6) hide = hasSecret(fs.readFileSync(abs, 'utf8'));
    } catch { continue; }
    if (hide) hidden.push(f);
  }
  for (const f of hidden) { await ws(['update-index', '--skip-worktree', '--', f], dest); fs.rmSync(path.join(dest, f), { force: true }); }
  return { base, branch, hidden };
}
async function commit(dir, msg) {
  await ws(['symbolic-ref', 'HEAD', 'refs/heads/office'], dir); // 就算有人換了分支，成果也一定存在 office
  await ws(['add', '-A'], dir);
  if (!(await ws(['diff', '--cached', '--name-only'], dir)).trim()) return false;
  await ws(['commit', '--no-verify', '-m', msg], dir);
  return true;
}
async function changes(dir, base, traces, to = 'HEAD', env) {
  const o = ['--no-ext-diff', '--no-textconv', '--no-renames'];
  const files = (await ws(['diff', ...o, '--name-status', base, to], dir, env)).trim().split('\n').filter(Boolean).map(l => { const [s, f] = l.split('\t'); return { s, f }; });
  const diff = await ws(['diff', ...o, base, to], dir, env);
  const added = diff.split('\n').filter(l => /^\+(?!\+\+)/.test(l));
  const n = { add: added.length, del: diff.split('\n').filter(l => /^-(?!--)/.test(l)).length };
  const warnings = [];
  const dels = files.filter(f => f.s === 'D'); if (dels.length) warnings.push(`刪除了 ${dels.length} 個檔案：${dels.slice(0, 8).map(f => f.f).join('、')}`);
  if (added.some(l => hasSecret(l))) warnings.push('新增的內容疑似含有密碼或金鑰，請仔細看差異');
  const left = traces && (added.concat(files.filter(f => f.s === 'A').map(f => '+' + f.f)).find(l => traces.test(l)) || ''); if (left) warnings.push(`內容裡可能看得出是辦公室做的，提交前請確認：${left.slice(1).trim().slice(0, 80)}`);
  return { files, diff: diff.slice(0, 400000), cut: diff.length > 400000, ...n, warnings };
}
async function deliver(src, copy, branch) { // 只新增一條分支，不動目前的檔案
  await run(['fetch', '--no-tags', '--no-write-fetch-head', '--', copy, `refs/heads/office:refs/heads/${branch}`], src, { env: { GIT_REFLOG_ACTION: 'branch' } }); // 操作紀錄不寫出副本的路徑
}
async function isMerged(src, branch) { // 分支已經併進目前分支，或被老闆自己刪掉
  try { await run(['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`], src); } catch { return true; }
  try { await run(['merge-base', '--is-ancestor', branch, 'HEAD'], src); return true; } catch { return false; }
}
async function merge(src, branch, target) {
  const i = await info(src);
  if (i.branch !== target) throw new Error(`專案目前在「${i.branch}」分支，任務是從「${target}」開始的。請先在 SourceTree 切回「${target}」`);
  if (i.dirty) throw new Error(`專案有 ${i.dirty} 個還沒提交的變更，為了不影響它們，請先在 SourceTree 提交或暫存`);
  try { await run(['merge', '--no-ff', '--no-edit', branch], src); }
  catch (e) { await run(['merge', '--abort'], src).catch(() => {}); throw new Error('合併有衝突，已還原成合併前的樣子。分支還在，可以用 SourceTree 處理。' + e.message.slice(0, 200)); }
}
module.exports = { locate, inspect, info, unseen, makeCopy, commit, changes, deliver, merge, isMerged };
