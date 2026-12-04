// 2026-12-04：A ほかの学年のダンジョン・B 学年をまぜたテスト範囲・C 受験の塔・D 難易度
import { test, expect } from '@playwright/test';
const DB = 'http://127.0.0.1:9000', NS = 'qraft-e4345-default-rtdb';
async function rest(method, path, value) { const r = await fetch(`${DB}/${path}.json?ns=${NS}`, { method, headers: { Authorization: 'Bearer owner' }, body: value === undefined ? undefined : JSON.stringify(value) }); if (!r.ok) throw new Error(method + ' ' + path + ' ' + r.status); return r.json(); }
const Y = (() => { const d = new Date(); return d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1; })();
const SHOT = process.env.SHOTS;
const shot = async (p, n) => { if (SHOT) await p.screenshot({ path: SHOT + '/' + n + '.png' }); };
test.setTimeout(180000);
test.describe.configure({ mode: 'serial' });   /* 受験の塔の範囲（3年で1つ）をいっしょに使うので、順番に */

async function newPage(browser, phone) {
  const ctx = await browser.newContext(phone ? { viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true } : { viewport: { width: 1366, height: 800 } });
  const p = await ctx.newPage(); p.errs = []; p.on('pageerror', (e) => p.errs.push(String(e))); p.on('dialog', (d) => d.accept()); return p;
}
async function teacher(browser) {
  const t = await newPage(browser); await t.goto('records.html?emu=1');
  const id = t.locator('#myUid'); await expect(id).not.toBeEmpty({ timeout: 15000 });
  await rest('PUT', 'admins/' + (await id.textContent()).trim(), true);
  await t.reload(); await expect(t.locator('#body')).toBeVisible({ timeout: 15000 }); return t;
}
async function student(browser, g, c, n, ch, phone, url = 'quest.html?emu=1&tower=1') {
  const s = `${g}-${c}-${n}`, key = 'abcd' + g + n;
  await rest('PUT', `quest/${Y}/keys/${s}`, key); await rest('DELETE', `quest/${Y}/owners/${s}`);
  await rest('PUT', `quest/${Y}/chars/${s}`, Object.assign({ n: 'とうのこ', j: 'warrior', lk: 'a', lv: 40, exp: 0, gold: 500, sp: 39, spt: 39 }, ch));
  const p = await newPage(browser, phone); await p.goto(url);
  await p.locator(`#segG button[data-v="${g}"]`).click(); await p.locator('#segC button', { hasText: String(c) }).first().click();
  await p.locator('#nums button', { hasText: new RegExp('^' + n + '$') }).click();
  await p.locator('input[aria-label="合言葉"]').fill(key); await p.getByRole('button', { name: 'OK' }).click();
  await expect(p.locator('#s-town')).toBeVisible({ timeout: 15000 }); return p;
}
async function tower(p) { await p.locator('#goMenu').click(); await p.getByRole('button', { name: '地図' }).click(); await p.locator('[data-wm="tower"]').click(); await expect(p.locator('#exGo')).toBeVisible(); }
const pick = (p, v) => p.locator(`[data-ex="${v}"]`).click();
const setsIn = async (p, f) => p.evaluate(async (g) => { const d = await (await fetch('home/index.json')).json(), l = Array.isArray(d) ? d : d.sets; return l.filter((s) => g.indexOf(s.grade) >= 0).map((s) => s.id); }, f);

