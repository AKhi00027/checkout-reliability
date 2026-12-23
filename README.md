# Checkout reliability

**A successful receipt can hide a duplicate charge.** In the deliberately broken client scenario, one ₹1,249 purchase produces two valid captures worth ₹2,498. Checking the whole ledger exposes the error.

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

Playwright tests desktop and phone layouts. It drops a response after a successful write, refreshes the page and compares both requests. The receipt, API and SQLite records must agree on **one purchase**. CI also runs WebKit. Phone tests use browser emulation.
