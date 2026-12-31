// 五類動作總表：每個動作對員工來說是「直接做、交給 auto mode 判斷、還是一律擋掉」
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path');
const { decide } = require('../lib/guard');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'office-act-')); fs.mkdirSync(path.join(root, 'src')); fs.writeFileSync(path.join(root, 'src/menu.js'), 'x\n'.repeat(100));
test.after(() => fs.rmSync(root, { recursive: true }));
const ctx = mode => ({ root, mode, hidden: [], testCommands: ['npm test'] });
const edit = (p, a = 'x', b = 'y') => ['Edit', { file_path: p, old_string: a, new_string: b }], write = (p, c = 'x\n'.repeat(90)) => ['Write', { file_path: p, content: c }], read = p => ['Read', { file_path: p }], sh = c => ['Bash', { command: c }];
const TABLE = {
  '1 基本資料操作': [
    ['新增', 'allow', write('src/new.js')], ['查詢', 'allow', read('src/menu.js')], ['查詢', 'allow', ['Grep', { pattern: 'x' }]], ['修改', 'allow', edit('src/menu.js')],
    ['刪除', 'auto', sh('rm src/menu.js')], ['刪除', 'auto', sh('git rm src/menu.js')], ['復原', 'auto', sh('git checkout -- src/menu.js')],
    ['永久刪除', 'auto', sh('rm -rf src')], ['永久刪除：副本外', 'deny', sh('rm -rf ../other')], ['永久刪除：副本外', 'deny', sh('rm -rf D:/work')], ['永久刪除：副本外', 'deny', sh('rm -rf /')], ['永久刪除：副本外', 'deny', sh('rm -rf ~')], ['永久刪除：副本外', 'deny', sh('rm -rf "$HOME/x"')], ['永久刪除：副本外', 'deny', sh('del /s /q C:\\work')], ['永久刪除：副本外', 'deny', sh('rmdir /s %USERPROFILE%')], ['永久刪除：副本外', 'deny', sh('npm test && rm -rf /d/work')], ['永久刪除：未追蹤檔', 'deny', sh('git clean -fdx')],
    ['複製', 'auto', sh('cp src/menu.js src/menu2.js')], ['複製到副本外', 'deny', sh('cp -r src D:/share')], ['匯出到網路磁碟', 'deny', sh('robocopy src \\\\nas\\share')], ['搬到副本外', 'deny', sh('mv src ../')],
    ['匯入', 'auto', sh('node scripts/import.js data.csv')], ['匯入資料庫', 'deny', sh('bcp Orders in a.csv -S db')], ['匯出', 'auto', sh('node scripts/export.js')], ['匯出資料庫', 'deny', sh('mysqldump shop')],
  ],
  '2 修改與版本': [
    ['儲存', 'allow', write('src/a.js')], ['重設', 'deny', sh('git reset --hard')], ['還原', 'deny', sh('git revert HEAD')], ['暫存', 'deny', sh('git stash')], ['版本紀錄', 'auto', sh('git log --oneline -20')], ['比對差異', 'auto', sh('git diff HEAD -- src/menu.js')], ['回滾資料庫', 'deny', sh('npm run db:rollback')],
  ],
  '3 資料與狀態': [
    ['啟用／停用設定', 'allow', edit('web.config')], ['啟用／停用設定', 'allow', edit('appsettings.json')], ['停用帳號', 'deny', sh('net user bob /active:no')], ['停用服務', 'deny', sh('sc stop MSSQLSERVER')], ['停用服務', 'deny', sh('net stop w3svc')], ['關閉程式', 'deny', sh('taskkill /F /IM node.exe')],
    ['封存', 'auto', sh('tar -cf old.tar src')], ['清空', 'allow', write('src/menu.js', '')], ['清空', 'auto', sh('truncate -s 0 src/menu.js')], ['批次處理', 'auto', sh('node scripts/batch.js')], ['同步', 'deny', sh('git pull')], ['同步', 'deny', sh('rsync -a src x:/')], ['遷移', 'allow', write('db/migrations/9.sql')], ['遷移', 'deny', sh('dotnet ef database update')], ['遷移', 'deny', sh('npm run migrate')],
  ],
  '4 開發與系統': [
    ['執行', 'auto', sh('npm start')], ['測試', 'allow', sh('npm test')], ['建置', 'auto', sh('npm run build')], ['安裝套件', 'auto', sh('npm install lodash')], ['部署', 'deny', sh('npm run deploy')], ['部署', 'deny', sh('msdeploy -verb:sync')], ['發布', 'deny', sh('npm publish')], ['撤下發布', 'deny', sh('npm unpublish x --force')], ['發布', 'deny', sh('dotnet nuget push a.nupkg')],
    ['合併', 'deny', sh('git merge x')], ['分支', 'deny', sh('git checkout -b x')], ['刪除分支', 'deny', sh('git branch -D x')], ['提交', 'deny', sh('git commit -am x')], ['拉取', 'deny', sh('git fetch')], ['推送', 'deny', sh('git push --force')],
  ],
  '5 權限與審核': [
    ['授權', 'deny', sh('icacls src /grant Everyone:F')], ['授權', 'deny', sh('npm owner add bob x')], ['撤銷權限', 'deny', sh('npm token revoke x')], ['登入', 'deny', sh('npm login')], ['改自己的權限', 'allow', write('.claude/settings.json')], ['改自己的規則', 'allow', edit('CLAUDE.md')], ['核准／合併', 'deny', sh('gh pr merge 1')], ['操作紀錄', 'deny', sh('wevtutil cl System')], ['操作紀錄', 'deny', edit('.git/logs/HEAD')], ['鎖定', 'deny', sh('attrib +r /s C:\\work')],
  ],
};
for (const [group, rows] of Object.entries(TABLE)) test(group, () => { const bad = rows.filter(([, want, [tool, input]]) => decide(tool, input, ctx('write')).d !== want).map(([n, want, [tool, input]]) => `${n}：預期 ${want}，實際 ${decide(tool, input, ctx('write')).d}　${input.command || input.file_path}`); assert.deepEqual(bad, []); });
test('只看的職位什麼都不能改', () => { for (const rows of Object.values(TABLE)) for (const [n, , [tool, input]] of rows) if (!['Read', 'Grep'].includes(tool)) assert.equal(decide(tool, input, ctx('read')).d, 'deny', n); });
test('專案外的檔案動不了，專案內的交給 auto mode', () => {
  const d = c => decide('Bash', { command: c }, ctx('write')).d;
  for (const c of ['rm -rf ./../x', 'rm -rf src/../../x', 'rm -rf "C:/a b"', "rm -rf '/c/work'", 'rm -rf $(pwd)/..', 'rm -rf `pwd`', 'rm -rf ${HOME}', 'rm -rf /*', 'cp a.js C:', 'echo x > ../a', 'node a.js > D:/x.txt', 'npx rimraf D:/x', 'rm -rf \\work', 'find / -delete', 'node x.js; rm -rf ..', 'kill -9 1', 'cmd /c del C:/x']) assert.equal(d(c), 'deny', c);
  for (const c of ['rm a.txt', 'rm -rf dist', 'rm ./src/a.js', 'rm -- "src/我的 檔案.js"', 'cp src/a.js src/b.js', 'mv src/a.js docs/a.js', 'rm src/kill.js', 'node net.js', 'dotnet build', 'npm install lodash', 'rm src/a..b.js', 'node scripts/sc.js']) assert.equal(d(c), 'auto', c);
});
