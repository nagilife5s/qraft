// 天空の試験場（2026-12-04）：地図の4つ目のタブ → 塔 → 受験票 → 連戦（体力の持ちこし・試験官で強化・階で段階が上がる）→ 成績表 → 記録
import { test, expect } from '@playwright/test';
const DB = 'http://127.0.0.1:9000', NS = 'qraft-e4345-default-rtdb';
async function rest(method, path, value) { const r = await fetch(`${DB}/${path}.json?ns=${NS}`, { method, headers: { Authorization: 'Bearer owner' }, body: value === undefined ? undefined : JSON.stringify(value) }); if (!r.ok) throw new Error(method + ' ' + path + ' ' + r.status); return r.json(); }
const Y = (() => { const d = new Date(); return d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1; })();
const SHOT = process.env.SHOTS || 'test-results/shots';
test.setTimeout(240000);

async function login(p, g, c, n, key) {
  await p.goto('quest.html?emu=1');
  await p.locator('#segG button[data-v="' + g + '"]').click(); await p.locator('#segC button', { hasText: String(c) }).first().click();
  await p.locator('#nums button', { hasText: new RegExp('^' + n + '$') }).click();
  await p.locator('input[aria-label="合言葉"]').fill(key); await p.getByRole('button', { name: 'OK' }).click();
  await expect(p.locator('#s-town')).toBeVisible({ timeout: 15000 });
}
async function seed(g, c, n, key, ch) {
  const sid = `${g}-${c}-${n}`;
  await rest('PUT', `quest/${Y}/keys/${sid}`, key);
  await rest('DELETE', `quest/${Y}/owners/${sid}`);
  await rest('DELETE', `quest/${Y}/trial/${sid}`);
  await rest('PUT', `quest/${Y}/classes/${g}-${c}`, { stage: 5 });
  await rest('PUT', `quest/${Y}/chars/${sid}`, Object.assign({ n: 'しけん', j: 'warrior', lk: 'a', lv: 20, exp: 0, gold: 0, sp: 19, spt: 19 }, ch || {}));
  return sid;
}
async function openTrial(p) {
  await p.locator('#goMenu').click(); await p.getByRole('button', { name: '地図' }).click();
  await expect(p.locator('#wmTr')).toBeVisible();
  await p.locator('#wmTr').click();
  await expect(p.locator('.tr-node')).toHaveCount(5);
}
/* 今の戦闘にすぐ勝つ。試験官のあとは強化を1つえらぶ */
async function clear(p, up) {
  await expect(p.locator('#cmd .qbox')).toBeVisible({ timeout: 15000 });
  await p.evaluate(() => window.__winNow());
  const ups = p.locator('.tr-up');
  if (up !== undefined) { await expect(ups).toHaveCount(3); await ups.nth(up).click(); }
  await expect(p.locator('#trNext')).toBeVisible();
}

