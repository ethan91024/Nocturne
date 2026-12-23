// 員工能查的官方文件網站。只有這份清單裡的網址能開，其他一律擋；要增減就改 HOSTS。
// 不收論壇、問答、套件頁這類任何人都能寫內容的網站。
const { hasSecret } = require('./guard');
const HOSTS = new Set([
  // 微軟、資料庫
  'learn.microsoft.com', 'www.postgresql.org', 'dev.mysql.com', 'www.sqlite.org', 'redis.io', 'docs.oracle.com',
  // 網頁與 JavaScript
  'developer.mozilla.org', 'www.w3.org', 'html.spec.whatwg.org', 'nodejs.org', 'docs.npmjs.com', 'www.typescriptlang.org', 'react.dev', 'vuejs.org', 'angular.dev', 'svelte.dev', 'nextjs.org', 'vite.dev', 'webpack.js.org', 'eslint.org', 'expressjs.com', 'docs.nestjs.com', 'api.jquery.com', 'getbootstrap.com', 'tailwindcss.com', 'www.chartjs.org', 'echarts.apache.org', 'jestjs.io', 'vitest.dev', 'playwright.dev',
  // 其他語言與工具
  'docs.python.org', 'docs.djangoproject.com', 'flask.palletsprojects.com', 'fastapi.tiangolo.com', 'docs.spring.io', 'laravel.com', 'go.dev', 'doc.rust-lang.org', 'kotlinlang.org', 'developer.android.com', 'git-scm.com', 'docs.github.com', 'docs.docker.com', 'developers.google.com', 'developers.line.biz',
]);
const PEOPLE = /\/(answers|forums?|community|blog)(\/|$)/i; // 官方網站裡的討論區
function checkUrl(input) { // 回傳不允許的原因，可以就回傳空字串
  let u; try { u = new URL(input); } catch { return '網址不正確'; }
  if (typeof input !== 'string' || input !== input.trim() || /[\s\\\u0000-\u001f\u200b-\u200f\u202a-\u202e]/.test(input)) return '網址不正確';
  if (u.protocol !== 'https:' || u.username || u.password || u.port) return '只能用一般的 https 網址';
  if (!HOSTS.has(u.hostname)) return `「${u.hostname.slice(0, 80)}」不在官方文件清單裡。查不到就把問題寫進 not_verified，不要換其他網站試`;
  let path; try { path = decodeURIComponent(u.pathname); } catch { return '網址不正確'; }
  if (PEOPLE.test(path)) return '只能看官方文件，不能看討論區或部落格';
  for (const [k, v] of u.searchParams) if (!['view', 'tabs'].includes(k) || !/^[\w.,-]{1,60}$/.test(v)) return '網址不能帶額外參數，避免把專案資料送出去';
  if (u.href.length > 300 || path.split('/').some(s => s.length > 100) || hasSecret(path + u.hash) || u.hash.length > 100) return '網址太長或夾帶了不該送出去的內容';
  return '';
}
module.exports = { HOSTS, checkUrl };