test('B 学年をまぜたテスト範囲：タブを変えても出す学年が変わらず、生徒にまざって出る', async ({ browser }) => {
  await rest('DELETE', `quest/${Y}/ranges/2`);
  const t = await teacher(browser);
  await t.locator('#tab-q').click(); await t.locator('#qsub button', { hasText: 'テスト範囲をつくる' }).click();
  await t.locator('#mkTo').selectOption('2');
  for (const g of [1, 2]) {
    await t.locator('#mkG button', { hasText: g + '年' }).click();
    await t.locator('.mksrow .t').first().click();
    await expect(t.locator('#mkTo')).toHaveValue('2');
  }
  await expect(t.locator('#mkCnt')).toContainText('（1年 1・2年 1）'); await shot(t, 'B-mix');
  await t.locator('#mkName').fill('まぜた範囲'); await t.locator('#mkSave').click();
  await expect(t.locator('#mkMsg')).toContainText('2年生のテスト範囲「まぜた範囲」', { timeout: 15000 });
  const r = Object.values(await rest('GET', `quest/${Y}/ranges/2`))[0]; expect(Object.keys(r.s).length).toBe(2);
  const p = await student(browser, 2, 8, 21, { lv: 20, sp: 19, spt: 19 });
  await p.locator('#goMenu').click(); await p.getByRole('button', { name: '地図' }).click();
  await p.locator('#wmMap .wm-node:not(.town):not(.lock)').first().click();
  await p.locator('input[name=src][value=range]').check(); await p.locator('#wmGo').click();
  await expect(p.locator('#fdSub')).toContainText('まぜた範囲');
  await expect.poll(async () => (await p.evaluate(() => window.__ex())).sets.sort(), { timeout: 15000 }).toEqual(Object.keys(r.s).sort());
  expect(t.errs.concat(p.errs)).toEqual([]);
  await rest('DELETE', `quest/${Y}/ranges/2`);
});

test('A・D ほかの学年のダンジョンと難易度：地図・待合室・記憶・町は育たず旗だけ', async ({ browser }) => {
  await rest('PUT', `quest/${Y}/classes/2-9`, { open: true, stage: 5 }); await rest('DELETE', `quest/${Y}/teams/2-9`);
  await rest('PUT', `quest/${Y}/keys/2-9-31`, 'abc231'); await rest('DELETE', `quest/${Y}/owners/2-9-31`);
  await rest('PUT', `quest/${Y}/chars/2-9-31`, { n: 'たびびと', j: 'warrior', lk: 'a', lv: 20, exp: 0, gold: 0, sp: 19, spt: 19 });
  const t = await teacher(browser);
  await t.evaluate(() => localStorage.setItem('qraft.rikaria.last', JSON.stringify({ g: '2', c: '9', t: '300', sets: ['chu1-mono.json'] })));
  await t.goto('rikaria-host.html?emu=1');
  await expect(t.locator('#townInfo')).toContainText('ルーメン', { timeout: 30000 });
  await t.locator('#segMap button[data-v="1"]').click();
  await expect(t.locator('#amMap [data-u="matter"]')).toBeVisible(); await expect(t.locator('#selG')).toHaveValue('2');
  await t.locator('#amMap [data-u="matter"]').click(); await expect(t.locator('#amNote')).toContainText('1年');
  await t.locator('#segDf button[data-v="oni"]').click(); await t.locator('#segQd button[data-v="hard"]').click();
  await t.locator('#segDf').scrollIntoViewIfNeeded(); await shot(t, 'D-select');
  await t.locator('#segMap').scrollIntoViewIfNeeded(); await shot(t, 'A-map');
  await t.locator('#btnCreate').click(); await expect(t.locator('#s-lobby')).toBeVisible({ timeout: 20000 });
  await expect(t.locator('#lbSub')).toContainText('鬼'); await expect(t.locator('#lbTitle')).toContainText('1年 物質'); await shot(t, 'D-lobby');
  const last = await t.evaluate(() => JSON.parse(localStorage.getItem('qraft.rikaria.last'))); expect([last.df, last.qd]).toEqual(['oni', 'hard']);
  const pin = (await t.locator('#pin').textContent()).replace(/\s/g, '');
  const p = await newPage(browser); await p.goto('rikaria-play.html?emu=1&pin=' + pin);
  await p.locator('#nums button', { hasText: /^31$/ }).click(); await p.locator('input[aria-label="合言葉"]').fill('abc231'); await p.getByRole('button', { name: 'OK' }).click();
  await p.locator('#gpgrid button', { hasText: '1班' }).click(); await p.locator('#btnGp').click();
  await expect(p.locator('#s-prep')).toContainText('鬼'); await shot(p, 'D-prep'); await p.locator('#ppReady').click();
  await expect(t.locator('#groups .gp-card')).toHaveText(/1班[\s\S]*全員準備OK/, { timeout: 15000 });
  await t.locator('#btnStart').click(); await expect(p.locator('#s-field')).toBeVisible({ timeout: 20000 }); await p.waitForTimeout(800); await shot(p, 'D-field');
  expect((await rest('GET', `rooms/${pin}/state`)).g).toBe(2);
  await t.evaluate(() => window.__bossWon()); await t.locator('#btnEnd').click();
  await expect(t.locator('#s-end')).toBeVisible({ timeout: 20000 });
  await expect(t.locator('#stS')).toBeVisible(); let seen = await t.locator('#story').textContent();
  expect(seen).not.toContain('町が育'); await shot(t, 'A-story');
  const cls = await rest('GET', `quest/${Y}/classes/2-9`); expect(cls.stage).toBe(5); expect(cls.areas.matter.done).toBe(true);
  expect((await rest('GET', `quest/${Y}/teams/2-9/matter/1`)).lead).toBe('2-9-31');
  // 次に開いたとき、前の選び方を覚えている
  await t.goto('rikaria-host.html?emu=1'); await expect(t.locator('#segDf button.on')).toHaveAttribute('data-v', 'oni', { timeout: 30000 }); await expect(t.locator('#segQd button.on')).toHaveAttribute('data-v', 'hard');
  // 生徒の地図：1年の単元に旗（クリア）。経験値半分にはならない
  const q = await student(browser, 2, 9, 32, { lv: 20, sp: 19, spt: 19 });
  await q.locator('#goMenu').click(); await q.getByRole('button', { name: '地図' }).click(); await q.locator('#wmTabs button[data-v="1"]').click();
  await expect(q.locator('#wmMap .wm-node.clear')).toHaveCount(1); await q.locator('#wmMap .wm-node.clear').click(); await expect(q.locator('#wmSide')).not.toContainText('経験値は半分'); await expect(q.locator('[data-wm=tower]')).toHaveCount(0);
  expect(t.errs.concat(p.errs, q.errs)).toEqual([]);
});

