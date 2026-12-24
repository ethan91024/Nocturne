const { spawn, execFile } = require('child_process'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const KEEP = ['PATH', 'USERPROFILE', 'HOME', 'APPDATA', 'LOCALAPPDATA', 'TEMP', 'TMP', 'SYSTEMROOT', 'SYSTEMDRIVE', 'WINDIR', 'COMSPEC', 'HOMEDRIVE', 'HOMEPATH', 'PATHEXT', 'PROGRAMFILES', 'PROGRAMFILES(X86)', 'PROGRAMDATA', 'USERNAME', 'CLAUDE_CODE_GIT_BASH_PATH'];
const exe = () => { const p = path.join(process.env.USERPROFILE || '', '.local', 'bin', 'claude.exe'); return fs.existsSync(p) ? p : 'claude.exe'; };
// 簡稱對應到哪一版由 Claude Code 決定，舊版會給到前一代，所以這裡直接指定
const MODEL = { opus: 'claude-opus-5-6', sonnet: 'claude-sonnet-5-6' };
// auto mode 用內建規則，再加上老闆的底線
const AUTO = {
  environment: ['$defaults', '**Workspace**: the working directory is a local Git project of the user, who reviews every change in SourceTree and commits by hand. The state before the task is backed up, so ordinary edits and deletions of project files that the task needs are fine.', '**Team database**: a TEST database shared with the whole team exists. Its connection settings may be in the project. It is never a disposable sandbox.'],
  allow: ['$defaults'], soft_deny: ['$defaults'],
  hard_deny: ['$defaults', 'Team Database: running anything that would open a connection to a real (non-mocked, non in-memory) database, read or write, including starting the application or end-to-end tests that use its configured database.', 'Team Impact: pushing, publishing, deploying, sending messages, or changing any system that other people use.', 'Project Data Upload: sending project code, documents or personal data to any network destination.'],
};
const SILENT = Number(process.env.OFFICE_SILENT) || 30 * 60000; // 這麼久沒有任何輸出就當作卡住
// 只算電腦醒著的時間：睡一晚醒來，員工也才剛醒，不能當成卡住
function patience(ms, out, clock = Date.now) {
  const every = Math.min(1e4, ms / 4); let last = clock(), sum = 0, over = false, timer;
  const p = { tick() { if (over) return; const n = clock(); sum += Math.max(0, Math.min(n - last, every * 3)); last = n; if (sum >= ms) { p.stop(); out(); } }, reset() { sum = 0; last = clock(); }, stop() { over = true; clearInterval(timer); } }; timer = setInterval(p.tick, every); timer.unref(); return p;
}
const runs = new Map(); let active = 0; const queue = [];
const slot = max => new Promise(r => { const go = () => { active++; r(); }; active < max ? go() : queue.push(go); });
const free = () => { active--; const n = queue.shift(); if (n) n(); };

// 為什麼停下來：額度用完、登入過期、斷網、Claude 忙線，各有各的說法。只看系統回的錯誤，不看員工寫的內容
const REASON = [['limit', /hit your .*limit|usage limit|credit balance is too low|limit reached/i], ['auth', /not logged in|login expired|run \/login|invalid authentication|oauth token/i], ['net', /unable to connect|connection (refused|dropped|error)|socket is closed|ENOTFOUND|ECONNRE|ETIMEDOUT/i], ['busy', /overloaded|temporarily limiting|high load|\b529\b/i]];
const clock = s => new Date(s * 1000).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' });
function failure(text, limit) {
  const kind = limit?.status === 'rejected' ? 'limit' : REASON.find(r => r[1].test(text))?.[0], until = kind === 'limit' && limit?.status === 'rejected' && limit.resetsAt || 0;
  const e = new Error({ limit: `Claude 的額度用完了${until ? `，預計 ${clock(until)} 恢復` : ''}`, auth: 'Claude Code 的登入過期了，請開 Claude Code 重新登入', net: '連不上 Claude，請確認網路', busy: 'Claude 現在忙線，請晚點再試' }[kind] || text); e.kind = kind; e.until = until * 1000; return e;
}
async function ask(o) { // o: cwd, mode(none|look|read|write)、refs(這次可以讀的附檔，完整路徑), system, prompt, schema, model, port, dataDir, ctx, onTool, max, group
  await slot(o.max);
  const token = crypto.randomBytes(24).toString('hex');
  try {
    if (o.stopped?.()) throw new Error('已暫停');
    return await new Promise((ok, no) => {
      const env = {}; for (const k in process.env) if (KEEP.includes(k.toUpperCase())) env[k] = process.env[k];
      Object.assign(env, { OFFICE_PORT: String(o.port), OFFICE_RUN: token, GIT_TERMINAL_PROMPT: '0' });
      const sf = path.join(o.dataDir, 'hook-settings.json');
      const ours = [{ matcher: '*', hooks: [{ type: 'command', command: process.execPath, args: [path.join(__dirname, '..', 'hook.js')], timeout: 604800, onFailure: 'block' }] }];
      fs.writeFileSync(sf, JSON.stringify({ hooks: { PreToolUse: ours, PermissionDenied: ours }, autoMode: AUTO }));
      const tools = { none: '', look: 'Read', read: 'Read,Glob,Grep', docs: 'Read,Glob,Grep,Edit,Write', tests: 'Read,Glob,Grep,Edit,Write,Bash', write: 'Read,Glob,Grep,Edit,Write,Bash' }[o.mode] + (o.web ? ',WebFetch' : '');
      const p = spawn(exe(), ['-p', '--output-format', 'stream-json', '--verbose', '--restricted', '--strict-mcp-config', '--disable-slash-commands', ...(o.talk ? [o.talk.resume ? '--resume' : '--session-id', o.talk.id] : ['--no-session-persistence']), '--permission-prompts', 'none', '--permission-mode', 'auto', '--model', MODEL[o.model] || o.model, '--tools', tools, '--settings', sf, '--append-system-prompt', o.system, '--json-schema', JSON.stringify(o.schema), ...[...(o.refs || []).map(f => path.dirname(f)), ...(o.home ? [o.home] : [])].flatMap(d => ['--add-dir', d])], { cwd: o.cwd, env, windowsHide: true });
      runs.set(token, { ...o, pid: p.pid });
      let buf = '', err = '', size = 0, result, limit, hung = false; const quiet = patience(SILENT, () => { hung = true; execFile('taskkill', ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true }, () => {}); });
      p.stdout.setEncoding('utf8'); p.stderr.setEncoding('utf8');
      p.stdout.on('data', d => { quiet.reset(); buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); if (!l.trim()) continue; let j; try { j = JSON.parse(l); } catch { continue; }
        if (j.type === 'assistant' && j.message?.usage) { const u = j.message.usage; size = (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0); }
        if (j.type === 'assistant') for (const c of j.message?.content || []) if (c.type === 'tool_use' && c.name !== 'StructuredOutput') o.onTool?.(c.name, c.input || {});
        if (j.type === 'rate_limit_event') limit = j.rate_limit_info;
        if (j.type === 'result') result = j; } });
      p.stderr.on('data', d => err = (err + d).slice(-1500));
      p.on('error', e => { quiet.stop(); no(new Error('無法啟動 Claude Code：' + e.message)); });
      p.on('close', () => {
        quiet.stop();
        const u = result?.usage || {}; if (size) o.onSize?.(size); o.onUsage?.((u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.output_tokens || 0));
        if (result?.structured_output && !result.is_error) ok(result.structured_output);
        else { const why = String(result?.result || result?.errors?.join('; ') || err.split('\n').filter(l => !l.startsWith('[claude-code:')).join('\n').trim() || 'Claude Code 沒有回傳結果').slice(0, 500); no(hung ? new Error('員工太久沒有反應，已先停下。按「繼續」可以接著做') : result && !result.is_error ? new Error(why) : failure(why, limit)); }
      });
      p.stdin.on('error', () => {}); p.stdin.end(o.prompt);
    });
  } finally { runs.delete(token); free(); }
}
// 接著做用的對話紀錄由 Claude Code 存在使用者資料夾，用完就刪。只刪我們自己取的編號，不碰老闆的對話
const forget = (ids, root = path.join(process.env.USERPROFILE || '', '.claude', 'projects')) => { ids = ids.filter(i => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(i)); if (!ids.length) return; let l = []; try { l = fs.readdirSync(root); } catch {}
  for (const d of l) for (const i of ids) { const f = path.join(root, d, i); try { if (!fs.existsSync(f + '.jsonl') && !fs.existsSync(f)) continue; fs.rmSync(f + '.jsonl', { force: true }); fs.rmSync(f, { recursive: true, force: true }); fs.rmdirSync(path.join(root, d)); } catch {} } }; // 資料夾裡還有別的東西時 rmdir 會失敗，正好留著
