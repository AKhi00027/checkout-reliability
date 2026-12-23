import { DatabaseSync } from 'node:sqlite';

export const PRICE = 124900; // Paise. The server owns the price.
type Status = 'pending' | 'captured';
type Payment = { orderId: string; requestId: string; amount: number; status: Status };

export class Reject extends Error {
  statusCode: number;
  constructor(status: number, message: string) {
    super(message);
    this.statusCode = status;
  }
}

function id(value: unknown): string {
  if (typeof value !== 'string' || !/^[a-z0-9-]{1,48}$/i.test(value))
    throw new Reject(400, 'Invalid identifier');
  return value;
}

export function openLedger(path: string) {
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 2000;
    CREATE TABLE IF NOT EXISTS payments (
      orderId TEXT PRIMARY KEY, requestId TEXT UNIQUE NOT NULL, amount INTEGER NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('pending', 'captured'))
    ) STRICT;
    CREATE TABLE IF NOT EXISTS events (
      eventId TEXT PRIMARY KEY, orderId TEXT NOT NULL REFERENCES payments,
      kind TEXT NOT NULL, amount INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS captures (
      orderId TEXT PRIMARY KEY REFERENCES payments,
      eventId TEXT UNIQUE NOT NULL REFERENCES events, amount INTEGER NOT NULL
    ) STRICT;
  `);

  function atomic<T>(write: () => T): T {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = write();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  function find(orderId: string) {
    return db.prepare('SELECT * FROM payments WHERE orderId = ?').get(orderId) as Payment | undefined;
  }

  function get(order: unknown): Payment {
    const payment = find(id(order));
    if (!payment) throw new Reject(404, 'Unknown order');
    return payment;
  }

  function submit(body: Record<string, unknown>) {
    const order = id(body.orderId);
    const key = id(body.requestId);
    if (body.amount !== PRICE) throw new Reject(422, 'Unexpected amount');
    return atomic(() => {
      const previous = find(order);
      if (previous && previous.requestId === key) return previous;
      if (previous || db.prepare('SELECT 1 FROM payments WHERE requestId = ?').get(key))
        throw new Reject(409, 'Order or request key already in use');
      db.prepare("INSERT INTO payments VALUES (?, ?, ?, 'pending')").run(order, key, PRICE);
      return get(order);
    });
  }

  function notify(body: Record<string, unknown>) {
    const order = id(body.orderId);
    const event = id(body.eventId);
    const kind = body.kind;
    if (kind !== 'pending' && kind !== 'captured') throw new Reject(400, 'Unknown status');
    return atomic(() => {
      const payment = get(order);
      if (payment.amount !== body.amount) throw new Reject(422, 'Amount mismatch');
      const old = db.prepare('SELECT * FROM events WHERE eventId = ?').get(event);
      if (old) {
        if (old.orderId !== order || old.kind !== kind) throw new Reject(409, 'Conflicting event');
        return payment;
      }
      db.prepare('INSERT INTO events VALUES (?, ?, ?, ?)').run(event, order, kind, payment.amount);
      // A second provider event can describe the same business operation.
      if (kind === 'captured' && payment.status === 'pending') {
        db.prepare('INSERT INTO captures VALUES (?, ?, ?)').run(order, event, payment.amount);
        db.prepare("UPDATE payments SET status = 'captured' WHERE orderId = ?").run(order);
      }
      return get(order);
    });
  }
  return { get, submit, notify, close: () => db.close() };
}
