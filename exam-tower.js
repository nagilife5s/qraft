/* 受験の塔（2026-12-04）：3年のキャラの「ひとりで冒険」。分野別4つ＋総合。敵の強さと問題の難しさを別々にえらぶ。
 * 絵と敵は今ある単元のダンジョンを借りる。進み（階・制覇）は端末の localStorage だけ（キャラには書かない＝ルールを増やさない） */
import { DIFF, QDIFF } from './rikaria-data.js?v=20261211145132';
import { lackOf } from './hardq.js?v=20261211145132';
export var EX_ID = 'juken';   /* 範囲の置き場所：quest/<年度>/ranges/3/juken = { n, u, s }（テスト範囲の一覧には出さない） */
export var EX_FLOORS = 5;
export var EX = [
  { id: 'phys', n: '物理の塔', f: '物理', unit: 'electric', ic: '⚡' },
  { id: 'chem', n: '化学の塔', f: '化学', unit: 'ion', ic: '🧪' },
  { id: 'bio', n: '生物の塔', f: '生物', unit: 'heredity', ic: '🧬' },
  { id: 'earth', n: '地学の塔', f: '地学', unit: 'space', ic: '🌏' },
  { id: 'all', n: '総合の塔', f: '', unit: 'energy', ic: '👑' }
];
export function exOf(id) { return EX.filter(function (x) { return x.id === id; })[0] || EX[4]; }
/* ひとりで冒険の強さ：hp＝敵のHP・hit＝攻撃・cut＝防具で減らせる下限（防具が育っても全滅の危険が残るように）・rw＝ごほうび（チーム戦と同じ 1・1・1.2・1.5） */
export var EX_DF = { easy: { hp: .75, hit: .7, cut: 0 }, normal: { hp: 1, hit: 1, cut: 0 }, hard: { hp: 1.4, hit: 1.7, cut: .6 }, oni: { hp: 2, hit: 2.4, cut: .6 } };
export function exDf(k) { var d = EX_DF[k] || EX_DF.normal, D = DIFF[k] || DIFF.normal; return { n: D.n, rw: D.rw, hp: d.hp, hit: d.hit, cut: d.cut }; }
/* 問題の難しさ：かんたん＝一問一答だけ、ふつう＝7:3、むずかしい＝2:8（チーム戦と同じ割合） */
export function exRate(k) { return (QDIFF[k] || QDIFF.normal).r; }
export function chKey(s) { return s.grade + '|' + s.unit + '|' + (s.chapter || ''); }
/* 先生の設定（範囲）。章ごとに決めるので、あとで足したセットも同じ章なら入る。未設定（か空）なら 1・2年の全部 */
export function exChapters(sets, r) {
  var s = r && r.s, o = {}, n = 0;
  if (s) sets.forEach(function (x) { if (s[x.id]) { o[chKey(x)] = true; n++; } });
  if (!n) sets.forEach(function (x) { if (x.grade < 3) o[chKey(x)] = true; });
  return o;
}
export function exSets(sets, r, field) { var c = exChapters(sets, r); return sets.filter(function (x) { return c[chKey(x)] && (!field || x.field === field); }); }
export function exCount(sets, H) { var n = 0, h = 0; sets.forEach(function (s) { var k = H && H[s.id] ? H[s.id].length : 0; h += k; n += Math.max(0, s.count - k); }); return { n: n, h: h }; }
export function exLack(sets, H, q) { var c = exCount(sets, H); return lackOf(c.n, c.h, exRate(q)); }
/* 1回に読むセット：分野ごとに同じ数ずつ、全部で max セットまで。難問がいる塔では、難問のあるセットを先に */
export function exPick(sets, H, q, max, rnd) {
  rnd = rnd || Math.random; var by = {}, out = [], hard = exRate(q) > 0;
  sets.forEach(function (s) { (by[s.field] = by[s.field] || []).push(s); });
  var L = Object.keys(by).map(function (k) { return by[k].map(function (s) { return [rnd() + (hard && H && H[s.id] && H[s.id].length ? -.6 : 0), s]; }).sort(function (a, b) { return a[0] - b[0]; }).map(function (x) { return x[1]; }); });
  function take(l) { if (l[i] && out.length < max) out.push(l[i]); }
  for (var i = 0; out.length < Math.min(max, sets.length); i++) L.forEach(take);
  return out;
}
/* 進み（端末）：{ '<塔>|<強さ>|<難しさ>': 階（1〜5、6＝制覇） } */
function lsKey(y, sid) { return 'qraft.rikaria.ex.' + y + '.' + sid; }
export function exLoad(y, sid) { try { return JSON.parse(localStorage.getItem(lsKey(y, sid)) || '{}') || {}; } catch (e) { return {}; } }
export function exKey(s) { return s.t + '|' + s.df + '|' + s.q; }
export function exFloor(y, sid, s) { return Math.min(EX_FLOORS, Math.max(1, exLoad(y, sid)[exKey(s)] || 1)); }
export function exDone(y, sid, s) { return (exLoad(y, sid)[exKey(s)] || 0) > EX_FLOORS; }
export function exSave(y, sid, s, fl) { var o = exLoad(y, sid), k = exKey(s); if ((o[k] || 0) >= fl) return; o[k] = fl; try { localStorage.setItem(lsKey(y, sid), JSON.stringify(o)); } catch (e) {} }
