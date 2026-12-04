// リカリア・チーム戦のエンジンと決まりごとのテスト（2026-11-13）。node --test tests/rikaria-engine.test.mjs
// 最後の「試算」は、方向性 8.5 の表（群れ約75秒・番人約100秒・ボス約4分半、正答率70%で全滅3%・0%・22%）に近いかを見る。
import test from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../rikaria-data.js';
import * as E from '../rikaria-engine.js';

const JOBS6 = ['warrior', 'mage', 'priest', 'hunter', 'monk'];
function team(lv = 12, jobs = JOBS6) {
  return jobs.map((j, i) => { const s = D.statsOf({ j, lv }, true); return { id: 'u' + i, name: (i + 1) + '番', j, lk: 'a', lv, atk: s.atk, def: s.def, mhp: s.mhp, sr: {}, ld: null }; });
}

test('データ：6職業に技が15個ずつ、名前はランク3つ、効果の部品がある', () => {
  assert.deepEqual(D.JOB_KEYS.sort(), Object.keys(D.JOBS).sort());
  for (const j of D.JOB_KEYS) {
    const all = D.JOBS[j].sk; assert.equal(all.length, 17, j); assert.ok(all[D.PRO_SK].pro && all[D.PRO_SK].ult && all[D.PRO_SK].mp === 5, j + 'の上級職の必殺技（2026-11-23）'); assert.ok(all[D.HID_SK].hid && all[D.HID_SK].ult && all[D.HID_SK].mp === 5 && all[D.HID_SK].lv === 150, j + 'の隠し技（2026-11-24）');
    const sk = all.slice(0, 15);
    sk.forEach((s, i) => { assert.equal(s.lv, D.LEARN[i], j + i); assert.equal(s.names.length, 3); assert.ok(s.mp >= 1 && s.mp <= 5); });
    assert.equal(sk.filter(s => s.ult).length, 3, j + 'の必殺技は3つ');
  }
  assert.equal(D.UNITS.length, 12);
  D.UNITS.forEach(u => { assert.equal(u.z.length, 12); assert.equal(u.rare.length, 3); assert.equal(u.guards.length, 4); [...u.z, ...u.rare, ...u.guards, u.boss].forEach(e => assert.ok(D.ELEM[e.t], u.id + e.n)); });
  assert.equal(D.skillName('summoner', 0, 1, 'water'), 'アクアボール');
});

test('レベル：100＋50×Lv（650で頭打ち）、SPも数える', () => {
  assert.equal(D.expToNext(1), 150); assert.equal(D.expToNext(11), 650); assert.equal(D.expToNext(30), 650);
  const c = { lv: 1, exp: 0, sp: 0, spt: 0 }; const up = D.addExp(c, 150 + 200 + 10);
  assert.equal(up, 2); assert.equal(c.lv, 3); assert.equal(c.exp, 10); assert.equal(c.sp, 2); assert.equal(c.spt, 2);
});

test('ランクアップ：SPで名前が変わる・覚えていない技は上げられない・使った分を数える', () => {
  const c = { j: 'warrior', lv: 3, sp: 5, spt: 5, sr: {} };
  assert.equal(D.canRankUp(c, 2), false, 'Lv5の技はまだ');
  assert.ok(D.rankUp(c, 0)); assert.equal(c.sp, 3); assert.equal(D.skillName('warrior', 0, D.rankOf(c, 0)), 'ダブルスラッシュ');
  assert.ok(D.rankUp(c, 1)); assert.equal(c.sp, 0);
  assert.equal(D.canRankUp(c, 0), false, 'SPが足りない');
  assert.equal(D.spUsed(c), 5);
  assert.equal(c.sp + D.spUsed(c), c.spt);
});

test('第1版のキャラを移す：振っていたポイントを返す', () => {
  const c = { j: 'priest', lv: 7, exp: 20, sp: 2, sk: { 0: 1, 1: 3, 2: 1 } };
  assert.ok(D.migrateChar(c));
  assert.equal(c.sk, undefined); assert.equal(c.spt, 6); assert.equal(c.sp, 6); assert.deepEqual(c.sr, {});
  assert.equal(D.migrateChar(c), false, '2回目は何もしない');
});

test('持っていく技：覚えた技から4つ＋必殺技1つ', () => {
  assert.deepEqual(D.loadoutOf({ j: 'mage', lv: 1 }), { a: [0], u: -1 });
  assert.deepEqual(D.loadoutOf({ j: 'mage', lv: 12 }), { a: [0, 1, 2, 3], u: 4 });
  assert.deepEqual(D.loadoutOf({ j: 'mage', lv: 40, ld: { a: [9, 8, 6, 5, 1], u: 9 } }), { a: [8, 6, 5, 1], u: 9 }, '必殺技は通常の枠に入れない');
});

test('地図：大きさがそろい、入口から番人の前まで歩ける。扉は群れ2回で開く', () => {
  const m = E.buildMap(); m.g.forEach(r => assert.equal(r.length, m.w));
  const G = E.newGroup({ unit: D.UNITS[1], mem: team() }); G.mobs = [];
  E.moveTo(G, G.map.guard[0] - 1, G.map.guard[1]); assert.equal(G.path.length, 0, '扉が閉まっている');
  G.wins = 2; E.moveTo(G, G.map.guard[0], G.map.guard[1]); assert.ok(G.path.length > 20);
  for (let i = 0; i < 400 && G.ph === 'explore'; i++) E.step(G, .25);
  for (let i = 0; i < 10 && G.ph === 'enc'; i++) E.step(G, .25);
  assert.equal(G.ph, 'battle'); assert.equal(G.kind, 'guard'); assert.equal(G.foes[0].n, 'ルーペオン');
});

test('技60個：どれを使っても止まらない', () => {
  for (const j of D.JOB_KEYS) for (let i = 0; i < 10; i++) {
    const mem = team(40, [j, 'warrior', 'priest']); mem[0].ld = { a: [i], u: i };
    const G = E.newGroup({ unit: D.UNITS[i % 12], mem }); E.startBattle(G, i % 3 === 0 ? 'boss' : 'zako');
    G.mem.u0.mp = 6; G.mem.u1.dn = 1;
    assert.ok(E.skill(G, 'u0', i), j + i);
    for (let k = 0; k < 20; k++) E.step(G, .5);
    E.view(G);
  }
});

test('苦手な精霊で2倍・ボスは手下を呼んでバリア・全滅したら入口から', () => {
  const G = E.newGroup({ unit: D.UNITS[0], mem: team(12, ['summoner']) }); E.startBattle(G, 'boss');
  const f = G.foes[0]; f.hp = f.mx * .69; E.step(G, .5);
  assert.equal(G.foes.length, 3); assert.equal(f.barrier, true);
  const before = f.hp; G.mem.u0.tg = 0; E.answer(G, 'u0', true); assert.equal(f.hp, before, 'バリアで通らない');
  G.foes.slice(1).forEach(x => { x.hp = 0; }); G.mem.u0.tg = 1; E.answer(G, 'u0', true);
  // 全滅
  const G2 = E.newGroup({ unit: D.UNITS[0], mem: team(1, ['mage']) }); E.startBattle(G2, 'zako');
  G2.mem.u0.hp = 1; G2.foes[0].atk = 0; G2.foes[0].aim = 'u0'; G2.foes.slice(1).forEach(x => { x.atk = 99; });
  E.step(G2, .5); assert.equal(G2.ph, 'result');
  for (let i = 0; i < 10; i++) E.step(G2, .5);
  assert.equal(G2.ph, 'explore'); assert.deepEqual(G2.pos, G2.map.start);
});

