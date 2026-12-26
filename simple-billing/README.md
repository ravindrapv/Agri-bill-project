# Simple farmer billing

A small app for one shop: add farmers, make bills, track credit, and share the bill on WhatsApp.
It is separate from the old AgriBill app in this repository: it has its own code, database and settings, and this folder can be moved to its own repository as it is.

## What it does

- **New bill**: type a farmer's name or mobile, tap the match below, add products, enter quantities (they start at 0). The price is worked out as you type. Enter what was paid now; the rest goes to credit.
- **Send on WhatsApp**: opens the farmer's chat with the full bill and total typed in. The shop presses send. No WhatsApp API or token is used.
- **Farmers**: each profile shows the balance due, everything bought and every payment.
- **Products**: names and prices.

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
