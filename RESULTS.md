# Checkout checks

[Run locally](README.md) · [Latest execution logs](https://github.com/AKhi00027/checkout-reliability/actions/workflows/checks.yml)

[Chromium](https://github.com/AKhi00027/checkout-reliability/actions/runs/51252235746/job/158314137671) and [WebKit](https://github.com/AKhi00027/checkout-reliability/actions/runs/51252235746/job/158314137099) both passed 11/11 checks. The seven API checks repeat in both jobs.

Each test uses a new database for a single intended purchase. Every accepted charge is 124,900 paise. The table gives the assertions the suite enforces. Check CI for execution status.

| Test | Fault or action | Required outcome |
| --- | --- | --- |
| A1 | Eight overlapping submissions with the same key | One pending order and no capture |
| A2 | Price change, reused key or changed key | Reject the conflict, leave one pending order |
| A3 | Missing order, unknown status or amount mismatch | No write until a valid capture arrives |
| A4 | Replayed event followed by a conflicting payload | One event stored, conflicting payload rejected |
| A5 | New capture ID, then stale pending status | Three events, one capture, status stays captured |
| A6 | Restart service and replay order and event | Original receipt and one capture |
| A7 | Broken client creates fresh order and request IDs | **Duplicate detected. Two captures total ₹2,498** |
| B1 | Rapid double input, repeated capture and late pending event | One order submission and a paid receipt for ₹1,249 |
| B2 | Confirmation lost after capture, page reloaded | Identical retry payload, paid receipt and one capture |

The [seven API checks](api.test.ts) run once per CI job. The [two browser scenarios](browser.test.ts) each run at 1280 × 840 and 390 × 844 in that job’s browser, giving 11 checks per job.

## Why A7 passes

A7 expects [the reconciliation check](support.ts) to throw. The final receipt alone looks valid. The second order ID makes the server see two independent purchases and no single order contains a duplicate. Both ledger entries count against the same test intent.

Run only that example with `node --test --test-name-pattern=A7 api.test.ts`. Remove the assertion wrapper in a disposable copy and call `checkOnePurchase(f.counts())` directly to see the failing check.