test('止めて続きから：戦闘の途中の敵のHPが残る', () => {
  const G = E.newGroup({ unit: D.UNITS[4], mem: team(), fl: 3, keys: 2 }); E.startBattle(G, 'guard'); G.foes[0].hp = 33;
  const s = JSON.parse(JSON.stringify(E.snapshot(G)));
  const H = E.newGroup({ unit: D.UNITS[4], mem: team(), snap: s });
  assert.equal(H.ph, 'battle'); assert.equal(H.foes[0].hp, 33); assert.equal(H.fl, 3); assert.equal(H.keys, 2);
});

test('ボス戦：ねらっていた手下を倒したら、ねらいはもう1体の手下へ（バリア中のボスには向かない）', () => {
  const G = E.newGroup({ unit: D.UNITS[4], mem: team(), fl: 5, keys: 4 }); E.startBattle(G, 'boss'); G.foes[0].hp = Math.round(G.foes[0].mx * .6);
  for (let i = 0; i < 4 && G.foes.length < 3; i++) E.step(G, .5);
  assert.equal(G.foes.length, 3); assert.equal(G.foes[0].barrier, true);
  const m = G.mem.u0; m.tg = 1; G.foes[1].hp = 0;   // ねらっていた手下が、ほかの人の攻撃で倒れた
  const boss0 = G.foes[0].hp, z0 = G.foes[2].hp;
  E.answer(G, 'u0', true);
  assert.equal(m.tg, 2, 'ねらいは、のこった手下'); assert.ok(G.foes[2].hp < z0, 'のこった手下にダメージ'); assert.equal(G.foes[0].hp, boss0);
  assert.ok(!G.ev.some(e => e.t === 'hit' && e.guard), '「バリア！」は出ない');
  G.foes[2].hp = 1; E.answer(G, 'u0', true);   // 2体とも倒すとバリアが消えて、次の正解はボスへ
  assert.equal(G.foes[0].barrier, false); E.answer(G, 'u0', true); assert.equal(m.tg, 0); assert.ok(G.foes[0].hp < boss0);
});

test('止めて続きから：続きのボスも技を使う（手下とバリアは残る）', () => {
  const G = E.newGroup({ unit: D.UNITS[4], mem: team(), fl: 5, keys: 4 }); E.startBattle(G, 'boss'); G.foes[0].hp = Math.round(G.foes[0].mx * .6);
  for (let i = 0; i < 4 && G.foes.length < 3; i++) E.step(G, .5);   // HP70%を切っているので、手下をよんでバリア
  assert.equal(G.foes.length, 3); assert.equal(G.foes[0].barrier, true);
  const s = JSON.parse(JSON.stringify(E.snapshot(G)));
  const H = E.newGroup({ unit: D.UNITS[4], mem: team(), snap: s }), f = H.foes[0];
  assert.equal(H.kind, 'boss'); assert.equal(f.barrier, true, 'バリアは残る'); assert.equal(H.foes.length, 3);
  assert.equal(f.sk.length, 3, '技の表がもどる'); assert.equal(H.foes[1].sk, undefined, '手下は技を持たない');
  let casts = 0; for (let i = 0; i < 120; i++) { const q = H.seq; E.step(H, .5); casts += H.ev.filter(e => e.q > q && e.t === 'cast').length; H.order.forEach(id => { H.mem[id].hp = H.mem[id].mx; H.mem[id].dn = 0; }); }
  assert.ok(casts >= 1, '60秒のあいだに1回は技を使う（' + casts + '回）');
});

test('ボスの技：12体とも3つ、予兆のあとに効果。封印は正解1回で治り、その正解は攻撃にならない', () => {
  D.UNITS.forEach(u => assert.equal(D.BOSS_SK[u.id].length, 3, u.id));
  D.OBLION.forEach((o, i) => { assert.ok(o.sk.length >= 2, '形態' + (i + 1)); o.sk.forEach(s => assert.ok(D.BSK_SAY[s.k], s.n)); assert.ok(D.obTitle(i + 1).length <= 20); });
  const G = E.newGroup({ unit: D.UNITS[4], mem: team() }); E.startBattle(G, 'boss');   // イノチノキ：つるのしばり（封印）
  const f = G.foes[0]; f.skT = 0; f.atk = 99; f.last = 1; f.sk = [f.sk[0]];
  E.step(G, .5); assert.ok(f.cast, '予兆'); assert.ok(G.ev.some(e => e.t === 'cast' && /つるのしばり/.test(e.s)));
  for (let i = 0; i < 4; i++) E.step(G, .5);
  const sealed = G.order.filter(id => G.mem[id].seal > 0); assert.equal(sealed.length, 1);
  const m = G.mem[sealed[0]]; m.mp = 6; m.ld = { a: [0], u: -1 };
  assert.equal(E.skill(G, m.id, 0), false, '封印中は技が使えない');
  const hp0 = f.hp; E.answer(G, m.id, true); assert.equal(m.seal, 0); assert.equal(f.hp, hp0, '治すのに使った正解は攻撃にならない');
  E.answer(G, m.id, true); assert.ok(f.hp < hp0);
  assert.equal(E.view(G).mem[m.id].sl, 0);
});

test('ボスの技：毒では倒れない・守りでダメージ半分・回復は2回まで', () => {
  const G = E.newGroup({ unit: D.UNITS[1], mem: team() }); E.startBattle(G, 'boss');
  const f = G.foes[0]; f.atk = 999; f.skT = 999;
  G.order.forEach(id => { G.mem[id].hp = 1; G.mem[id].psn = 15; });
  for (let i = 0; i < 30; i++) E.step(G, .5);
  assert.ok(G.order.every(id => G.mem[id].hp === 1 && !G.mem[id].dn));
  f.ward = 15; const m = G.mem.u0; let sum = 0; for (let i = 0; i < 40; i++) { const h = f.hp; E.answer(G, 'u0', true); sum += h - f.hp; }
  f.ward = 0; let sum2 = 0; for (let i = 0; i < 40; i++) { const h = f.hp; E.answer(G, 'u0', true); sum2 += h - f.hp; }
  assert.ok(sum < sum2 * .7, '守りの間はダメージが減る');
  const H = E.newGroup({ unit: D.UNITS[0], mem: team() }); E.startBattle(H, 'boss');   // アルケミラ：エリクサー（回復・後半）
  const b = H.foes[0]; b.atk = 999; H.summoned = true; b.charged = true; b.hp = b.mx * .3; b.sk = [b.sk[2]];
  for (let k = 0; k < 5; k++) { b.skT = 0; b.last = -1; E.step(H, .5); E.step(H, 2.5); b.hp = b.mx * .3; }
  assert.equal(b.heals, 2);
});

