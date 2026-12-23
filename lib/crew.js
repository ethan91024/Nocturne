// 誰在哪個專案：固定員工平常在公共區休息，專案缺人時先派他們，做完回來；不夠才另外找人
const crypto = require('crypto');
const REGULARS = [['Myers', 'cat'], ['Juno', 'ghost'], ['Otis', 'octopus'], ['Suki', 'axolotl'], ['Bram', 'cactus'], ['Pixel', 'slime']], REST = '待命中';
module.exports = ({ state, names, species, terminal, busy, log, forget }) => {
  const any = a => a[crypto.randomInt(a.length)], id = () => crypto.randomBytes(4).toString('hex');
  const rest = a => { a.projectId = null; a.title = REST; delete a.job; log(a.id, '回休息區'); };
  // 全公司外型都不重複；種類用完才用同種的另一種毛色（cat~1、cat~2…）
  const look = (used, choose = any) => { for (let n = 0; ; n++) { const f = species.map(x => n ? x + '~' + n : x).filter(x => !used.includes(x)); if (f.length) return choose(f); } };
  const apart = () => { const seen = [], S = state(); for (const a of [...S.agents].sort((p, q) => !!q.regular - !!p.regular)) { if (seen.includes(a.species)) a.species = look([...seen, ...S.agents.map(x => x.species)], f => f[0]); seen.push(a.species); } }; // 以前撞臉的，開門時換掉
  return {
    ensure() { // 第一次開門時報到，之後就一直是這幾位
      const S = state(); if (S.agents.some(a => a.regular)) return apart();
      for (const [n, sp] of REGULARS) { const used = S.agents.map(a => a.name); S.agents.push({ id: id(), name: used.includes(n) ? any(names.filter(x => !used.includes(x) && !REGULARS.some(r => r[0] === x))) : n, species: sp, role: 'member', title: REST, projectId: null, regular: true }); } apart();
    },
    hire(role, title, projectId, job) {
      const S = state(); title = String(title).slice(0, 20);
      if (role === 'member') { const free = S.agents.filter(a => a.regular && !a.projectId), knows = free.filter(a => a.last === projectId), a = free.length && any(knows.length ? knows : free); // 做過這個專案的優先，看起來比較像同一組人
        if (a) { Object.assign(a, { projectId, title, job, last: projectId }); log(a.id, '被派去幫忙，擔任' + title); return a; } }
      const pick = (all, used) => { const f = all.filter(x => !used.includes(x)); return any(f.length ? f : all); };
      const a = { id: id(), name: pick(names, S.agents.map(x => x.name)), species: look(S.agents.map(x => x.species)), role, job, title, projectId };
      S.agents.push(a); log(a.id, '到職，擔任' + title); return a;
    },
    fire(aid) { const S = state(), a = S.agents.find(x => x.id === aid); if (a?.regular) return rest(a); S.agents = S.agents.filter(x => x.id !== aid); forget(aid); },
    settle(pid) { const S = state(); if (S.tasks.some(t => t.projectId === pid && !terminal.includes(t.stage))) return; for (const a of S.agents) if (a.regular && a.projectId === pid && !busy(a.id)) rest(a); }, // 專案沒有工作了才回去
  };
};
