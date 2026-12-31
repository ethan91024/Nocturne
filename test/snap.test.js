const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process'), snap = require('../lib/snap'), git = require('../lib/git');
function setup(t) { const top = fs.mkdtempSync(path.join(os.tmpdir(), 'office-snap-')), src = path.join(top, '專案 a'), dir = path.join(top, 'b'); fs.mkdirSync(src); t.after(() => fs.rmSync(top, { recursive: true, force: true, maxRetries: 5 }));
  const g = (...a) => execFileSync('git', a, { cwd: src, stdio: 'pipe' }).toString(), put = (f, s) => { fs.mkdirSync(path.dirname(path.join(src, f)), { recursive: true }); fs.writeFileSync(path.join(src, f), s); }, get = f => { try { return fs.readFileSync(path.join(src, f), 'utf8'); } catch { return null; } };
  g('init', '-qb', 'main'); g('config', 'user.name', 't'); g('config', 'user.email', 't@t'); g('config', 'core.autocrlf', 'true'); put('a.txt', 'one\r\n'); put('中文.txt', 'x\r\n'); put('del.txt', 'd\r\n'); put('.gitignore', 'docs/\nbuild/\n'); g('add', '-A'); g('commit', '-qm', 'i'); return { src, dir, g, put, get }; }
const gitState = (src, g) => [g('status', '--porcelain'), g('for-each-ref'), g('stash', 'list'), fs.readFileSync(path.join(src, '.git/HEAD'), 'utf8'), g('reflog'), fs.readFileSync(path.join(src, '.git/index')).toString('hex')].join('|');
test('備份不碰專案的 Git；只算這次的修改；還原會回到開工前，包含沒提交和沒進 Git 的', async t => {
  const { src, dir, g, put, get } = setup(t); put('a.txt', 'one\r\n老闆改到一半\r\n'); put('new.txt', '老闆新檔'); put('docs/規則.md', '原本'); put('lf.txt', 'a\nb\n'); put('big5.txt', Buffer.from([0xa4, 0xa4, 10])); put('[x].txt', '1\n'); put('build/x.class', 'b'); g('status'); const before = gitState(src, g);
  const { base } = await snap.begin(src, dir); assert.equal(gitState(src, g), before); assert.ok(fs.existsSync(path.join(dir, 'loose/docs/規則.md'))); assert.ok(!fs.existsSync(path.join(dir, 'loose/build')));
  put('a.txt', 'one\r\n老闆改到一半\r\n員工加的\r\n'); fs.rmSync(path.join(src, 'del.txt')); put('add.txt', 'n'); fs.rmSync(path.join(src, 'new.txt')); put('docs/規則.md', '被改'); put('lf.txt', 'z'); put('big5.txt', 'z'); put('[x].txt', 'z');
  const end = await snap.seal(src, dir), c = await git.changes(src, base, null, end, snap.envOf(src, dir)); assert.deepEqual(c.files.map(f => f.s + f.f).sort(), ['Aadd.txt', 'Ddel.txt', 'Dnew.txt', 'M[x].txt', 'Ma.txt', 'Mbig5.txt', 'Mlf.txt']); assert.ok(!/^\+老闆/m.test(c.diff)); assert.deepEqual(await snap.loose(src, dir, base), ['docs/規則.md']);
  const r = await snap.restore(src, dir, base, end); assert.deepEqual(r.kept, []); assert.equal(get('a.txt'), 'one\r\n老闆改到一半\r\n'); assert.equal(get('new.txt'), '老闆新檔'); assert.equal(get('lf.txt'), 'a\nb\n'); assert.equal(get('[x].txt'), '1\n'); assert.deepEqual([...fs.readFileSync(path.join(src, 'big5.txt'))], [0xa4, 0xa4, 10]); assert.equal(get('del.txt'), 'd\r\n'); assert.equal(get('add.txt'), null); assert.equal(get('docs/規則.md'), '原本'); assert.equal(g('status', '--porcelain'), before.split('|')[0]);
});
test('做完後老闆又改過、或已提交的，不會被錯誤還原', async t => {
  const { src, dir, g, put, get } = setup(t), { base } = await snap.begin(src, dir); put('a.txt', '員工\r\n'); put('中文.txt', '員工\r\n'); const end = await snap.seal(src, dir); put('a.txt', '老闆後來改\r\n'); g('add', '-A'); g('commit', '-qm', 'x');
  const r = await snap.restore(src, dir, base, end); assert.deepEqual([r.done, r.kept], [['中文.txt'], ['a.txt']]); assert.equal(get('a.txt'), '老闆後來改\r\n'); assert.equal(get('中文.txt'), 'x\r\n');
});
test('只抽掉一步：後面的修改留著；同一段分不開就整個不動；圖片和刪檔也行', async t => {
  const { src, dir, put, get } = setup(t), L = (...c) => { const l = [...'123456789']; for (const [i, s] of c) l[i - 1] = s; return l.join('\r\n') + '\r\n'; }; put('n.txt', L()); put('p.png', Buffer.from([0, 1, 2])); await snap.begin(src, dir); const a = await snap.seal(src, dir);
  put('n.txt', L([2, '一'])); fs.rmSync(path.join(src, 'del.txt')); put('p.png', Buffer.from([0, 9, 9])); put('d/new.txt', 'x'); snap.touch(src, dir, 'd/new.txt'); const b = await snap.seal(src, dir); put('n.txt', L([2, '一'], [7, '二'])); const c = await snap.seal(src, dir);
  put('n.txt', L([2, '一二'], [7, '二'])); let r = await snap.undo(src, dir, a, b, c); assert.deepEqual(r.clash, ['n.txt']); assert.equal(get('del.txt'), null); assert.equal(get('d/new.txt'), 'x'); put('n.txt', L([2, '一'], [7, '二'], [9, '老闆']));
  r = await snap.undo(src, dir, a, b, c); assert.deepEqual(r.clash, []); assert.equal(get('n.txt'), L([7, '二'], [9, '老闆'])); assert.equal(get('del.txt'), 'd\r\n'); assert.equal(get('d/new.txt'), null); assert.deepEqual([...fs.readFileSync(path.join(src, 'p.png'))], [0, 1, 2]); assert.deepEqual([...(await snap.list(src, dir, a, r.end)).keys()], ['n.txt']);
  const m = await snap.compare(src, dir, a, r.end); assert.deepEqual([m.moved, m.loose], [['n.txt'], []], '退回不能被當成老闆改的'); assert.deepEqual((await snap.undo(src, dir, b, a, r.end)).clash, []); assert.equal(get('n.txt'), L([2, '一'], [7, '二'], [9, '老闆'])); assert.equal(get('d/new.txt'), 'x');
});
test('換檔案時老闆剛好存檔不會被蓋掉；寫到一半被關掉可以照紀錄寫完', async t => {
  const { src, dir, put, get } = setup(t), L = (...c) => { const l = [...'123456789']; for (const [i, s] of c) l[i - 1] = s; return l.join('\n') + '\n'; }; put('n.txt', L()); await snap.begin(src, dir); put('n.txt', L([2, '一'])); const v0 = await snap.seal(src, dir); put('n.txt', L([2, '二'])); put('card.txt', '二'); fs.rmSync(path.join(src, 'del.txt')); const v1 = await snap.seal(src, dir);
  let n = 0, back = 0; const r = await snap.undo(src, dir, v0, v1, v1, { before: () => { if (!n++) put('n.txt', L([2, '二'], [8, '老闆'])); }, back: () => back++ }); assert.deepEqual([r.clash, n, back, get('n.txt'), get('card.txt'), get('del.txt')], [[], 2, 1, L([2, '一'], [8, '老闆']), null, 'd\r\n'], '算完才存的也要合進去'); // before 是寫檔前的最後一刻
  assert.deepEqual([...(await snap.list(src, dir, v0, r.end)).keys()], [], '老闆剛存的不能算成員工的');
  let put1; await assert.rejects(snap.undo(src, dir, v1, v0, r.end, { before: p => { put1 = p; throw new Error('突然關掉'); } }), /突然關掉/); assert.deepEqual([get('card.txt'), put1.length], [null, 3], '沒存好紀錄就不能動手');
  put('n.txt', L([2, '二'], [8, '老闆'])); put('del.txt', '老闆中間改的'); await snap.patch(src, dir, put1); await snap.patch(src, dir, put1); assert.deepEqual([get('n.txt'), get('card.txt'), get('del.txt')], [L([2, '二'], [8, '老闆']), '二', '老闆中間改的'], '寫過的不重寫，老闆改過的不碰');
});
test('別版改了 .gitignore 讓老闆的檔案露出來：換回去、換過去、還原都不能動到它', async t => {
  const { src, dir, put, get } = setup(t); put('docs/k.md', '老闆'); put('build/big.bin', '老闆'); const { base } = await snap.begin(src, dir); put('a.txt', '一'); const v0 = await snap.seal(src, dir); snap.touch(src, dir, '.gitignore', base, v0); put('.gitignore', 'x/\n'); put('own.txt', '員工'); const v1 = await snap.seal(src, dir), all = () => [get('docs/k.md'), get('build/big.bin'), get('own.txt'), get('.gitignore')];
  let r = await snap.undo(src, dir, v0, v1, v1); assert.deepEqual(all(), ['老闆', '老闆', null, 'docs/\nbuild/\n']); const c = await snap.compare(src, dir, base, r.end); assert.deepEqual([c.moved, c.loose], [[], []]);
  put('docs/k.md', '老闆又改'); r = await snap.undo(src, dir, v1, v0, r.end); assert.deepEqual(all(), ['老闆又改', '老闆', '員工', 'x/\n']); await snap.restore(src, dir, base, r.end); assert.deepEqual(all(), ['老闆又改', '老闆', null, 'docs/\nbuild/\n']);
});
test('換檔案：檔案和資料夾同名也換得過去；分不清的檔案留在每一版，但還原收得回來', async t => {
  const { src, dir, put, get } = setup(t); put('b.txt', '開工前沒提交'); const { base } = await snap.begin(src, dir); put('page', '檔案'); const v0 = await snap.seal(src, dir); fs.rmSync(path.join(src, 'page')); put('page/x.txt', 'x'); put('b.txt', '指令改的'); const v1 = await snap.seal(src, dir), r = await snap.adopt(src, dir, base, v0, { moved: ['b.txt'], loose: [], both: [], cur: v1 }, [v0], false); assert.equal(r.base, base);
  let u = await snap.undo(src, dir, r.also[0], v1, v1); assert.deepEqual([u.clash, get('page'), get('b.txt')], [[], '檔案', '指令改的']); u = await snap.undo(src, dir, v1, r.also[0], u.end); assert.deepEqual([u.clash, get('page/x.txt')], [[], 'x']);
  put('page/老闆.txt', '老闆'); u = await snap.undo(src, dir, r.also[0], v1, u.end); assert.deepEqual([u.clash, get('page/x.txt'), get('page/老闆.txt')], [['page'], 'x', '老闆'], '資料夾裡有老闆的東西就整個不動');
  const [p] = await snap.pin(src, dir, v1, ['b.txt'], [v0]); assert.deepEqual([...(await snap.list(src, dir, v0, p)).keys()], ['b.txt']); await snap.restore(src, dir, base, v1); assert.equal(get('b.txt'), '開工前沒提交'); assert.equal(fs.readFileSync(path.join(dir, 'replaced/b.txt'), 'utf8'), '指令改的');
});
test('老闆中途改了圖片也接得下去；做到一半那一步不會算進老闆的修改', async t => {
  const { src, dir, put, get } = setup(t); put('p.png', Buffer.from([0, 1])); const { base } = await snap.begin(src, dir), s0 = await snap.seal(src, dir); put('p.png', Buffer.from([0, 2])); put('add.txt', '員工'); const mark = await snap.seal(src, dir); put('p.png', Buffer.from([0, 3])); put('中文.txt', '老闆');
  const r = await snap.adopt(src, dir, base, mark, await snap.compare(src, dir, base, mark), [s0]); assert.deepEqual(r.mixed, ['p.png']); const to = await snap.seal(src, dir); assert.deepEqual([...(await snap.list(src, dir, r.also[0], to)).keys()], ['add.txt']);
  await snap.undo(src, dir, r.also[0], to); assert.equal(get('中文.txt'), '老闆'); assert.equal(get('add.txt'), null); assert.equal(fs.readFileSync(path.join(src, 'p.png'))[1], 3);
});
test('測試用的複製品是當下的樣子，而且在專案外', async t => { const { src, dir, put } = setup(t); await snap.begin(src, dir); put('a.txt', 'now\r\n'); put('t/n.txt', '1'); const to = path.join(dir, '..', 'm'); await snap.mirror(src, dir, to); assert.equal(fs.readFileSync(path.join(to, 'a.txt'), 'utf8'), 'now\r\n'); assert.ok(fs.existsSync(path.join(to, 't/n.txt'))); assert.ok(!fs.existsSync(path.join(to, '.git'))); });
test('沒進 Git 的檔案：老闆後來改的不蓋掉，員工新增的會清掉', async t => {
  const { src, dir, g, put, get } = setup(t); put('docs/a.md', '原本'); put('docs/b.md', '原本'); const { base } = await snap.begin(src, dir); for (const f of ['docs/a.md', 'docs/new.md', 'docs/mine.md']) { snap.touch(src, dir, f); snap.touch(src, dir, f); }
  put('docs/a.md', '員工'); put('docs/b.md', '員工'); put('docs/new.md', '員工'); put('docs/mine.md', '員工'); const end = await snap.seal(src, dir); put('docs/a.md', '老闆後來改'); put('docs/mine.md', '老闆接著寫');
  const r = await snap.restore(src, dir, base, end); assert.deepEqual(r.kept.sort(), ['docs/a.md', 'docs/mine.md']); assert.deepEqual([get('docs/a.md'), get('docs/b.md'), get('docs/new.md'), get('docs/mine.md')], ['老闆後來改', '原本', null, '老闆接著寫']);
});
test('專案的 Git 內容不見了，照樣還原；同時做兩件事或留下鎖也不會失敗', async t => {
  const { src, dir, put, get } = setup(t), { base } = await snap.begin(src, dir); assert.ok(!fs.existsSync(path.join(dir, 'git/objects/info/alternates'))); fs.writeFileSync(path.join(dir, 'git/index.lock'), ''); put('a.txt', '改\r\n');
  const [end] = await Promise.all([snap.seal(src, dir), snap.mirror(src, dir, path.join(dir, '..', 'm')), snap.seal(src, dir)]); fs.renameSync(path.join(src, '.git/objects'), path.join(src, '.git/gone')); await snap.restore(src, dir, base, end); assert.equal(get('a.txt'), 'one\r\n');
});
test('還原收掉變空的資料夾，但不碰資料夾連結和它外面的東西', async t => {
  const top = fs.mkdtempSync(path.join(os.tmpdir(), 'snap-link-')), src = path.join(top, 'src'), out = path.join(top, 'out'), dir = path.join(top, 'b'), g = (...a) => execFileSync('git', ['-c', 'user.name=x', '-c', 'user.email=x@x', ...a], { cwd: src, stdio: 'pipe' }); t.after(() => fs.rmSync(top, { recursive: true, force: true, maxRetries: 5 }));
  fs.mkdirSync(path.join(out, 'in'), { recursive: true }); fs.mkdirSync(src); fs.writeFileSync(path.join(src, 'a.txt'), '1'); g('init', '-q'); g('add', '-A'); g('commit', '-qm', 'x'); fs.symlinkSync(out, path.join(src, 'link'), 'junction');
  const { base } = await snap.begin(src, dir), put = f => { snap.touch(src, dir, f); fs.mkdirSync(path.dirname(path.join(src, f)), { recursive: true }); fs.writeFileSync(path.join(src, f), 'x'); }; put('new/deep/a.js'); put('link/in/b.js'); const end = await snap.seal(src, dir); await snap.restore(src, dir, base, end);
  assert.ok(!fs.existsSync(path.join(src, 'new'))); assert.ok(fs.lstatSync(path.join(src, 'link')).isSymbolicLink(), '連結不能不見'); assert.ok(fs.existsSync(path.join(out, 'in')), '連結外面的資料夾不能刪');
});
test('員工停手之後才改的不算員工的；員工也可能改過的，要列成分不清', async t => {
  const { src, dir, put, get } = setup(t); put('b.txt', 'b\n'); put('lf2.txt', '會被指令刪掉\n'); put('docs/a.md', '原本'); let { base } = await snap.begin(src, dir); const wait = ms => new Promise(r => setTimeout(r, ms)); let mark = await snap.seal(src, dir);
  // 只用編輯工具：沒碰過的檔案就是老闆的，碰過的才分不清
  snap.touch(src, dir, 'e.txt'); put('e.txt', '員工\n'); put('a.txt', '員工\r\n'); snap.touch(src, dir, 'a.txt'); await wait(30); let since = Date.now(); await wait(30); put('e.txt', '員工\n老闆\n'); put('b.txt', '老闆\n'); put('docs/a.md', '老闆'); fs.rmSync(path.join(src, 'del.txt')); mark = await snap.seal(src, dir, mark, since);
  assert.deepEqual([...(await snap.list(src, dir, base, mark)).keys()], ['a.txt']); assert.deepEqual(snap.held(dir), ['e.txt']);
  // 跑過指令：看不出指令改了什麼，都要列
  const c = await snap.compare(src, dir, base, mark), ad = await snap.adopt(src, dir, base, mark, c); base = ad.base; mark = c.cur; await wait(30); mark = await snap.seal(src, dir, mark, Date.now()); // 動手前先比對
  snap.shell(dir); fs.rmSync(path.join(src, 'lf2.txt')); put('gen.txt', '指令產生\n'); await wait(30); since = Date.now(); await wait(30); put('gen.txt', '指令產生\n老闆\n'); mark = await snap.seal(src, dir, mark, since); assert.ok(snap.held(dir).includes('gen.txt'));
  const r = await snap.restore(src, dir, base, mark); assert.equal(get('del.txt'), null, '老闆刪的不能救回來'); assert.equal(get('lf2.txt'), '會被指令刪掉\n', '指令刪的要救回來'); assert.deepEqual([get('a.txt'), get('b.txt'), get('docs/a.md'), get('e.txt'), get('gen.txt')], ['one\r\n', '老闆\n', '老闆', '員工\n老闆\n', '指令產生\n老闆\n']); assert.deepEqual(r.stuck, []);
});
test('員工用指令新增、之後又編輯或刪掉的檔案，還原後不會留下；老闆原本就有的照樣還原', async t => {
  const { src, dir, put, get } = setup(t), { base } = await snap.begin(src, dir); put('t/keep.txt', '員工1'); put('t/drop.txt', '員工1'); snap.shell(dir); const mark = await snap.seal(src, dir);
  for (const f of ['t/keep.txt', 't/drop.txt', 'a.txt']) snap.touch(src, dir, f, base, mark); const was = get('a.txt'); put('t/keep.txt', '員工2'); put('a.txt', '員工'); fs.rmSync(path.join(src, 't/drop.txt')); const end = await snap.seal(src, dir);
  await snap.restore(src, dir, base, end); assert.deepEqual([get('t/keep.txt'), get('t/drop.txt'), get('a.txt')], [null, null, was]);
});