test('オブリオン：クラスで1体のHP・班ごとに攻撃・全滅は休んで復帰・倒すと全班が勝ち', () => {
  const O = E.newOblion(3, 1000);
  const A = E.newGroup({ unit: D.UNITS[0], mem: team() }), B = E.newGroup({ unit: D.UNITS[0], mem: team().map(m => ({ ...m, id: 'b' + m.id })) });
  E.startOblion(A, O); E.startOblion(B, O);
  E.answer(A, 'u0', true); const afterA = O.hp; assert.ok(afterA < 1000); assert.equal(B.foes[0].hp, afterA, 'HPは全班で同じ');
  assert.equal(B.foes[0].n, '忘却の王オブリオン'); assert.equal(A.foes.length, 1, '手下はよばない');
  assert.equal(E.obElem(A), 'wind'); O.hp = 600; E.obTick(O, .5); assert.equal(E.obElem(A), 'water', 'HPが減るとタイプが変わる');
  O.hp = 300; E.obTick(O, .5); assert.equal(E.obElem(B), 'earth');
  // 技は全班いっせい
  O.skT = 0; O.last = 0; O.sk = [D.OBLION[2].sk[1]]; E.obTick(O, .5); assert.ok(A.ev.some(e => e.t === 'cast') && B.ev.some(e => e.t === 'cast'));
  for (let i = 0; i < 4; i++) E.obTick(O, .5);
  assert.ok(A.order.some(id => A.mem[id].seal > 0) && B.order.some(id => B.mem[id].seal > 0));
  // 全滅：休んで、HP半分で戻る
  A.order.forEach(id => { A.mem[id].hp = 1; }); A.foes[0].atk = 0; A.foes[0].aim = null;
  for (let i = 0; i < 6 && A.ph === 'battle'; i++) { A.order.forEach(id => { A.mem[id].hp = 0; A.mem[id].dn = 1; }); E.step(A, .5); }
  assert.equal(A.ph, 'rest');
  for (let i = 0; i < 30 && A.ph === 'rest'; i++) E.step(A, .5);
  assert.equal(A.ph, 'battle'); assert.ok(A.order.every(id => !A.mem[id].dn && A.mem[id].hp === Math.round(A.mem[id].mx / 2)));
  // 倒す
  O.hp = 1; B.mem.bu0.tg = 0; B.mem.bu0.seal = 0; B.mem.bu0.psn = 0; E.answer(B, 'bu0', true); E.step(A, .5);
  assert.equal(B.ph, 'result'); assert.equal(A.ph, 'result'); assert.ok(A.obDown && B.obDown);
});

test('オブリオン：形態7は仮面が交代、形態9は班ごとにガードで色が変わる。学期制で形態の順番', () => {
  const O = E.newOblion(7, 1000), G = E.newGroup({ unit: D.UNITS[0], mem: team() }); E.startOblion(G, O);
  assert.equal(E.obElem(G), 'fire'); for (let i = 0; i < 41; i++) E.obTick(O, .5); assert.equal(E.obElem(G), 'water');
  const O9 = E.newOblion(9, 5000), P = E.newGroup({ unit: D.UNITS[0], mem: team() }), Q = E.newGroup({ unit: D.UNITS[0], mem: team().map(m => ({ ...m, id: 'q' + m.id })) });
  E.startOblion(P, O9); E.startOblion(Q, O9);
  const q0 = E.obElem(Q), p0 = E.obElem(P); P.foes[0].chg = 10; for (let i = 0; i < 4; i++) E.answer(P, 'u' + i, true);
  assert.notEqual(E.obElem(P), p0, 'ガード成功で色が変わる'); assert.equal(E.obElem(Q), q0, 'ほかの班は変わらない');
  assert.equal(D.obNext(1, 3), 2); assert.equal(D.obNext(1, 2), 3); assert.equal(D.obNext(9, 3), 0);
  assert.equal(D.obFirst(3, 3), 7); assert.equal(D.obFirst(3, 2), 7); assert.equal(D.obFirst(2, 2), 4); assert.equal(D.obFirst(1, 2), 1);
});

/* ---------------- 2026-11-13 追加：小物8種類・一列で歩く・持ち物・オブリオンのゴールド・物語・地図 */
test('地図：小物は8種類とも置いてあり、置いたあとも入口からどの湧き場所・番人にも歩ける', () => {
  const m = E.buildMap(), seen = new Set(); m.g.forEach(r => r.forEach(c => { if (/[1-8]/.test(c)) seen.add(c); }));
  assert.deepEqual([...seen].sort(), ['1', '2', '3', '4', '5', '6', '7', '8']);
  const G = E.newGroup({ unit: D.UNITS[1], mem: team() }); G.wins = 2;
  const spots = G.mobs.map(o => [o.x, o.y]); G.mobs = [];
  spots.concat([G.map.guard]).forEach(p => { E.moveTo(G, p[0], p[1]); assert.ok(G.path.length > 0, 'マス ' + p); });
});

test('探索：班員はリーダーの通ったマスを一列でついて歩く（人数−1まで・入口にもどると列は消える）', () => {
  const G = E.newGroup({ unit: D.UNITS[1], mem: team(12, ['warrior', 'mage', 'priest']) }); G.mobs = [];
  assert.deepEqual(E.view(G).tr, []);
  const s = G.map.start;
  E.moveTo(G, s[0] + 4, s[1]); for (let i = 0; i < 40; i++) E.step(G, .25);
  assert.deepEqual(G.pos, [s[0] + 4, s[1]]);
  const v = E.view(G);
  assert.deepEqual(v.tr, [[s[0] + 3, s[1], 'right'], [s[0] + 2, s[1], 'right']], '3人班なら後ろに2人');
  // 全滅 → 入口から。列も消える
  E.startBattle(G, 'zako'); G.order.forEach(id => { G.mem[id].hp = 0; G.mem[id].dn = 1; });
  for (let i = 0; i < 12 && G.ph !== 'explore'; i++) E.step(G, .5);
  assert.equal(G.ph, 'explore'); assert.deepEqual(E.view(G).tr, []);
});

test('持ち物：回復系を1つ持っていける。戦闘中に1回だけ使えて、効果が出る', () => {
  assert.ok(D.isCarry('potion') && D.isCarry('ether3')); assert.equal(D.isCarry('wing'), false); assert.equal(D.isCarry('x'), false);
  assert.deepEqual(D.carryList({ inv: { potion: 2, wing: 3, ether2: 1, potion3: 0 } }), ['potion', 'ether2']);
  const mem = team(12, ['warrior', 'mage', 'priest']); mem[0].it = 'potion'; mem[1].it = 'ether'; mem[2].it = 'wing';
  const G = E.newGroup({ unit: D.UNITS[0], mem });
  assert.equal(G.mem.u2.it, '', '方位磁針の羽は持っていけない');
  assert.equal(E.useItem(G, 'u0'), false, '探索中は使えない');
  E.startBattle(G, 'zako');
  assert.equal(E.view(G).mem.u0.it, 'potion');
  G.mem.u0.hp = 5; assert.ok(E.useItem(G, 'u0')); assert.equal(G.mem.u0.hp, 25);
  assert.ok(G.ev.some(e => e.t === 'item' && e.who === 'u0' && /ブドウ糖のしずく/.test(e.s)));
  assert.equal(E.useItem(G, 'u0'), false, '2回目は使えない'); assert.equal(E.view(G).mem.u0.it, '', '使ったらボタンが消える');
  G.mem.u1.mp = 5; assert.ok(E.useItem(G, 'u1')); assert.equal(G.mem.u1.mp, G.mem.u1.mm, 'MPは上限まで');
  assert.equal(E.useItem(G, 'u2'), false);
  const H = E.newGroup({ unit: D.UNITS[0], mem: team(12, ['warrior']).map(m => ({ ...m, it: 'potion3' })) }); E.startBattle(H, 'zako');
  H.mem.u0.hp = 1; H.mem.u0.dn = 1; assert.equal(E.useItem(H, 'u0'), false, 'たおれているときは使えない');
  H.mem.u0.dn = 0; assert.ok(E.useItem(H, 'u0')); assert.equal(H.mem.u0.hp, H.mem.u0.mx, '光合成の葉は全回復');
});

