# Snaplit — Snap it. Split it.

A privacy-conscious web app for scanning and splitting receipts. It runs OCR in the browser, calculates money in integer minor units, and supports both single-device and multi-phone shared bills. No ChatGPT account, AI API key, or paid inference server is required.

## Architecture

- React / TypeScript / Vinext on Cloudflare Workers
- Tesseract.js 7 + WebAssembly with English OCR assets bundled in `public/ocr`; no receipt image is submitted to a server.
- Deterministic parsing and calculation, editable review, tax and discount allocation, equal participant shares for gratuity and tips.
- Same-origin shared-split API and Cloudflare D1. No external identity service. Shared rooms store reviewed line items and participant names/choices; room links are intended for trusted participants. Name-only recovery is convenient but does not authenticate identity, so anyone with the link and a participant name can access that participant's selections. Do not share room links publicly.

## Local development

Use Node.js 24 and pnpm 11.25.0. From the repository root:

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm test
pnpm typecheck
pnpm db:local
pnpm build
pnpm start
```

Open the localhost URL reported by Wrangler. A local D1 database is used; no Cloudflare credentials are needed. The placeholder D1 UUID in `wrangler.json` must never be used for production.

## Deploy to your Cloudflare account

1. Create a free Cloudflare account, and enable your `workers.dev` subdomain.
2. Create a D1 database called `snaplit-db` (Workers & Pages > D1 or `pnpm exec wrangler d1 create snaplit-db`).
3. Authenticate locally with `pnpm exec wrangler login`; do **not** commit API tokens. In a CI environment supply authorized Cloudflare credentials through secrets.
4. Set `SNAPLIT_D1_ID` to the database UUID shown by Cloudflare. It is an identifier, not an API token.

```sh
export SNAPLIT_D1_ID="your-actual-d1-database-uuid"
pnpm build
pnpm deploy
```

The deploy script checks the database binding, applies tracked schema migrations to the selected D1 database, then uploads the built Worker and its static OCR assets. It prints the deployed HTTPS URL, typically `https://snaplit.<your-subdomain>.workers.dev`. Share that URL, not the GitHub source page.

## Automatic deployment from GitHub

In the Cloudflare dashboard create/connect a Worker named `snaplit` to the private or public GitHub repository. Select the `main` branch in Workers Builds, repository root, build command `pnpm build`, deploy command `pnpm deploy`. Set the build variable `SNAPLIT_D1_ID` and Node.js version 24; the build token must have Workers deploy and D1 migration permissions. Use the production deploy command only for the intended production branch; do not apply production migrations from preview branches.

Users access the Cloudflare HTTPS URL on Safari, Chrome, and other browsers. The source repository can stay private.

## Data and limitations

- Uploaded photos/recognition run on-device. Only reviewed item details and choices are stored in D1 when **Share together** is chosen.
- Review OCR results before splitting; handwriting, low-quality photos, and non-English text may need manual correction. OCR currently bundles English recognition.
- A new Cloudflare account/database and origin do **not** inherit prior shared rooms or browser local storage. Do not delete the old site until its existing room links are no longer needed.
- This project is standalone; no OpenAI deployment service or ChatGPT login is required. No charge is intended to the user. Cloudflare request/storage limits apply to free-tier deployments; monitor usage.
- Bundled third-party OCR licenses are in `public/ocr`; vendored CSS attribution is in `vendor`.
