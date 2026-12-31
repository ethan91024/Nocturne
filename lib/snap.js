// 員工直接改老闆的專案，所以開工前先存一份「當時的樣子」。用放在 data/backup 的另一個 Git 記，完全不碰專案自己的 .git
const { execFile, execFileSync } = require('child_process'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const BUILT = /^(\.git|node_modules|build|target|dist|out|bin|obj|test-classes|test-reports|\.metadata|\.gradle|logs?|temp|tmp)$/i;
const { gone } = require('./git');
const raw = (args, cwd, env) => new Promise((ok, no) => gone(cwd) ? no(gone(cwd)) : execFile('git', ['--literal-pathspecs', '-c', 'core.hooksPath=NUL', '-c', 'core.fsmonitor=false', '-c', 'core.longpaths=true', '-c', 'core.quotepath=false', '-c', 'core.safecrlf=false', '-c', 'user.name=x', '-c', 'user.email=x@x', '-c', 'commit.gpgsign=false', '-c', 'gc.auto=0', ...args], { cwd, maxBuffer: 256e6, windowsHide: true, timeout: 300000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0', ...env } }, (e, o, err) => e ? no(new Error((err || e.message).trim().slice(0, 600))) : ok(o)));
const bytes = (args, cwd, env) => new Promise((ok, no) => execFile('git', args, { cwd, encoding: 'buffer', maxBuffer: 256e6, windowsHide: true, timeout: 300000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', ...env } }, (e, o) => e && !(e.code > 0 && e.code < 128) ? no(e) : ok({ code: e ? e.code : 0, out: o })));
const envOf = (src, dir) => ({ GIT_DIR: path.join(dir, 'git'), GIT_WORK_TREE: src }), z = s => s.split('\0').filter(Boolean);
const save = (from, to) => { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(from, to); };
const lines = new Map(); // 同一份備份一次只做一件事，不然 Git 會互相鎖住
const queued = f => (src, dir, ...a) => { const p = (lines.get(dir) || Promise.resolve()).catch(() => {}).then(() => { fs.rmSync(path.join(dir, 'git', 'index.lock'), { force: true }); return f(src, dir, ...a); }); lines.set(dir, p); const end = () => { if (lines.get(dir) === p) lines.delete(dir); }; p.then(end, end); return p; };
// Windows 的保留名稱：指令寫錯（2>nul）會真的生出叫 nul 的檔案，Git 讀不了，整份備份、記錄、還原都會跟著失敗。備份一律跳過，員工留下的由 sweep() 收走
const ODD = /(^|\/)(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i, SHUN = '# 保留名稱\n' + ['con', 'prn', 'aux', 'nul', 'com[1-9]', 'lpt[1-9]'].map(n => n.replace(/^[a-z]+/, w => [...w].map(c => `[${c}${c.toUpperCase()}]`).join('')) + '\n').join('');
const rest = ms => new Promise(ok => setTimeout(ok, ms)), hard = p => '\\\\?\\' + path.resolve(p).replace(/\//g, '\\');
async function tree(src, dir) {
  const e = envOf(src, dir), ex = path.join(e.GIT_DIR, 'info', 'exclude'); let had = ''; try { had = fs.readFileSync(ex, 'utf8'); } catch {} if (!had.includes(SHUN)) { fs.mkdirSync(path.dirname(ex), { recursive: true }); fs.writeFileSync(ex, had + (had && !had.endsWith('\n') ? '\n' : '') + SHUN); }
  for (let n = 0; ; n++) try { await raw(['add', '-A', '--', '.'], src, e); break; } catch (x) { // 編譯器、防毒常常只鎖一下子，等一下就好
    const f = /unable to index file '(.+?)'|open\("(.+?)"\)/.exec(x.message); if (/does not have a commit checked out/.test(x.message)) throw new Error(`「${(f?.[1] || f?.[2] || '專案裡的某個資料夾').replace(/\/$/, '')}」是另一個還沒有任何提交的 Git 專案，所以存不了備份。請先在裡面提交一次，或把它移到別的地方`); if (!f) throw x; if (n < 3) { await rest(500); continue; } throw new Error(`「${f[1] || f[2]}」正被其他程式開著，或沒有權限讀，所以存不了備份。請先關掉用到它的程式再試一次`); }
  return (await raw(['write-tree'], src, e)).trim(); }
async function begin(src, dir) {
  const e = envOf(src, dir); fs.mkdirSync(dir, { recursive: true });
  await raw(['init', '-q'], src, e); await raw(['config', 'core.bare', 'false'], src, e);
  for (const k of ['core.ignorecase', 'core.symlinks', 'core.filemode']) { const v = (await raw(['config', '--get', k], src).catch(() => '')).trim(); if (v) await raw(['config', k, v], src, e); }
  const objects = path.resolve(src, (await raw(['rev-parse', '--git-path', 'objects'], src)).trim()), exclude = path.resolve(src, (await raw(['rev-parse', '--git-path', 'info/exclude'], src)).trim());
  fs.mkdirSync(path.join(e.GIT_DIR, 'objects', 'info'), { recursive: true }); fs.writeFileSync(path.join(e.GIT_DIR, 'objects', 'info', 'alternates'), objects.replace(/\\/g, '/') + '\n'); // 先借用，加快速度
  await raw(['config', 'core.autocrlf', 'false'], src, e); fs.mkdirSync(path.join(e.GIT_DIR, 'info'), { recursive: true }); fs.writeFileSync(path.join(e.GIT_DIR, 'info', 'attributes'), '* -text !eol -filter -ident -working-tree-encoding\n'); // 原樣存，換行和編碼一個位元都不改
  if (fs.existsSync(exclude)) save(exclude, path.join(e.GIT_DIR, 'info', 'exclude'));
  await raw(['read-tree', (await raw(['rev-parse', 'HEAD'], src)).trim()], src, e);
  fs.writeFileSync(path.join(dir, 'odd.json'), JSON.stringify(z(await raw(['ls-files', '-z', '-o', '--exclude-standard'], src)).filter(f => ODD.test(f))));
  const base = (await raw(['commit-tree', await tree(src, dir), '-m', 'x'], src, e)).trim(); await raw(['update-ref', 'refs/heads/base', base], src, e);
  await raw(['repack', '-a', '-d', '-q'], src, e); fs.rmSync(path.join(e.GIT_DIR, 'objects', 'info', 'alternates'), { force: true }); // 收成自己的一份，老闆之後清理歷史也還原得了
  let sum = 0; const missed = []; // 沒進 Git 的檔案（文件、設定）另外存；編譯產物不存
  const { files, inner } = await others(src); if (Object.keys(inner).length) fs.writeFileSync(path.join(dir, 'inner.json'), JSON.stringify(inner));
  for (const f of [...files, ...Object.values(inner).flat()]) { try { const s = fs.lstatSync(path.join(src, f)); if (!s.isFile()) continue; if (s.size > 2e7 || (sum += s.size) > 5e8) { missed.push(f); continue; } save(path.join(src, f), path.join(dir, 'loose', f)); } catch { missed.push(f); } }
  return { base, missed: missed.length };
}
// 專案的 Git 不管的檔案：被忽略的，還有包在裡面的另一個 Git（子專案），那整包都要另外存
async function others(src) {
  const files = [], inner = {}, ls = (d, ...a) => raw(['ls-files', '-z', ...a], d).then(z);
  const links = async at => (await ls(path.join(src, at), '-s')).filter(l => l.startsWith('160000')).map(l => l.slice(l.indexOf('\t') + 1));
  const look = async (at, all) => { const d = path.join(src, at), out = [], subs = new Set(await links(at)), put = l => { for (const f of l) { if (f.split('/').some((x, i, a) => BUILT.test(x) && (i < a.length - 1 || !all))) continue; if (f.endsWith('/')) subs.add(f.slice(0, -1)); else if (!subs.has(f) && !ODD.test(f)) out.push(at + f); } };
    if (all) put(await ls(d, '-c')); const o = await ls(d, '-o', '--exclude-standard'); if (all) put(o); else put(o.filter(f => f.endsWith('/'))); put(await ls(d, '-o', '-i', '--exclude-standard'));
    for (const s of subs) if (fs.existsSync(path.join(d, s, '.git'))) { const k = at + s; if (!(k in inner)) { inner[k] = []; inner[k] = await look(k + '/', true); } } return out; };
  files.push(...await look('', false)); return { files, inner };
}
const innerOf = dir => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'inner.json'), 'utf8')); } catch { return null; } };
async function born(src, dir) { // 子專案裡，開工前沒有的檔案
  const old = innerOf(dir); if (!old) return []; const had = new Set([...Object.values(old).flat(), ...made(dir)]); return Object.values((await others(src)).inner).flat().filter(f => !had.has(f));
}
async function sweep(src, dir) { // 員工跑過指令才需要：指令改了什麼沒有逐一記錄
  if (!fs.existsSync(path.join(dir, 'shell.txt'))) return; let odd = null; try { odd = JSON.parse(fs.readFileSync(path.join(dir, 'odd.json'), 'utf8')); } catch {}
  if (odd) for (const f of z(await raw(['ls-files', '-z', '-o', '--exclude-standard'], src))) if (ODD.test(f) && !odd.includes(f)) try { const a = hard(path.join(src, f)), to = path.join(dir, 'replaced', f + '_'); if (fs.lstatSync(a).isFile()) { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, fs.readFileSync(a)); fs.unlinkSync(a); } } catch {}
  const l = await born(src, dir); if (l.length) fs.appendFileSync(path.join(dir, 'made.txt'), l.map(f => f + '\n').join(''));
}
const made = dir => { try { return fs.readFileSync(path.join(dir, 'made.txt'), 'utf8').split('\n').filter(Boolean); } catch { return []; } }; // 員工新增的檔案
// 員工前面用指令新增的：在做完的樣子裡、不在開工前的樣子裡。這種不能存成「原本就有的」，不然還原時會被放回來
const fresh = (src, dir, rel, base, mark) => { if (!base || !mark || base === mark) return false; try { return execFileSync('git', ['--literal-pathspecs', 'diff-tree', '-r', '-z', '--name-only', '--diff-filter=A', '--no-renames', base, mark, '--', rel], { cwd: src, windowsHide: true, timeout: 20000, stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, ...envOf(src, dir) } }).length > 0; } catch { return false; } }; // 查不出來就照舊多存一份
function touch(src, dir, rel, base, mark) { fs.writeFileSync(path.join(dir, 'edit.txt'), ''); if (!intended(dir).includes(rel)) fs.appendFileSync(path.join(dir, 'touched.txt'), rel + '\n'); const to = path.join(dir, 'loose', rel), from = path.join(src, rel); if (fs.existsSync(to) || made(dir).includes(rel)) return; if (fs.existsSync(from)) { if (!fresh(src, dir, rel, base, mark)) save(from, to); } else fs.appendFileSync(path.join(dir, 'made.txt'), rel + '\n'); } // 要改的檔案再存一次，補上前面沒存到的
const walk = (d, out = [], at = '') => { let l = []; try { l = fs.readdirSync(path.join(d, at), { withFileTypes: true }); } catch {} for (const e of l) { const r = at ? at + '/' + e.name : e.name; e.isDirectory() ? walk(d, out, r) : out.push(r); } return out; };
const same = (a, b) => { try { return fs.readFileSync(a).equals(fs.readFileSync(b)); } catch { return false; } };
async function loose(src, dir, base) { // 沒進 Git 的檔案裡，有哪些跟開工前不同
  const known = new Set(z(await raw(['ls-tree', '-r', '-z', '--name-only', base], src, envOf(src, dir)))), d = path.join(dir, 'loose'); return walk(d).filter(f => !known.has(f) && !same(path.join(d, f), path.join(src, f)));
}
const seen = new Map(), hash = f => { try { const s = fs.statSync(f), k = s.mtimeMs + '|' + s.ctimeMs + '|' + s.size, o = seen.get(f); if (o?.[0] === k) return o[1]; const h = crypto.createHash('sha1').update(fs.readFileSync(f)).digest('hex'); seen.set(f, [k, h]); return h; } catch { return ''; } }, afterOf = dir => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'after.json'), 'utf8')); } catch { return null; } };
// since 是員工停手的時間，在那之後才改的檔案不算員工的，維持上一次記錄（prev）的樣子。被刪掉的看不出時間：員工要跑指令才刪得掉，沒跑過就是老闆刪的；跑過就照樣記成員工的，還原時才救得回來
async function seal(src, dir, prev, since, { valid, hold = true } = {}) { // valid：寫下去之前再問一次還算不算數，不算就整份作廢，回傳 null。hold：停手的瞬間又變動的，要不要列成分不清。
  // 記下做完時的樣子，之後才分得出是不是老闆自己又改過
  const old = afterOf(dir); await sweep(src, dir); let t = await tree(src, dir); const ran = fs.existsSync(path.join(dir, 'shell.txt')), a = {}, late = f => { try { const s = fs.lstatSync(path.join(src, f)); return Math.max(s.mtimeMs, s.ctimeMs) > since; } catch { return !ran; } };
  for (const f of [...walk(path.join(dir, 'loose')), ...made(dir)]) { a[f] = hash(path.join(src, f)); if (prev && since) { const own = hash(path.join(dir, 'loose', f)), was = old && f in old ? old[f] : own; if (a[f] !== was && late(f)) { if (hold && was === own && (ran || intended(dir).includes(f))) fs.appendFileSync(path.join(dir, 'held.txt'), f + '\n'); a[f] = was; } } }
  if (prev && since) { const l = [...(await list(src, dir, prev, t)).keys()].filter(late); if (l.length) { const did = intended(dir), h = l.filter(f => ran || did.includes(f)); if (hold && h.length) fs.appendFileSync(path.join(dir, 'held.txt'), h.map(f => f + '\n').join('')); const m = await row(src, dir, prev); t = await graft(src, dir, t, l.map(f => [f, m.get(f)]), path.join(dir, 'late.idx')); } }
  if (valid && !valid()) return null; fs.writeFileSync(path.join(dir, 'after.json'), JSON.stringify(a)); return t;
}
async function list(src, dir, a, b) { const o = z(await raw(['diff', '--no-renames', '--name-status', '-z', a, b], src, envOf(src, dir))), r = new Map(); for (let i = 0; i < o.length; i += 2) r.set(o[i + 1], o[i][0]); return r; }
// 停下來之後，專案有沒有被別人動過。mark 是停下來時的樣子；alive 是突然關掉前最後還活著的時間，在那之前改的算員工的
const held = dir => { try { return [...new Set(fs.readFileSync(path.join(dir, 'held.txt'), 'utf8').split('\n').filter(Boolean))]; } catch { return []; } }; // 停手的瞬間又變動、員工也可能改過的，分不清是誰的
const stamp = f => { for (let p = f; ; p = path.dirname(p)) { try { const s = fs.lstatSync(p); return Math.max(s.mtimeMs, s.ctimeMs); } catch { if (path.dirname(p) === p) return Infinity; } } }; // 檔案被刪掉時看它的資料夾
const intended = dir => { try { return fs.readFileSync(path.join(dir, 'touched.txt'), 'utf8').split('\n').filter(Boolean); } catch { return []; } };
async function compare(src, dir, base, mark, alive) {
  { const l = await born(src, dir), old = innerOf(dir); if (l.length) { old[''] = [...(old[''] || []), ...l]; fs.writeFileSync(path.join(dir, 'inner.json'), JSON.stringify(old)); } } // 停下來時多出來的算老闆的，還原不能刪
  const cur = await tree(src, dir), theirs = f => !alive || stamp(path.join(src, f)) > alive + 3000, moved = [...(await list(src, dir, mark, cur)).keys()].filter(theirs), mine = new Set([...(await list(src, dir, base, mark)).keys(), ...intended(dir)]);
  const known = new Set(z(await raw(['ls-tree', '-r', '-z', '--name-only', cur], src, envOf(src, dir))).concat(z(await raw(['ls-tree', '-r', '-z', '--name-only', base], src, envOf(src, dir))))), after = afterOf(dir) || {}, was = new Set(made(dir)), loose = [], looseBoth = [], hold = held(dir);
  for (const f in after) { if (known.has(f) || hash(path.join(src, f)) === after[f] || !theirs(f)) continue; loose.push(f); if (mine.has(f) || was.has(f) || hold.includes(f) || hash(path.join(dir, 'loose', f)) !== after[f]) looseBoth.push(f); }
  // 突然關掉前不久跑過指令：指令改了哪些檔案沒有逐一記錄，之後又變動的就分不出是誰改的，一律要問
  const time = f => { try { return fs.statSync(path.join(dir, f)).mtimeMs; } catch { return 0; } }, murky = !!alive && time('shell.txt') > time('after.json') - 6e5, late = !!alive && time('edit.txt') > time('after.json') - 2000, asked = new Set(intended(dir)), unsure = moved.filter(f => murky && !mine.has(f) || late && asked.has(f)); // 最後一次記錄之後才改的檔案也一樣
  return { cur, moved, both: moved.filter(f => murky || mine.has(f)).concat(looseBoth), loose, unsure };
}
// 跟記錄完全一樣，沒有人動過
async function still(src, dir, mark) { return await tree(src, dir) === mark && Object.entries(afterOf(dir) || {}).every(([f, h]) => hash(path.join(src, f)) === h) && !(await born(src, dir)).length; }
const row = async (src, dir, t) => new Map(z(await raw(['ls-tree', '-r', '-z', t], src, envOf(src, dir))).map(l => { const i = l.indexOf('\t'), [mode, , sha] = l.slice(0, i).split(' '); return [l.slice(i + 1), mode + ' ' + sha]; }));
// 三方合併：從 b 變成 o 和 t 的兩份修改合在一起，分不開或不是文字檔就回傳 null
async function blend(src, dir, b, o, t) {
  if (![b, o, t].every(x => x?.startsWith('100'))) return null; const e = envOf(src, dir), tmp = path.join(dir, 'merge'); fs.mkdirSync(tmp, { recursive: true });
  try { const at = ['b', 'm', 'n'].map(k => path.join(tmp, k)); for (const [i, x] of [b, o, t].entries()) fs.writeFileSync(at[i], (await bytes(['cat-file', 'blob', x.split(' ')[1]], src, e)).out);
    const r = await bytes(['merge-file', '-p', at[1], at[0], at[2]], src, e).catch(() => ({ code: 1 })); if (r.code) return null;
    fs.writeFileSync(at[0], r.out); return t.split(' ')[0] + ' ' + (await raw(['hash-object', '-w', '--no-filters', at[0]], src, e)).trim(); } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}