test('オブリオンを倒したときのゴールドは学年で決まる（100・190・300）', () => {
  assert.deepEqual([1, 2, 3].map(g => D.goldOf('ob', g)), [100, 190, 300]);
  assert.equal(D.REWARD.ob.gold, D.goldOf('ob', 1));
});

test('新しいキャラ：学年の目安のレベルから（2年 Lv16・3年 Lv30、SPは Lv−1）', () => {
  assert.deepEqual(D.newChar('あ', 'mage', 'a', 1), { n: 'あ', j: 'mage', lk: 'a', lv: 1, exp: 0, gold: 0, sp: 0, spt: 0 });
  const c2 = D.newChar('い', 'monk', 'b', 2), c3 = D.newChar('う', 'priest', 'a', 3);
  assert.equal(c2.lv, 16); assert.equal(c2.sp, 15); assert.equal(c2.spt, 15); assert.equal(c3.lv, 30); assert.equal(c3.spt, 29);
  assert.equal(c3.sp + D.spUsed(c3), c3.spt);
});

test('物語の場面：12単元・9形態・3学年ぶんの文があり、{町}などが入れかわる', () => {
  D.UNITS.forEach(u => {
    const p = D.storyBoss(u, 'ひかりの町', 4);
    assert.ok(D.STORY.boss[u.id], u.id); assert.ok(!/[{}]/.test(p.s), u.id);
    assert.ok(p.s.endsWith('「' + u.unit + 'の知識」がひかりの町にもどってきた。――噴水に水が戻った。'), u.id);
    assert.equal(p.img, 'img/rikaria/town/stage-4.webp');
  });
  for (let k = 1; k <= 9; k++) for (const w of ['b', 'a']) { const p = D.storyOb(k, w, 'ひかりの町'); assert.ok(p.s.length > 5 && !/[{}]/.test(p.s)); assert.equal(p.img, D.oblionImg(k)); assert.equal(p.h, D.OBLION[k - 1].n); }
  assert.ok(D.storyOb(5, 'a', 'ひかりの町').s.includes('ひかりの町へ降りそそいだ'));
  [1, 2, 3].forEach(g => { const p = D.storyOpen(g, ''); assert.ok(p.s.includes(D.TOWN_DEFAULT) && !/[{}]/.test(p.s)); assert.equal(p.img, D.townImg(D.townStart(g))); });
  const e = D.storyEnding('ひかりの町'); assert.equal(e.length, 3); assert.ok(e[0].s.includes('ひかりの町の人々')); e.forEach(p => assert.ok(!/[{}]/.test(p.s)));
  assert.equal(D.storyBoss(D.UNITS[0], '', 99).img, D.townImg(D.TOWN_MAX), '段階は0〜12におさめる');
});

test('町の名前：前後の空白を取り、12文字まで。空なら「ルーメンの村」', () => {
  assert.equal(D.townName('  ひかりの町 '), 'ひかりの町'); assert.equal(D.townName(''), D.TOWN_DEFAULT); assert.equal(D.townName('   '), D.TOWN_DEFAULT); assert.equal(D.townName(null), D.TOWN_DEFAULT);
  assert.equal(Array.from(D.townName('あいうえおかきくけこさしすせそ')).length, 12);
});

test('冒険の地図：学年ごとに4単元の場所があり、絵の中におさまる', () => {
  [1, 2, 3].forEach(g => {
    const M = D.advMap(g), us = D.unitsOf(g); assert.equal(us.length, 4);
    assert.deepEqual(Object.keys(M.at).sort(), us.map(u => u.id).sort());
    Object.values(M.at).concat([M.town, M.castle]).forEach(p => { assert.ok(p[0] >= 5 && p[0] <= 95 && p[1] >= 5 && p[1] <= 95); });
  });
});

/* ---------------- 試算：正答率70%・1問6〜14秒・5人班（技も使う） */
function sim(kind, rate, runs = 200) { let r = 0; return simG(() => E.newGroup({ unit: D.UNITS[r++ % 12], mem: team(12) }), kind, rate, runs); }
function simG(make, kind, rate, runs) {
  let tsum = 0, wipes = 0;
  for (let r = 0; r < runs; r++) {
    const G = make(); E.startBattle(G, kind);
    const next = {}; G.order.forEach(id => { next[id] = 2 + Math.random() * 6; });
    let t = 0;
    while (G.ph === 'battle' && t < 900) {
      t += .5; E.step(G, .5);
      for (const id of G.order) {
        next[id] -= .5; if (next[id] > 0 || G.ph !== 'battle') continue;
        next[id] = 6 + Math.random() * 8;
        E.answer(G, id, Math.random() < rate);
        const m = G.mem[id];
        if (G.ph === 'battle' && !m.dn) { const can = m.ld.a.concat(m.ld.u >= 0 ? [m.ld.u] : []).filter(i => D.JOBS[m.j].sk[i].mp <= m.mp); if (can.length && Math.random() < .5) E.skill(G, id, can[can.length - 1]); }
      }
    }
    if (G.wiped || G.ev.some(e => e.t === 'wipe')) wipes++; else tsum += t;
  }
  return { sec: Math.round(tsum / Math.max(1, runs - wipes)), wipe: Math.round(100 * wipes / runs) };
}
test('試算（表示だけ。方向性 8.5 と比べる）', () => {
  const out = {};
  for (const k of ['zako', 'guard', 'boss']) for (const r of [.5, .7, .9]) out[k + ' ' + r * 100 + '%'] = sim(k, r, k === 'boss' ? 120 : 200);
  console.table(out);
});

test('なかまと冒険：hpX で敵のHPが平均レベルに合わせて増える', () => {
  const hp = (hpX) => { const G = E.newGroup({ unit: D.UNITS[0], mem: team(2), hpX }); G.mobs = []; E.startBattle(G, 'boss'); return G.foes[0].mx; };
  assert.equal(hp(undefined), hp(1));
  assert.equal(E.partyHpX(1), 1);
  assert.ok(Math.abs(hp(E.partyHpX(30)) - hp(1) * E.partyHpX(30)) <= 1);
  assert.ok(hp(E.partyHpX(16)) > hp(E.partyHpX(1)));
});

