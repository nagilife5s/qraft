// 今日だけの班（2026-12-18）：1階から始まり、ふだんの班の進みと、端末が覚えた班の番号は変わらない。キャラは保存される
import { test, expect } from '@playwright/test';

const DB = 'http://127.0.0.1:9000', NS = 'qraft-e4345-default-rtdb';
async function rest(method, path, value) {
  const r = await fetch(`${DB}/${path}.json?ns=${NS}`, { method, headers: { Authorization: 'Bearer owner' }, body: value === undefined ? undefined : JSON.stringify(value) });
  if (!r.ok) throw new Error(method + ' ' + path + ' ' + r.status);
  return r.json();
}
const Y = (() => { const d = new Date(); return d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1; })();
test.setTimeout(180000);

async function room(host, tmp) {
  await host.goto('rikaria-host.html?emu=1');
  await expect(host.locator('#selInfo')).not.toBeEmpty({ timeout: 15000 });
  if (tmp) await host.locator('#chkTmp').check(); else await expect(host.locator('#chkTmp')).not.toBeChecked();
  await host.locator('#btnCreate').click();
  await expect(host.locator('#s-lobby')).toBeVisible({ timeout: 20000 });
  return (await host.locator('#pin').textContent()).replace(/\s/g, '');
}
async function start(host) {
  await host.locator('#btnStart').click();
  for (let i = 0; i < 40; i++) { if (await host.locator('#story').isVisible()) await host.locator('#stNext').click(); else if (await host.locator('#s-run').isVisible()) break; await host.waitForTimeout(300); }
  await expect(host.locator('#s-run')).toBeVisible();
}
async function end(host, p) {
  await host.locator('#btnEnd').click();
  await expect(host.locator('#s-end')).toBeVisible({ timeout: 20000 });
  await expect(p.locator('#s-result')).toBeVisible({ timeout: 20000 });
}

test('今日だけの班：1階から始まり、ふだんの班の進みと番号は変わらない', async ({ browser }) => {
  const host = await (await browser.newContext({ viewport: { width: 1366, height: 800 } })).newPage();
  host.on('dialog', (d) => d.accept().catch(() => {}));
  await host.goto('records.html?emu=1');
  const id = host.locator('#myUid'); await expect(id).not.toBeEmpty({ timeout: 15000 });
  await rest('PUT', 'admins/' + (await id.textContent()).trim(), true);
  const SID = '1-6-33', LATE = '1-6-34';
  for (const s of [SID, LATE]) { await rest('PUT', `quest/${Y}/keys/${s}`, 'tmp' + s.slice(-2)); await rest('DELETE', `quest/${Y}/chars/${s}`); await rest('DELETE', `quest/${Y}/owners/${s}`); }
  await rest('DELETE', `quest/${Y}/teams/1-6`); await rest('PUT', `quest/${Y}/classes/1-6/open`, true);
  await host.evaluate(() => localStorage.setItem('qraft.rikaria.last', JSON.stringify({ g: '1', c: '6', t: '300', sets: ['chu1-mono.json'] })));

  async function login(ctx, pin, n, name) {
    const p = await ctx.newPage();
    await p.goto('rikaria-play.html?emu=1&pin=' + pin);
    await p.locator('#nums button', { hasText: new RegExp('^' + n + '$') }).click();
    if (name) {
      await p.locator('input[aria-label="合言葉"]').fill('tmp' + n);
      await p.getByRole('button', { name: 'OK' }).click();
      await expect(p.locator('#s-make')).toBeVisible({ timeout: 10000 });
      await p.locator('.jobcard[data-job="mage"]').click(); await p.locator('#cname').fill(name); await p.locator('#btnMake').click();
    }
    await expect(p.locator('#s-group')).toBeVisible({ timeout: 10000 });
    return p;
  }
  const pick = async (p, n) => { await p.locator('#gpgrid button', { hasText: n + '班' }).click(); await p.locator('#btnGp').click(); await expect(p.locator('#s-prep')).toBeVisible(); };
  const ctx = await browser.newContext();

  // ① ふだんの授業：3班。終わったあと、進みを3階にしておく
  let pin = await room(host, false);
  const unit = (await rest('GET', `rooms/${pin}/state`)).unit;
  let p = await login(ctx, pin, 33, 'ためし'); await pick(p, 3);
  await start(host); await expect(host.locator('#s-run')).toContainText('3班'); await end(host, p); await p.close();
  const T = `quest/${Y}/teams/1-6/${unit}`;
  expect((await rest('GET', `${T}/3`)).fl).toBe(1);
  await rest('PUT', `${T}/3`, { fl: 3, keys: 2, wins: 1, lap: 0, lead: SID, t: 1 });
  await rest('PUT', `${T}/4`, { fl: 2, keys: 1, wins: 0, lap: 0, t: 1 });
  const before = await rest('GET', T);

  // ② 今日だけの班：はじめは選ばれていない。3班をえらんでも1階から
  pin = await room(host, true);
  expect((await rest('GET', `rooms/${pin}/state`)).tmp).toBe(true);
  await expect(host.locator('#lbSub')).toContainText('今日だけの班');
  p = await login(ctx, pin, 33);
  await expect(p.locator('#gpNote')).toContainText('ふだんは 3班'); await expect(p.locator('#gpgrid button.on')).toHaveCount(0); await expect(p.locator('#btnGp')).toBeDisabled();
  await pick(p, 5);
  await p.reload();   // 読みこみ直して番号をえらぶと、この部屋でえらんだ班が出て、変えられる
  await p.locator('#nums button', { hasText: /^33$/ }).click();
  await expect(p.locator('#gpgrid button.on')).toHaveText('5班', { timeout: 15000 });
  await pick(p, 3);
  await start(host);
  await expect(host.locator('#s-run')).toContainText('1階'); await expect(host.locator('#s-run')).not.toContainText('3階');
  const l = await login(await browser.newContext(), pin, 34, 'あとから');   // 途中から来た人が、まだない班（4班・ふだんは2階）に入る
  await l.locator('#gpgrid button', { hasText: '4班' }).click(); await l.locator('#btnGp').click();
  await expect(host.locator('#s-run')).toContainText('4班', { timeout: 15000 }); await expect(host.locator('#s-run')).not.toContainText('2階');
  const u0 = (await rest('GET', `quest/${Y}/chars/${SID}`)).u;
  await end(host, p);
  await expect(host.locator('#endGroups')).toContainText('進みは残りません'); await expect(host.locator('#endNote')).toContainText('ふだんの班の続き');
  await expect(p.locator('#s-result')).toContainText('今日の班');
  expect(await rest('GET', T)).toEqual(before);
  expect((await rest('GET', `quest/${Y}/chars/${SID}`)).u).toBeGreaterThan(u0);   // キャラは保存される
  await p.close();

  // ③ 次の授業：3班が選ばれていて、3階の続きから
  pin = await room(host, false);
  p = await login(ctx, pin, 33);
  await expect(p.locator('#gpgrid button.on')).toHaveText('3班');
  await p.locator('#btnGp').click(); await expect(p.locator('#s-prep')).toBeVisible();
  await start(host); await expect(host.locator('#s-run')).toContainText('3階');
});
