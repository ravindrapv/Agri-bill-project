# Simple farmer billing

A small app for one shop: add farmers, make bills, track credit, and share the bill on WhatsApp.
It is separate from the old AgriBill app: it has its own code, database and settings.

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
npm install
cp .env.example .env    # then fill in the values
npm run build
npm start               # http://localhost:5010
```

## Put it online with Vercel

1. In Vercel, choose **Add New > Project** and import this repository. `vercel.json` already holds the build settings.
2. Add the settings `SHOP_PASSWORD` and `JWT_SECRET` (see `.env.example`), and `SHOP_NAME`, `SHOP_PHONE`, `SHOP_ADDRESS` for the bills.
3. In the project's **Storage** tab, add **MongoDB Atlas**. It sets `MONGODB_URI` for you.
4. Redeploy, so the new settings are used.

It can also run on any Node host as one server: build with `npm install && npm run build`, start with `npm start`.

## Change the code

While changing the code, run `npm run dev:server` and `npm run dev:web` in two terminals and open http://localhost:5180.

## Tests

`npm test` needs MongoDB on `127.0.0.1:27017` (or set `TEST_MONGO_HOST`). It makes its own temporary database and deletes it afterwards.