test('Lv200まで：Lv30から必要な経験値が 650＋30k＋k²、倍率はLv100で1.8・Lv200で2.1、周回は6周目で止まる', () => {
  assert.equal(D.LV_MAX, 200);
  assert.equal(D.expToNext(29), 650); assert.equal(D.expToNext(30), 650); assert.equal(D.expToNext(50), 1650); assert.equal(D.expToNext(100), 7650); assert.equal(D.expToNext(199), 34281);
  assert.ok(Math.abs(D.lvMult(100) - 1.8) < 1e-9); assert.ok(Math.abs(D.lvMult(200) - 2.1) < 1e-9); assert.ok(D.lvMult(150) > 1.8 && D.lvMult(150) < 2.1);
  assert.deepEqual(D.lapX(0), { hp: 1, hit: 1, exp: 1 }); assert.equal(D.lapX(1).hp, 1.4); assert.ok(Math.abs(D.lapX(3).hp - 2.0) < 1e-9); assert.deepEqual(D.lapX(9), D.lapX(5));
  const c = { lv: 199, exp: 0, sp: 0, spt: 0 }; D.addExp(c, 99999); assert.equal(c.lv, 200); assert.equal(c.exp, 0);
});

/* やり込み（鍛冶屋・図鑑・裏ボス。2026-11-19） */
test('鍛冶屋：6段目だけ、武器は＋1ごとに攻撃+8%・防具は受けるダメージ−0.04（0.2より下にしない）', () => {
  assert.deepEqual(D.UP_PRICE, [400, 600, 900, 1300, 1800]);
  const g = (job, eq, up) => D.gearOf(job, eq, up);
  assert.ok(Math.abs(g('warrior', { w: 'w6' }, { w: 5 }).atkX - 2.4) < 1e-9);
  assert.ok(Math.abs(g('warrior', { w: 'w6' }, { w: 1 }).atkX - 2.08) < 1e-9);
  assert.equal(g('warrior', { w: 'w5' }, { w: 5 }).atkX, 1.8);            // 6段目でなければ効かない
  assert.equal(g('warrior', { a: 'a6' }, { a: 5 }).cut, .3);
  assert.equal(g('mage', { a: 'a6' }, { a: 5 }).cut, .5);
  assert.equal(g('mage', { a: 'a6' }, { a: 2 }).cut, .62);
  assert.equal(g('warrior', { a: 'a5' }, { a: 5 }).cut, .6);
  assert.equal(g('warrior', { w: 'w6', a: 'a6' }, { w: 9, a: 9 }).cut, .3);   // 5より上は5
  assert.deepEqual(g('warrior', { w: 'w6' }), g('warrior', { w: 'w6' }, {}));
  const ch = { j: 'warrior', lv: 1, eq: { w: 'w6', a: 'a6' }, up: { w: 5, a: 5 } };
  assert.equal(D.statsOf(ch).atk, Math.round(D.JOBS.warrior.atk * 2.4 * 10) / 10);
  assert.equal(D.statsOf(ch, true).cut, .3);                                 // チーム戦（memOf）も同じ statsOf
  assert.equal(D.upName('光の聖剣', ch, 'w'), '光の聖剣 +5');
  assert.equal(D.upName('鉄の剣', { eq: { w: 'w2' }, up: { w: 3 } }, 'w'), '鉄の剣');
  assert.ok(D.canSmith(ch, 'w') && !D.canSmith({ eq: { w: 'w5' } }, 'w'));
});
test('図鑑：しるしは20こ、足すだけ・合わせられる。チーム戦で倒した敵が results の zk に出る', () => {
  assert.equal(D.zkAdd(0, 10), 1024); assert.equal(D.zkAdd(1024, 10), 1024); assert.equal(D.zkOr(5, 3), 7);
  const ch = { zk: { matter: 0 } };
  for (let b = 0; b < 20; b++) D.zkMerge(ch, 'matter', Math.pow(2, b));
  assert.equal(ch.zk.matter, D.ZK_ALL); assert.equal(D.zkCount(ch, 'matter'), 20); assert.equal(D.ZK_ALL, 1048575);
  assert.ok(D.extraTitles(ch).includes('物質の図鑑マスター'));
  assert.equal(D.zkList(D.UNITS[1]).length, 20);
  /* しるしの番号は 0〜19 が1つずつ。前の11こ（ワスレモノ0〜5・番人6〜9・ボス10）は変わらない */
  D.UNITS.forEach((u) => { const bits = D.zkList(u).map((e) => e[3]).sort((a, b) => a - b); assert.deepEqual(bits, [...Array(20).keys()], u.id); });
  assert.equal(D.zkBit('zako', 5), 5); assert.equal(D.zkBit('zako', 6), 11); assert.equal(D.zkBit('zako', 11), 16); assert.equal(D.zkBit('zako', 12), 17); assert.equal(D.zkBit('zako', 14), 19); assert.equal(D.zkBit('boss'), 10);
  assert.ok(!D.extraTitles({ zk: { matter: 2047 } }).includes('物質の図鑑マスター'));
  assert.ok(D.extraTitles({ ub: { force: true } }).includes('音・光・力の影を払う者'));
  assert.ok(D.extraTitles({ ub: { force: true } }).every((t) => t.length <= 20));
  const G = E.newGroup({ unit: D.UNITS[0], mem: team(2) }); G.mobs = []; E.startBattle(G, 'boss');
  G.foes.forEach((f) => { f.hp = 0; });
  for (let i = 0; i < 30 && G.ph === 'battle'; i++) E.step(G, .5);
  const r = E.results(G); assert.ok(Object.values(r).every((x) => x.zk % 2048 >= 1024), JSON.stringify(r));
});

/* やり込み 第2弾（節目・裏ボスの自己ベスト・鍛冶屋の値段・クラスの図鑑。2026-11-20） */
test('鍛冶屋の値段は学年で：四捨五入(もと×倍率÷10)×10', () => {
  assert.deepEqual([0, 1, 2, 3, 4].map((k) => D.upPrice(1, k)), [140, 210, 320, 450, 630]);
  assert.deepEqual([0, 1, 2, 3, 4].map((k) => D.upPrice(2, k)), [260, 390, 590, 850, 1170]);
  assert.deepEqual([0, 1, 2, 3, 4].map((k) => D.upPrice(3, k)), D.UP_PRICE);
  assert.equal(D.upPrice(1, 5), 0);
});
test('レベルの節目：1回に1つずつ、届いた節目だけ。称号は ms から', () => {
  const c = { lv: 89, sp: 0, spt: 0, gold: 0 };
  assert.equal(D.msNext(c), null);
  c.lv = 125;
  assert.equal(D.msClaim(c, 2).lv, 90); assert.deepEqual([c.sp, c.spt, c.gold], [2, 2, 100]);
  assert.equal(D.msClaim(c, 2).lv, 100); assert.equal(D.msClaim(c, 2).lv, 110); assert.equal(D.msClaim(c, 2).lv, 120);
  assert.equal(D.msClaim(c, 2), null); assert.deepEqual(c.ms, { 90: true, 100: true, 110: true, 120: true });
  assert.deepEqual([c.sp, c.gold], [10, 600]);
  assert.ok(D.extraTitles(c).includes('霧の賢者') && !D.extraTitles(c).includes('伝説の勇者'));
  assert.ok(D.MS.every((m) => m.t.length <= 20));
});
test('裏ボスの自己ベスト：まちがいが少ないほど上、同じなら答えた問題が少ないほど上。まちがい0で称号', () => {
  assert.ok(D.ubBetter({ m: 1, q: 20 }, null));
  assert.ok(D.ubBetter({ m: 1, q: 20 }, { m: 2, q: 5 }));
  assert.ok(D.ubBetter({ m: 1, q: 9 }, { m: 1, q: 10 }));
  assert.ok(!D.ubBetter({ m: 1, q: 10 }, { m: 1, q: 10 }) && !D.ubBetter({ m: 2, q: 1 }, { m: 1, q: 30 }));
  assert.ok(D.extraTitles({ ub: { life: true }, ubb: { life: { m: 0, q: 9 } } }).includes('植物と動物の影を完全に払う者'));
  assert.ok(!D.extraTitles({ ubb: { life: { m: 1, q: 9 } } }).some((t) => t.includes('完全')));
  assert.ok(D.UNITS.every((u) => D.uraPerfectTitle(u).length <= 20));
});
test('クラスの図鑑：みんなのしるしを合わせ、戦った人の数だけ数える', () => {
  assert.deepEqual(D.czkOf({ 3: 3, 5: 1024, 7: 0 }), { v: 1027, got: 3, people: 2 });
  assert.deepEqual(D.czkOf(null), { v: 0, got: 0, people: 0 });
  assert.equal(D.czkOf({ 1: 2047, 2: 5 }).got, 11);
  assert.equal(D.czkOf({ 1: 2047, 2: 1048575 - 2047 }).got, 20);
});

