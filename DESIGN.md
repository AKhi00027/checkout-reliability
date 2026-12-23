# One purchase, multiple attempts

[Run the demo](README.md) · [Check matrix](RESULTS.md)

```mermaid
sequenceDiagram
  participant UI as Checkout
  participant API as Local API
  participant DB as SQLite
  participant PW as Playwright
  UI->>API: Submit order and request IDs
  API->>DB: Save pending order
  API-->>PW: Intercepted response
  PW->>API: Simulate capture event
  API->>DB: Save event, capture and status atomically
  PW--xUI: Drop order response
  UI->>API: Reload and repeat original request
  API-->>UI: Return captured order
  PW->>DB: Verify one capture and total
```

## Three independent checks

1. [Checkout](index.html) stores both IDs in session storage before sending the request. It disables the button during a submission. A transport error leaves the outcome uncertain and allows a retry.
2. [HTTP service](server.ts) accepts an order at the server’s fixed price. Reusing either ID with a different partner returns HTTP 409. A changed amount returns 422.
3. [SQLite ledger](ledger.ts) stores each event ID once. A separate unique order key on captures prevents two different events from posting two charges. A late pending event is recorded without undoing a capture.

The tests read the database through a separate read-only connection. Each fixture represents one purchase, so checking the whole ledger can catch a buggy client that regenerated both IDs.

## Scope and next step

This is a local, single-process test system with a simulated provider. The HTTP event endpoint is unauthenticated and should stay on loopback. There is no provider settlement, refund flow, native mobile client or cross-device recovery. Overlapping requests exercise one Node process with synchronous SQLite writes.

A production design would need a stable server-side checkout identity, authenticated provider events and reconciliation against independent provider records. A useful next test would close the tab after capture, resume the same cart on a second device and verify that it cannot pay again.
