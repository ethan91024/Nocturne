const { execFile } = require('child_process'), fs = require('fs'), path = require('path');
const { hasSecret } = require('./guard');
const gone = cwd => fs.existsSync(cwd) ? null : new Error(`找不到專案資料夾 ${cwd}，可能被搬走、改名，或那個磁碟沒有接上`);
const run = (args, cwd, opt = {}) => new Promise((ok, no) => gone(cwd) ? no(gone(cwd)) : execFile('git', args, {
  cwd, maxBuffer: 64e6, windowsHide: true, timeout: opt.timeout || 300000,
  env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_LFS_SKIP_SMUDGE: '1', GIT_OPTIONAL_LOCKS: '0', ...opt.env },
}, (e, out, err) => e ? no(new Error((err || e.message).trim().slice(0, 800))) : ok(out)));
// 比對差異時停用 hooks 與外部程式
const SAFE = ['-c', 'core.hooksPath=NUL', '-c', 'core.fsmonitor=false', '-c', 'core.longpaths=true', '-c', 'core.quotepath=false'];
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
// 續做前要比對的：分支、目前提交、有沒有合併到一半
async function state(p) {
  const head = (await run(['rev-parse', 'HEAD'], p)).trim(), branch = (await run(['rev-parse', '--abbrev-ref', 'HEAD'], p)).trim(), dir = path.resolve(p, (await run(['rev-parse', '--git-dir'], p)).trim());
  return { head, branch, busy: ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'rebase-merge', 'rebase-apply'].some(f => fs.existsSync(path.join(dir, f))) };
}
const follows = (p, a, b) => run(['merge-base', '--is-ancestor', a, b], p).then(() => true, () => false); // b 是不是從 a 往後提交的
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
// 開新專案：建資料夾、建 Git、做一次空白提交。作者只寫在這個專案裡，不用也不改電腦預設的身分
async function create(p, who) {
  if (!path.isAbsolute(p) || /^[\\/]{2}/.test(p)) throw new Error('請填完整的本機路徑，例如 D:\\work\\my-app');
  const up = path.dirname(p), name = path.basename(p); if (!name || up === p) throw new Error('請在後面加上新資料夾的名稱，例如 D:\\my-app');
  if (/[<>:"|?*\x00-\x1f]|[. ]$/.test(name) || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name)) throw new Error('資料夾名稱有不能用的字');
  if (!who.name || /[<>\r\n]/.test(who.name)) throw new Error('請填 Git 作者名稱，不能有 < >'); if (!/^[^\s@<>]+@[^\s@<>]+$/.test(who.email)) throw new Error('Git 作者信箱的格式不對');
  if (!fs.existsSync(up) || !fs.statSync(up).isDirectory()) throw new Error('找不到外層資料夾：' + up);
  if (await run(['rev-parse', '--show-toplevel'], up).then(() => true, () => false)) throw new Error('這個位置已經在另一個 Git 專案裡，請換個地方');
  const had = fs.existsSync(p); if (had && (!fs.statSync(p).isDirectory() || fs.readdirSync(p).length)) throw new Error('這個資料夾已經有東西了。已經是 Git 專案的話，請改用「加入現有專案」');
  if (!had) fs.mkdirSync(p);
  const env = { GIT_AUTHOR_NAME: who.name, GIT_AUTHOR_EMAIL: who.email, GIT_COMMITTER_NAME: who.name, GIT_COMMITTER_EMAIL: who.email };
  try {
    await ws(['init', '-q', '--template=', '-b', 'main'], p); await ws(['config', 'user.name', who.name], p); await ws(['config', 'user.email', who.email], p);
    await ws(['-c', 'commit.gpgsign=false', 'commit', '-q', '--allow-empty', '-m', '初始提交'], p, env);
  } catch (e) { fs.rmSync(path.join(p, '.git'), { recursive: true, force: true }); if (!had) try { fs.rmdirSync(p); } catch {} throw new Error('沒有建成，已經收回剛剛建的東西：' + e.message); } // 只收自己剛建的
}
// 還沒有任何檔案的專案
const blank = async p => !(await run(['ls-tree', '--name-only', 'HEAD'], p)).trim() && !(await run(['status', '--porcelain'], p)).trim();
module.exports = { gone, create, blank, locate, inspect, info, state, follows, changes };