test('MPの最大はLv30から10レベルごとに＋1、Lv160で20（装備なし）', () => {
  const m = (lv) => D.statsOf({ j: 'mage', lv }).mmp;
  assert.deepEqual([1, 29, 30, 39, 60, 100, 159, 160, 200].map(m), [6, 6, 7, 7, 10, 14, 19, 20, 20]);
});

/* 追加の敵（2026-11-20）：絵がそろっている・レアの確率・チーム戦でもレアが出る */
test('追加の敵：絵があり、出現はノーマル12体＋レア4%・4%・超レア1%', async () => {
  const fs = await import('node:fs'); const path = await import('node:path'); const url = await import('node:url');
  const web = path.dirname(path.dirname(url.fileURLToPath(import.meta.url)));
  D.UNITS.forEach((u) => { for (let k = 0; k < 15; k++) assert.ok(fs.existsSync(path.join(web, D.zakoImg(u, k))), D.zakoImg(u, k)); });
  assert.equal(D.zakoImg(D.UNITS[0], 0), 'img/quest/metarich.webp'); assert.equal(D.zakoImg(D.UNITS[0], 6), 'img/rikaria/enemy/matter-7.webp'); assert.equal(D.zakoImg(D.UNITS[2], 14), 'img/rikaria/enemy/force-sr.webp');
  const u = D.UNITS[3];
  assert.equal(D.rollZako(u, 0), 12); assert.equal(D.rollZako(u, .039), 12); assert.equal(D.rollZako(u, .041), 13); assert.equal(D.rollZako(u, .085), 14); assert.ok(D.rollZako(u, .09) < 12);
  const n = 200000, c = {}; for (let i = 0; i < n; i++) { const k = D.rollZako(u); c[k] = (c[k] || 0) + 1; }
  assert.ok(Math.abs(c[12] / n - .04) < .005 && Math.abs(c[13] / n - .04) < .005 && Math.abs(c[14] / n - .01) < .003, JSON.stringify(c));
  for (let k = 0; k < 12; k++) assert.ok(c[k] / n > .06 && c[k] / n < .09, 'k' + k);
  assert.equal(D.zakoOf(u, 14).rare, 2); assert.equal(D.zakoOf(u, 13).rare, 1); assert.equal(D.zakoOf(u, 3).rare, 0);
  /* チーム戦：レアはHPが多く、図鑑のしるしは 17〜19 */
  let seen = false;
  for (let i = 0; i < 400 && !seen; i++) {
    const G = E.newGroup({ unit: u, mem: team(2) }); E.startBattle(G, 'zako', { z: 14 });
    const f = G.foes[0]; assert.equal(f.zb, 19); assert.equal(f.rare, 2); assert.ok(f.n.startsWith('★'));
    assert.ok(G.ev.some((e) => e.t === 'rare')); seen = true;
    assert.equal(E.view(G).foes[0].rr, 2);
  }
  assert.ok(seen);
});

// 昇格・単元マスター（2026-11-23）
test('昇格：能力値×1.1・上級職の必殺技がチーム戦でも持っていける', () => {
  const base = { j: 'mage', lv: 100 }, pro = { j: 'mage', lv: 100, pr: true };
  const a = D.statsOf(base, true), b = D.statsOf(pro, true);
  assert.ok(b.atk > a.atk && b.mhp > a.mhp && b.def >= a.def); assert.ok(D.statsOf({ j: 'warrior', lv: 100, pr: true }).def > D.statsOf({ j: 'warrior', lv: 100 }).def);
  assert.equal(D.jobLabel('mage', true), '賢者'); assert.equal(D.jobLabel('mage'), '魔法使い');
  assert.equal(D.loadoutOf(base).u, 14); assert.equal(D.loadoutOf({ ...pro, ld: { a: [], u: 15 } }).u, 15);
  assert.equal(D.loadoutOf({ ...base, ld: { a: [], u: 15 } }).u, 14, '昇格していなければ15は使えない');
  assert.ok(!D.canRankUp({ ...pro, sp: 99 }, D.PRO_SK), '上級職の技はランクが上がらない');
  const G = E.newGroup({ unit: D.UNITS[0], mem: [{ id: 'u0', name: 'A', j: 'mage', lk: 'a', lv: 100, atk: b.atk, mhp: b.mhp, pr: 1, tt: '物質マスター', ld: { a: [], u: 15 } }] });
  assert.equal(G.mem.u0.ld.u, 15); const v = E.view(G).mem.u0; assert.equal(v.pr, 1); assert.equal(v.tt, '物質マスター');
});
test('単元マスター：30問・90%・10問連続で称号', () => {
  const ch = {};
  for (let i = 0; i < 20; i++) { assert.equal(D.mtAdd(ch, 'ion', true), false); if (i % 7 === 6) D.mtAdd(ch, 'ion', false); }   // 連続は7まで・まちがい3
  let got = false; for (let i = 0; i < 7; i++) got = D.mtAdd(ch, 'ion', true) || got;
  assert.equal(got, false, '27/30 は 90% だが連続は7');
  for (let i = 0; i < 3; i++) got = D.mtAdd(ch, 'ion', true) || got;
  assert.equal(got, true); assert.ok(D.mtHas(ch, 'ion')); assert.equal(ch.tb, 256);
  ch.tc = 'ion'; assert.equal(D.titleOf(ch), 'イオンマスター'); assert.equal(D.udOpen(ch), false);
  assert.equal(D.udX(1), 1.5); assert.equal(D.udX(10), 2);
});

