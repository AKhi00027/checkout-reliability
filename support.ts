import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { start } from './server.ts';

// Independent test values prevent a changed production constant from blessing a wrong total.
export const order = { orderId: 'O-1', requestId: 'R-1', amount: 124900 };
export const capture = { orderId: 'O-1', eventId: 'E-1', amount: 124900, kind: 'captured' };

export async function fixture(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'tote-'));
  const path = join(dir, 'test.sqlite');
  let server = await start(path);
  t.after(async () => {
    await server.stop();
    rmSync(dir, { recursive: true });
  });
  return {
    get url() { return server.url; },
    async restart() {
      await server.stop();
      server = await start(path);
    },
    async post(route: string, body: unknown, expected = 200) {
      const response = await fetch(server.url + route, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
      });
      assert.equal(response.status, expected, route);
      return response.json();
    },
    async get(id: string) {
      const response = await fetch(server.url + '/orders/' + id);
      assert.equal(response.status, 200);
      return response.json();
    },
    // Each fixture represents one purchase intent. Count all writes, even under fresh IDs.
    counts() {
      const db = new DatabaseSync(path, { readOnly: true });
      try {
        const row = db.prepare(`SELECT
          (SELECT count(*) FROM payments) AS orders,
          (SELECT count(*) FROM events) AS events,
          count(*) AS charges, coalesce(sum(amount),0) AS total FROM captures`).get();
        return { ...row };
      } finally { db.close(); }
    }
  };
}

export function checkOnePurchase(counts: ReturnType<Awaited<ReturnType<typeof fixture>>['counts']>) {
  assert.equal(counts.charges, 1, 'Expected exactly one capture');
  assert.equal(counts.orders, 1);
  assert.equal(counts.total, 124900);
}
