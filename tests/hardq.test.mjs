// 難問の仕分けと、出題の割合（2026-12-04）
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { isHardText, isHardQ, makePool, lackOf, isHard0 } from '../hardq.js';

const src = fs.readFileSync(new URL('../lib.js', import.meta.url), 'utf8');   // lib.js は Firebase を読むので、出題の部分だけ取り出す
const L = new Function(src.slice(src.indexOf('export var QST_W'), src.indexOf('export function qstSet')).replace(/export /g, '') + '; return { nextQ, requeueQ };')();

test('仕分け：用語・単位の言いかえは一問一答、計算・理由・説明は難問', () => {
  [['空気の約78%をしめる気体は？', '窒素'], ['1Aは何mA？', '1000mA'], ['胚珠がむき出しになっている植物を何という？', '裸子植物'], ['0.5 A は何 mA ですか？', '500 mA'], ['（　①　）と（　②　）からできている。①に当てはまるのは？', '陽子']].forEach(([q, a]) => assert.equal(isHardText(q, a), false, q));
  [['銅1.00gからできる酸化銅は最大何g？（銅：酸化銅＝4：5）', '1.25g'], ['ろ過のとき、ろうとのあしをビーカーにつけるのはなぜ？', '液がはねないように'], ['60Nの力が2m²の面に垂直にはたらくときの圧力は？', '30Pa']].forEach(([q, a]) => assert.equal(isHardText(q, a), true, q));
});
test('home/hard.json：番号が本当の問題を指す・規則のとおり（作り直し忘れの検査）', () => {
  const H = JSON.parse(fs.readFileSync(new URL('../home/hard.json', import.meta.url))); let n = 0;
  for (const id of Object.keys(H)) { const qs = JSON.parse(fs.readFileSync(new URL('../home/' + id + '.json', import.meta.url))).questions; H[id].forEach(i => { assert.ok(qs[i], id + '-' + i); n++; }); }
  assert.ok(n > 400, n);
});
test('手直し（qedits）：問題文を直して仕分けが変わったら付け直す', () => {
  const c = ['a', 'b'], H = { s: [0] };
  assert.equal(isHardQ({ _s: 's', _i: 0, q: 'x', choices: c, answer: 0 }, H), true);
  assert.equal(isHardQ({ _s: 's', _i: 0, _q0: '銅4gと酸素1gが結びつくとき、銅12gでは何g？', q: '銅と酸素の化合物を何という？', choices: c, answer: 0 }, H), false);
});
const pool = (e, h) => Array.from({ length: e + h }, (_, i) => ({ _s: 's', _i: i, q: 'q' + i, choices: ['a'], answer: 0 }));
const run = (e, h, r, N, okRate) => {
  const H = { s: Array.from({ length: h }, (_, i) => e + i) }, P = makePool(pool(e, h), r, H).pool, p = { queue: [] }, st = {}; let hard = 0, last = -1, same = 0;
  for (let i = 0; i < N; i++) { const k = L.nextQ(p, P, st); if (k === last) same++; last = k; if (P[k]._i >= e) hard++; L.requeueQ(p, k, Math.random() < okRate, P, st); }
  return { rate: hard / N, same, n: P.length };
};
test('出題の割合：かんたん0・ふつう3割・むずかしい8割。まちがいが多くても大きくはくずれない', () => {
  assert.equal(run(30, 30, 0, 300, .7).rate, 0);
  for (const ok of [1, .6]) { const a = run(40, 40, .3, 3000, ok).rate, b = run(40, 40, .8, 3000, ok).rate; assert.ok(Math.abs(a - .3) < .05, 'ふつう ' + a); assert.ok(Math.abs(b - .8) < .05, 'むずかしい ' + b); }
  assert.equal(run(40, 40, .8, 500, .6).same, 0);
});
test('足りないとき：止まらずに出し、知らせる文が出る', () => {
  assert.ok(run(20, 2, .8, 200, .5).rate > 0); assert.equal(run(5, 0, .8, 50, .5).rate, 0); assert.equal(run(0, 5, 0, 50, .5).rate, 1);
  assert.match(lackOf(20, 2, .8), /難問が 2問だけ/); assert.match(lackOf(20, 0, .3), /難問がありません/); assert.equal(lackOf(20, 20, .8), ''); assert.match(lackOf(1, 20, .8), /一問一答が 1問/);
});
test('3回まちがえた問題はしばらく休む（割合つきでも）', () => {
  const H = { s: [10, 11, 12, 13, 14, 15, 16, 17, 18, 19] }, P = makePool(pool(10, 10), .8, H).pool, p = { queue: [] }; let bad = L.nextQ(p, P, {}), n = 1; L.requeueQ(p, bad, false, P, {});
  for (let i = 0; i < 60 && n < 3; i++) { const k = L.nextQ(p, P, {}); if (k === bad) n++; L.requeueQ(p, k, k !== bad, P, {}); }
  assert.equal(n, 3); assert.ok(p.rest.indexOf(bad) >= 0);
});