async function graft(src, dir, base, put, idx = path.join(dir, 'adopt.idx')) { // 把幾個檔案換進一份紀錄裡，回傳新的紀錄。put：[路徑, "模式 內容"]，沒有內容就是刪掉
  const x = { ...envOf(src, dir), GIT_INDEX_FILE: idx }; fs.rmSync(idx, { force: true }); await raw(['read-tree', base], src, x);
  const info = put.filter(p => !p[1]).concat(put.filter(p => p[1])).map(([f, v]) => v ? `${v}\t${f}\0` : `0 ${'0'.repeat(40)}\t${f}\0`).join('');
  await new Promise((ok, no) => { const p = execFile('git', ['update-index', '-z', '--index-info'], { cwd: src, windowsHide: true, env: { ...process.env, ...x } }, err => err ? no(err) : ok()); p.stdin.on('error', () => {}); p.stdin.end(info); });
  return (await raw(['write-tree'], src, x)).trim();
}
// 專案裡這個檔案現在的內容，用 Git 的編號表示；沒有這個檔案就是空的。備份原樣存、不轉換，所以自己算得出來
const idOf = abs => { let s; try { s = fs.lstatSync(abs); } catch { return ''; } if (s.isDirectory()) return 'dir'; const b = s.isSymbolicLink() ? Buffer.from(fs.readlinkSync(abs)) : fs.readFileSync(abs); return crypto.createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex'); };
const shaOf = v => v ? v.split(' ')[1] : '', busy = e => !e.code ? e : new Error('有檔案寫不進去，可能正被其他程式開著，所以沒有換：' + e.message);
const emptied = abs => { try { if (fs.lstatSync(abs).isDirectory()) fs.rmdirSync(abs); } catch {} }; // 空資料夾佔著同名的位置
const load = async (src, dir, v) => v && (await bytes(['cat-file', 'blob', shaOf(v)], src, envOf(src, dir))).out, set = (src, f, data) => { const abs = path.join(src, f); if (data) { fs.mkdirSync(path.dirname(abs), { recursive: true }); fs.writeFileSync(abs, data); } else away(src, abs); };
// 這些檔案裡，照那一份紀錄的 .gitignore 本來就不歸 Git 管的。別版改了 .gitignore 會讓老闆的檔案露出來，看起來像是那一版新增的
async function veiled(src, dir, tr, files) {
  const had = await row(src, dir, tr), ask = files.filter(f => !had.has(f)), at = path.join(dir, 'veil'); if (!ask.length) return new Set(); fs.rmSync(at, { recursive: true, force: true }); fs.mkdirSync(at, { recursive: true });
  try { for (const [f, v] of had) if (/(^|\/)\.gitignore$/.test(f)) set(at, f, await load(src, dir, v)); return new Set(z(await new Promise((ok, no) => { const p = execFile('git', ['-c', 'core.quotepath=false', 'check-ignore', '--no-index', '-z', '--stdin'], { cwd: at, windowsHide: true, maxBuffer: 256e6, env: { ...process.env, ...envOf(at, dir) } }, (e, o) => e && e.code !== 1 ? no(e) : ok(o)); p.stdin.on('error', () => {}); p.stdin.end(ask.map(f => f + '\0').join('')); }))); } finally { fs.rmSync(at, { recursive: true, force: true }); }
}
// 只抽掉某一段的修改（from → to），之後的步驟和老闆自己改的都留著。有任何一個檔案分不開就整個不動，回傳 clash。
// before：真的動手前先叫一次，交出要寫什麼、寫完會是什麼樣子，存進硬碟後才寫；寫到一半被關掉，之後用 patch() 寫完。back：沒寫成、已經放回去了
async function undo(src, dir, from, to, end, { skip = [], before = () => {}, back = () => {} } = {}) {
  for (let n = 0; ; n++) { const r = await swap(src, dir, from, to, end, skip, before, back); if (r) return r; if (n > 4) throw new Error('專案裡的檔案一直在變，所以沒有換。等它停下來再按一次'); await rest(200); }
}
async function swap(src, dir, from, to, end, skip, before, back) {
  const cur = await tree(src, dir), hit = [...(await list(src, dir, from, to)).keys()], [F, T, C, E] = [await row(src, dir, from), await row(src, dir, to), await row(src, dir, cur), end && await row(src, dir, end)], clash = [], put = [], then = [];
  const less = async (f, x) => { const a = F.get(f), b = T.get(f); if (x === a) return x; if (x === b && (!a || /^1[02]0/.test(a))) return a; return await blend(src, dir, b, x, a) || false; }, bare = hit.some(f => /(^|\/)\.gitignore$/.test(f)), hide = bare ? await veiled(src, dir, from, hit) : new Set(), out = bare ? await veiled(src, dir, to, hit) : new Set();
  for (const f of hit) { const x = C.get(f), n = skip.includes(f) ? false : await less(f, x), m = n === false ? false : E ? await less(f, E.get(f)) : undefined; if (n === false || m === false) { clash.push(f); continue; } then.push([f, m]); if (n !== x && !(hide.has(f) && !n) && !(out.has(f) && !x && idOf(path.join(src, f)))) put.push([f, n || '', x || '']); }
  if (clash.length) return { clash };
  if (hide.size) { const x = envOf(src, dir), l = [...hide].filter(f => C.has(f)); for (let i = 0; i < l.length; i += 200) await raw(['rm', '--cached', '-f', '-q', '--ignore-unmatch', '--', ...l.slice(i, i + 200)], src, x); } // 換完又不歸 Git 管了，紀錄裡也不要再盯著
  put.sort((a, b) => !!a[1] - !!b[1]); const next = E && await graft(src, dir, end, then), data = []; /* 先刪後寫，檔案和資料夾同名才換得過去 */ for (const [, n, x] of put) data.push([await load(src, dir, n), await load(src, dir, x)]);
  before(put, next); let i = 0, err, moved = false, stand = ''; // 從這裡到寫完中間不能停下來等別的事，老闆剛好存檔才不會被蓋掉
  try { for (; i < put.length; i++) { const [f, n, x] = put[i], abs = path.join(src, f); if (n) emptied(abs); const now = idOf(abs); if (now !== shaOf(x)) { moved = true; if (now === 'dir') stand = f; break; } set(src, f, data[i][0]); } } catch (e) { err = e; }
  if (err || moved) { let whole = true; for (const [j, [f, n, x]] of [...put.entries()].reverse()) { if (j > i) continue; if (x) emptied(path.join(src, f)); const now = idOf(path.join(src, f)); if (now === shaOf(x) || j === i && moved || now !== shaOf(n) && j < i) continue; for (let k = 0; ; k++) try { set(src, f, data[j][1]); break; } catch { if (k > 4) { whole = false; break; } await rest(200); } } if (whole) back(); if (err) throw busy(err); if (!whole) throw busy(Object.assign(new Error('放不回去'), { code: 'EBUSY' })); return stand ? { clash: [stand] } : null; }
  marks(src, dir, put); return { clash, files: put.map(p => p[0]), end: next };
}
const marks = (src, dir, put) => { const a = afterOf(dir); if (a) { for (const [f] of put) if (f in a) a[f] = hash(path.join(src, f)); fs.writeFileSync(path.join(dir, 'after.json'), JSON.stringify(a)); } };
// 把幾個檔案在好幾份紀錄裡都改成同一個樣子
async function pin(src, dir, from, files, trees) { const r = await row(src, dir, from), out = []; for (const t of trees) out.push(await graft(src, dir, t, files.map(f => [f, r.get(f)]))); return out; }
async function patch(src, dir, put) { // 上次寫到一半被關掉的，照當時記下的寫完。中間老闆自己改過的不碰
  for (const [f, n, x] of put) { const data = await load(src, dir, n); if (n) emptied(path.join(src, f)); const now = idOf(path.join(src, f)); if (now !== shaOf(n) && now === shaOf(x)) try { set(src, f, data); } catch (e) { throw busy(e); } }
  marks(src, dir, put);
}
// 沒進 Git 的檔案不在紀錄裡，不能單獨退回，只記下這一步動過哪些
const stepOn = dir => { const a = path.join(dir, 'after.json'), b = path.join(dir, 'step.json'); if (fs.existsSync(a)) fs.copyFileSync(a, b); else fs.rmSync(b, { force: true }); };
async function stepOff(src, dir, from, to) {
  const files = [...(await list(src, dir, from, to)).keys()], known = new Set([...(await row(src, dir, from)).keys(), ...(await row(src, dir, to)).keys()]), a = afterOf(dir) || {}; let b = {}; try { b = JSON.parse(fs.readFileSync(path.join(dir, 'step.json'), 'utf8')); } catch {}
  return { files, loose: Object.keys(a).filter(f => !known.has(f) && a[f] !== (b[f] ?? hash(path.join(dir, 'loose', f)))) };
}
// 把老闆中途的修改算進「開工前的樣子」：之後看差異不會算成員工改的，還原也不會蓋掉。兩邊改到同一段分不開時，整個檔案當成老闆的
async function adopt(src, dir, base, mark, c, also = [], sure = true) { // sure：確定是老闆的才算進開工前；分不清的只留在各版，還原照樣收得回
  // also：另外存著的樣子（做到一半那一步的起點、做好的其他版），也要一起算進去，不然之後換回去會把老闆改的拿掉
  const e = envOf(src, dir), [b, m, n] = [await row(src, dir, base), await row(src, dir, mark), await row(src, dir, c.cur)], mixed = [], put = [], odd = also.map(() => []);
  for (const f of c.moved) {
    const B = b.get(f), M = m.get(f), N = n.get(f); let to = N;
    if (B !== M && N !== B && N) {
      to = await blend(src, dir, M, B, N);
      if (!to) { mixed.push(f); to = N; }
    }
    put.push([f, to]);
  }
  also = [...also]; if (put.length) for (const [i, tr] of also.entries()) { if (!tr) continue; const s = await row(src, dir, tr), more = []; for (const f of c.moved) { const S = s.get(f), M = m.get(f), N = n.get(f); let to = N; if (S === M) { if (mixed.includes(f)) odd[i].push(f); } else if (S !== N && N) { to = await blend(src, dir, M, S, N); if (!to) { odd[i].push(f); to = N; } } more.push([f, to]); } also[i] = await graft(src, dir, tr, more); } // odd：分不開，那一份改用老闆的內容
  if (put.length && sure) {
    base = (await raw(['commit-tree', await graft(src, dir, base, put), '-m', 'x'], src, e)).trim(); await raw(['update-ref', 'refs/heads/base', base], src, e);
  }
  for (const f of c.loose) { const to = path.join(dir, 'loose', f), from = path.join(src, f); if (c.both.includes(f)) { mixed.push(f); const first = path.join(dir, 'first', f); if (fs.existsSync(to) && !fs.existsSync(first)) save(to, first); } if (fs.existsSync(from)) save(from, to); else fs.rmSync(to, { force: true }); }
  { const a = afterOf(dir); if (a && c.loose.length) { for (const f of c.loose) a[f] = hash(path.join(dir, 'loose', f)); fs.writeFileSync(path.join(dir, 'after.json'), JSON.stringify(a)); } } // 併好了就以剛存的那份為準，不然一直在寫的紀錄檔每次都會再問。要算存下來的，不能再讀專案：老闆可能剛好又存了一次
  if (c.loose.length && held(dir).length) fs.writeFileSync(path.join(dir, 'held.txt'), held(dir).filter(f => !c.loose.includes(f)).map(f => f + '\n').join('')); // 講過也併好了，不用再問
  if (c.loose.length) fs.writeFileSync(path.join(dir, 'made.txt'), made(dir).filter(f => !c.loose.includes(f)).map(f => f + '\n').join(''));
  if (c.loose.length) try { const to = path.join(dir, 'step.json'), s = JSON.parse(fs.readFileSync(to, 'utf8')); for (const f of c.loose) if (!c.both.includes(f)) s[f] = hash(path.join(src, f)); fs.writeFileSync(to, JSON.stringify(s)); } catch {} // 這一步的起點也要換成老闆改的，才不會說成是這一步改的
  return { base, mixed, also, odd };
}
const shell = dir => fs.writeFileSync(path.join(dir, 'shell.txt'), '');
// 收走員工新增的檔案，因此變空的資料夾也收掉。裡面還有東西的 rmdir 會失敗；資料夾連結不能碰，Windows 會直接刪掉連結，連結裡面又是專案外的東西
const away = (src, abs) => { fs.rmSync(abs, { force: true }); const top = path.resolve(src), from = path.dirname(path.resolve(abs)), real = d => fs.realpathSync.native(d).toLowerCase();
  try { if (real(from) !== path.join(real(top), path.relative(top, from)).toLowerCase()) return; for (let d = from; d.startsWith(top + path.sep); d = path.dirname(d)) fs.rmdirSync(d); } catch {} };
async function restore(src, dir, base, end) { // 只還原「做完後就沒人再動過」的檔案，老闆自己後來改的不碰。寫不進去的列在 stuck，其他照做，之後可以再按一次
  const e = envOf(src, dir), cur = await tree(src, dir), done = [], kept = [], stuck = [], same = [], left = []; end ||= cur; // same：本來就已經是開工前的樣子，沒有真的動到
  const work = await list(src, dir, base, end), later = await list(src, dir, end, cur), [B, C] = [await row(src, dir, base), await row(src, dir, cur)], own = new Set(made(dir)), bare = await veiled(src, dir, base, [...work].filter(([f, s]) => s === 'A' && !own.has(f)).map(x => x[0]));
  const go = async (f, act) => { for (let n = 0; ; n++) try { await act(); done.push(f); return; } catch { if (n > 2) { stuck.push(f); return; } await rest(300); } };
  for (const [f, s] of work) { const abs = path.join(src, f); if (s === 'A' && bare.has(f) && !own.has(f)) { if (!fs.existsSync(path.join(dir, 'loose', f)) && fs.existsSync(abs)) left.push(f); continue; } /* 員工改了 .gitignore 才露出來的，本來就是老闆的 */ if (B.get(f) === C.get(f)) { done.push(f); same.push(f); continue; } if (later.has(f)) { kept.push(f); continue; } await go(f, async () => { if (C.has(f)) save(abs, path.join(dir, 'replaced', f)); if (s === 'A') away(src, abs); else await raw(['checkout', base, '--', f], src, e); }); }
  const after = afterOf(dir), moved = f => after && f in after && after[f] !== hash(path.join(src, f)), inGit = new Set(z(await raw(['ls-files', '-z'], src, e)));
  for (const f of made(dir)) { const abs = path.join(src, f); if (work.has(f) || inGit.has(f) || !fs.existsSync(abs)) continue; if (moved(f)) kept.push(f); else await go(f, () => { save(abs, path.join(dir, 'replaced', f)); away(src, abs); }); }
  for (const f of await loose(src, dir, base)) { const abs = path.join(src, f); if (moved(f)) { kept.push(f); continue; } await go(f, () => { if (fs.existsSync(abs)) save(abs, path.join(dir, 'replaced', f)); save(path.join(dir, 'loose', f), abs); }); }
  return { done, kept, stuck, same, left };
}
async function mirror(src, dir, to) { await tree(src, dir); fs.mkdirSync(to, { recursive: true }); await raw(['checkout-index', '-a', '-f', '--prefix=' + to.replace(/\\/g, '/') + '/'], src, envOf(src, dir)); }
module.exports = { held, intended, still: queued(still), now: queued(tree), undo: queued(undo), patch: queued(patch), pin: queued(pin), veiled: queued(veiled), stepOn, stepOff: queued(stepOff), begin: queued(begin), touch, shell, loose, made, list, compare: queued(compare), adopt: queued(adopt), seal: queued(seal), restore: queued(restore), mirror: queued(mirror), envOf };
