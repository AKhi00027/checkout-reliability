import { createRequire } from 'node:module';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import type { Browser } from 'playwright';
import { fixture, capture, checkOnePurchase } from './support.ts';

const { chromium, webkit }: typeof import('playwright') = createRequire(import.meta.url)('playwright');
const engine = process.env.BROWSER || 'chromium';
let browser: Browser;
before(async () => {
  if (engine !== 'chromium' && engine !== 'webkit') throw new Error('Unknown browser');
  browser = engine === 'webkit' ? await webkit.launch() : await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH
  });
});
after(async () => { await browser?.close(); });

for (const screen of [
  { name: 'desktop', viewport: { width: 1280, height: 840 }, touch: false },
  { name: 'phone', viewport: { width: 390, height: 844 }, touch: true }
]) {
  test(`B1 · ${engine} ${screen.name} · rapid repeat input and out-of-order events`, async t => {
    const f = await fixture(t);
    const page = await browser.newPage({viewport: screen.viewport, hasTouch: screen.touch, isMobile: screen.touch});
    t.after(() => page.close());
    page.setDefaultTimeout(6000);
    await page.goto(f.url);
    const button = (name: string) => page.getByRole('button', {name, exact: true});
    const pay = button('Place test order');
    const requests: string[] = [];
    page.on('request', r => { if (r.url() === f.url + '/orders') requests.push(r.postDataJSON().orderId); });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    // Hit the same location twice. The second input must never start a second order.
    const box = await pay.boundingBox();
    assert.ok(box);
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    if (screen.touch) {
      await page.touchscreen.tap(x, y);
      await page.touchscreen.tap(x, y);
    } else await page.mouse.dblclick(x, y);
    await button('Check payment status').waitFor();
    assert.equal(requests.length, 1);
    const orderId = requests[0];
    assert.deepEqual(f.counts(), {orders: 1, events: 0, charges: 0, total: 0});
    const event = { ...capture, orderId };
    await f.post('/events', event);
    await f.post('/events', event);
    await f.post('/events', {...event, eventId: 'E-2', kind: 'pending'});
    await button('Check payment status').click();
    await button('Paid · ₹1,249.00').waitFor();
    assert.equal((await f.get(orderId)).status, 'captured');
    assert.equal(f.counts().events, 2);
    checkOnePurchase(f.counts());
  });

  test(`B2 · ${engine} ${screen.name} · drop response after write, refresh and retry`, async t => {
    const f = await fixture(t);
    const page = await browser.newPage({viewport: screen.viewport, hasTouch: screen.touch, isMobile: screen.touch});
    t.after(() => page.close());
    page.setDefaultTimeout(6000);
    const attempts: object[] = [];
    await page.route('**/orders', async route => {
      const submitted = route.request().postDataJSON();
      attempts.push(submitted);
      if (attempts.length > 1) return route.continue();
      const response = await route.fetch();
      assert.equal(response.status(), 200);
      await f.post('/events', { ...capture, orderId: submitted.orderId });
      await route.abort('failed');
    });
    await page.goto(f.url);
    await page.getByRole('button', {name:'Place test order'}).click();
    await page.getByRole('button', {name:'Retry same order'}).waitFor();
    checkOnePurchase(f.counts());
    await page.reload();
    await page.getByRole('button', {name:'Resume same order'}).click();
    await page.getByRole('button', {name:'Paid · ₹1,249.00'}).waitFor();
    assert.equal(attempts.length, 2);
    assert.deepEqual(attempts[0], attempts[1]);
    checkOnePurchase(f.counts());
  });
}
