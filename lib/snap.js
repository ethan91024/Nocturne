// 員工直接改老闆的專案，所以開工前先存一份「當時的樣子」。用放在 data/backup 的另一個 Git 記，完全不碰專案自己的 .git
const { execFile } = require('child_process'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const BUILT = /^(\.git|node_modules|build|target|dist|out|bin|obj|test-classes|test-reports|\.metadata|\.gradle|logs?|temp|tmp)$/i;
const raw = (args, cwd, env) => new Promise((ok, no) => execFile('git', ['--literal-pathspecs', '-c', 'core.hooksPath=NUL', '-c', 'core.fsmonitor=false', '-c', 'core.longpaths=true', '-c', 'core.quotepath=false', '-c', 'core.safecrlf=false', '-c', 'user.name=x', '-c', 'user.email=x@x', '-c', 'commit.gpgsign=false', '-c', 'gc.auto=0', ...args], { cwd, maxBuffer: 256e6, windowsHide: true, timeout: 300000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0', ...env } }, (e, o, err) => e ? no(new Error((err || e.message).trim().slice(0, 600))) : ok(o)));
const bytes = (args, cwd, env) => new Promise((ok, no) => execFile('git', args, { cwd, encoding: 'buffer', maxBuffer: 256e6, windowsHide: true, timeout: 300000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', ...env } }, (e, o) => e && !(e.code > 0 && e.code < 128) ? no(e) : ok({ code: e ? e.code : 0, out: o })));
const envOf = (src, dir) => ({ GIT_DIR: path.join(dir, 'git'), GIT_WORK_TREE: src }), z = s => s.split('\0').filter(Boolean);
const save = (from, to) => { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(from, to); };
const lines = new Map(); // 同一份備份一次只做一件事，不然 Git 會互相鎖住
const queued = f => (src, dir, ...a) => { const p = (lines.get(dir) || Promise.resolve()).catch(() => {}).then(() => { fs.rmSync(path.join(dir, 'git', 'index.lock'), { force: true }); return f(src, dir, ...a); }); lines.set(dir, p); const end = () => { if (lines.get(dir) === p) lines.delete(dir); }; p.then(end, end); return p; };
async function tree(src, dir) { const e = envOf(src, dir); await raw(['add', '-A', '--', '.'], src, e); return (await raw(['write-tree'], src, e)).trim(); }
async function begin(src, dir) {
  const e = envOf(src, dir); fs.mkdirSync(dir, { recursive: true });
  await raw(['init', '-q'], src, e); await raw(['config', 'core.bare', 'false'], src, e);
  for (const k of ['core.ignorecase', 'core.symlinks', 'core.filemode']) { const v = (await raw(['config', '--get', k], src).catch(() => '')).trim(); if (v) await raw(['config', k, v], src, e); }
  const objects = path.resolve(src, (await raw(['rev-parse', '--git-path', 'objects'], src)).trim()), exclude = path.resolve(src, (await raw(['rev-parse', '--git-path', 'info/exclude'], src)).trim());
  fs.mkdirSync(path.join(e.GIT_DIR, 'objects', 'info'), { recursive: true }); fs.writeFileSync(path.join(e.GIT_DIR, 'objects', 'info', 'alternates'), objects.replace(/\\/g, '/') + '\n'); // 先借用，加快速度
  await raw(['config', 'core.autocrlf', 'false'], src, e); fs.mkdirSync(path.join(e.GIT_DIR, 'info'), { recursive: true }); fs.writeFileSync(path.join(e.GIT_DIR, 'info', 'attributes'), '* -text !eol -filter -ident -working-tree-encoding\n'); // 原樣存，換行和編碼一個位元都不改
  if (fs.existsSync(exclude)) save(exclude, path.join(e.GIT_DIR, 'info', 'exclude'));
  await raw(['read-tree', (await raw(['rev-parse', 'HEAD'], src)).trim()], src, e);
  const base = (await raw(['commit-tree', await tree(src, dir), '-m', 'x'], src, e)).trim(); await raw(['update-ref', 'refs/heads/base', base], src, e);
  await raw(['repack', '-a', '-d', '-q'], src, e); fs.rmSync(path.join(e.GIT_DIR, 'objects', 'info', 'alternates'), { force: true }); // 收成自己的一份，老闆之後清理歷史也還原得了
  let sum = 0; const missed = []; // 沒進 Git 的檔案（文件、設定）另外存；編譯產物不存
  for (const f of z(await raw(['ls-files', '-z', '-o', '-i', '--exclude-standard'], src))) { if (f.split('/').some(x => BUILT.test(x))) continue; try { const s = fs.lstatSync(path.join(src, f)); if (!s.isFile()) continue; if (s.size > 2e7 || (sum += s.size) > 5e8) { missed.push(f); continue; } save(path.join(src, f), path.join(dir, 'loose', f)); } catch { missed.push(f); } }
  return { base, missed: missed.length };
}
const made = dir => { try { return fs.readFileSync(path.join(dir, 'made.txt'), 'utf8').split('\n').filter(Boolean); } catch { return []; } }; // 員工新增的檔案
function touch(src, dir, rel) { fs.writeFileSync(path.join(dir, 'edit.txt'), ''); if (!intended(dir).includes(rel)) fs.appendFileSync(path.join(dir, 'touched.txt'), rel + '\n'); const to = path.join(dir, 'loose', rel), from = path.join(src, rel); if (fs.existsSync(to) || made(dir).includes(rel)) return; if (fs.existsSync(from)) save(from, to); else fs.appendFileSync(path.join(dir, 'made.txt'), rel + '\n'); } // 要改的檔案再存一次，補上前面沒存到的
const walk = (d, out = [], at = '') => { let l = []; try { l = fs.readdirSync(path.join(d, at), { withFileTypes: true }); } catch {} for (const e of l) { const r = at ? at + '/' + e.name : e.name; e.isDirectory() ? walk(d, out, r) : out.push(r); } return out; };
const same = (a, b) => { try { return fs.readFileSync(a).equals(fs.readFileSync(b)); } catch { return false; } };
async function loose(src, dir, base) { // 沒進 Git 的檔案裡，有哪些跟開工前不同
  const known = new Set(z(await raw(['ls-tree', '-r', '-z', '--name-only', base], src, envOf(src, dir)))), d = path.join(dir, 'loose'); return walk(d).filter(f => !known.has(f) && !same(path.join(d, f), path.join(src, f)));
}
const seen = new Map(), hash = f => { try { const s = fs.statSync(f), k = s.mtimeMs + '|' + s.ctimeMs + '|' + s.size, o = seen.get(f); if (o?.[0] === k) return o[1]; const h = crypto.createHash('sha1').update(fs.readFileSync(f)).digest('hex'); seen.set(f, [k, h]); return h; } catch { return ''; } }, afterOf = dir => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'after.json'), 'utf8')); } catch { return null; } };
async function seal(src, dir) { // 記下做完時的樣子，之後才分得出是不是老闆自己又改過
  const t = await tree(src, dir), a = {}; for (const f of [...walk(path.join(dir, 'loose')), ...made(dir)]) a[f] = hash(path.join(src, f)); fs.writeFileSync(path.join(dir, 'after.json'), JSON.stringify(a)); return t;
}
async function list(src, dir, a, b) { const o = z(await raw(['diff', '--no-renames', '--name-status', '-z', a, b], src, envOf(src, dir))), r = new Map(); for (let i = 0; i < o.length; i += 2) r.set(o[i + 1], o[i][0]); return r; }
// 停下來之後，專案有沒有被別人動過。mark 是停下來時的樣子；alive 是突然關掉前最後還活著的時間，在那之前改的算員工的
const stamp = f => { for (let p = f; ; p = path.dirname(p)) { try { const s = fs.lstatSync(p); return Math.max(s.mtimeMs, s.ctimeMs); } catch { if (path.dirname(p) === p) return Infinity; } } }; // 檔案被刪掉時看它的資料夾
const intended = dir => { try { return fs.readFileSync(path.join(dir, 'touched.txt'), 'utf8').split('\n').filter(Boolean); } catch { return []; } };
async function compare(src, dir, base, mark, alive) {
  const cur = await tree(src, dir), theirs = f => !alive || stamp(path.join(src, f)) > alive + 3000, moved = [...(await list(src, dir, mark, cur)).keys()].filter(theirs), mine = new Set([...(await list(src, dir, base, mark)).keys(), ...intended(dir)]);
  const known = new Set(z(await raw(['ls-tree', '-r', '-z', '--name-only', cur], src, envOf(src, dir))).concat(z(await raw(['ls-tree', '-r', '-z', '--name-only', base], src, envOf(src, dir))))), after = afterOf(dir) || {}, was = new Set(made(dir)), loose = [], looseBoth = [];
  for (const f in after) { if (known.has(f) || hash(path.join(src, f)) === after[f] || !theirs(f)) continue; loose.push(f); if (mine.has(f) || was.has(f) || hash(path.join(dir, 'loose', f)) !== after[f]) looseBoth.push(f); }
  // 突然關掉前不久跑過指令：指令改了哪些檔案沒有逐一記錄，之後又變動的就分不出是誰改的，一律要問
  const time = f => { try { return fs.statSync(path.join(dir, f)).mtimeMs; } catch { return 0; } }, murky = !!alive && time('shell.txt') > time('after.json') - 6e5, late = !!alive && time('edit.txt') > time('after.json') - 2000, asked = new Set(intended(dir)), unsure = moved.filter(f => murky && !mine.has(f) || late && asked.has(f)); // 最後一次記錄之後才改的檔案也一樣
  return { cur, moved, both: moved.filter(f => murky || mine.has(f)).concat(looseBoth), loose, unsure };
}
const row = async (src, dir, t) => new Map(z(await raw(['ls-tree', '-r', '-z', t], src, envOf(src, dir))).map(l => { const i = l.indexOf('\t'), [mode, , sha] = l.slice(0, i).split(' '); return [l.slice(i + 1), mode + ' ' + sha]; }));
// 把老闆中途的修改算進「開工前的樣子」：之後看差異不會算成員工改的，還原也不會蓋掉。兩邊改到同一段分不開時，整個檔案當成老闆的
async function adopt(src, dir, base, mark, c) {
  const e = envOf(src, dir), [b, m, n] = [await row(src, dir, base), await row(src, dir, mark), await row(src, dir, c.cur)], mixed = [], put = [], tmp = path.join(dir, 'merge');
  for (const f of c.moved) {
    const B = b.get(f), M = m.get(f), N = n.get(f); let to = N;
    if (B !== M && N !== B && N) {
      to = null; if (B && M && [B, M, N].every(x => x.startsWith('100'))) {
        fs.mkdirSync(tmp, { recursive: true }); const at = ['b', 'm', 'n'].map(k => path.join(tmp, k)); for (const [i, x] of [B, M, N].entries()) fs.writeFileSync(at[i], (await bytes(['cat-file', 'blob', x.split(' ')[1]], src, e)).out);
        const r = await bytes(['merge-file', '-p', at[0], at[1], at[2]], src, e); if (!r.code) { fs.writeFileSync(at[0], r.out); to = N.split(' ')[0] + ' ' + (await raw(['hash-object', '-w', '--no-filters', at[0]], src, e)).trim(); } }
      if (!to) { mixed.push(f); to = N; }
    }
    put.push([f, to]);
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  if (put.length) {
    const x = { ...e, GIT_INDEX_FILE: path.join(dir, 'adopt.idx') }; fs.rmSync(x.GIT_INDEX_FILE, { force: true }); await raw(['read-tree', base], src, x);
    const gone = put.filter(p => !p[1]), kept = put.filter(p => p[1]), info = gone.concat(kept).map(([f, v]) => v ? `${v}\t${f}\0` : `0 ${'0'.repeat(40)}\t${f}\0`).join('');
    await new Promise((ok, no) => { const p = execFile('git', ['update-index', '-z', '--index-info'], { cwd: src, windowsHide: true, env: { ...process.env, ...x } }, err => err ? no(err) : ok()); p.stdin.on('error', () => {}); p.stdin.end(info); });
    base = (await raw(['commit-tree', (await raw(['write-tree'], src, x)).trim(), '-m', 'x'], src, e)).trim(); await raw(['update-ref', 'refs/heads/base', base], src, e); fs.rmSync(x.GIT_INDEX_FILE, { force: true });
  }
  for (const f of c.loose) { const to = path.join(dir, 'loose', f), from = path.join(src, f); if (c.both.includes(f)) mixed.push(f); if (fs.existsSync(from)) save(from, to); else fs.rmSync(to, { force: true }); }
  if (c.loose.length) fs.writeFileSync(path.join(dir, 'made.txt'), made(dir).filter(f => !c.loose.includes(f)).map(f => f + '\n').join(''));
  return { base, mixed };
}
const shell = dir => fs.writeFileSync(path.join(dir, 'shell.txt'), '');
async function restore(src, dir, base, end) { // 只還原「做完後就沒人再動過」的檔案，老闆自己後來改的不碰
  const e = envOf(src, dir), cur = await tree(src, dir), done = [], kept = []; end ||= cur;
  const work = await list(src, dir, base, end), later = await list(src, dir, end, cur);
  for (const [f, s] of work) { const abs = path.join(src, f); if (later.has(f)) { kept.push(f); continue; } if (s === 'A') fs.rmSync(abs, { force: true }); else await raw(['checkout', base, '--', f], src, e); done.push(f); }
  const after = afterOf(dir), moved = f => after && f in after && after[f] !== hash(path.join(src, f)), inGit = new Set(z(await raw(['ls-files', '-z'], src, e)));
  for (const f of made(dir)) { const abs = path.join(src, f); if (work.has(f) || inGit.has(f) || !fs.existsSync(abs)) continue; if (moved(f)) kept.push(f); else { save(abs, path.join(dir, 'replaced', f)); fs.rmSync(abs); done.push(f); } }
  for (const f of await loose(src, dir, base)) { const abs = path.join(src, f); if (moved(f)) { kept.push(f); continue; } if (fs.existsSync(abs)) save(abs, path.join(dir, 'replaced', f)); save(path.join(dir, 'loose', f), abs); done.push(f); }
  return { done, kept };
}
async function mirror(src, dir, to) { await tree(src, dir); fs.mkdirSync(to, { recursive: true }); await raw(['checkout-index', '-a', '-f', '--prefix=' + to.replace(/\\/g, '/') + '/'], src, envOf(src, dir)); }
module.exports = { begin: queued(begin), touch, shell, loose, list, compare: queued(compare), adopt: queued(adopt), seal: queued(seal), restore: queued(restore), mirror: queued(mirror), envOf };
