// 天空の試験場・チーム戦（2026-12-04）：隠しフラグで出る・クラスで1つの塔・1人の解答回数の上限・クラスの最高階・終わりの成績表
import { test, expect } from '@playwright/test';

const DB = 'http://127.0.0.1:9000', NS = 'qraft-e4345-default-rtdb';
async function rest(method, path, value) {
  const r = await fetch(`${DB}/${path}.json?ns=${NS}`, { method, headers: { Authorization: 'Bearer owner' }, body: value === undefined ? undefined : JSON.stringify(value) });
  if (!r.ok) throw new Error(method + ' ' + path + ' ' + r.status);
  return r.json();
}
const Y = (() => { const d = new Date(); return d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1; })();
test.setTimeout(180000);

async function join(ctx, pin, n, job, name) {
  const p = await ctx.newPage();
  await p.goto('rikaria-play.html?emu=1&pin=' + pin);
  await p.locator('#nums button', { hasText: new RegExp('^' + n + '$') }).click();
  await p.locator('input[aria-label="合言葉"]').fill('tri' + n + '23');
  await p.getByRole('button', { name: 'OK' }).click();
  await expect(p.locator('#s-make, #s-group').locator('visible=true').first()).toBeVisible({ timeout: 10000 });
  if (await p.locator('#s-make').isVisible()) { await p.locator('.jobcard[data-job="' + job + '"]').click(); await p.locator('#cname').fill(name); await p.locator('#btnMake').click(); }
  await p.locator('#gpgrid button').first().click();
  await p.locator('#btnGp').click();
  await expect(p.locator('#s-prep')).toBeVisible();
  await p.locator('#ppReady').click();
  return p;
}

test('試験場チーム戦：フラグなしでも「戦い」に出る', async ({ page }) => {
  await page.goto('rikaria-host.html');
  await expect(page.locator('#modeTr')).toBeVisible();
});

test('試験場チーム戦：上限で止まり、クラスの最高階と成績表が出る', async ({ browser }) => {
  const tctx = await browser.newContext({ viewport: { width: 1366, height: 800 } });
  const host = await tctx.newPage();
  await host.goto('records.html?emu=1');
  const id = host.locator('#myUid'); await expect(id).not.toBeEmpty({ timeout: 15000 });
  await rest('PUT', 'admins/' + (await id.textContent()).trim(), true);
  for (const n of [1, 2]) await rest('PUT', `quest/${Y}/keys/2-1-${n}`, 'tri' + n + '23');
  await rest('DELETE', `quest/${Y}/trialCls/2-1`);
  await rest('PUT', `quest/${Y}/classes/2-1/open`, true);
  await host.evaluate(() => localStorage.setItem('qraft.rikaria.last', JSON.stringify({ g: '2', c: '1', t: '600', sets: [] })));
  // 本物の問題は暗号化されているので、テストでは公開の問題（chu1-mono）だけを1年の範囲として見せる
  await host.route('**/questions/index.json*', async (r) => { const res = await r.fetch(); const all = await res.json(); await r.fulfill({ json: all.filter((x) => !x.enc).map((x) => x.file === 'chu1-mono.json' ? { ...x, grade: 1, field: x.field || '化学' } : x) }); });
  await host.goto('rikaria-host.html?emu=1');
  await expect(host.locator('#selInfo')).not.toBeEmpty({ timeout: 15000 });
  await host.locator('#modeTr').click();
  await expect(host.locator('#trRow')).toBeVisible();
  await expect(host.locator('#segTime button[data-v="300"]')).toBeHidden();
  await expect(host.locator('#trInfo')).toContainText(/セット/, { timeout: 10000 });
  await host.locator('#segCap button[data-v="15"]').click();
  await host.locator('#btnCreate').click();
  await expect(host.locator('#s-lobby')).toBeVisible({ timeout: 20000 });
  const pin = (await host.locator('#pin').textContent()).replace(/\s/g, '');
  const a = await join(await browser.newContext(), pin, 1, 'mage', 'まほう');
  const b = await join(await browser.newContext(), pin, 2, 'monk', 'ぶとう');
  await expect(host.locator('#groups .gp-card').first()).toContainText('全員準備OK', { timeout: 15000 });
  await host.locator('#btnStart').click();
  for (let i = 0; i < 40; i++) { if (await host.locator('#story').isVisible()) await host.locator('#stNext').click(); else if (await host.locator('#runTitle').isVisible()) break; await host.waitForTimeout(300); }
  await expect(host.locator('#runTitle')).toContainText('天空の試験場');
  await expect(host.locator('.th').first()).toContainText('クラス全員');
  // a だけが答えつづける → 15問で上限の知らせ
  for (let i = 0; i < 400; i++) {
    if (await a.getByText('解答回数の上限').isVisible().catch(() => false)) break;
    const btn = a.locator('#cmd .choices button:not([disabled])').first();
    if (await btn.isVisible().catch(() => false)) await btn.click().catch(() => {});
    await a.waitForTimeout(250);
  }
  await expect(a.getByText('解答回数の上限（15問）')).toBeVisible();
  await expect(b.locator('#cmd .choices button').first()).toBeVisible({ timeout: 10000 });   // b はまだ答えられる
  await host.locator('#btnEnd').click();
  await expect(host.locator('#s-end')).toBeVisible({ timeout: 20000 });
  await expect(host.locator('#endTitle')).toContainText('天空の試験場');
  await expect(host.locator('#trEndCls table')).toContainText('%');
  await expect(host.locator('#trEndQ')).toBeVisible();
  const rec = await rest('GET', `quest/${Y}/trialCls/2-1/sage`);
  expect(rec === null || typeof rec.f === 'number').toBe(true);
  await expect(a.locator('#s-result')).toBeVisible({ timeout: 20000 });
  await expect(a.locator('#s-result')).toContainText('天空の試験場');
});