test('試験場：タブ → 塔 → 受験票 → 連戦 → 試験官で強化 → 段階が上がる → やめると成績表と記録', async ({ browser }) => {
  const errs = [], sid = await seed(2, 3, 25, 'trial25', { lv: 60, exp: 2300, sp: 59, spt: 59 });
  const p = await (await browser.newContext({ viewport: { width: 1366, height: 800 } })).newPage();
  p.on('pageerror', (e) => errs.push(String(e))); p.on('dialog', (d) => d.dismiss());
  await login(p, 2, 3, 25, 'trial25');
  await openTrial(p);
  await p.screenshot({ path: `${SHOT}/trial-map.png` });
  await p.locator('[data-wm="tr-sage"]').click();
  await expect(p.locator('#wmSide')).toContainText('賢者の大塔');
  await p.locator('#trGo').click();
  await expect(p.locator('#trPop')).toContainText('受 験 票');
  await expect(p.locator('#trPop')).toContainText('しけん');
  await p.screenshot({ path: `${SHOT}/trial-ticket.png` });
  await p.locator('#trStart').click();
  await expect(p.locator('#s-battle')).toBeVisible({ timeout: 20000 });
  const g = p.getByRole('button', { name: 'わかった' }); if (await g.isVisible().catch(() => false)) await g.click();
  await expect(p.locator('#bArea')).toContainText('1階・基本');
  expect((await p.evaluate(() => window.__tr())).hr).toBe(0);
  await expect(p.locator('#cmd .itembar')).toHaveCount(0);   // 持ち物は使えない
  // 体力は持ちこし：1問まちがえて、勝って、次の階でもHPはへったまま
  await expect(p.locator('#cmd .qbox')).toBeVisible({ timeout: 15000 });
  await p.evaluate(() => window.__ngNow());
  const hp1 = (await p.evaluate(() => window.__tr())).hp;
  await p.evaluate(() => window.__winNow());
  await expect(p.locator('#trNext')).toBeVisible();
  for (let fl = 2; fl <= 5; fl++) {
    await p.waitForTimeout(2100);   // ルール：1階に2秒以上
    await p.locator('#trNext').click();
    if (fl === 2) expect((await p.evaluate(() => window.__tr())).hp).toBe(hp1);
    if (fl === 5) { await expect(p.locator('#ename')).toContainText('試験官'); await expect(p.locator('#eimg')).toHaveAttribute('src', /trial\/boss-sage/); }
    await clear(p, fl === 5 ? 2 : undefined);   // 5階の試験官 → 解答補助（ヒントの書か天使の羽）
  }
  await p.screenshot({ path: `${SHOT}/trial-after5.png` });
  const t5 = await p.evaluate(() => window.__tr());
  expect(t5.f).toBe(5); expect(t5.up.length).toBe(1);
  await p.waitForTimeout(2100);
  await p.locator('#trNext').click();
  await expect(p.locator('#bArea')).toContainText('6階・実践');
  expect((await p.evaluate(() => window.__tr())).hr).toBe(0.3);
  // 1問答えて、成績の単元に入る
  await expect(p.locator('#cmd .qbox')).toBeVisible({ timeout: 15000 });
  await p.evaluate(() => window.__okNow());
  await expect(p.locator('#cmd .actions')).toBeVisible();
  await p.evaluate(() => window.__winNow());
  await expect(p.locator('#trQuit')).toBeVisible();
  await p.waitForTimeout(2100);
  await p.locator('#trQuit').click();
  const rp = p.locator('#trReport');
  await expect(rp).toBeVisible();
  await expect(rp).toContainText('到達ランク');
  await expect(rp.locator('.rp-rank b')).toHaveText('C');   // 6階突破＝C
  await expect(rp).toContainText('あと4階で Bランク');
  await expect(rp).toContainText('入試の合否予測ではありません');
  await expect(rp).toContainText('はじめての記録');
  await expect(rp.locator('.rp-tb tr')).not.toHaveCount(0);
  await p.screenshot({ path: `${SHOT}/trial-report.png` });
  // 記録（キャラとは別のノード）
  const tr = await rest('GET', `quest/${Y}/trial/${sid}`);
  expect(tr.best.sage.f).toBe(6); expect(tr.last.sage.f).toBe(6);
  // 経験値：6階分（試験官の階は2倍）が、1回300までに分けて後ろで保存される。レベルも上がる。ゴールドは入らない
  await expect(rp.locator('.rp-exp')).toContainText('Lv60 → Lv61');
  const want = Number((await rp.locator('.rp-exp').textContent()).match(/\+(\d+)/)[1]);
  expect(want).toBeGreaterThan(300);
  await expect.poll(async () => { const c = await rest('GET', `quest/${Y}/chars/${sid}`); return c.lv === 61 ? c.exp + 150 : -1; }, { timeout: 90000, intervals: [3000] }).toBe(want);
  expect((await rest('GET', `quest/${Y}/chars/${sid}`)).gold).toBe(0);
  const ua = Object.values(tr.ua || {}); expect(ua.reduce((s, x) => s + x.a, 0)).toBe(2);   // まちがい1・正解1
  // 地図にもどると、塔のそばに自己ベスト
  await p.locator('#trBack').click();
  await expect(p.locator('[data-wm="tr-sage"]')).toContainText('最高 6階', { timeout: 15000 });
  expect(errs).toEqual([]);
});

