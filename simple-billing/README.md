# Simple farmer billing

A small app for one shop: add farmers, make bills, track credit, and share the bill on WhatsApp.
It is separate from the old AgriBill app in this repository: it has its own code, database and settings, and this folder can be moved to its own repository as it is.

## What it does

- **Dashboard**: what was sold, collected and is still to collect, by period, with every farmer, product, month and entry in one place.
- **New bill**: type a farmer's name or mobile, tap the match below, add products, enter quantities (they start at 0). The amount is worked out as you type. Enter what was paid now; the rest goes to credit.
- **Paper bills typed in later**: set the date and number from the paper bill, and change the rate if it was different that day.
- **Send on WhatsApp**: opens the farmer's chat with the full bill and total typed in. The shop presses send. No WhatsApp API or token is used.
- **Farmers**: each profile shows the balance due, acres, totals for any period, how much of each product was bought, and every bill and payment.
- **Interest**: an optional calculator on each profile, compound or simple, on the whole balance or on one product from an unpaid bill. Nothing is added until "Add interest to balance" is pressed. Full months count as months, left-over days as part of a 30-day month, and the result is rounded to the nearest rupee.
- **Tags**: New means bought within the last month. Clear means everything is paid.
- **Products**: names and prices.
- **Mistakes**: a wrong bill, payment or interest can be removed, and the balance corrects itself.

A WhatsApp link can carry text only, so the bill goes as a message. For a PDF, use "Print or save PDF" on the bill and attach the file.

## Run it

You need Node 22.12 or newer and MongoDB (local or Atlas).

```bash
cd simple-billing
npm install
cp .env.example .env    # then fill in the values
npm run build
npm start               # http://localhost:5010
```

One server runs both the screens and the API, so it can be hosted as a single Node service: build with `npm install && npm run build`, start with `npm start`, and set the values from `.env.example`. Use an https address when it is online.

While changing the code, run `npm run dev:server` and `npm run dev:web` in two terminals and open http://localhost:5180.

## Tests

`npm test` needs MongoDB on `127.0.0.1:27017` (or set `TEST_MONGO_HOST`). It makes its own temporary database and deletes it afterwards.
