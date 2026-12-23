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
const runs = new Map(); let active = 0; const queue = [];
const slot = max => new Promise(r => { const go = () => { active++; r(); }; active < max ? go() : queue.push(go); });
const free = () => { active--; const n = queue.shift(); if (n) n(); };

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
      const p = spawn(exe(), ['-p', '--output-format', 'stream-json', '--verbose', '--restricted', '--strict-mcp-config', '--disable-slash-commands', '--no-session-persistence', '--permission-prompts', 'none', '--permission-mode', 'auto', '--model', MODEL[o.model] || o.model, '--tools', tools, '--settings', sf, '--append-system-prompt', o.system, '--json-schema', JSON.stringify(o.schema), ...[...(o.refs || []).map(f => path.dirname(f)), ...(o.home ? [o.home] : [])].flatMap(d => ['--add-dir', d])], { cwd: o.cwd, env, windowsHide: true });
      runs.set(token, { ...o, pid: p.pid });
      let buf = '', err = '', result, hung = false, beat; const alive = () => { clearTimeout(beat); beat = setTimeout(() => { hung = true; execFile('taskkill', ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true }, () => {}); }, SILENT); }; alive();
      p.stdout.setEncoding('utf8'); p.stderr.setEncoding('utf8');
      p.stdout.on('data', d => { alive(); buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); if (!l.trim()) continue; let j; try { j = JSON.parse(l); } catch { continue; }
        if (j.type === 'assistant') for (const c of j.message?.content || []) if (c.type === 'tool_use' && c.name !== 'StructuredOutput') o.onTool?.(c.name, c.input || {});
        if (j.type === 'result') result = j; } });
      p.stderr.on('data', d => err = (err + d).slice(-1500));
      p.on('error', e => { clearTimeout(beat); no(new Error('無法啟動 Claude Code：' + e.message)); });
      p.on('close', () => {
        clearTimeout(beat);
        const u = result?.usage || {}; o.onUsage?.((u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.output_tokens || 0));
        if (result?.structured_output && !result.is_error) ok(result.structured_output);
        else no(new Error(hung ? '員工太久沒有反應，已先停下。按「繼續」可以接著做' : String(result?.result || result?.errors?.join('; ') || err || 'Claude Code 沒有回傳結果').slice(0, 500)));
      });
      p.stdin.on('error', () => {}); p.stdin.end(o.prompt);
    });
  } finally { runs.delete(token); free(); }
}
const kill = pred => { for (const r of runs.values()) if (pred(r)) execFile('taskkill', ['/PID', String(r.pid), '/T', '/F'], { windowsHide: true }, () => {}); };
module.exports = { ask, kill, runs };