test('受験の塔はいまは隠す：3年の地図に入口が出ない', async ({ browser }) => {
  const p = await student(browser, 3, 6, 14, {}, false, 'quest.html?emu=1');
  await p.locator('#goMenu').click(); await p.getByRole('button', { name: '地図' }).click(); await p.locator('#wmTabs button[data-v="3"]').click();
  await expect(p.locator('#wmMap .wm-node').first()).toBeVisible(); await expect(p.locator('[data-wm="tower"]')).toHaveCount(0);
});

test('C 試験場の範囲（先生）：学年ごと・章ごとにチェックして保存。テスト範囲には出ない', async ({ browser }) => {
  await rest('DELETE', `quest/${Y}/ranges/3/juken`);
  const t = await teacher(browser);
  await t.locator('#tab-q').click(); await t.locator('#qsub button', { hasText: '試験場の範囲' }).click();
  await expect(t.locator('#exState')).toContainText('まだ保存していません', { timeout: 15000 });
  const n12 = await t.locator('[data-exk^="1|"], [data-exk^="2|"]').count();
  await expect(t.locator('#exList input:checked')).toHaveCount(n12);
  await t.locator('[data-exk^="3|イオン|第1章"]').check(); await expect(t.locator('#exState')).toContainText('変更があります');
  await t.locator('#qsub button', { hasText: '問題を見る・直す' }).click(); await t.locator('#qsub button', { hasText: '試験場の範囲' }).click(); await expect(t.locator('[data-exk^="3|イオン|第1章"]')).toBeChecked(); await expect(t.locator('#exTbl tr')).toHaveCount(6); await shot(t, 'C-teacher');
  await t.locator('#exSave').click(); await expect(t.locator('#exMsg')).toContainText('保存しました', { timeout: 15000 });
  const r = await rest('GET', `quest/${Y}/ranges/3/juken`); expect(r.n).toBe('試験場'); expect(Object.keys(r.s).length).toBeGreaterThan(200);
  await t.locator('#qsub button', { hasText: 'テスト範囲をつくる' }).click(); await t.locator('#mkTo').selectOption('3');
  await expect(t.locator('#tblRangeMk')).not.toContainText('受験の塔');
  await t.reload(); await t.locator('#tab-q').click(); await t.locator('#qsub button', { hasText: '試験場の範囲' }).click();
  await expect(t.locator('[data-exk^="3|イオン|第1章"]')).toBeChecked({ timeout: 15000 }); await expect(t.locator('[data-exk^="3|イオン|第2章"]')).not.toBeChecked();
  // 生徒：化学の塔にだけ3年の問題が入る。範囲の一覧には出ない
  const p = await student(browser, 3, 6, 11); await tower(p); await pick(p, 't:chem'); await p.locator('#exGo').click();
  await expect.poll(async () => (await p.evaluate(() => window.__ex())).n || 0, { timeout: 30000 }).toBeGreaterThan(20);
  const x = await p.evaluate(() => window.__ex()), g3 = await setsIn(p, [3]), ok = Object.keys(r.s);
  expect(x.sets.filter((s) => g3.includes(s) && !ok.includes(s))).toEqual([]); expect(x.ranges).not.toContain('juken');
  await t.locator('#exReset').click(); await expect(t.locator('#exMsg')).toContainText('もどしました', { timeout: 15000 });
  expect(await rest('GET', `quest/${Y}/ranges/3/juken`)).toBe(null);
  // 学年ごと（2026-12-04 試験場）：1年にすると、1年の章だけが出る。保存は ranges/1/juken
  await rest('DELETE', `quest/${Y}/ranges/1/juken`);
  await t.locator('#exG [data-g="1"]').click();
  await expect(t.locator('#exState')).toContainText('1年：まだ保存していません', { timeout: 15000 });
  expect(await t.locator('[data-exk^="2|"], [data-exk^="3|"]').count()).toBe(0);
  await expect(t.locator('#exList input:checked')).toHaveCount(0);
  await t.locator('#exList [data-exk^="1|"]').first().check(); await t.locator('#exSave').click(); await expect(t.locator('#exMsg')).toContainText('保存しました', { timeout: 15000 });
  const r1 = await rest('GET', `quest/${Y}/ranges/1/juken`); expect(Object.keys(r1.s).length).toBeGreaterThan(0);
  await rest('DELETE', `quest/${Y}/ranges/1/juken`);
  expect(t.errs.concat(p.errs)).toEqual([]);
});

