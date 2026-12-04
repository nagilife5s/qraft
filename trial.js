/* 天空の試験場（2026-12-04。設計：03_素材/設計｜天空の試験場.md）
 * 4つ目のタブ。塔をえらんで、15階＋最上階の連戦。体力は持ちこし。5階・10階に試験官（強化を3択）、16階に大試験官。
 * ここは計算だけ（画面は quest.html）。数値は試しに遊んで調整する（設計 9）。 */
import { chKey } from './exam-tower.js?v=20261204210000';

export var TR_FLOORS = 15, TR_TOP = 16;   /* 1〜15階＋最上階（16） */
export var TR_ID = 'juken';   /* 習った範囲の置き場所：quest/<年度>/ranges/<学年>/juken（旧「受験の塔」と同じ場所を学年ごとに使う） */
export var TR = [
  { id: 'life', n: '生命の塔', f: '生物', ic: '🌿', x: 24, y: 34, unit: 'heredity' },
  { id: 'matter', n: '物質の塔', f: '化学', ic: '⚗️', x: 76, y: 34, unit: 'ion' },
  { id: 'light', n: '雷光の塔', f: '物理', ic: '⚡', x: 24, y: 76, unit: 'electric' },
  { id: 'earth', n: '大地の塔', f: '地学', ic: '⛰️', x: 76, y: 76, unit: 'space' },
  { id: 'sage', n: '賢者の大塔', f: '', ic: '🔮', x: 50, y: 52, unit: 'energy' }
];
export function trOf(id) { return TR.filter(function (t) { return t.id === id; })[0] || null; }
/* 試験官：5階・10階＝試験官、16階＝大試験官 */
export function trBoss(fl) { return fl === TR_TOP ? 'top' : fl === 5 || fl === 10 ? 'mid' : ''; }
/* 問題の段階：1〜5 基本・6〜10 実践・11〜 難問。難問の割合（lib.js の pool.hr） */
export var TR_TIER = ['基本', '実践', '難問'];
export function trTier(fl) { return fl <= 5 ? 0 : fl <= 10 ? 1 : 2; }
export var TR_HR = [0, .3, .6];
/* 敵のHP：自分の強さ（soloEnemyHp）×階の係数。1階は3〜4問で倒せる強さ */
export function trHpK(fl) { var b = trBoss(fl); return (1 + .05 * (fl - 1)) * (b === 'top' ? 3.2 : b === 'mid' ? 2.2 : 1); }
/* 敵の攻撃：自分の最大HPの割合。体力は回復しないので、ふつうの冒険（12%）より弱く、上の階ほど強く */
export function trHit(fl) { var b = trBoss(fl); return (b === 'top' ? .12 : b === 'mid' ? .1 : .055 + .003 * fl); }
/* 到達ランク（保存しない。表示のときに計算）。f＝突破した階の数（0〜16）。cap：難問が足りない塔は上限を下げる */
export var TR_RANK = [['E', 0], ['D', 4], ['C', 6], ['B', 10], ['A', 15]];
export function trRank(f, cap) {
  var r = 'E'; TR_RANK.forEach(function (x) { if (f >= x[1]) r = x[0]; });
  if (cap && 'EDCBA'.indexOf(r) > 'EDCBA'.indexOf(cap)) r = cap;
  return r;
}
/* 次の目標：「あと2階でCランク」。A なら null */
export function trNext(f, cap) {
  var r = trRank(f, cap), i = 'EDCBA'.indexOf(r) + 1;
  if (i >= 5 || (cap && i > 'EDCBA'.indexOf(cap))) return null;
  var to = TR_RANK[i]; return { n: to[1] - f, r: to[0] };
}
/* 難問が少ない塔のランクの上限：難問が20問未満なら B まで、0問なら C まで */
export function trCap(h) { return h <= 0 ? 'C' : h < 20 ? 'B' : null; }
/* 学年の小さな目標（1年は5階突破で「1年合格スタンプ」など） */
export function trGoal(g) { return g === 1 ? 5 : g === 2 ? 8 : 10; }
/* 強化（試験官を倒すたび。回復・攻撃・解答補助から1つずつ出す。その挑戦の中だけ） */
export var TR_UP = {
  heal: [{ id: 'heal', ic: '💚', n: '癒しの泉', d: 'HPを最大の50%回復' }, { id: 'guard', ic: '🛡', n: '守りの護符', d: '受けるダメージ −25%' }],
  atk: [{ id: 'atk', ic: '⚔️', n: '力の結晶', d: '攻撃 ×1.3' }, { id: 'mp', ic: '🔷', n: '魔力の泉', d: 'MPを満タンにして、正解のMP＋0.5' }],
  help: [{ id: 'hint', ic: '📜', n: 'ヒントの書', d: '3回、選択肢を2つに減らせる' }, { id: 'save', ic: '🪽', n: '天使の羽', d: '1回だけ、まちがえてもダメージを受けない' }]
};
export function trOffer(rnd) { rnd = rnd || Math.random; return ['heal', 'atk', 'help'].map(function (k) { var l = TR_UP[k]; return l[Math.floor(rnd() * l.length)]; }); }
/* 成績：st = { '<単元id>': { a, c, t: [[a,c],[a,c],[a,c]] } } */
export function trAdd(st, u, tier, ok) {
  var x = st[u] = st[u] || { a: 0, c: 0, t: [[0, 0], [0, 0], [0, 0]] };
  x.a++; x.t[tier][0]++; if (ok) { x.c++; x.t[tier][1]++; }
  return st;
}
/* 単元の行（正答率の低い順）。few＝問題数が少ない（5問未満）ので「参考」 */
export function trRows(st) {
  return Object.keys(st).map(function (u) { var x = st[u]; return { u: u, a: x.a, c: x.c, r: x.a ? x.c / x.a : 0, few: x.a < 5, t: x.t }; })
    .sort(function (p, q) { return p.r - q.r || q.a - p.a; });
}
export function trTierSum(st) {
  var s = [[0, 0], [0, 0], [0, 0]];
  Object.keys(st).forEach(function (u) { (st[u].t || []).forEach(function (t, i) { s[i][0] += t[0]; s[i][1] += t[1]; }); });
  return s;
}
/* 復習の案内：正答率60%未満で、問題数が5問以上の単元（低い順に2つまで） */
export function trReview(st) { return trRows(st).filter(function (r) { return !r.few && r.r < .6; }).slice(0, 2); }
/* 習った範囲（先生の設定 r＝ranges/<学年>/juken）。章ごとに決める。
 * 未設定なら：前の学年の全部＋自分の学年でクラスが進んだ単元（done＝{ '<学年>|<単元>': true }。教科書の配列どおり進んでいる前提） */
export function trChapters(sets, r, g, done) {
  var s = r && r.s, o = {}, n = 0;
  if (s) sets.forEach(function (x) { if (s[x.id]) { o[chKey(x)] = true; n++; } });
  if (!n) sets.forEach(function (x) { if (x.grade < g || (x.grade === g && done && done[x.grade + '|' + x.unit])) o[chKey(x)] = true; });
  return o;
}
export function trSets(sets, r, g, done, field) { var c = trChapters(sets, r, g, done); return sets.filter(function (x) { return c[chKey(x)] && (!field || x.field === field); }); }
/* 保存の形（quest/<年度>/trial/<番号>）。ua は前の値に足す */
export function trUa(old, st) {
  var o = {}; Object.keys(st).forEach(function (u) { var p = (old && old[u]) || { a: 0, c: 0 }; o[u] = { a: p.a + st[u].a, c: p.c + st[u].c }; }); return o;
}
