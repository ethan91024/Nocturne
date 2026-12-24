// Claude Code 每次用工具前都會呼叫這支程式，它把問題轉給辦公室並等答案。連不上就拒絕。
// 辦公室回 auto 時不表態，由 Claude Code 的 auto mode 自己判斷。
let s = '';
const end = o => { console.log(JSON.stringify(o)); process.exit(0); };
const out = (d, r, input, note) => end({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: d, permissionDecisionReason: r, ...(input ? { updatedInput: input } : {}), ...(note ? { additionalContext: note } : {}) } }); // note：老闆的插話，跟著回覆一起送到員工眼前
process.stdin.setEncoding('utf8').on('data', d => s += d).on('end', () => {
  const told = /"hook_event_name"\s*:\s*"PermissionDenied"/.test(s);
  const req = require('http').request({ host: '127.0.0.1', port: process.env.OFFICE_PORT, path: '/hook', method: 'POST', headers: { 'content-type': 'application/json', 'x-run-token': process.env.OFFICE_RUN || '' } }, res => {
    let b = ''; res.setEncoding('utf8').on('data', d => b += d).on('end', () => { if (told) return end({}); try { const j = JSON.parse(b); if (j.d === 'auto') return end(j.note ? { hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext: j.note } } : {}); out(j.d === 'allow' ? 'allow' : 'deny', j.reason || '不允許', j.d === 'allow' && j.input, j.note); } catch { out('deny', '辦公室回應異常'); } }).on('error', () => out('deny', '連線中斷'));
  });
  req.on('error', () => told ? end({}) : out('deny', '辦公室沒有回應，已自動拒絕')); req.end(s);
});
