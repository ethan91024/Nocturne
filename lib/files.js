// 老闆拖進來的檔案：檢查、存一份、轉成員工讀得懂的文字
const fs = require('fs'), path = require('path'), zlib = require('zlib'), { isSecretName, hasSecret, hasKey, CONFIG_EXT } = require('./guard');
const MAX = 20e6, CODE = /\.(js|mjs|cjs|jsx|ts|tsx|vue|svelte|cs|vb|java|kt|py|rb|go|rs|php|c|h|cpp|hpp|swift|sql|html?|cshtml|razor|aspx|css|scss|less|sh|ps1|bat|cmd)$/i;
const no = m => { throw new Error(m); };

function safeName(n) {
  let s = String(n || '').normalize('NFC').replace(/[\x00-\x1f\x7f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '').split(/[\\/]/).pop().replace(/[<>:"|?*~]/g, '_').replace(/^\s+|[. ]+$/g, '');
  const ext = path.extname(s).slice(0, 12), base = s.slice(0, s.length - path.extname(s).length).slice(0, 80);
  s = base + ext; return !s ? '檔案' : /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(s) ? '_' + s : s;
}

// ── 文字 ──
function decode(b) { // Excel 存的 CSV、舊系統的記錄檔常是 Big5，員工只讀得懂 UTF-8
  if (b[0] === 0xff && b[1] === 0xfe) return { s: new TextDecoder('utf-16le').decode(b), was: 'utf16' };
  if (b[0] === 0xfe && b[1] === 0xff) return { s: new TextDecoder('utf-16be').decode(b), was: 'utf16' };
  if (b.includes(0)) return null;
  try { return { s: new TextDecoder('utf-8', { fatal: true }).decode(b), was: 'utf8' }; } catch {}
  try { return { s: new TextDecoder('big5', { fatal: true }).decode(b), was: 'big5' }; } catch {}
  const s = new TextDecoder('big5').decode(b), bad = (s.match(/\ufffd/g) || []).length; return bad * 50 < s.length ? { s, was: 'big5' } : null; // 有零星罕用字解不開還可以接受，太多就不是文字
}
function secretLine(s, test) { // 回傳第幾行像密碼，沒有就 0
  const hint = /pass|pwd|secret|key|token|connection|:\/\/|AKIA|gh[pousr]_|github_pat|xox|sk-|AIza/i; let n = 0;
  for (const l of s.split('\n')) { n++; for (let i = 0; i < l.length; i += 400) { const part = l.slice(i, i + 600); if (hint.test(part) && test(part)) return n; } }
  return 0;
}

// ── Office：docx、xlsx 其實是壓縮的 XML ──
function unzip(b) {
  let e = b.length - 22; while (e >= 0 && b.readUInt32LE(e) !== 0x06054b50) e--; if (e < 0) no('檔案壞了，打不開');
  const out = new Map(); let p = b.readUInt32LE(e + 16), total = 0;
  for (let i = b.readUInt16LE(e + 10); i > 0; i--) {
    if (b.readUInt32LE(p) !== 0x02014b50) no('檔案壞了，打不開');
    const how = b.readUInt16LE(p + 10), size = b.readUInt32LE(p + 20), nl = b.readUInt16LE(p + 28), at = b.readUInt32LE(p + 42), name = b.toString('utf8', p + 46, p + 46 + nl);
    out.set(name, () => { const s = at + 30 + b.readUInt16LE(at + 26) + b.readUInt16LE(at + 28), d = b.subarray(s, s + size); let r; try { r = how === 8 ? zlib.inflateRawSync(d, { maxOutputLength: 60e6 }) : d; } catch { no('內容太大或檔案壞了，請拆小一點再給'); } if ((total += r.length) > 120e6) no('內容太大，請拆小一點再給'); return r.toString('utf8'); });
    p += 46 + nl + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32);
  }
  return out;
}
const plain = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(x[\da-f]+|\d+);/gi, (m, n) => { try { return String.fromCodePoint(n[0] === 'x' ? parseInt(n.slice(1), 16) : +n); } catch { return ''; } }).replace(/&amp;/g, '&');
const attr = (tag, k) => { const m = tag.match(new RegExp(`(?:^|\\s)${k}="([^"]*)"`)); return m ? plain(m[1]) : ''; };
const texts = x => [...x.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([^<]*)<\/t>/g)].map(m => plain(m[1])).join('');
function docx(z) {
  const x = z.get('word/document.xml')(); let out = '';
  for (const m of x.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:(tab|br|cr)(?:\s[^>]*)?\/>|<\/w:(p|tc|tr)>/g)) {
    if (m[1] != null) out += plain(m[1]); else if (m[2]) out += m[2] === 'tab' ? '\t' : '\n'; else if (m[3] === 'p') out += '\n'; else if (m[3] === 'tc') out = out.replace(/\n$/, '') + ' | '; else out += '\n';
  }
  return out.replace(/\n{3,}/g, '\n\n').trim();
}
const DATE_ID = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 45, 46, 47, 50, 51, 52, 53, 54, 55, 56, 57, 58]);
function day(v, old) { const n = +v + (old ? 1462 : 0), p = x => String(x).padStart(2, '0'); if (!(n >= 0 && n < 2958466)) return v; const d = new Date(Math.round((n - 25569 + (n < 60 ? 1 : 0)) * 86400) * 1000), t = `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}` + (d.getUTCSeconds() ? ':' + p(d.getUTCSeconds()) : ''); return n < 1 ? t : `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}` + (n % 1 ? ' ' + t : ''); }
function xlsx(z) {
  const get = n => z.has(n) ? z.get(n)() : '', shared = [...get('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>|<si\/>/g)].map(m => texts(m[1] || '')), book = get('xl/workbook.xml'), st = get('xl/styles.xml'), old = /date1904="(1|true)"/.test(book);
  const custom = new Set([...st.matchAll(/<numFmt\s[^>]*>/g)].filter(m => /[ymdhs]/i.test(attr(m[0], 'formatCode').replace(/"[^"]*"|\[[^\]]*\]|\\./g, ''))).map(m => +attr(m[0], 'numFmtId')));
  const dates = [...(st.match(/<cellXfs[\s\S]*?<\/cellXfs>/)?.[0] || '').matchAll(/<xf\s[^>]*>/g)].map(m => { const n = +attr(m[0], 'numFmtId'); return DATE_ID.has(n) || custom.has(n); });
  const rel = Object.fromEntries([...get('xl/_rels/workbook.xml.rels').matchAll(/<Relationship\s[^>]*>/g)].map(m => [attr(m[0], 'Id'), attr(m[0], 'Target')]));
  const out = []; let size = 0;
  for (const s of book.matchAll(/<sheet\s[^>]*>/g)) {
    const target = rel[attr(s[0], 'r:id')] || '', x = get(target[0] === '/' ? target.slice(1) : 'xl/' + target), rows = [];
    for (const r of x.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) { const cells = [];
      for (const c of (r[2] || '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) { let i = 0; for (const ch of attr(c[1], 'r').replace(/\d/g, '')) i = i * 26 + ch.charCodeAt(0) - 64; i = i ? i - 1 : cells.length; if (i > 16383) continue;
        const t = attr(c[1], 't'), v = (c[2] || '').match(/<v(?:\s[^>]*)?>([^<]*)<\/v>/)?.[1] ?? ''; const val = t === 's' ? shared[+v] ?? '' : t === 'inlineStr' ? texts(c[2] || '') : t === 'b' ? (v === '1' ? 'TRUE' : 'FALSE') : v && !t && dates[+attr(c[1], 's')] ? day(v, old) : plain(v); if (val !== '') cells[i] = val.replace(/[\t\r\n]+/g, ' '); }
      if (cells.length) { const line = `${attr(r[1], 'r')}\t${Array.from(cells, v => v ?? '').join('\t')}`; if ((size += line.length) > 30e6) no('試算表太大，請拆小一點再給'); rows.push(line); } }
    out.push(`【工作表：${attr(s[0], 'name')}${/state="(very)?hidden"/i.test(s[0]) ? '（隱藏）' : ''}】每列第一格是列號，之後依 A、B、C 欄順序\n${rows.join('\n') || '（空白）'}`);
  }
  return out.join('\n\n');
}

// 回傳 { name, kind, text }；text 有值表示要另存一份轉好的文字給員工讀。不能收就丟出原因
function inspect(raw, b) {
  const name = safeName(raw); if (!b.length) no('是空的檔案'); if (b.length > MAX) no('超過 20 MB');
  if (isSecretName(name)) no('這類檔案通常放密碼或金鑰，不能交給員工');
  const hex = b.toString('latin1', 0, 12), img = hex.startsWith('\x89PNG') ? 'png' : hex.startsWith('\xff\xd8\xff') ? 'jpeg' : /^GIF8[79]a/.test(hex) ? 'gif' : /^RIFF[\s\S]{4}WEBP/.test(hex) ? 'webp' : '';
  if (img) return { name, kind: 'image', type: 'image/' + img };
  if (hex.startsWith('%PDF-')) return { name, kind: 'pdf' };
  if (hex.startsWith('\xd0\xcf\x11\xe0')) no('舊版或有密碼保護的 Office 檔案讀不到，請另存成 .docx 或 .xlsx（不要加密）');
  let kind = CODE.test(name) ? 'code' : 'text', text, was;
  if (hex.startsWith('PK')) { let z; try { z = unzip(b); } catch (e) { no(e instanceof RangeError ? '檔案壞了，打不開' : e.message); }
    if (z.has('word/document.xml')) { kind = 'word'; text = docx(z); } else if (z.has('xl/workbook.xml')) { kind = 'excel'; text = xlsx(z); } else no('不收壓縮檔，請解開後挑需要的檔案');
    if (!text) no('裡面沒有讀得到的文字'); }
  else { const d = decode(b); if (!d) no('這種檔案員工讀不懂，可以給圖片、PDF、Word、Excel、文字或程式碼'); text = d.s; was = d.was; }
  const n = secretLine(text, kind === 'code' && !CONFIG_EXT.test(name) ? hasKey : hasSecret); if (n) no(`${kind === 'excel' || kind === 'word' ? '內容' : `第 ${n} 行`}看起來有密碼或金鑰，拿掉後再給我`);
  return { name, kind, text: was === 'utf8' ? undefined : text };
}
module.exports = { inspect, safeName, MAX, LIMIT: 10 };
