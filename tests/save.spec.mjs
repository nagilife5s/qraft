// ひとりで冒険の保存（2026-12-04）：敵を倒しても画面は待たない。保存は後ろで順に書き、閉じても次に開いたとき続きを書く
import { test, expect } from '@playwright/test';
const DB = 'http://127.0.0.1:9000', NS = 'qraft-e4345-default-rtdb';
async function rest(method, path, value) { const r = await fetch(`${DB}/${path}.json?ns=${NS}`, { method, headers: { Authorization: 'Bearer owner' }, body: value === undefined ? undefined : JSON.stringify(value) }); if (!r.ok) throw new Error(method + ' ' + path + ' ' + r.status); return r.json(); }
const Y = (() => { const d = new Date(); return d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1; })();
test.setTimeout(150000);

async function login(p, n) {
  await p.goto('quest.html?emu=1');
  await p.locator('#segG button[data-v="2"]').click(); await p.locator('#segC button', { hasText: '3' }).first().click();
  await p.locator('#nums button', { hasText: new RegExp('^' + n + '$') }).click();
  await p.locator('input[aria-label="合言葉"]').fill('save' + n); await p.getByRole('button', { name: 'OK' }).click();
  await expect(p.locator('#s-town')).toBeVisible({ timeout: 15000 });
}
async function enter(p) {
  await p.locator('#goMenu').click(); await p.getByRole('button', { name: '地図' }).click();
  await p.locator('[data-wm]', { hasText: 'いのちの大樹' }).click(); await p.locator('#wmGo').click();
  await expect(p.locator('#s-town')).toBeVisible({ timeout: 15000 }); await p.waitForTimeout(800);
}
async function fight(p) {
  await p.evaluate(() => window.__rareBattle(1));
  await expect(p.locator('#s-battle')).toBeVisible({ timeout: 15000 });
  const g = p.getByRole('button', { name: 'わかった' }); if (await g.isVisible().catch(() => false)) await g.click();
  await expect(p.locator('#cmd .qbox')).toBeVisible({ timeout: 5000 });
  const t0 = Date.now();
  await p.evaluate(() => window.__winNow());
  await expect(p.getByRole('button', { name: 'フィールドにもどる' })).toBeVisible({ timeout: 3000 });   // 20秒待たされない
  const ms = Date.now() - t0;
  await p.getByRole('button', { name: 'フィールドにもどる' }).click();
  await expect(p.locator('#s-town')).toBeVisible({ timeout: 15000 }); await p.waitForTimeout(500);
  return ms;
}
async function seed(sid, n, u) {
  await rest('PUT', `quest/${Y}/keys/${sid}`, 'save' + n);
  await rest('DELETE', `quest/${Y}/owners/${sid}`);
  await rest('PUT', `quest/${Y}/classes/2-3`, { stage: 10 });
  await rest('PUT', `quest/${Y}/chars/${sid}`, { n: 'ほぞん', j: 'warrior', lk: 'a', lv: 20, exp: 0, gold: 0, sp: 19, spt: 19, u: u || { '.sv': 'timestamp' } });   // いま書いたばかり＝20秒ルールにかかる
}

test('敵を2回続けて倒しても待たされず、報酬は2回分とも後ろで保存される', async ({ browser }) => {
  const n = 23, sid = `2-3-${n}`, errs = [];
  await seed(sid, n);
  const p = await (await browser.newContext({ viewport: { width: 1366, height: 800 } })).newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  await login(p, n); await enter(p);
  expect(await fight(p)).toBeLessThan(8000);   // 前は最大21秒待った
  expect(await fight(p)).toBeLessThan(8000);   // 前は最大21秒待った
  const local = await p.evaluate(() => window.__ch().exp + window.__ch().lv * 100000);
  await expect(p.locator('#svDot')).toBeVisible();   // まだ後ろで保存している
  await expect.poll(async () => { const c = await rest('GET', `quest/${Y}/chars/${sid}`); return c.exp + c.lv * 100000; }, { timeout: 70000 }).toBe(local);
  await expect(p.locator('#svDot')).toBeHidden();
  expect(errs).toEqual([]);
});

test('保存の前に画面を閉じても、次に開いたときに続きを書く', async ({ browser }) => {
  const n = 24, sid = `2-3-${n}`;
  await seed(sid, n, Date.now() + 30000);   // 最後の書き込みを少し先にして、閉じるまでは書けないようにする
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 800 } });
  let p = await ctx.newPage();
  await login(p, n); await enter(p);
  await fight(p);
  const local = await p.evaluate(() => ({ exp: window.__ch().exp, gold: window.__ch().gold }));
  expect((await rest('GET', `quest/${Y}/chars/${sid}`)).exp).toBe(0);   // まだ書いていない（20秒ルール）
  await p.close();
  p = await ctx.newPage();
  await p.goto('quest.html?emu=1');   // 同じ端末なので、学年・組は出ている。番号をえらべば入れる（合言葉は聞かれることも、聞かれないこともある）
  await p.locator('#nums button', { hasText: new RegExp('^' + n + '$') }).click();
  const pw = p.locator('input[aria-label="合言葉"]');
  await expect(pw.or(p.locator('#s-town'))).toBeVisible({ timeout: 15000 });
  if (await pw.isVisible()) { await pw.fill('save' + n); await p.getByRole('button', { name: 'OK' }).click(); }
  await expect(p.locator('#s-town')).toBeVisible({ timeout: 15000 });
  await expect.poll(async () => { const c = await rest('GET', `quest/${Y}/chars/${sid}`); return { exp: c.exp, gold: c.gold }; }, { timeout: 100000 }).toEqual(local);   // 待つのは後ろだけ
});
