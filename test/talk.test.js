// 員工說的話要和畫面上的事實相符：沒戴鹿角的不能說鹿角會卡住
const test = require('node:test'), assert = require('node:assert/strict');
const Cast = require('../public/cast.js'), Talk = require('../public/talk.js');
const looks = Cast.kinds.flatMap(k => [k, k + '~1', k + '~2', k + '~3']), SEAS = Object.keys(Cast.names), days = {} /* 查農曆很慢，同一天只查一次 */, when = (d, sea) => days[sea + +d] ||= Talk.when(d, sea, days[d.toDateString()] ||= Cast.lunar(d)), lone = (look, sea, d) => ({ ...when(d, sea), sp: look.split('~')[0], ...Cast.outfit(look, sea), near: null });
const DAY = { xmas: '2026-12-20', newyear: '2026-12-29', cny: '2026-02-20', winter: '2026-01-20', spring: '2026-04-10', dragonboat: '2026-06-19', summer: '2026-07-20', midautumn: '2026-09-25', autumn: '2026-10-05', halloween: '2026-10-28' }, at = (sea, h = 20) => new Date(DAY[sea] + 'T' + String(h).padStart(2, '0') + ':30:00');

test('測試用的日期真的是那個節日', () => { for (const s of SEAS) assert.equal(Cast.seasonOf(at(s)), s, s); });

test('每種穿戴都有名字，台詞才對照得到', () => { for (const [s, [, hats, bodies]] of Object.entries(Cast.wear)) for (const k of [...hats, ...bodies]) if (k && k !== 'none') assert.ok(Talk.WORN[k], `${s} 的 ${k} 沒有寫在 talk.js 的 WORN`); });

test('提到自己穿戴的東西，一定真的穿著', () => {
  let said = 0; for (const sea of SEAS) for (const look of looks) for (let h = 0; h < 24; h += 3) { const c = lone(look, sea, at(sea, h)); for (const l of [...Talk.TALK[sea], ...Talk.LINES, ...Talk.PEEK, ...Talk.READ]) if (Talk.fits(l, c)) for (const [k, w] of Object.entries(Talk.WORN)) if (l.includes(w)) { assert.ok(Object.keys(Talk.WORN).some(q => Talk.WORN[q] === w && [c.hat, c.body].includes(q)), `${look} 沒有${w}卻說「${l}」`); said++; } }
  assert.ok(said > 0); const antler = looks.filter(l => Cast.outfit(l, 'xmas').hat === 'antler'), rest = looks.filter(l => !antler.includes(l)); assert.ok(antler.length && rest.length);
  for (const l of antler) assert.ok(Talk.fits('鹿角會卡到螢幕', lone(l, 'xmas', at('xmas')))); for (const l of rest) assert.ok(!Talk.fits('鹿角會卡到螢幕', lone(l, 'xmas', at('xmas'))));
});

test('時間、天氣、節日、物種不對就不說', () => {
  const c = (sea, h, more) => ({ ...lone('cat', sea, at(sea, h)), ...more }), no = (l, x) => assert.ok(!Talk.fits(l, x), '不該說：' + l), yes = (l, x) => assert.ok(Talk.fits(l, x), '應該能說：' + l);
  no('外面好冷', c('summer', 20)); yes('外面好冷', c('winter', 20)); no('訂便當加一', c('spring', 20)); yes('訂便當加一', c('spring', 11)); no('午後雷陣雨又來', c('summer', 15)); no('現在才十點', c('spring', 20)); no('尾牙抽獎', c('summer', 20));
  no('你到底有幾隻腳', c('spring', 20)); no('你到底有幾隻腳', c('spring', 20, { near: { sp: 'cat' } })); yes('你到底有幾隻腳', c('spring', 20, { near: { sp: 'octopus' } }));
  no('柚子皮很適合你', c('midautumn', 20, { hat: '', near: { hat: 'rabbit' } })); yes('柚子皮很適合你', c('midautumn', 20, { hat: '', near: { hat: 'pomelo' } }));
  const d = new Date('2026-12-26T20:00:00'); no('聖誕節要上班嗎', lone('cat', 'xmas', d)); no('星期一好累', c('xmas', 20)); // 12/20 是星期日
  no('今天戴鹿角好重', { ...c('xmas', 20), hat: 'santa' }); // AI 寫的也走同一道關卡
});

test('對話兩個人都要說得通；會飛的不會說自己不會飛', () => {
  for (const sea of SEAS) for (const h of [10, 20]) for (const x of Cast.kinds) for (const y of Cast.kinds) for (let n = 0; n < 3; n++) { const a = lone(x, sea, at(sea, h)), b = lone(y, sea, at(sea, h)), s = Talk.duo(Talk.DUO, n, a, b); assert.ok(s, '沒話聊'); if (/會飛/.test(s[0])) for (const k of [x, y]) assert.ok(!['ufo', 'ghost', 'dragon', 'owl', 'cloud', 'eyeball'].includes(k)); if (/十點/.test(s[2])) assert.equal(a.hr, 10); }
});

test('任何人在任何節日和時間都有話可說，而且每一句都有機會被說到', () => {
  const heard = new Set(); for (const sea of SEAS) for (const [h, day] of [2, 6, 10, 12, 16, 18, 22].flatMap(h => [0, 2, 4, 9, 14].map(d => [h, d]))) { const d = at(sea, h); d.setDate(d.getDate() + day - 4); if (Cast.seasonOf(d) !== sea) continue; for (const look of looks) { const c = lone(look, sea, d); assert.ok(Talk.LINES.filter(l => Talk.fits(l, c)).length >= 5); for (const near of [null, { sp: 'octopus', hat: 'pomelo' }]) for (const l of [...Talk.TALK[sea], ...Talk.LINES, ...Talk.PEEK]) if (Talk.fits(l, { ...c, near })) heard.add(l); } }
  for (const l of [...Object.values(Talk.TALK).flat(), ...Talk.LINES, ...Talk.PEEK]) if (!['開工第一天就想放假', '年終呢？', '初五才開工吧'].includes(l)) assert.ok(heard.has(l), '永遠不會說到：' + l);
  const c = (d, l) => Talk.fits(l, lone('cat', 'cny', new Date(d + 'T20:00:00'))); assert.ok(c('2026-02-22', '開工第一天就想放假')); assert.ok(c('2026-02-12', '年終呢？')); assert.ok(c('2026-02-18', '初五才開工吧'));
});

test('派對說什麼，桌上就畫什麼', () => { const src = require('fs').readFileSync(require('path').join(__dirname, '../public/office.js'), 'utf8'), feast = src.slice(src.indexOf('const FEAST'), src.indexOf('let mouse = null')); for (const [why, prop] of [...Talk.PARTY, ['結案啦', 'cake']]) assert.match(feast, new RegExp('\\b' + prop + '\\(a, b, t\\)'), why); });

test('台詞只放在 talk.js，才不會繞過檢查', () => { const src = require('fs').readFileSync(require('path').join(__dirname, '../public/office.js'), 'utf8'); for (const w of new Set(Object.values(Talk.WORN))) assert.ok(!src.includes(`'${w}`) && !new RegExp(`bubble\\([^)]*${w}`).test(src), w); });