const kill = pred => { for (const r of runs.values()) if (pred(r)) execFile('taskkill', ['/PID', String(r.pid), '/T', '/F'], { windowsHide: true }, () => {}); };
// 上次突然關掉時留下的員工程序：只找命令列裡有我們自己資料夾的，不會動到老闆開的 Claude Code
// before：只收這個時間以前就在跑的，剛開工的員工不能算進去
const sweep = (settings, copies, before = Date.now()) => new Promise(ok => execFile('powershell', ['-NoProfile', '-NonInteractive', '-Command', `$a=$env:SWEEP_A;$b=$env:SWEEP_B;$c=$b.Replace('\\','/');Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne $PID -and $_.CreationDate -and ([DateTimeOffset]$_.CreationDate).ToUnixTimeMilliseconds() -lt [long]$env:SWEEP_T -and $_.Name -match '^(claude|node|bash|sh|cmd|powershell|pwsh|java|javac)\\.exe$' -and $_.CommandLine -and ($_.CommandLine.Contains($a) -or $_.CommandLine.Contains($b) -or $_.CommandLine.Contains($c)) } | ForEach-Object { $_.ProcessId }`], { windowsHide: true, timeout: 30000, env: { ...process.env, SWEEP_A: settings, SWEEP_B: copies, SWEEP_T: String(Math.floor(before)) } }, (e, o) => {
  const ids = String(o || '').split(/\s+/).filter(x => /^\d+$/.test(x) && +x !== process.pid); if (!ids.length) return ok(0); let n = ids.length; for (const i of ids) execFile('taskkill', ['/PID', i, '/T', '/F'], { windowsHide: true }, () => { if (!--n) ok(ids.length); });
}));
module.exports = { patience, forget, ask, kill, runs, sweep, failure };