// 上級職の技・隠し技（2026-11-24）
function solo1(j, extra = {}, n = 1) {
  const ms = []; for (let k = 0; k < n; k++) { const s = D.statsOf({ j, lv: 150, pr: true }, true); ms.push({ id: 'u' + k, name: 'P' + k, j: k ? 'warrior' : j, lk: 'a', lv: 150, atk: s.atk, def: s.def, mhp: s.mhp, pr: 1, ld: { a: [], u: extra.u != null ? extra.u : 15 } }); }
  const G = E.newGroup({ unit: D.UNITS[0], mem: ms }); E.startBattle(G, 'zako'); G.foes.forEach(f => { f.hp = f.mx = 1e6; f.atk = 999; }); G.mem.u0.mp = 6; return G;
}
test('隠し技：昇格して Lv150 から。覚えるまでは出さない・持っていけない', () => {
  const p149 = { j: 'monk', lv: 149, pr: true }, p150 = { j: 'monk', lv: 150, pr: true }, n150 = { j: 'monk', lv: 150 };
  assert.ok(!D.skGot(p149, D.HID_SK) && !D.skShown(p149, D.HID_SK)); assert.ok(D.skGot(p150, D.HID_SK) && D.skShown(p150, D.HID_SK));
  assert.ok(!D.skShown(n150, D.HID_SK) && !D.skShown(n150, D.PRO_SK)); assert.ok(D.skShown(p149, D.PRO_SK));
  assert.equal(D.loadoutOf({ ...p149, ld: { a: [], u: 16 } }).u, 15); assert.equal(D.loadoutOf({ ...p150, ld: { a: [], u: 16 } }).u, 16);
  assert.ok(!D.canRankUp({ ...p150, sp: 99 }, D.HID_SK));
  const paladinHid = D.JOBS.warrior.sk[D.HID_SK].pow; D.JOB_KEYS.forEach(j => D.JOBS[j].sk.forEach((s, i) => { if (i !== D.HID_SK || j !== 'warrior') assert.ok(!(s.pow > paladinHid), j + i + 'より聖剣解放が強い'); }));
});
test('聖盾ホーリーウォール：班への攻撃を受け、半分にして はね返す。次に答えたら消える', () => {
  const G = solo1('warrior', {}, 2); assert.ok(E.skill(G, 'u0', 15)); assert.ok(G.grp.wall);
  const P = G.mem.u0, O = G.mem.u1, f = G.foes[0]; f.aim = 'u1'; f.atk = 0; const hp0 = P.hp, ohp = O.hp, fhp = f.hp;
  E.step(G, .01); assert.equal(O.hp, ohp, '仲間は無傷'); assert.ok(P.hp < hp0); assert.equal(fhp - f.hp, hp0 - P.hp, '同じだけはね返す');
  E.answer(G, 'u0', true); assert.ok(!G.grp.wall);
});
test('賢者の時間：3問のあいだ、答えるたびに技1回のMPが0', () => {
  const G = solo1('mage', { u: 14 }); G.mem.u0.ld.a = [0]; const m = G.mem.u0; m.ld.u = 15;
  assert.ok(E.skill(G, 'u0', 15)); assert.equal(m.mp, 1); assert.equal(m.free, 3);
  assert.ok(!E.skill(G, 'u0', 0) || m.mp === 0, '答える前は無料にならない'); m.mp = 0;
  for (let q = 0; q < 3; q++) { E.answer(G, 'u0', false); assert.ok(E.skill(G, 'u0', 0), q + '問目'); assert.equal(m.mp, 0); }
  E.answer(G, 'u0', false); assert.ok(!E.skill(G, 'u0', 0), '4問目はMPがいる');
});
test('天の約束：次の1問は班のみんな、まちがいが正解あつかい（記録は本当のまま）', () => {
  const G = solo1('priest', {}, 2); assert.ok(E.skill(G, 'u0', 15)); const o = G.mem.u1; o.streak = 2;
  E.answer(G, 'u1', false); assert.equal(o.streak, 3, '正解あつかい'); assert.equal(o.rw.ok, 0);
  E.answer(G, 'u1', false); assert.equal(o.streak, 0, '2問目は ふつう');
});
test('天弓・ねらい撃ち：ためを打ち消し、必ず会心。ボスに強い', () => {
  const G = solo1('hunter'); const f = G.foes[0]; f.chg = 5; G.mem.u0.tg = 0; assert.ok(E.skill(G, 'u0', 15));
  assert.equal(f.chg, 0); const h = G.ev.filter(e => e.t === 'hit' && e.who === 'u0'); assert.equal(h.length, 1); assert.equal(h[0].crit, 1);
  assert.equal(D.JOBS.hunter.sk[15].bossX, 1.5);
});
test('拳聖・不動：連続は へらず、次の まちがいで切れない', () => {
  const G = solo1('monk'); const m = G.mem.u0; m.streak = 4; assert.ok(E.skill(G, 'u0', 15)); assert.equal(m.streak, 4);
  E.answer(G, 'u0', false); assert.equal(m.streak, 4); E.answer(G, 'u0', false); assert.equal(m.streak, 0);
});
test('四精霊の王：5問のあいだ、いつも苦手をつく', () => {
  const G = solo1('summoner'); const m = G.mem.u0; assert.ok(E.skill(G, 'u0', 15)); assert.equal(m.q4, 5);
  m.elem = D.ELEMS.find(e => e !== D.weakOf(G.foes[0].t)); G.ev.length = 0; m.tg = 0; E.answer(G, 'u0', true);
  assert.ok(G.ev.filter(e => e.t === 'hit' && e.who === 'u0').every(e => e.weak === 1)); assert.equal(m.q4, 4);
});
test('聖剣解放：3問ぶん、班のみんなはダメージを受けない', () => {
  const G = solo1('warrior', { u: 16 }, 2); assert.ok(E.skill(G, 'u0', 16)); assert.ok(G.grp.inv);
  const O = G.mem.u1, h = O.hp; G.foes[0].aim = 'u1'; G.foes[0].atk = 0; E.step(G, .01); assert.equal(O.hp, h);
  E.step(G, 16); assert.ok(!G.grp.inv);
});
test('万象の理：班のなかまのMPが満タン（自分はのぞく：MPを払ったまま）', () => {
  const G = solo1('mage', { u: 16 }, 2); G.mem.u1.mp = 0; const mp0 = G.mem.u0.mp; assert.ok(E.skill(G, 'u0', 16)); assert.equal(G.mem.u1.mp, G.mem.u1.mm); assert.equal(G.mem.u0.mp, mp0 - 5);
});
test('天地創造の祈り：全回復・倒れた仲間も起こす・5問 正解あつかい', () => {
  const G = solo1('priest', { u: 16 }, 2); const o = G.mem.u1; o.hp = 0; o.dn = 1; G.mem.u0.hp = 1;
  assert.ok(E.skill(G, 'u0', 16)); assert.equal(o.dn, 0); assert.equal(o.hp, o.mx); assert.equal(G.mem.u0.hp, G.mem.u0.mx);
  for (let q = 0; q < 5; q++) E.answer(G, 'u1', false); assert.equal(o.streak, 5); E.answer(G, 'u1', false); assert.equal(o.streak, 0);
});
test('天弓・星墜とし：ボスには少なくとも今のHPの12%（会心のダメージと大きいほう）。バリアも無視', () => {
  const G = solo1('hunter', { u: 16 }); const f = G.foes[0]; f.fin = 1; f.barrier = true; f.hp = 1000; G.mem.u0.tg = 0;
  f.hp = 100000; assert.ok(E.skill(G, 'u0', 16)); assert.equal(f.hp, 88000);
  f.hp = 100; assert.ok((G.mem.u0.mp = 9, E.skill(G, 'u0', 16))); assert.ok(f.hp < 88);   /* HPが少ないボスには、ふつうの会心のダメージ */
  const G2 = solo1('hunter', { u: 16 }); const g = G2.foes[0]; g.barrier = true; G2.mem.u0.tg = 0; assert.ok(E.skill(G2, 'u0', 16));
  assert.ok(g.hp < g.mx); assert.equal(G2.ev.filter(e => e.t === 'hit' && e.who === 'u0')[0].crit, 1);
});
test('拳聖・無限連撃：連続 +10（最大 streakMax）、連続は へらない', () => {
  const G = solo1('monk', { u: 16 }); const m = G.mem.u0; m.streak = 1; assert.ok(E.skill(G, 'u0', 16)); assert.equal(m.streak, D.JOBS.monk.streakMax);
});
test('精霊界の扉：火→水→風→土で4回、敵全体', () => {
  const G = solo1('summoner', { u: 16 }); G.ev.length = 0; assert.ok(E.skill(G, 'u0', 16));
  const h = G.ev.filter(e => e.t === 'hit' && e.who === 'u0'); assert.equal(h.length, 4 * G.foes.length);
  assert.equal(h.filter(e => e.weak).length, G.foes.length, '1体につき1回は苦手');
});

