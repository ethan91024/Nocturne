// 員工說的話。每一句說出口前都要過 fits()：提到穿戴、時間、天氣、節日、物種的，要和畫面上的事實相符。AI 寫的閒聊也一樣。
// 新增台詞直接加進清單；講到新的「事實」就在 FACTS 加一條，不要在單句上另外寫條件。test/talk.test.js 會檢查。
const Talk = (() => {
  // 每種穿戴叫什麼。台詞提到這個東西，就要說的人真的穿著（句子裡有「你」時，對方穿著也行）。
  // 會和場景裡的東西撞名的（禮物、西瓜）寫成「頭上的」「手上的」，才不會誤擋
  const WORN = {
    santa: '聖誕帽', antler: '鹿角', tree: '頭上的樹', elf: '精靈帽', cone: '派對帽', specs: '眼鏡', caishen: '財神帽', guapi: '瓜皮帽', lion: '獅頭', beanie: '毛帽', muffs: '耳罩', sakura: '頭上的櫻花', sprout: '頭上的芽', bee: '觸角', zongzi: '頭上的粽子', band: '頭巾', straw: '草帽', bucket: '漁夫帽', snorkel: '蛙鏡', ice: '頭上的冰', pomelo: '柚子皮', rabbit: '兔耳', mooncake: '頭上的月餅', beret: '貝雷帽', acorn: '橡果', leaf: '頭上的葉子', witch: '巫師帽', pumpkin: '南瓜頭', candle: '頭上的蠟燭', axe: '斧頭',
    red: '圍巾', green: '圍巾', blue: '圍巾', rust: '圍巾', bell: '鈴鐺', cane: '拐杖糖', gift: '手上的禮物', spark: '仙女棒', bow: '領結', hongbao: '手上的紅包', gold: '圍巾', lantern: '燈籠', cup: '手上的熱飲', flower: '手上的花', fan: '扇子', ring: '泳圈', pop: '手上的冰棒', lei: '花圈', melon: '手上的西瓜', cape: '披風', wrap: '繃帶', bucketC: '糖果桶',
  };
  const COLD = ['xmas', 'newyear', 'winter', 'cny'], SNOW = ['xmas', 'newyear', 'winter'], HOT = ['summer', 'dragonboat'], FLY = ['ufo', 'ghost', 'cloud', 'dragon', 'owl', 'eyeball'];
  const on = (...l) => c => l.includes(c.sea), hour = (a, b) => c => a < b ? c.hr >= a && c.hr < b : c.hr >= a || c.hr < b, WEEK = '日一二三四五六';
  // [提到什麼, 什麼時候才是真的, 對話裡要不要管]。c：sp、hat、body、near（旁邊的人）、sea 節日、hr 幾點、mon 月、date 日、day 星期、lunar [月, 日]
  const FACTS = [
    [/你/, c => !!c.near], // 旁邊有人才會對別人說話
    [/帽/, c => !!c.hat || !!c.near?.hat], [/幾隻腳/, c => ['octopus', 'tardigrade'].includes(c.near?.sp)], [/會飛/, c => !FLY.includes(c.sp) && !FLY.includes(c.near?.sp)],
    [/中午|午餐|便當/, hour(9, 13)], [/早安|早餐|早上好/, hour(5, 11)], [/才十點/, hour(10, 11)], [/下午茶/, hour(12, 18)], [/今晚|晚餐/, hour(15, 2)], [/宵夜|晚安|半夜|凌晨/, hour(20, 5)], [/加班/, hour(18, 6)],
    [/(?:星期|禮拜|週)[一二三四五六日天]/, (c, m) => WEEK[c.day] === m[0].at(-1).replace('天', '日')],
    [/雨|颱風|打雷/, () => false], [/下雪|雪人|積雪/, on(...SNOW)], // 窗外從來不下雨
    [/好冷|手太冰|暖暖包|火鍋|被窩|熱可可/, on(...COLD)], [/好熱|融化|海邊|防曬|剉冰|西瓜|那支冰/, on(...HOT)], [/冷氣/, on(...HOT, 'midautumn')], [/落葉|有點涼|溫差/, on('autumn', 'halloween')], [/花粉|賞花|花開|春天/, on('spring')],
    [/聖誕節/, c => c.sea === 'xmas' && c.date <= 25], [/聖誕|交換禮物|襪子/, on('xmas')], [/跨年|倒數/, c => c.sea === 'newyear' && c.mon === 12], [/去年|新年/, c => c.mon <= 2], [/明年/, c => c.mon >= 11 || c.lunar[0] === 12],
    [/尾牙/, c => c.lunar[0] === 12 && c.lunar[1] <= 28 || c.mon === 1 && c.sea !== 'cny'], [/年終/, c => c.sea === 'cny' && c.lunar[0] === 12], [/紅包|恭喜發財|過年|橘子一人/, on('cny')], [/初五才/, c => c.sea === 'cny' && (c.lunar[0] === 12 || c.lunar[1] < 5)], [/開工第一天/, c => c.sea === 'cny' && c.lunar[0] === 1 && c.lunar[1] >= 5 && c.lunar[1] <= 7],
    [/粽|划船|端午/, on('dragonboat')], [/立蛋/, c => c.lunar[0] === 5 && c.lunar[1] === 5], [/中秋|月餅|柚子|烤肉|木炭|蛋黃酥/, on('midautumn')], [/月亮/, c => c.lunar[1] >= 12 && c.lunar[1] <= 18 && (c.hr >= 17 || c.hr < 5)], [/萬聖|不給糖|扮誰/, on('halloween')], [/南瓜/, on('halloween', 'autumn')],
  ];
  const wears = (c, k) => !!c && (c.hat === k || c.body === k), words = [...new Set(Object.values(WORN))].map(w => [w, Object.keys(WORN).filter(k => WORN[k] === w)]);
  function fits(text, c) { // 這句話現在由這個人說，是不是真的
    for (const [w, keys] of words) if (text.includes(w) && !keys.some(k => wears(c, k) || /你/.test(text) && wears(c.near, k))) return false;
    return FACTS.every(([re, ok]) => { const m = re.exec(text); return !m || ok(c, m); });
  }
  const LINES = ['訂便當加一', '冷氣誰調 18 度', '半糖少冰謝謝', '我布丁咧？', '老闆來了老闆來了', '這會可以用信講吧', '在我電腦上會動啊', '昨天夢到在改 bug', '我沒睡，我在想事情', '你到底有幾隻腳', '集點卡借我一下', '印表機又卡紙', '等等，先存檔', '這杯子誰的啦', '宵夜吃什麼好', '下午茶有人要跟嗎'];
  const TALK = { // 節慶與季節的閒聊
    xmas: ['交換禮物上限多少', '誰抽到我的襪子', '這棵樹是誰搬進來的', '鹿角會卡到螢幕', '聖誕節要上班嗎', '禮物是滑鼠墊吧', '燈一直閃我想睡', '聖誕帽一直滑下來', '鈴鐺一走就響', '拐杖糖不能真的拿來撐', '圍巾捲進椅子了', '精靈帽是上面規定的'], newyear: ['跨年要去哪看煙火', '倒數完先存檔', '新年新希望：少開會', '去年的待辦還在', '明年再說', '誰把彩帶丟鍵盤', '仙女棒不能在室內點喔', '派對帽的鬆緊帶好緊'],
    cny: ['紅包拿來', '恭喜發財', '年終呢？', '開工第一天就想放假', '誰吃掉我的鳳梨酥', '初五才開工吧', '別問我存多少', '橘子一人兩顆', '獅頭好重'], winter: ['暖暖包借我一個', '手太冰打不了字', '誰又把門打開', '中午吃火鍋好嗎', '不想離開被窩', '熱可可還有嗎', '耳罩戴著聽不到開會', '毛帽拿下來頭髮會爆'],
    spring: ['花粉讓我一直哈啾', '春天就是想睡', '外面花開了欸', '要不要去賞花', '換季衣服好難', '頭上的芽好像長高了'], dragonboat: ['你吃南部粽還北部粽', '甜的鹹的別吵了', '粽葉不能吃喔', '划船我只會喊加油', '粽子這是第四顆了', '今天來立蛋', '扇子借你搧一下'],
    summer: ['冰箱那支冰是我的', '冷氣再低一度', '好想去海邊', '西瓜切好了', '我快融化了', '剉冰要加什麼', '防曬擦了沒', '泳圈卡在椅子上了', '蛙鏡起霧了'], midautumn: ['烤肉醬帶了嗎', '柚子皮很適合你', '蛋黃酥一人一個', '今晚月亮好大', '木炭誰負責', '吐司夾肉最好吃', '兔耳會聽到八卦'],
    autumn: ['終於有點涼了', '這天氣好舒服', '地瓜好香', '落葉掃不完', '早晚溫差好大', '適合散步不適合開會', '貝雷帽要歪一點才對'], halloween: ['不給糖就不合併', '你今天扮誰', '南瓜燈在瞪我', '我本來就長這樣', '最恐怖的是沒存檔', '誰在天花板走路', '糖果少了一包', '繃帶纏到滑鼠了', '披風被椅子壓到', '斧頭是假的啦'],
  };
  const PEEK = ['外面好冷', '外送到了沒', '我只是看看', '天還是黑的'], READ = ['噓', '這頁看過了', '原來兇手是他'];
  const DUO = [ // 坐在一起時一人一句
    ['你在幹嘛', '在等下班', '現在才十點', '所以要等很久'], ['中午吃什麼', '都可以', '那吃麵', '不要吃麵'], ['你有聽到嗎', '聽到什麼', '印表機在嘆氣', '它一直都這樣'], ['借我五分鐘', '你上次也這樣說', '這次是真的', '計時開始'],
    ['這杯是你的？', '不是', '那我喝囉', '等一下是我的'], ['你昨天幾點走', '我沒走', '……', '椅子其實滿好睡'], ['會議說什麼', '說要再開一次', '結論呢', '那就是結論'], ['我有個想法', '先寫下來', '寫好了', '那明天再說'],
    ['你會飛嗎', '不會，你會嗎', '電梯壞了我才問', '那走樓梯'], ['老闆在看這邊', '假裝在討論', '這個架構很好', '對，很有架構'], ['我減肥了', '那塊蛋糕呢', '那是昨天的我', '昨天的你吃兩塊'], ['我的椅子變矮了', '是你變高了', '真的嗎', '假的'],
    ['有人動我桌子', '怎麼看出來的', '變乾淨了', '太過分了'], ['你相信直覺嗎', '相信', '那這題選哪個', '我直覺是問別人'], ['要不要換位子', '為什麼', '這邊風水比較好睡', '成交'],
  ], BALL = [['讓你先發', '別後悔', '出界', '那是藝術'], ['幾比幾', '我贏', '你剛才也贏', '我一直都贏'], ['手滑', '你有手嗎', '……', '再來一局']];
  const CHESS = [['該你了', '我在想', '想十分鐘了', '快好了'], ['將軍', '那是你的棋', '……', '我知道'], ['可以悔棋嗎', '不行', '拜託', '這是第三次了'], ['馬怎麼走', '你先說你會', '我會', '那你剛剛走的是什麼']];
  const PARTY = [['披薩到了', 'pizza'], ['壽星出來切蛋糕', 'cake'], ['有人請喝飲料', 'drinks'], ['尾牙抽獎', 'raffle']]; // 說什麼，桌上就放什麼
  const pick = (list, n, c) => { const l = list.filter(x => fits(x, c)); return l.length ? l[n % l.length] : ''; };
  const duo = (set, n, a, b) => { const l = set.filter(s => s.every((x, i) => fits(x, i % 2 ? { ...b, near: a } : { ...a, near: b }))); return l.length ? l[n % l.length] : null; };
  const when = (d, sea, lunar) => ({ sea, hr: d.getHours(), mon: d.getMonth() + 1, date: d.getDate(), day: d.getDay(), lunar });
  const wearing = o => [o.hat, o.body].filter(k => WORN[k]).map(k => WORN[k]).join('、');
  return { WORN, FACTS, LINES, TALK, PEEK, READ, DUO, BALL, CHESS, PARTY, fits, pick, duo, when, wearing };
})();
if (typeof module !== 'undefined') module.exports = Talk; // 伺服器寫台詞和測試也用同一份
