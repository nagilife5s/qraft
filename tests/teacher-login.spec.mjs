// 先生の Google ログイン（2026-12-16）。Auth エミュレーターのログイン窓を使う
import { test, expect } from '@playwright/test';
const DB = 'http://127.0.0.1:9000', NS = 'qraft-e4345-default-rtdb';
async function rest(method, path, value) { const r = await fetch(`${DB}/${path}.json?ns=${NS}`, { method, headers: { Authorization: 'Bearer owner' }, body: value === undefined ? undefined : JSON.stringify(value) }); if (!r.ok) throw new Error(method + ' ' + path + ' ' + r.status); return r.json(); }
const SHOT = process.env.SHOTS || '';
test.setTimeout(120000);

async function google(page, mail) {
  const [pop] = await Promise.all([page.waitForEvent('popup'), page.locator('#btnGoogle').click()]);
  await pop.waitForLoadState();
  const old = pop.locator('li.js-reuse-account', { hasText: mail });
  await pop.locator('.js-new-account').waitFor();
  if (await old.count()) await old.first().click();
  else {
    await pop.locator('.js-new-account').click();
    await pop.locator('#email-input').fill(mail);
    await pop.locator('#display-name-input').fill('sensei');
    await pop.locator('#sign-in').click();
  }
}

test('先生のGoogleログイン：登録・ログアウト・保存を消しても同じID・リカリアの先生画面', async ({ browser }) => {
  const errs = [];
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 657 } });
  const t = await ctx.newPage(); t.on('pageerror', e => errs.push(String(e)));
  await t.goto('records.html?emu=1');
  await expect(t.locator('#gate #btnGoogle')).toBeVisible({ timeout: 15000 });
  await expect(t.locator('#btnClaim')).toHaveCount(0);   // ログイン前は登録できない
  if (SHOT) await t.screenshot({ path: SHOT + '/login-1-gate.png' });
  await google(t, 'sensei@example.com');
  await expect(t.locator('#btnClaim')).toBeVisible({ timeout: 15000 });
  // 表のほかのテストも admins を使うので、消さずに1件足す
  await rest('PUT', 'admins/' + (await t.locator('#gate code').textContent()).trim(), true);
  await t.reload();
  await expect(t.locator('#body')).toBeVisible({ timeout: 15000 });
  await expect(t.locator('#acct')).toContainText('sensei@example.com');
  const id = (await t.locator('#myUid').textContent()).trim();
  if (SHOT) await t.screenshot({ path: SHOT + '/login-2-records.png' });

  await t.locator('#btnLogout').click();
  await expect(t.locator('#gate #btnGoogle')).toBeVisible({ timeout: 15000 });
  await expect(t.locator('#body')).toBeHidden();

  // サイトのデータを消した状態（新しいブラウザ）でも、同じアカウントなら同じ先生
  const t2 = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage(); t2.on('pageerror', e => errs.push(String(e)));
  await t2.goto('rikaria-host.html?emu=1');
  await expect(t2.locator('#setupErr')).toContainText('先生として登録されていません', { timeout: 15000 });
  await google(t2, 'sensei@example.com');
  await expect(t2.locator('#btnLogout')).toBeVisible({ timeout: 15000 });
  await expect(t2.locator('#btnCreate')).toBeEnabled();
  await expect(t2.locator('#setupErr')).toBeHidden();
  await expect(t2.locator('#acct')).not.toContainText('sensei@');   // 投影する画面にはメールを出さない
  if (SHOT) await t2.screenshot({ path: SHOT + '/login-3-rikaria.png' });
  await t2.goto('records.html?emu=1');
  await expect(t2.locator('#body')).toBeVisible({ timeout: 15000 });
  expect((await t2.locator('#myUid').textContent()).trim()).toBe(id);
  expect(errs).toEqual([]);
});