test('C 受験の塔（生徒）：強さと難しさを別々にえらぶ・割合・階と制覇は端末・単元の記録は書かない', async ({ browser }) => {
  await rest('DELETE', `quest/${Y}/ranges/3/juken`); await rest('PUT', `quest/${Y}/classes/3-6`, { open: true, stage: 10 });
  const p = await student(browser, 3, 6, 12); await tower(p); await expect(p.locator('#wmSide .ex-n')).toContainText('難問', { timeout: 15000 }); await shot(p, 'C-panel');
  await pick(p, 'df:oni'); await pick(p, 'q:hard'); await p.locator('#exGo').click();
  await expect(p.locator('#fdSub')).toContainText('敵 鬼 ・ 問題 むずかしい'); await expect(p.locator('#fdTimer')).toContainText('🗼 鬼 1階 / 5');
  await expect.poll(async () => (await p.evaluate(() => window.__ex())).n || 0, { timeout: 30000 }).toBeGreaterThan(20);
  let x = await p.evaluate(() => window.__ex()); const g3 = await setsIn(p, [3]);
  expect(x.hr).toBe(.8); expect(x.h).toBeGreaterThan(10); expect(x.sets.filter((s) => g3.includes(s))).toEqual([]);
  await p.waitForTimeout(600); await shot(p, 'C-field');
  await p.evaluate(() => window.__refreshClass()); await p.waitForTimeout(500); expect((await p.evaluate(() => window.__ex())).ex.t).toBe('phys');
  await p.evaluate(() => window.__dgDown()); await expect(p.locator('#fdTimer')).toContainText('2階');
  // ボス：裏ボスは出ない・単元マスターや用語カードは増えない
  await p.evaluate(() => { window.__noRoll = true; window.__bossAsk(); }); await expect(p.locator('#uraGo')).toHaveCount(0); await p.locator('#fdMsg button', { hasText: 'やめる' }).click();
  await p.evaluate(() => window.__bossBattle()); await expect(p.locator('#s-battle')).toBeVisible({ timeout: 15000 });
  const g = p.locator('#s-battle'); await p.getByRole('button', { name: 'わかった！' }).click(); await expect(g).toContainText('鬼'); await p.waitForTimeout(800); await shot(p, 'C-battle');
  const oni = await p.evaluate(() => window.__ex());
  await p.evaluate(() => window.__winNow()); await expect(p.locator('#cmd')).toContainText('物理の塔（敵 鬼 ・ 問題 むずかしい）を制覇した', { timeout: 40000 }); await shot(p, 'C-win');
  await expect.poll(async () => { const x = await rest('GET', `quest/${Y}/chars/3-6-12`); return x.exp > 0 || x.lv > 40; }, { timeout: 45000 }).toBe(true);   // 保存は後ろで書く（2026-12-04）
  const c = await rest('GET', `quest/${Y}/chars/3-6-12`);
  for (const k of ['bc', 'df', 'uf', 'ub', 'zk', 'mt', 'cd']) expect(c[k], k).toBeUndefined();
  expect(c.exp > 0 || c.lv > 40).toBe(true);
  expect(await p.evaluate((y) => JSON.parse(localStorage.getItem('qraft.rikaria.ex.' + y + '.3-6-12')), Y)).toEqual({ 'phys|oni|hard': 6 });
  // ふつうは別の進み（1階から）。かんたんは一問一答だけ。鬼より敵が弱い
  await p.getByRole('button', { name: 'フィールドにもどる' }).click(); await p.waitForTimeout(500);
  await p.evaluate(() => document.getElementById('fdMsg').classList.add('hide'));
  await p.locator('#goHome').click(); await p.evaluate(() => window.__gateOut()); await expect(p.locator('#wmTabs button.on')).toHaveText('3年'); await expect(p.locator('#exGo')).toBeVisible(); await p.locator('#wmBack').click(); await tower(p); await expect(p.locator('#wmSide')).toContainText('制覇した！'); await pick(p, 'df:easy'); await pick(p, 'q:easy'); await expect(p.locator('#wmSide')).toContainText('まだのぼっていない');
  await p.locator('#exGo').click(); await expect(p.locator('#fdTimer')).toContainText('かんたん 1階');
  await expect.poll(async () => (await p.evaluate(() => window.__ex())).n || 0, { timeout: 30000 }).toBeGreaterThan(20);
  await p.evaluate(() => window.__bossBattle()); await expect(p.locator('#s-battle')).toBeVisible({ timeout: 15000 }); await p.waitForTimeout(500);
  const ez = await p.evaluate(() => window.__ex()); expect(ez.bmax).toBeLessThan(oni.bmax / 2); expect(ez.dmg).toBeLessThan(oni.dmg / 2); expect(ez.hr).toBeUndefined();
  expect(p.errs).toEqual([]);
});

test('C 総合の塔は4分野がまざる・スマホでも選べる・1、2年には出ない', async ({ browser }) => {
  const p = await student(browser, 3, 6, 13, {}, true); await tower(p); await pick(p, 't:all'); await expect(p.locator('#wmSide .ex-n')).toContainText('難問', { timeout: 15000 });
  await shot(p, 'C-phone'); expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await p.locator('#exGo').click(); await expect.poll(async () => (await p.evaluate(() => window.__ex())).n || 0, { timeout: 40000 }).toBeGreaterThan(50);
  const x = await p.evaluate(() => window.__ex()); expect(x.sets.length).toBeLessThanOrEqual(60);
  const fs = await p.evaluate(async (ids) => { const d = await (await fetch('home/index.json')).json(), l = Array.isArray(d) ? d : d.sets; return Array.from(new Set(l.filter((s) => ids.indexOf(s.id) >= 0).map((s) => s.field))).length; }, x.sets); expect(fs).toBe(4);
  expect(p.errs).toEqual([]);
});
