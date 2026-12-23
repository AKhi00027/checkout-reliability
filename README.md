# Checkout reliability

**A successful receipt can hide a duplicate charge.** After a lost response, should the checkout start again? This test follows the purchase from a Playwright browser through a Node.js API to a SQLite ledger.

![Reusing both IDs captures ₹1,249 once. Replacing them produces two captures totalling ₹2,498. Both receipts say paid.](checkout.svg)

**Release decision** · Retry with the original order and request IDs. The [broken client test](api.test.ts) proves why checking a status code alone misses the extra charge.

[See the scenarios](RESULTS.md) · [Architecture](DESIGN.md) · [Browser tests](browser.test.ts) · [CI](https://github.com/AKhi00027/checkout-reliability/actions) · [Portfolio](https://github.com/AKhi00027)

## Run it

Use Node.js 24. The server and seven API checks require no packages.

```sh
npm run test:api
npm start
```

Open [the checkout](http://127.0.0.1:4173), place the test order, send a capture and check the status. The local store uses fictional data. No payment provider is connected.

## Run the browser suite

```sh
npm install
npx playwright install chromium
npm test
```

Playwright tests desktop and phone layouts. It drops a response after a successful write, refreshes the page and compares both requests. The receipt, API and SQLite records must agree on **one purchase**. The [verified run](https://github.com/AKhi00027/checkout-reliability/actions/runs/51252235746) passed 11 checks in each browser job. The phone tests use emulation in Chromium and WebKit.
