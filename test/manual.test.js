// 說明文件不能和程式對不上：按鈕改名、檔案搬走、換模型、加測試 port 時，這裡會提醒
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), read = f => fs.readFileSync(path.join(root, f), 'utf8'), DOCS = ['README.md', 'docs/manual.md', 'CLAUDE.md'], all = (s, re) => [...s.matchAll(re)].map(m => m[1]);
const ui = ['public/index.html', 'public/app.js', 'server.js', 'desktop/Program.cs'].map(read).join('\n').replace(/^\s*\/\/.*$|\s\/\/ .*$/gm, ''); // 註解裡有不算
test('文件叫老闆按的按鈕，畫面上真的有', () => { let n = 0; for (const f of DOCS.slice(0, 2)) for (const x of all(read(f), /(?:按|選|到|在|點)「([^」]+)」/g)) { n++; assert.ok(ui.includes(x), `${f}：「${x}」`); } assert.ok(n > 15, '抓到的按鈕太少，檢查可能失效：' + n); });
test('文件提到的檔案都在', () => { for (const f of DOCS) for (const x of all(read(f), /`((?:lib|public|test|tools|desktop|docs)\/[\w./-]*)`/g)) assert.ok(fs.existsSync(path.join(root, x)), `${f}：${x}`); });
test('模型版本和測試 port 跟程式一樣', () => {
  const v = read('lib/claude.js').match(/claude-opus-(\d+)-(\d+)/), said = read('docs/manual.md').match(/預設用 Opus (\d+)\.(\d+)/); assert.deepEqual([said[1], said[2]], [v[1], v[2]]);
  const used = fs.readdirSync(__dirname).filter(f => f !== 'manual.test.js').flatMap(f => all(read('test/' + f), /(?:PORT = |office\(t, )(\d{4})/g)).map(Number), ok = read('CLAUDE.md').match(/測試固定使用 port (\d+) 到 (\d+)、(\d+) 到 (\d+)/).slice(1).map(Number); assert.deepEqual(used.filter((p, i) => used.indexOf(p) !== i), [], '測試會同時跑，port 不能重複'); for (const p of used) assert.ok(p >= ok[0] && p <= ok[1] || p >= ok[2] && p <= ok[3], 'CLAUDE.md 沒寫到 port ' + p);
});
