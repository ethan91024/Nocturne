// 安全規則：每一次工具呼叫都會先經過 decide()。
// 原則：踩到底線的直接擋；其他交給 Claude Code 的 auto mode 依後果判斷。
const fs = require('fs'), path = require('path');

const SECRET_NAME = /^(\.env(\..*)?|.*\.(pem|key|pfx|p12|jks|keystore|ppk|kdbx)|id_(rsa|dsa|ecdsa|ed25519).*|\.npmrc|\.netrc|\.pgpass|\.git-credentials|secrets?(\..+)?|credentials?(\..+)?|.*\.publishsettings)$/i;
const SAFE_SAMPLE = /^\.env\.(example|sample|template)$/i;
const CONFIG_EXT = /\.(json|config|xml|ya?ml|properties|ini|toml|conf|cfg|env)$/i;
const SECRET_CONTENT = /(password|passwd|pwd|secret|api[_-]?key|access[_-]?token|private[_-]?key|account[_-]?key)["']?\s*[:=]\s*["']?(?!["'\s,;}]|\$\{|\{\{|<|null|true|false)[^\s"',;]{4,}|BEGIN [A-Z ]*PRIVATE KEY|\w:\/\/[^\s:@\/"']+:[^\s@"']+@/i;
// 不是 key=value 的常見寫法：.NET 的 <add key value>、XML 元素、知名服務的金鑰格式
const WORD = '(?:password|passwd|pwd|passphrase|secret|api[_-]?key|token|private[_-]?key|account[_-]?key|connection[_-]?string)', REAL = String.raw`(?!\$\{|\{\{|#\{)`;
const SECRET_FORMS = [
  new RegExp(String.raw`<[^<>]*\b(?:key|name)\s*=\s*["'][^"']*${WORD}["'][^<>]*\bvalue\s*=\s*["']${REAL}[^"']{4,}["']`, 'i'),
  new RegExp(String.raw`<[^<>]*\bvalue\s*=\s*["']${REAL}[^"']{4,}["'][^<>]*\b(?:key|name)\s*=\s*["'][^"']*${WORD}["']`, 'i'),
  new RegExp(String.raw`<[\w.:-]*${WORD}(?:\s[^<>]*)?>\s*${REAL}[^<\s][^<]{3,}</`, 'i'),
  /["']?\b(?!publicKeyToken)[\w-]{0,200}(?:_pass|_pwd|token)["']?\s*[:=]\s*["']?(?!["'\s,;}]|\$\{|\{\{|<|null|true|false)(?=[^\s"',;]*\d)[^\s"',;]{8,}/i,
  /\b(AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_\w{20,}|xox[abprs]-[\w-]{10,}|sk-[\w-]{20,}|AIza[\w-]{30,})/,
];
// 比對式的時間會隨長度平方增加，內嵌圖片、source map 這種一行就 1 MB 的內容會讓整個伺服器卡住好幾分鐘，所以分段看。
// 前後兩段重疊一半，跨在交界的也看得到；切口對齊到空白，免得 publicKeyToken 被切成 Token 而誤判
const SPAN = 8000, edge = (s, i, d) => { for (let n = 0; n < 300 && i > 0 && i < s.length && !/\s/.test(s[i - 1]); n++) i += d; return i; };
const scan = test => s => { for (let i = 0; ; i += SPAN / 2) { if (test(s.slice(edge(s, i, -1), edge(s, i + SPAN, 1)))) return true; if (i + SPAN >= s.length) return false; } };
const hasSecret = scan(s => SECRET_CONTENT.test(s) || SECRET_FORMS.some(re => re.test(s)));
// 程式碼裡 password = getPassword() 很常見，所以只認寫死的字串和確定是金鑰的格式
const hasKey = scan(s => /BEGIN [A-Z ]*PRIVATE KEY|\w:\/\/[^\s:@\/"']+:[^\s@"'${}]+@|(password|passwd|pwd|secret|api[_-]?key|access[_-]?token|account[_-]?key)["']?\s*[:=]\s*(["'])(?=[\x21-\x7e]*\d)[\x21-\x7e]{6,}?\2|(password|pwd|accountkey)=(?!\{|\$|["'\s;])[^\s"';{}]{4,};/i.test(s) || SECRET_FORMS.at(-1).test(s));
const IMPORTANT = [
  /(^|\/)(package(-lock)?\.json|pnpm-lock\.yaml|yarn\.lock|requirements[^/]*\.txt|pyproject\.toml|poetry\.lock|pom\.xml|build\.gradle(\.kts)?|composer\.(json|lock)|go\.(mod|sum)|Cargo\.(toml|lock))$/i,
  /\.(csproj|vbproj|fsproj|sln|props|targets|sql|dacpac)$/i,
  /(^|\/)(appsettings[^/]*\.json|web[^/]*\.config|app[^/]*\.config|nuget\.config|Dockerfile[^/]*|docker-compose[^/]*|Jenkinsfile|azure-pipelines[^/]*|\.gitlab-ci\.yml|\.gitignore|\.gitattributes|\.gitmodules|schema\.prisma|CLAUDE\.md|\.mcp\.json)$/i,
  /(^|\/)(migrations?|\.github|\.husky|\.claude|\.vscode)\//i,
];
const isSecretName = n => SECRET_NAME.test(n) && !SAFE_SAMPLE.test(n);

function realish(p) { // 解析捷徑/連結；檔案還不存在時解析最近的上層
  let cur = p; const tail = [];
  for (;;) {
    try { return path.join(fs.realpathSync.native(cur), ...tail); }
    catch { const up = path.dirname(cur); if (up === cur) return p; tail.unshift(path.basename(cur)); cur = up; }
  }
}
function checkPath(p, root) {
  if (typeof p !== 'string' || !p || p.includes('\0')) return { bad: '路徑無效' };
  if (/^[\\/]{2}/.test(p)) return { bad: '不能使用網路路徑' };
  const abs = path.resolve(root, p), base = realish(path.resolve(root)), real = realish(abs);
  const rel = path.relative(base, real);
  if (rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel)) return { bad: '超出這個專案的資料夾' };
  const segs = rel.split(/[\\/]/).filter(Boolean);
  if (segs.some(s => s.includes(':') || /[. ]$/.test(s) || /~\d/.test(s) || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(s))) return { bad: '不允許的特殊檔名' };
  if (segs.some(s => /^\.git$/i.test(s))) return { bad: '不能碰 .git 內部資料' };
  return { rel: segs.join('/'), abs: real };
}
const DOC_FILE = /(^|\/)(docs?|文件|說明)\/.*\.(md|markdown|txt|rst|adoc)$|\.(md|markdown|rst|adoc)$|(^|\/)(README|CHANGELOG)[^/]*$/i;
const TEST_FILE = /(^|\/)(tests?|specs?|__tests__|e2e|fixtures)\/|(^|\/)[^/]*[._-](test|spec)\.[a-z]+$|(^|\/)test_[^/]*\.py$|(^|\/)[^/]+\.Tests?\//i, TEST_CLASS = /(^|\/)([A-Z]\w*)?[a-z0-9]Tests?\.(cs|vb|java|kt)$/; // PriceTests.cs 算，latest.js 不算
const deny = reason => ({ d: 'deny', reason });
const allow = () => ({ d: 'allow', reason: '' });

// 底線：不管 auto mode 怎麼判斷都不准。其他指令交給 Claude Code 的 auto mode 依後果判斷，不在這裡列清單
const AT = String.raw`(?:^|[\s;&|("'\`]|[\\/])`, GIT = String.raw`\bgit(?:\.exe)?["']?(?:\s+-(?:"[^"]*"|'[^']*'|[^\s"'])+(?:\s+(?:"[^"]*"|'[^']*'|[^\s"'-]\S*))?)*\s+`;
const DB = '資料庫變更必須由老闆手動執行，請改寫成手動測試步驟'; // 只有從零開始的專案可以寫簽呈問
const NEVER = [
  [new RegExp(GIT + '(push|remote|fetch|pull|clone|submodule|credential|send-email|lfs(?!\\s+(ls-files|status))|svn|p4|daemon|config(?!\\s+(--get|-l|--list)))(?=[\\s"\\x27`;&|)<>]|$)', 'i'), '不能連線或推送到團隊的 Git，也不能改 Git 設定'],
  [new RegExp(GIT + '(commit|switch|merge|rebase|reset|stash|clean|worktree|cherry-pick|revert|am|update-ref|symbolic-ref|filter-branch|gc|prune|repack|init|add|notes(?!\\s+(list|show))|bisect|replace|update-index|read-tree|sparse-checkout|reflog\\s+(expire|delete)|apply(?=[^;&|\\n]*\\s--(index|cached|3way))|restore(?=[^;&|\\n]*\\s(--staged|-S|\\.|\\*|:/)(\\s|$))|checkout(?=[^;&|\\n]*\\s--\\s+(\\.|\\*|:/)(\\s|$))|checkout(?!\\s+(--|\\S+\\s+--)\\s)|(branch|tag)(?=\\s+(?!(-a|-l|-r|-v|-vv|--list|--show-current|--contains|--merged)(\\s|$))\\S))(?=[\\s"\\x27`;&|)<>]|$)', 'i'), '提交、暫存和分支由老闆自己在 SourceTree 處理，你只要把檔案改好；要回復檔案就一次指定一個'],
  [new RegExp(AT + '(curl|wget|iwr|irm|Invoke-(WebRequest|RestMethod)|Start-BitsTransfer|ssh|scp|sftp|ftp|telnet|ncat|nc|rsync|bitsadmin)(\\.exe)?(?=[\\s"\\x27`;&|)<>]|$)', 'i'), '不能自行連線或傳送資料'],
  [new RegExp(AT + '(sqlcmd|bcp|mysql|mysqldump|psql|pg_dump|pg_restore|mongosh?|mongodump|redis-cli|sqlplus|osql|flyway|liquibase)(\\.exe|\\.cmd|\\.bat)?(?=[\\s"\\x27`;&|)<>]|$)|jdbc:\\w+:|\\b(Invoke-Sqlcmd|SqlConnection)\\b', 'i'), '不能連線資料庫，請改寫成手動測試步驟交給老闆'],
  // 各種框架更新資料庫的指令：設定裡接的可能就是團隊共用的那一個。只產生檔案的（makemigrations、migrate:make）不擋
  [/\bmanage\.py["']?\s+(migrate|flush|dbshell|loaddata|inspectdb|sqlflush)\b|\bdjango-admin\s+(migrate|flush|dbshell|loaddata)\b|\bartisan["']?\s+(migrate(?!:status)|db:|schema:)|\b(rails|rake)\s+(db:|dbconsole)|\balembic(\s+-\S+(\s+[^\s-]\S*)?)*\s+(upgrade|downgrade|stamp)\b|\bflask\s+db\s+(upgrade|downgrade|stamp)\b|\bdrizzle-kit\s+(push|migrate|drop)\b|\b(knex|typeorm|sequelize(-cli)?|mikro-orm|typeorm-ts-node-\w+)\b[^;&|\n]*\s(migrate:(?!make)|migration:(?!create|generate|make)|db:|seed:(?!make|generate)|schema:(sync|drop|update|fresh))|\bdotnet-ef\s+database\s+(update|drop)\b|\b(flyway|liquibase):\w|\bgradlew?(\.bat)?\b[^;&|\n]*\s:?([\w-]+:)*((flyway|liquibase)\w*|(update|rollback)(SQL|Count|CountSQL|ToDate|ToDateSQL|TestingRollback)?)(?=\s|$)|\borg\.(flywaydb|liquibase):[^\s;&|]*:\w|\b(goose|dbmate|sqlx)\b[^;&|\n]*\s(up|down|reset|drop|run|revert)\b/, DB],
  [/\b(wrangler|serverless|sls|cdk|pulumi|flyctl|fly|railway|amplify|eb|sst)\s+(deploy|publish|up|destroy|push|launch)\b|(^|[\s;&|])surge\s/i, '不能部署或操作雲端服務'],
  [/\bcertutil(\.exe)?\b[^;&|\n]*-(urlcache|verifyctl)/i, '不能自行連線或傳送資料'],
  [/\b(ef\s+database\s+(update|drop)|prisma\s+(db|migrate)|(npm|pnpm|yarn|npx)(\s+run)?\s+(\S*:)?(migrate|migration|db)(:\S+)?|update-database)(?=[\s"'`;&|)<>]|$)/i, DB],
  [new RegExp(AT + '(docker|podman|kubectl|helm|terraform|aws|az|gcloud|vercel|netlify|firebase|heroku|msdeploy|gh|glab)(\\.exe)?["\']?\\s', 'i'), '不能部署或操作雲端服務'],
  [/\b((npm|pnpm|yarn)(\s+run)?\s+\S*(publish|deploy)|dotnet\s+(publish|nuget\s+push)|mvnw?(\.cmd)?\b[^;&|]*\bdeploy|gradlew?(\.bat)?\b[^;&|]*\b(publish|deploy))/i, '不能發佈或部署'],
  [/\b(npm|pnpm|yarn)\s+(unpublish|login|logout|adduser|owner|token|access|team|org|profile|dist-tag|deprecate|config\s+set)\b/i, '不能更動套件帳號、權限或已發布的版本'],
  [/(^|[\s;&|"'(])(net1?|sc|wevtutil|taskkill|tskill|kill|pkill|killall|runas|sudo|setx|wmic|msiexec|regedit|systemctl|service|auditpol|secedit|bcdedit|Stop-(Service|Process|Computer)|Restart-Computer|shutdown|diskpart|schtasks|Register-ScheduledTask|netsh|icacls|takeown|vssadmin)(\.exe)?(?=[\s"'`;&|)<>]|$)|\breg(\.exe)?\s+(add|delete|import)|\bformat(\.com)?\s+[a-z]:|\bHK(LM|CU):/i, '不能更動電腦的帳號、服務、執行中的程式或系統設定'],
  [/(^|[\s;&|])claude(\.exe)?(?=[\s"'`;&|)<>]|$)|--no-verify|dangerously-skip/i, '不能另外啟動 Claude 或跳過檢查'],
  [/\b(printenv|\/proc\/)|(^|[\s;&|])env(\s*$|\s*[|>])|Get-ChildItem\s+env:|(^|[\s"'\/\\=])\.env(?!\.(example|sample|template))\b|\.ssh\b|\.aws\b|\.git[\\/]/i, '不能讀取密碼、金鑰或環境設定'],
];
// 刪、搬、覆寫的指令只要提到專案以外的位置就擋：備份只涵蓋專案
const MOVES = /(^|[\s;&|(/\\])(rm|del|erase|rd|rmdir|unlink|shred|truncate|mv|move|ren|rename|xcopy|robocopy|mklink|attrib|chmod|chown|rimraf|cp|copy|tee|Remove-Item|Move-Item|Copy-Item)(\.exe)?(?=\s|$)|\bfind\b[^;|&]*-(delete|exec)/i;
const OUTSIDE = /(^|[\s=:;,(>])(\.\.([\\/\s;&|)]|$)|~|[a-z]:([\\/]|$)|[\\/]{2}|[\\/]([\s*;&|)]|$)|\/[^\s/?]{2,}|\/[a-z]\/|\\\S)|[\\/]\.\.([\\/\s]|$)|\$[\w({]|%\w+%|`/i;
// 老闆在專案裡填了 xxx.ps1，才放行那一支，而且只能用這種寫法叫
const PS = 'powershell -NoProfile -ExecutionPolicy Bypass -File ', scriptOf = c => { const m = /^(?:\.[\\/])?([\w-]+(?:[\\/][\w-]+)*\.ps1)$/i.exec(String(c).trim()); return m && m[1].replace(/\\/g, '/'); };
const testLine = c => scriptOf(c) ? PS + scriptOf(c) : c;
// 從零開始的專案常自己寫更新資料庫的腳本：會執行東西的指令，後面出現 migrat 就先問老闆，再排除測試、檢查語法、裝套件、只產生檔案的。只管這種專案，現有專案照舊
const RUNS = /^\s*(?:\w+=\S*\s+)*(?:(?:\S*[\\/])?(?:npm|npx|pnpm|pnpx|yarn|bunx?|node|tsx|ts-node|deno|python[\d.]*|pyw?|poetry|pipenv|uv|php|ruby|bundle|bash|sh|cmd|powershell|pwsh)(?:\.exe|\.cmd)?\s|\.[\\/]\S*migrat)/i;
const HARMLESS = /^\s*(?:node(?:\.exe)?(?:\s+-\S+)*?\s+(?:--check|-c|--test)\s|(?:npm|pnpm|yarn|bun)(?:\.cmd)?\s+(?:install|i|ci|add|test|t)\b|(?:npx|pnpx|bunx)\s+(?:--no-install\s+|--no\s+)?(?:eslint|prettier|tsc|jest|vitest|mocha)\s|python[\d.]*\s+-m\s+(?:py_compile|pytest|unittest)\s)|makemigrations|showmigrations|make:migration|migrat\w*:(?:make|create|generate|status|list)|(?:make|create|generate|new)[-_:]migrat/i;
const ownDb = cmd => cmd.split(/[;&|\r\n]+/).some(x => /\bflask\s.*\sdb\s+(upgrade|downgrade|stamp)\b/.test(x) || RUNS.test(x) && !HARMLESS.test(x) && x.split(/[\s"'=]+/).some(w => /migrat/i.test(w) && !/(^|[._:-])(test|spec)s?([._:-]|$)/i.test(w.split(/[\\/]/).pop())));
function decideBash(input, ctx) {
  const cmd = String(input.command || '').trim(); if (!cmd) return deny('空白指令');
  if (/[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff\x00-\x08\x0b-\x1f]/.test(cmd)) return deny('指令裡有看不見的特殊字元');
  if (input.run_in_background) return deny('不能在背景執行，做完要能收尾');
  const ps = cmd.startsWith(PS) && /^(\S+\.ps1)(?: -Filter [A-Za-z]\w{0,80})?$/.exec(cmd.slice(PS.length)); if (ps && (ctx.testCommands || []).some(c => scriptOf(c) === ps[1])) return { ...allow(), test: true, script: ps[1] };
  // 引號、反斜線、換行可以把同一個指令拆開來寫，拿掉以後再看一次
  const plain = cmd.replace(/\\\r?\n/g, ' '), bare = plain.replace(/\\(?=[a-z])/gi, '').replace(/["']/g, '');
  let db = !!ctx.scratch && (ownDb(plain) || ownDb(bare)); for (const [re, why] of NEVER) if (re.test(cmd) || re.test(plain) || re.test(bare)) { if (why === DB && ctx.scratch) db = true; else return deny(why); }
  const own = (ctx.testCommands || []).find(c => { const f = scriptOf(c); return f && cmd.toLowerCase().includes(path.posix.basename(f).toLowerCase()) && /powershell|pwsh|\.[\\/]/i.test(cmd); }); if (own) return deny('跑測試請單獨執行，前後不要加別的：' + testLine(own) + '（要跑單一測試就在最後加 -Filter 名稱）。系統會在另外複製的地方跑，並回報最後 150 行和結果碼。');
  const words = cmd.toLowerCase().replace(/\\/g, '/').split(/[\s"'`^:;|&<>()=,]+/).filter(Boolean), hidden = new Set((ctx.hidden || []).map(h => h.toLowerCase().split('/').pop()));
  if (words.some(w => { const n = w.split('/').pop(); return hidden.has(n) || isSecretName(n); })) return deny('這是含密碼或金鑰的檔案，不能用指令讀取或修改');
  const real = cmd.replace(/\d?&?>\s*(\/dev\/null|NUL)\b/gi, '').replace(/\d?>&\d/g, '').replace(/["'^]/g, '');
  if ((MOVES.test(real) || />/.test(real)) && OUTSIDE.test(real)) return deny('刪除、搬移、複製或寫檔只能在專案裡，路徑請用相對路徑');
  if (db) { // 只准更新，不准直接操作；而且要單獨執行，不然老闆批的是資料庫，後面卻夾帶別的
    if (/\b(dbshell|dbconsole)\b|\bdb:(shell|console|cli)\b/i.test(bare)) return deny('不能直接操作資料庫，只能用框架的指令更新');
    const one = cmd.replace(/\s2>&1$/, ''); if (/[;&|<>`\r\n]|\$\(/.test(one)) return deny('更新資料庫的指令要單獨執行，前後不要加別的'); if (OUTSIDE.test(one.replace(/["'^]/g, ''))) return deny('更新資料庫只能用這個專案裡的設定，不能指到別的位置');
  }
  if (db) return { d: 'auto', reason: '', key: 'bash:' + cmd, db: true };
  if ((ctx.testCommands || []).includes(cmd)) return { ...allow(), test: true };
  return { d: 'auto', reason: '', key: 'bash:' + cmd };
}
// 含密碼的設定檔：檔名像，或內容有寫死的密碼。程式碼檔不算，不然員工沒辦法工作
const CODE_EXT = /\.(java|jsp|jspf|js|mjs|cjs|ts|tsx|jsx|cs|vb|py|css|scss|html?|vue|sql|md)$/i, SKIP_DIR = /^(\.git|node_modules)$/i;
const secretFile = f => { if (isSecretName(path.basename(f))) return true; if (CODE_EXT.test(f)) return false; try { const st = fs.statSync(f); if (st.size > 2e7) return false; const b = fs.readFileSync(f), wide = b[0] === 0xff && b[1] === 0xfe; if (!wide && b.subarray(0, 4096).includes(0)) return false; const s = b.toString(wide ? 'utf16le' : 'utf8'); return hasKey(s) || hasSecret(s); } catch { return true; } };
function secretList(dir) { // 開工前列一次，搜尋時避開、指令提到就擋
  const out = [], todo = ['']; let n = 0;
  while (todo.length && n < 60000) { const d = todo.pop(); let l; try { l = fs.readdirSync(path.join(dir, d), { withFileTypes: true }); } catch { continue; }
    for (const e of l) { const r = d ? d + '/' + e.name : e.name; if (e.isDirectory()) { if (!SKIP_DIR.test(e.name)) todo.push(r); continue; } n++; if (e.isFile() && (isSecretName(e.name) || /\.(json|config|xml|ya?ml|properties|ini|toml|conf|cfg|env|bat|cmd|ps1|sh|txt)$/i.test(e.name) && secretFile(path.join(dir, r)))) out.push(r); } }
  return out;
}
const dodge = list => [...new Set(list.map(f => '!**/' + path.posix.basename(f).replace(/[^\w.\u4e00-\u9fff-]/g, '?')))].join(' ');
function decide(tool, input = {}, ctx) { // allow／deny，或 auto：交給 Claude Code 的 auto mode
  if (tool === 'StructuredOutput') return allow();
  if (tool === 'WebFetch') { if (!ctx.web) return deny('這個階段不能上網'); const why = require('./docs').checkUrl(input.url); return why ? deny(why) : allow(); }
  // 老闆附的檔案：只能讀這次授權的那幾個，完整路徑要一模一樣
  if (tool === 'Read' || tool === 'Grep') { const p = tool === 'Read' ? input.file_path : input.path; if (typeof p === 'string' && path.isAbsolute(p) && !/^[\\/]{2}/.test(p) && (ctx.refs || []).some(r => realish(path.resolve(p)).toLowerCase() === realish(path.resolve(r)).toLowerCase())) return allow(); }
  if (ctx.mode === 'look') return deny('你只能讀老闆附的檔案');
  const place = p => { const a = checkPath(p, ctx.root); if (!a.bad || !ctx.home || !path.isAbsolute(String(p)) || /^[\\/]{2}/.test(String(p))) return a; const b = checkPath(p, ctx.home); return b.bad ? a : { ...b, out: true }; };
  const secret = c => c.rel.split('/').some(isSecretName) || (ctx.hidden || []).some(h => [ctx.home, ctx.root].some(d => d && realish(path.join(d, h)).toLowerCase() === c.abs.toLowerCase()));
  if (tool === 'Glob' || tool === 'Grep') {
    for (const k of ['pattern', 'glob']) {
      if (tool === 'Grep' && k === 'pattern') continue;
      const v = input[k] && String(input[k]).replace(/[[\]]/g, ''); if (v && (/(^|[\\/{,\s])\.\.([\\/},]|$)/.test(v) || /(^|\s)([a-z]:|[\\/~])/i.test(v) || /\.git([\\/]|$)/i.test(v))) return deny('搜尋樣式請用相對路徑；要換資料夾請用 path');
    }
    const c = place(input.path || ctx.root); if (c.bad) return deny(c.bad); if (c.rel && secret(c)) return deny('這是含密碼或金鑰的檔案'); if (tool === 'Glob') return allow();
    let dir = true; try { dir = fs.statSync(c.abs).isDirectory(); } catch { return deny('找不到這個位置'); }
    if (!dir) return secretFile(c.abs) ? deny('這是含密碼或金鑰的檔案') : allow();
    if (!ctx.hidden?.length) return allow(); if (ctx.hidden.length > 300) return deny('這個專案含密碼的檔案太多，請指定單一檔案搜尋');
    return { ...allow(), input: { ...input, glob: [input.glob, dodge(ctx.hidden)].filter(Boolean).join(' ') } };
  }
  if (['Read', 'Edit', 'Write'].includes(tool)) {
    const c = place(input.file_path); if (c.bad) return deny(c.bad); if (secret(c)) return deny('這是含密碼或金鑰的檔案，不能讀取或修改');
    if (tool === 'Read') { if (!fs.existsSync(c.abs)) return allow(); return fs.statSync(c.abs).isFile() && secretFile(c.abs) ? deny('這個檔案含密碼或金鑰，不能讀取') : allow(); }
    if (!['write', 'docs', 'tests'].includes(ctx.mode)) return deny('這個階段只能看，不能改');
    if (c.out) return deny('只能改 Git 專案裡的檔案，外層的只能看');
    if (fs.existsSync(c.abs) && secretFile(c.abs)) return deny('這個檔案含密碼或金鑰，不能修改，請寫成步驟交給老闆');
    if (ctx.mode === 'docs' && !DOC_FILE.test(c.rel)) return deny('文件人員只能改文件檔，需要改程式請寫在結果裡');
    if (ctx.mode === 'tests' && !TEST_FILE.test(c.rel) && !TEST_CLASS.test(c.rel)) return deny('測試人員只能改測試檔，程式有錯請寫在結果裡交給小組長');
    return { ...allow(), edit: c.rel };
  }
  if (tool === 'Bash') return ['write', 'tests'].includes(ctx.mode) ? decideBash(input, ctx) : deny('這個階段不能執行指令');
  return deny('沒有開放這個工具');
}
// 從零開始的專案要更新資料庫時，先確認它真的在這台電腦上。寫法列不完，所以反過來：找得到本機的證據、又沒看到別台，才回傳空字串；其他都回傳原因
const HERE = /^(localhost|127(\.\d+){3}|0\.0\.0\.0|::1?|\.|\((local|localdb)\)|:memory:|.*\.(db|sqlite3?|mdf))$/i;
const hostOf = v => { let s = String(v).trim().replace(/^tcp:/i, '').replace(/^.*@/, ''); s = /^\[/.test(s) ? s.slice(1).split(']')[0] : /^:/.test(s) ? s : s.replace(/[:,]\d+$/, ''); return s.replace(/\\\\?\w+$/, ''); };
const DB_WORD = /postgres|mysql|mariadb|mssql|sqlserver|mongo|oracle|database|sequelize|knex|typeorm|\bdb\b/i, NAMED = /(?<![\w.-])(["']?)([\w.-]{0,40}?(?:host(?:_?name)?|(?:db|database|sql)\w{0,20}(?:server|addr(?:ess)?)|server(?=["']?[ \t]{0,20}:)))\1[ \t]{0,20}(?::|=>?)[ \t]{0,20}(?![=>])/gi;
const DB_AT = [
  /\b(?:postgres(?:ql)?|postgis|mysql2?|mariadb|mssql|sqlserver|mongodb|cockroachdb|oracle|redis)(?:\+\w+)?:\/\/((?:[^\s"'`\/]{0,200}@)?[^\s"'`\/?;]{0,300})/gi, /\bjdbc:oracle:\w{1,10}:[^@\s"']{0,200}@(?:\/\/)?([^\s"'\/:]+)/gi, /@tcp\(([^)]{0,200})\)/gi,
  /["';=:][ \t]{0,20}(?:Server|Data Source|Host|Address|Addr|Network Address)[ \t]{0,20}=[ \t]{0,20}([^;"'\s]{1,300})/gi, /=[^\s,;"'=]{1,100}\s{1,5}host=([^\s;"',)]{1,300})/gi, /\b(?:mysqli?_connect|new\s+mysqli|(?:pymssql|pymysql|MySQLdb)\.connect)\s*\(\s*["']([^"']*)/gi,
];
function readDb(all, config) { const s = all.replace(/^.*\bdefault_url_options\b.*$/gm, ''); // Rails 寄信用的網址，不是資料庫
  // 這段文字提到的資料庫位置：far 是不在本機或看不出來的，near 是有沒有本機的證據
  const word = DB_WORD.test(s); let near = /sqlite/i.test(s), far = false; // word 只算一次，不然檔案一長就會越來越慢
  const see = (v, sure) => { const h = hostOf(v); if (!h || /^(smtp|mail)[\w-]*\./i.test(h)) return; if (!HERE.test(h)) far = true; else if (sure) near = true; };
  for (const re of DB_AT) for (const m of s.matchAll(re)) see(m[1], true);
  for (const m of s.matchAll(NAMED)) { if (/mail|smtp|localhost$/i.test(m[2]) || /^server$/i.test(m[2]) && !word) continue; // localhost:5432 是位置，不是設定名稱
    const rest = s.slice(m.index + m[0].length, m.index + m[0].length + 300).split(/\r?\n/)[0], sure = word || /db|sql|pg|mongo/i.test(m[2]);
    const said = /^((?:\([^)]*\)|[^,;{}()])*)/.exec(rest)[1], quoted = [...said.matchAll(/(["'`])(.*?)\1/g)].map(x => x[2]).filter(x => !/^[A-Z][A-Z0-9_]*$|^host$/i.test(x) || /^[a-z][\w-]*$/.test(x) && x !== 'host');
    if (/["'`]/.test(said)) quoted.forEach(x => see(x, sure)); else if (config) { const v = /^[^\s#]+/.exec(rest); if (v) see(v[0], sure); } }
  return { near, far };
}
function farDb(dir, cmd = '') {
  if (readDb(cmd, true).far) return '這次的指令接到別的地方'; let near = '', n = 0; const todo = [''];
  while (todo.length) { const d = todo.pop(); let l; try { l = fs.readdirSync(path.join(dir, d), { withFileTypes: true }); } catch { return `${d || '專案資料夾'} 讀不到`; }
    if (d && l.some(e => e.name === 'pyvenv.cfg')) continue;
    for (const e of l) { const r = d ? d + '/' + e.name : e.name; if (e.isDirectory()) { if (!/^(\.git|node_modules|vendor|dist|build|target|bin|obj|__pycache__)$/i.test(e.name)) todo.push(r); continue; }
      const code = /\.([mc]?[jt]s|[jt]sx|py|rb|php|cs|vb|java|kt|kts|go|rs|exs?|gradle|prisma)$/i.test(e.name), config = /^\.env/i.test(e.name) || /\.(json|config|xml|ya?ml|properties|ini|toml|conf|cnf|cfg|env)$/i.test(e.name);
      if (!code && !config || SAFE_SAMPLE.test(e.name) || /^next\.config\./i.test(e.name) || r === 'config/deploy.yml' || /^package(-lock)?\.json$|(^|[-.])lock\b/i.test(e.name)) continue; if (++n > 3000) return '檔案太多，沒辦法全部確認';
      try { const f = path.join(dir, r); if (fs.statSync(f).size > 1e6) return `${r} 太大，沒辦法確認`; const x = readDb(fs.readFileSync(f, 'utf8'), config); if (x.far) return `${r} 裡有不在這台電腦上、或看不出在哪裡的位置`; if (x.near) near ||= r; } catch { return `${r} 讀不到`; } } }
  return near ? '' : '設定裡找不到本機資料庫';
}
// 會從網路下載套件的指令。從零開始的專案每次都要問老闆；npx 加 --no-install 就只用已經裝好的
const INSTALL = [
  /\b(npm|pnpm|yarn|bun)(\.cmd|\.exe)?(?!\s+(run|test|start)\b)[^;&|\n]*\s(install|i|ci|add|update|upgrade|up|create|init|dlx|exec|x|install-test|it)(?=[\s"'`;&|)]|$)/i, /(^|[\s;&|"'(])yarn(\.cmd)?\s*($|[;&|"')])/i,
  /\b(npx|bunx|pnpx)(\.cmd)?\b(?!\s+(--no-install|--no)\s)/i, /\b(pip[\d.]*|pipx|uv|poetry|pdm|conda|mamba)(\.exe)?\b[^;&|\n]*\s(install|add|sync|update|upgrade|download)\b/i, /\buvx\s/i,
  /\bdotnet(\.exe)?\s+(add\b[^;&|\n]*\bpackage|package\s+add|restore|tool\s+(install|update|restore)|workload)\b/i, /\b(Install|Update)-(Package|Module|Script)\b|\bnuget(\.exe)?\s+(install|restore|update)\b/i,
  /\bcargo\s+(add|install|fetch|update)\b|\bgo\s+(get|install|mod\s+(download|tidy))\b|\bcomposer\s+(require|install|update|create-project)\b|\b(gem|bundle)\s+(install|add|update)\b|\b(choco|winget|scoop)\s+(install|upgrade)\b/i,
];
const installs = cmd => INSTALL.some(re => re.test(String(cmd)));
const isImportant = rel => IMPORTANT.some(re => re.test(rel));
module.exports = { decide, farDb, installs, testLine, secretList, checkPath, isSecretName, isImportant, hasSecret, hasKey, CONFIG_EXT };
