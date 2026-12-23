import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture, order, capture, checkOnePurchase } from './support.ts';

test('A1 · eight overlapping submissions produce one pending order', async t => {
  const f = await fixture(t);
  const replies = await Promise.all(Array.from({length: 8}, () => f.post('/orders', order)));
  for (const reply of replies) assert.deepEqual(reply, { ...order, status: 'pending' });
  assert.deepEqual(f.counts(), {orders: 1, events: 0, charges: 0, total: 0});
});

test('A2 · mismatched amount and conflicting request identities leave no charge', async t => {
  const f = await fixture(t);
  await f.post('/orders', {...order, amount: 1}, 422);
  await f.post('/orders', order);
  await f.post('/orders', {...order, requestId: 'new'}, 409);
  await f.post('/orders', {...order, orderId: 'another'}, 409);
  assert.deepEqual(f.counts(), {orders: 1, events: 0, charges: 0, total: 0});
});

test('A3 · unknown order, invalid status and mismatched amounts cannot post a capture', async t => {
  const f = await fixture(t);
  await f.post('/events', capture, 404);
  await f.post('/orders', order);
  await f.post('/events', {...capture, kind: 'oops'}, 400);
  await f.post('/events', {...capture, amount: 1249}, 422);
  assert.deepEqual(f.counts(), {orders: 1, events: 0, charges: 0, total: 0});
  await f.post('/events', capture);
  checkOnePurchase(f.counts());
});

test('A4 · same event ID deduplicates, a changed payload is rejected', async t => {
  const f = await fixture(t);
  await f.post('/orders', order);
  await Promise.all([f.post('/events', capture), f.post('/events', capture)]);
  await f.post('/events', {...capture, kind: 'pending'}, 409);
  assert.equal(f.counts().events, 1);
  checkOnePurchase(f.counts());
});

test('A5 · second capture ID and stale pending event cannot reverse or double a capture', async t => {
  const f = await fixture(t);
  await f.post('/orders', order);
  await f.post('/events', capture);
  await f.post('/events', {...capture, eventId: 'E-2'});
  await f.post('/events', {...capture, eventId: 'E-3', kind: 'pending'});
  assert.equal((await f.get(order.orderId)).status, 'captured');
  assert.equal(f.counts().events, 3);
  checkOnePurchase(f.counts());
});

test('A6 · restart retains the original receipt and replay protection', async t => {
  const f = await fixture(t);
  await f.post('/orders', order);
  const receipt = await f.post('/events', capture);
  await f.restart();
  assert.deepEqual(await f.post('/orders', order), receipt);
  assert.deepEqual(await f.post('/events', capture), receipt);
  assert.equal(f.counts().events, 1);
  checkOnePurchase(f.counts());
});

test('A7 · negative control catches a client recreating both IDs for one intent', async t => {
  const f = await fixture(t);
  await f.post('/orders', order);
  await f.post('/events', capture);
  await f.post('/orders', {...order, orderId: 'O-2', requestId: 'R-2'});
  const receipt = await f.post('/events', {...capture, orderId: 'O-2', eventId: 'E-2'});
  assert.equal(receipt.status, 'captured');
  assert.equal(f.counts().total, 249800);
  assert.throws(() => checkOnePurchase(f.counts()), /Expected exactly one capture/);
});
