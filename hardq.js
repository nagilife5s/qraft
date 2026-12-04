/*
 * 難問の仕分け（2026-12-04）。用語を答えるだけの問題＝一問一答、計算・理由・結果の予想・グラフや表の読み取り・正しい説明を選ぶ問題＝難問。
 * home/hard.json（セットid → 難問の番号。0始まり）は tools/make_hard.mjs が、この決まりと tools/hard_overrides.json（手で直した分）から作る。
 * 画面では isHardQ(q, HARD) で引く。先生が記録画面で問題文を直した問題（_q0 がある）は、直す前とあとで仕分けが変わるときだけ付け直す。
 */
var TERM = /何という|なんという|何といい|何といいます|何と呼|なんと呼|とは何|何とよ|を何と|名前は|名称は|名まえ|という[？?。]?$|(の|な|る|た)(ことば|用語|語句)は/;
var UNIT = '(?:kg|mg|g|mL|L|cm3|cm³|cm²|m²|m³|m\\/s|km\\/h|km|cm|mm|m|N|Pa|hPa|mA|A|V|Ω|W|kJ|J|Wh|kWh|Hz|%|％|℃|度|°|倍|秒|分|時間|時|時ごろ|日|年|個|本|回|種類|通り|対|人|枚)';
var ASKNUM = new RegExp('(何|いくつ|いくら|どれだけ)\\s*' + UNIT + '|いくら|いくつ|何倍|何分の');
var WHY = /なぜ|理由|どうして|わけは|のはどんな(理由|ため)|何のため|なんのため|目的|ためです|どんなことがわか|何がわか|なにがわか|考えられ/;
var PRED = /どうなる|どうなり|どのようになる|どのように(変|な)|どう変|変化する|大きさはどう|とき、?どちらが|どちらのほうが|どちらが(大き|小さ|速|重|多|強)/;
var DATA = /グラフ|表は|表の|表から|結果|実験/;
var TRUE_ = /正しい(もの|説明|文|組|順)|正しく|まちがっている|間違っている|誤っ|適切|あてはまらない|ふさわしい|正しいのは|説明として|順に(並|なら)|関係(を|は|として)/;
var CLOZE = /[（(][\u3000\s]*[ア-ンｱ-ﾝ①-⑩〇○]?[\u3000\s]*[）)].*(当てはまる|あてはまる|は何|入る)|[①-⑩][はに].{0,8}(何|当てはま|あてはま|入る)|〇〇に/;
var NUMANS = /^(約|およそ)?[0-9０-９][0-9０-９.,]*(kg|mg|g|mL|L|cm|mm|km|m|N|Pa|hPa|mA|A|V|Ω|W|kJ|J|Wh|Hz|%|％|℃|度|倍|秒|分|時間)/;
var CONV = /^[0-9.,０-９]+\s*[a-zA-ZΩℓ％%℃³²]+(\([^)]*\))?\s*(は|=|＝)(何|なん)/;   /* 1Aは何mA？ のような単位の言いかえ */

export function answerText(q) {
  var c = q.choices || [], a = Array.isArray(q.answers) ? q.answers[0] : q.answer, x = c[a]; return x == null ? '' : typeof x === 'string' ? x : x.t || '';
}
export function isHardText(text, ans) {
  var t = String(text || '').replace(/\s+/g, ''), n = t.length; ans = String(ans || '').replace(/\s+/g, '');
  if (CONV.test(t)) return false;
  var digits = (t.match(/[0-9０-９]+/g) || []).length, data = DATA.test(t), numAns = NUMANS.test(ans);
  if (TERM.test(t) || CLOZE.test(t)) return data && n >= 70 && !CLOZE.test(t);    /* 用語を聞く・（　）をうめる問題。長い実験の文から考えるものだけ難問 */
  if (/単位/.test(t)) return false;
  if (ASKNUM.test(t) && (digits >= 2 || (digits >= 1 && n >= 24))) return true;   /* 数を使う計算（数が出てこない「何本？」などは覚える問題） */
  if (numAns && digits >= 2 && n >= 16) return true;                              /* 「〜の圧力は？」→ 30Pa のような計算 */
  if (/^[0-9.０-９]+(:|：)[0-9.０-９]+/.test(ans) && digits >= 1) return true;
  if (WHY.test(t)) return n >= 18 && (ans.length >= 6 || data);                   /* 理由が1語（気泡・子房など）なら用語の問題 */
  if (TRUE_.test(t) && (n >= 30 || ans.length >= 14)) return true;
  if (PRED.test(t) && n >= 28) return true;
  if (data && n >= 30) return true;
  if (ans.length >= 18 && n >= 18) return true;                                   /* 答えが文になる（説明をえらぶ） */
  return n >= 48;
}
export function isHard0(q) { return isHardText(q.q, answerText(q)); }
export function isHardQ(q, H) {
  var v = !!(H && H[q._s] && H[q._s].indexOf(q._i) >= 0);
  if (q._q0 != null && q._q0 !== q.q) { var a = isHardText(q._q0, answerText(q)), b = isHard0(q); if (a !== b) return b; }
  return v;
}
/* 一問一答 n 問・難問 h 問のとき、割合 r（難問）に足りなければ知らせる文 */
export function lackOf(n, h, r) {
  if (r === 0) return !n ? '一問一答がないので、難問を出します' : n < 10 ? '一問一答が ' + n + '問だけです。同じ問題がくり返し出ます' : '';
  var needH = Math.ceil(10 * r), needE = 10 - needH;
  if (!h) return '難問がありません。一問一答だけが出ます';
  if (h < needH) return '難問が ' + h + '問だけです（' + Math.round(r * 10) + '割にするには ' + needH + '問以上いります）。足りない分は一問一答が出ます';
  return n < needE ? '一問一答が ' + n + '問だけです。足りない分は難問が出ます' : '';
}
/* 山 pool に、どれが難問か（hard）と、難問の割合（hr）を付ける。lib.js の nextQ が割合を守って出す。
 * r＝0（かんたん）は一問一答だけを残す。返すのは { pool, n（一問一答）, h（難問）, lack（知らせる文。足りていれば ''） } */
export function makePool(pool, r, H) {
  var f = pool.map(function (q) { return isHardQ(q, H); }), h = f.filter(Boolean).length, n = pool.length - h, lack = '';
  if (r == null) { return { pool: pool, n: n, h: h, lack: '' }; }
  lack = lackOf(n, h, r);
  if (r === 0) return { pool: n ? pool.filter(function (q, i) { return !f[i]; }) : pool, n: n, h: h, lack: lack };
  pool = pool.slice(); pool.hard = f; pool.hr = r;
  return { pool: pool, n: n, h: h, lack: lack };
}
/* home/hard.json を読む（1回だけ）。読めなければ null（割合を分けずに出す） */
var HARD = null;
export async function loadHard() {
  if (HARD) return HARD;
  try { HARD = await (await fetch('home/hard.json', { cache: 'no-cache' })).json(); } catch (e) { return null; }
  return HARD;
}
