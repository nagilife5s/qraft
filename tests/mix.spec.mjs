// 学年・組をまぜた先生の部屋（2026-12-07）：1年と3年の生徒が同じ班で、それぞれ自分のキャラで戦い、ごほうびは自分のキャラに入る。クラスの記録は部屋のクラスにだけ
import { test, expect } from '@playwright/test';

const DB = 'http://127.0.0.1:9000', NS = 'qraft-e4345-default-rtdb';
async function rest(method, path, value) {
  const r = await fetch(`${DB}/${path}.json?ns=${NS}`, { method, headers: { Authorization: 'Bearer owner' }, body: value === undefined ? undefined : JSON.stringify(value) });
  if (!r.ok) throw new Error(method + ' ' + path + ' ' + r.status);
  return r.json();
}
const Y = (() => { const d = new Date(); return d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1; })();
test.setTimeout(180000);

async function join(ctx, pin, g, c, n, job, name) {
  const p = await ctx.newPage();
  await p.goto('rikaria-play.html?emu=1&pin=' + pin);
  await expect(p.locator('#mixPick')).toBeVisible();
  await p.locator('#myG').selectOption(String(g));
  await p.locator('#myC').selectOption(String(c));
  await p.locator('#nums button', { hasText: new RegExp('^' + n + '$') }).click();
  await p.locator('input[aria-label="合言葉"]').fill('mix' + g + c + n);
  await p.getByRole('button', { name: 'OK' }).click();
  await expect(p.locator('#s-make')).toBeVisible({ timeout: 10000 });
  await p.locator('.jobcard[data-job="' + job + '"]').click(); await p.locator('#cname').fill(name); await p.locator('#btnMake').click();
  await p.locator('#gpgrid button', { hasText: '1班' }).click();
  await p.locator('#btnGp').click();
  await expect(p.locator('#s-prep')).toBeVisible();
  await p.locator('#ppReady').click();
  return p;
}

test('学年をまぜた部屋：ゴールドは各自の学年の倍率', async () => {
  const E = await import('../rikaria-engine.js'), D = await import('../rikaria-data.js');
  const U = D.UNITS.filter((u) => u.g === 1)[0];
  const mem = (id, gg) => ({ id, name: id, j: 'warrior', lv: 1, gg });
  const G = E.newGroup({ unit: U, diff: 'normal', gg: 1, mem: [mem('a', 1), mem('b', 3)] });
  E.give(G, D.REWARD.zako, 'zako');
  const r = E.results(G);
  expect(r.a.gold).toBe(D.goldOf('zako', 1)); expect(r.b.gold).toBe(D.goldOf('zako', 3));
});

test('学年をまぜた部屋：1年と3年が同じ班で、自分のキャラにごほうびが入る', async ({ browser }) => {
  const host = await (await browser.newContext({ viewport: { width: 1366, height: 800 } })).newPage();
  await host.goto('records.html?emu=1');
  const id = host.locator('#myUid'); await expect(id).not.toBeEmpty({ timeout: 15000 });
  await rest('PUT', 'admins/' + (await id.textContent()).trim(), true);
  for (const s of ['1-4-31', '3-5-32']) { await rest('PUT', `quest/${Y}/keys/${s}`, 'mix' + s.replace(/-/g, '')); await rest('DELETE', `quest/${Y}/chars/${s}`); await rest('DELETE', `quest/${Y}/owners/${s}`); }
  await rest('DELETE', `quest/${Y}/classes/3-5`);
  await rest('PUT', `quest/${Y}/classes/1-4/open`, true);
  await host.evaluate(() => localStorage.setItem('qraft.rikaria.last', JSON.stringify({ g: '1', c: '4', t: '300', sets: ['chu1-mono.json'] })));
  await host.goto('rikaria-host.html?emu=1');
  await expect(host.locator('#selInfo')).not.toBeEmpty({ timeout: 15000 });
  await host.locator('#chkMix').check();
  await host.locator('#btnCreate').click();
  await expect(host.locator('#s-lobby')).toBeVisible({ timeout: 20000 });
  const pin = (await host.locator('#pin').textContent()).replace(/\s/g, '');
  expect((await rest('GET', `rooms/${pin}/state`)).mix).toBe(true);

  const a = await join(await browser.newContext(), pin, 1, 4, 31, 'mage', 'いちねん');
  const b = await join(await browser.newContext(), pin, 3, 5, 32, 'monk', 'さんねん');
  const c1 = await rest('GET', `quest/${Y}/chars/1-4-31`), c3 = await rest('GET', `quest/${Y}/chars/3-5-32`);
  expect(c1.lv).toBe(1); expect(c3.lv).toBe(30);   // それぞれの学年のキャラ
  await expect(host.locator('#groups .gp-card').first()).toContainText('1年4組31番');
  await expect(host.locator('#groups .gp-card').first()).toContainText('3年5組32番');
  await expect(host.locator('#groups .gp-card').first()).toContainText('全員準備OK', { timeout: 15000 });
  await host.locator('#btnStart').click();
  for (let i = 0; i < 40; i++) { if (await host.locator('#story').isVisible()) await host.locator('#stNext').click(); else if (await host.locator('#runTitle').isVisible()) break; await host.waitForTimeout(300); }
  for (let i = 0; i < 120; i++) {
    for (const p of [a, b]) { const btn = p.locator('#cmd .choices button:not([disabled])').nth(i % 4); if (await btn.isVisible().catch(() => false)) await btn.click().catch(() => {}); }
    await host.waitForTimeout(250);
  }
  await host.locator('#btnEnd').click();
  await expect(host.locator('#s-end')).toBeVisible({ timeout: 20000 });
  await expect(a.locator('#s-result')).toBeVisible({ timeout: 20000 });
  await expect(b.locator('#s-result')).toBeVisible({ timeout: 20000 });
  const d1 = await rest('GET', `quest/${Y}/chars/1-4-31`), d3 = await rest('GET', `quest/${Y}/chars/3-5-32`);
  expect(d1.n).toBe('いちねん'); expect(d3.n).toBe('さんねん');
  expect(d1.u).toBeGreaterThan(c1.u); expect(d3.u).toBeGreaterThan(c3.u);   // 先生のPCが、それぞれ自分のキャラに保存した
  expect(d1.lv).toBeGreaterThanOrEqual(1); expect(d3.lv).toBeGreaterThanOrEqual(30);
  // クラスの記録は部屋のクラス（1年4組）にだけ
  expect(await rest('GET', `quest/${Y}/classes/1-4/town`)).toBeTruthy();
  expect(await rest('GET', `quest/${Y}/classes/3-5`)).toBeNull();
});