/* ---------------- チーム戦の難易度（2026-12-04） */
test('敵の強さ：ふつうは前と同じ。HP・攻撃・強い攻撃・毒・ごほうびに効く', () => {
  const mk = (diff) => { const G = E.newGroup({ unit: D.UNITS[0], mem: team(30), diff }); G.mobs = []; E.startBattle(G, 'boss'); return G; };
  const n = mk('normal'), none = mk(undefined), oni = mk('oni'), ez = mk('easy');
  assert.equal(n.foes[0].mx, none.foes[0].mx); assert.equal(n.hitX, 1); assert.equal(n.dfHp, 1);
  assert.equal(oni.foes[0].mx, Math.round(D.N.hp.boss * 5 * 2.5)); assert.ok(ez.foes[0].mx < n.foes[0].mx && ez.hitX === .7);
  const big = (diff) => { const G = mk(diff); G.foes[0].hp = G.foes[0].mx * .3; G.foes[0].charged = true; G.foes[0].chg = .5; G.summoned = true; G.foes[0].sk = null; const m = G.mem.u1; m.hp = m.mx = 1000; G.order.forEach(i => { G.mem[i].hp = G.mem[i].mx = 1000; }); E.step(G, .5); return 1000 - m.hp; };
  assert.ok(big('oni') > big('normal') * 1.5 && big('easy') < big('normal'));
  const psn = (diff) => { const G = mk(diff); const m = G.mem.u1; m.psn = 10; G.foes[0].stun = 99; E.step(G, 2); return m.mx - m.hp; };
  assert.equal(psn('normal'), 1); assert.ok(psn('oni') >= 2);
  const rw = (diff) => { const G = mk(diff); G.mem.u0.rw.exp = 100; G.mem.u0.rw.gold = 50; return E.results(G).u0; };
  assert.deepEqual([rw('normal').exp, rw('hard').exp, rw('oni').exp, rw('oni').gold], [100, 120, 150, 75]);
  assert.ok(Math.abs(E.obHp(1, 20, 30, 'oni') - E.obHp(1, 20, 30) * 2.5) <= 2);
});
test('敵の強さ：鬼は、防具が育った班ほど攻撃が上がる。途中で変えたら続きのHPは割合を保つ', () => {
  const hx = (o) => E.newGroup({ unit: D.UNITS[0], diff: 'oni', mem: JOBS6.map((j, i) => { const s = D.statsOf(Object.assign({ j }, o), true); return { id: 'u' + i, j, lv: o.lv, def: s.def, mhp: s.mhp, cut: s.cut }; }) }).hitX;
  const a = hx({ lv: 30, eq: { w: 'w4', a: 'a4' } }), b = hx({ lv: 100, eq: { w: 'w6', a: 'a6' }, up: { a: 5 } });
  assert.ok(Math.abs(a - 2.5) < .1 && b > 5);
  const G = E.newGroup({ unit: D.UNITS[0], mem: team(30), diff: 'normal' }); E.startBattle(G, 'boss'); G.foes[0].hp = Math.round(G.foes[0].mx / 2);
  const snap = JSON.parse(JSON.stringify(E.snapshot(G)));
  const same = E.newGroup({ unit: D.UNITS[0], mem: team(30), diff: 'normal', snap }), up = E.newGroup({ unit: D.UNITS[0], mem: team(30), diff: 'oni', snap });
  assert.equal(same.foes[0].hp, G.foes[0].hp); assert.equal(up.foes[0].mx, Math.round(G.foes[0].mx * 2.5)); assert.ok(Math.abs(up.foes[0].hp / up.foes[0].mx - .5) < .01);
  delete snap.dx; assert.equal(E.newGroup({ unit: D.UNITS[0], mem: team(30), snap }).foes[0].hp, G.foes[0].hp);   // 前からある続きの記録
});
test('ほかの学年の単元でも、ゴールドはクラスの学年の額', () => {
  const G = E.newGroup({ unit: D.UNITS.find(u => u.g === 1), gg: 3, mem: team(30) }); G.mobs = []; E.startBattle(G, 'guard'); G.foes[0].hp = 1; G.foes.forEach(f => { f.barrier = false; }); E.answer(G, 'u0', true);
  assert.equal(E.results(G).u0.gold, D.goldOf('guard', 3));
});
/* 試算：正答率70%・5人班。鬼のボスは、どの段階の班でも3〜9割が全滅する */
test('敵の強さの試算：鬼のボスは本当に全滅しうる・かんたんとふつうはほぼ全滅しない', () => {
  const ST = [['Lv30 装備4段目', { lv: 30, t: 4 }], ['Lv60 装備6段目', { lv: 60, t: 6 }], ['Lv100 6段目＋5', { lv: 100, t: 6, up: 5 }], ['Lv100 昇格・技最大', { lv: 100, t: 6, up: 5, pr: 1, sr: 1 }]];
  const mem = (o) => JOBS6.map((j, i) => { const c = { j, lv: o.lv, eq: { w: 'w' + o.t, a: 'a' + o.t }, up: o.up ? { w: o.up, a: o.up } : {}, pr: o.pr, sr: o.sr ? Object.fromEntries(D.JOBS[j].sk.map((_, k) => [k, 2])) : {} }, s = D.statsOf(c, true); return { id: 'u' + i, name: i, j, lv: o.lv, atk: s.atk, def: s.def, mhp: s.mhp, cut: s.cut, healX: s.healX, crit: s.crit, mmp: s.mmp, sr: c.sr, pr: o.pr }; });
  const out = {};
  for (const [n, o] of ST) { out[n] = {}; for (const df of Object.keys(D.DIFF)) { const r = simG(() => E.newGroup({ unit: D.UNITS[Math.floor(Math.random() * 12)], mem: mem(o), hpX: E.partyHpX(o.lv), diff: df }), 'boss', .7, 80); out[n][D.DIFF[df].n] = r.wipe + '%（' + r.sec + '秒）'; if (df === 'oni') assert.ok(r.wipe >= 20 && r.wipe <= 95, n + ' 鬼 ' + r.wipe); if (df === 'easy' || df === 'normal') assert.ok(r.wipe <= 8, n + df + r.wipe); } }
  console.table(out);
});
