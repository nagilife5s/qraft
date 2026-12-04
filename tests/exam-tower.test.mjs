// 受験の塔（exam-tower.js）：範囲・出すセット・進み・ひとりのボス戦の試算（2026-12-04）
import test from 'node:test';
import assert from 'node:assert/strict';
import { EX, exDf, exSets, exPick, exCount, exLoad, exSave, exFloor, exDone, EX_DF } from '../exam-tower.js';
import { statsOf } from '../rikaria-data.js';
import { soloBossHp, soloMult } from '../quest.js';
const S = (id, grade, field, chapter, count = 10) => ({ id, grade, field, unit: 'u' + grade + field, chapter, count });
const SETS = [S('a', 1, '物理', '1'), S('b', 2, '化学', '1'), S('c', 3, '化学', '1'), S('d', 3, '化学', '2'), S('e', 3, '化学', '1')];
test('範囲：未設定は1・2年だけ。保存した範囲は章ごと（あとで足したセットも入る）', () => {
  const ids = (r, f) => exSets(SETS, r, f).map((s) => s.id);
  assert.deepEqual(ids(null), ['a', 'b']); assert.deepEqual(ids({ s: {} }), ['a', 'b']);
  assert.deepEqual(ids({ s: { c: true } }), ['c', 'e']); assert.deepEqual(ids({ s: { a: true, c: true } }, '化学'), ['c', 'e']);
});
test('出すセット：分野の数をそろえる・上限・難問のあるセットを先に', () => {
  const L = []; ['物理', '化学', '生物', '地学'].forEach((f) => { for (let i = 0; i < 40; i++) L.push(S(f + i, 1, f, '1')); });
  const o = exPick(L, {}, 'normal', 60); assert.equal(o.length, 60); EX.slice(0, 4).forEach((x) => assert.equal(o.filter((s) => s.field === x.f).length, 15));
  const H = Object.fromEntries(L.slice(0, 10).map((s) => [s.id, [0, 1]])); assert.ok(exPick(L.slice(0, 40), H, 'hard', 20).filter((s) => H[s.id]).length >= 8);
  assert.deepEqual(exCount(L.slice(0, 2), { 物理0: [0, 1] }), { n: 18, h: 2 });
});
test('進みは端末に、塔・強さ・難しさの組ごとに残る', () => {
  const m = {}; globalThis.localStorage = { getItem: (k) => m[k] || null, setItem: (k, v) => { m[k] = v; } };
  const a = { t: 'phys', df: 'oni', q: 'hard' }, b = { t: 'phys', df: 'easy', q: 'hard' };
  exSave(2026, '3-1-1', a, 3); exSave(2026, '3-1-1', a, 2); assert.equal(exFloor(2026, '3-1-1', a), 3); assert.equal(exFloor(2026, '3-1-1', b), 1); assert.equal(exDone(2026, '3-1-1', a), false);
  exSave(2026, '3-1-1', a, 6); assert.equal(exDone(2026, '3-1-1', a), true); assert.equal(exFloor(2026, '3-1-1', a), 5); assert.equal(exFloor(2026, '3-1-2', a), 1); assert.ok(exLoad(2026, '3-1-1'));
});
/* ひとりのボス戦：1問ごとに正解なら攻撃（こうげき1回＝基準の1.6倍くらいの技と半々・連続の伸びは入れない）、まちがいなら敵の攻撃。回復は8問に1回だけ 最大HPの35% */
export function sim(lv, w, a, df, ok, N = 600) {
  const ch = { j: 'warrior', lv, g: { w: 'w' + w, a: 'a' + a }, gear: { w: 'w' + w, a: 'a' + a }, w: 'w' + w, a: 'a' + a, eq: { w: 'w' + w, a: 'a' + a } }, st = statsOf(ch), d = exDf(df); let lose = 0, nq = 0;
  for (let k = 0; k < N; k++) {
    let hp = st.mhp, b = soloBossHp(1, lv) * d.hp, n = 0, mp = 0;
    while (hp > 0 && b > 0 && n < 300) {
      n++; if (n % 8 === 0) hp = Math.min(st.mhp, hp + st.mhp * .35);
      if (Math.random() < ok) { mp++; const sk = mp >= 3; if (sk) mp -= 3; b -= st.atk * soloMult(lv) * (sk ? 2.2 : 1); } else hp -= st.mhp * .18 * Math.max(st.cut, d.cut) * d.hit;
    }
    if (hp <= 0) lose++; nq += n;
  }
  return { lose: lose / N, q: nq / N, cut: st.cut };
}
test('試算（正答率70%）：強くするほど倒れやすい。かんたんはほぼ倒れず、鬼は危ない', () => {
  const r = {}; for (const [lv, g] of [[30, 4], [60, 6], [100, 6]]) for (const k of Object.keys(EX_DF)) { r[lv + k] = sim(lv, g, g, k, .7); if (process.env.SHOW) console.log(lv, g, k, r[lv + k]); }
  for (const lv of [30, 60, 100]) { assert.ok(r[lv + 'easy'].lose < .1); assert.ok(r[lv + 'normal'].lose <= r[lv + 'hard'].lose + .03); assert.ok(r[lv + 'hard'].lose < r[lv + 'oni'].lose); assert.ok(r[lv + 'oni'].lose > .2 && r[lv + 'oni'].lose < .9, '' + r[lv + 'oni'].lose); }
});