test('試験場：たおれたら成績表。スマホでも塔と成績表が画面に入る', async ({ browser }) => {
  const errs = [], sid = await seed(1, 2, 26, 'trial26', { lv: 1, sp: 0, spt: 0 });
  const p = await (await browser.newContext({ viewport: { width: 375, height: 812 } })).newPage();
  p.on('pageerror', (e) => errs.push(String(e))); p.on('dialog', (d) => d.dismiss());
  await login(p, 1, 2, 26, 'trial26');
  await openTrial(p);
  await p.locator('[data-wm="tr-life"]').click(); await p.locator('#trGo').click(); await p.locator('#trStart').click();
  await expect(p.locator('#s-battle')).toBeVisible({ timeout: 20000 });
  const g = p.getByRole('button', { name: 'わかった' }); if (await g.isVisible().catch(() => false)) await g.click();
  // まちがえ続けて、たおれる
  for (let i = 0; i < 40; i++) {
    await expect(p.locator('#cmd .qbox, #cmd .btn.next, #trReport:visible')).not.toHaveCount(0, { timeout: 15000 });
    if (await p.locator('#trReport').isVisible()) break;
    const nx = p.locator('#cmd .btn.next');
    if (await nx.isVisible()) { const t = await nx.textContent(); await nx.click(); if (/成績表/.test(t)) break; continue; }
    await p.evaluate(() => window.__ngNow());
    await expect(p.locator('#cmd .btn.next')).toBeVisible();
  }
  await expect(p.locator('#trReport')).toBeVisible();
  await expect(p.locator('#trReport')).toContainText('たおれた');
  await expect(p.locator('#trReport .rp-rank b')).toHaveText('E');
  await p.screenshot({ path: `${SHOT}/trial-report-phone.png` });
  expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  const tr = await rest('GET', `quest/${Y}/trial/${sid}`);
  expect(tr.last.life.f).toBe(0); expect(tr.best).toBeUndefined();
  expect(errs).toEqual([]);
});

test('試験場のタブは、いつも出す（隠すのをやめた。2026-12-04）', async ({ page }) => {
  const src = await (await page.request.get('quest.html')).text();
  expect(src).toContain('var TR_ON = true;');
});

test('試験場：先生の記録画面（リカリア）に、本人の成績表とクラスの単元正答率が出る', async ({ browser }) => {
  const errs = [], ch = { n: 'せいせき', j: 'mage', lk: 'b', lv: 16, exp: 0, gold: 0, sp: 15, spt: 15 };
  for (const n of [1, 2]) {
    await rest('PUT', `quest/${Y}/keys/2-4-${n}`, 'trk00' + n);
    await rest('PUT', `quest/${Y}/chars/2-4-${n}`, Object.assign({}, ch, { n: 'せいせき' + n }));
  }
  await rest('PUT', `quest/${Y}/trial/2-4-1`, { best: { life: { f: 12, u: 1 } }, last: { life: { f: 9, u: 2 } }, ua: { classify: { a: 30, c: 12 }, matter: { a: 3, c: 3 } } });
  await rest('PUT', `quest/${Y}/trial/2-4-2`, { best: { sage: { f: 16, u: 1 } }, stamp: { sage: true }, ua: { classify: { a: 20, c: 18 } } });
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } }), t = await ctx.newPage();
  t.on('pageerror', (e) => errs.push(String(e)));
  await t.goto('records.html?emu=1');
  const id = t.locator('#myUid'); await expect(id).not.toBeEmpty({ timeout: 15000 });
  await rest('PUT', 'admins/' + (await id.textContent()).trim(), true);
  await t.reload(); await expect(t.locator('#body')).toBeVisible({ timeout: 15000 });
  await t.locator('#tab-rk').click();
  await t.locator('#rkG [data-g="2"]').click(); await t.locator('#rkC [data-c="4"]').click();
  await expect(t.locator('#rkTrCls')).toContainText('評定・観点別評価には使いません', { timeout: 15000 });
  await expect(t.locator('#rkTrCls')).toContainText('60%（50問・2人）');   // 分類：(12+18)/(30+20)
  await t.locator('tr.rkrow[data-no="1"]').click();
  await expect(t.locator('#rkTr')).toBeVisible();
  await expect(t.locator('#rkDet')).toContainText('最高 12階・Bランク（前回 9階）');
  await expect(t.locator('#rkDet')).toContainText('3問（参考）');
  await t.screenshot({ path: `${SHOT}/trial-teacher.png` });
  await t.locator('tr.rkrow[data-no="2"]').click();
  await expect(t.locator('#rkDet')).toContainText('🎖 最高 最上階・Aランク');
  expect(errs).toEqual([]);
  await ctx.close();
});
