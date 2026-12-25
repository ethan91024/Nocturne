// 自動執行測試前的檢查與準備。測試會用老闆的電腦權限跑，所以跑之前先看這次改了什麼
const { spawn, execFile } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const run = (a, cwd, env) => new Promise((ok, no) => execFile('git', ['-c', 'core.quotepath=false', '-c', 'core.fsmonitor=false', ...a], { cwd, maxBuffer: 64e6, windowsHide: true, env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', ...env } }, (e, o) => e ? no(e) : ok(o)));
const RISKY = /DriverManager|\bjdbc:|InitialContext|HttpClient|URLConnection|openConnection\s*\(|openStream\s*\(|\bSocket(Channel)?\s*\(|\.lookup\s*\(|ProcessBuilder|getRuntime\s*\(|child_process|Sql(Server)?Connection|SQLServerDataSource|createConnection|Process\.Start|os\.system|subprocess|Invoke-(WebRequest|RestMethod|Expression)|deleteRecursively|deleteDirectory|rmSync|Files\.(delete|walk)/;
async function review(copy, base, script, env) { const git = (a, d) => run(a, d, env); // 回傳要問老闆的理由；沒問題就回空字串
  if (script) { const same = await git(['diff', '--name-only', base, '--', script], copy).catch(() => 'x'), known = await git(['cat-file', '-e', `${base}:${script}`], copy).then(() => true, () => false); if (same.trim() || !known) return { why: `測試腳本 ${script} 跟開工前不同，請先看過`, sig: await digest(copy, [script]) }; }
  const added = (await git(['diff', '--no-ext-diff', '--no-textconv', '--unified=0', base], copy)).split('\n').filter(l => /^\+(?!\+\+)/.test(l)).map(l => l.slice(1));
  for (const f of (await git(['ls-files', '-z', '-o', '--exclude-standard'], copy)).split('\0').filter(Boolean)) try { added.push(...fs.readFileSync(path.join(copy, f), 'utf8').split('\n')); } catch {}
  const bad = added.filter(l => RISKY.test(l)); if (!bad.length) return null;
  return { why: '這次新增的程式碼可能會連線、啟動程式或刪檔，測試會真的執行它：' + bad[0].trim().slice(0, 120), sig: crypto.createHash('sha1').update(bad.join('\n')).digest('hex') };
}
const digest = async (d, l) => crypto.createHash('sha1').update(l.map(f => { try { return fs.readFileSync(path.join(d, f)); } catch { return ''; } }).join()).digest('hex');
const NOJAVAC = '這台電腦找不到 javac（沒裝 JDK），沒辦法編譯，測試跑不了。這不是程式的問題，不要改程式。請標成尚未驗證，並告訴老闆要先裝 JDK';
// Eclipse 的 Java 專案：腳本只在沒有 build\classes 時才編譯，會測到舊程式，也讀不了開頭有 BOM 的檔案，所以每次由系統重新編譯
async function prepare(copy, script) {
  let text = ''; try { text = fs.readFileSync(path.join(copy, script), 'utf8'); } catch { return ''; }
  if (!/build\\classes/.test(text) || !fs.existsSync(path.join(copy, 'src'))) return '';
  if (fs.existsSync(path.join(copy, '.git')) && await run(['check-ignore', '-q', 'build/classes/x'], copy).then(() => false, () => true)) return ''; // 會進 Git 的資料夾不碰；複製出來跑測試的地方沒有 .git，可以編
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nocturne-src-')), list = [], out = path.join(copy, 'build', 'classes');
  try {
    const walk = d => { for (const e of fs.readdirSync(path.join(copy, d), { withFileTypes: true })) { const r = path.join(d, e.name); if (e.isDirectory()) walk(r); else if (/\.java$/i.test(e.name) && e.isFile()) { let b = fs.readFileSync(path.join(copy, r)); if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) b = b.subarray(3); const f = path.join(tmp, r); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, b); list.push(`"${f.replace(/\\/g, '/')}"`); } } };
    walk('src'); if (!list.length) return ''; fs.writeFileSync(path.join(tmp, 'list.txt'), list.join('\n'));
    for (const d of [path.join(copy, 'build'), out]) if (fs.existsSync(d) && fs.lstatSync(d).isSymbolicLink()) throw new Error('build 資料夾是捷徑，不能使用'); fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
    const cp = ['WebContent/WEB-INF/lib', 'test-lib'].map(d => path.join(copy, d, '*')).join(';'), rel = (text.match(/--release\s+(\d+)/) || [])[1];
    const [code, err] = await new Promise(ok => { let e = ''; const p = spawn('javac', ['-J-Dstdout.encoding=UTF-8', '-J-Dstderr.encoding=UTF-8', '-encoding', 'UTF-8', ...(rel ? ['--release', rel] : []), '-nowarn', '-proc:none', '-cp', cp, '-d', out, '@' + path.join(tmp, 'list.txt')], { windowsHide: true }), k = setTimeout(() => p.kill(), 300000); p.stderr.setEncoding('utf8').on('data', d => e += d); p.on('error', x => { clearTimeout(k); ok([1, x]); }); p.on('close', c => { clearTimeout(k); ok(c === null ? [1, '編譯超過 5 分鐘，已先停下'] : [c, e]); }); }); // 不用 spawn 的 timeout：啟動失敗時它的計時器不會清掉，程序會多卡 5 分鐘
    if (err instanceof Error) throw Object.assign(new Error(err.code === 'ENOENT' ? NOJAVAC : '沒辦法啟動 javac：' + err.message), { setup: true }); // 不是程式寫錯，不能叫員工去改程式
    if (!code) return ''; fs.rmSync(out, { recursive: true, force: true });
    return err.split(tmp + path.sep).join('').split(tmp).join('').replace(/\\/g, '/').slice(0, 4000) || '編譯失敗';
  } catch (e) { throw e.setup ? e : new Error('準備測試時失敗：' + e.message); } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}
module.exports = { review, prepare, NOJAVAC };
