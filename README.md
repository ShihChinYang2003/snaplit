# Snaplit — Snap it. Split it.

A free, mobile-first receipt-scanning and bill-splitting web app. Take a photo, select what you ordered, and share the bill.

**[Try Snaplit](https://snaplit.shihchinyang2003.workers.dev/)** — No account, app download, or personal AI API key required.

## Motivation

- **Simplify everyday shared expenses.** Splitting bills after grocery shopping, dining out, or other group purchases can be time-consuming, especially when taxes, tips, service charges, and discounts must be accounted for.
- **Share the responsibility.** It is difficult for one person to remember everyone's orders. A plug-and-play, cross-device experience lets each participant select their own items and keeps the shared bill synchronized.
- **Make bill splitting fast and accessible.** Use efficient image-to-text recognition and deterministic, rule-based processing for the rest of the workflow. A simple, mobile-friendly interface lets anyone join through a link, without installing an app or creating an account.
- **Keep the service affordable.** Minimize dependence on cloud AI by using it only for receipt transcription, with on-device OCR and manual entry as alternatives.

## Features

- **Snap a photo:** Capture or upload a receipt to extract its items and prices automatically. Review or edit the detected details before splitting.
- **Scan multiple receipt documents together:** Capture an itemized receipt and its corresponding payment slip in one photo, or add the payment slip separately. Reconcile the billed and paid totals to account for tips without double-counting fees.
- **Share across devices:** Create a shared bill and invite friends using a link. Everyone can select their own items on their phone, and changes synchronize across devices.
- **Flexible splitting:** Divide items equally among selected participants, allocate applicable taxes and discounts, and split service charges, gratuity, and tips equally across participants. Tax is optional, not assumed to be present on every receipt.
- **Review and recalculate:** Edit the receipt details, participant selections, and bill name; recalculate as needed.
- **Individual breakdowns:** Expand each participant's result to view their item shares and allocated fees.
- **Copy and share results:** Copy a concise text summary or share it through the phone's native sharing sheet. Send individual payment reminders containing the bill name and the amount owed; no messages are sent automatically.
- **Two scanning modes:** Cloudflare Smart Scan for VLM-based transcription, or Local Scan for on-device OCR. Manual entry is also available.
- **Installable web app:** Open Snaplit directly in a mobile or desktop browser, or add it to the home screen as a Progressive Web App (PWA), without an app-store download.

## Architecture

- **Frontend:** React, TypeScript, and Vinext on Cloudflare Workers.
- **Image-to-text:** Smart Scan sends a resized, cropped/rotated JPEG to Cloudflare Workers AI (Gemma 4 26B A4B) for transcription only. Local Scan uses Tesseract.js 7 and WebAssembly with English OCR assets bundled in `public/ocr`.
- **Receipt parsing and calculation:** Deterministic rules identify item prices, taxes, discounts, fees, tips, and totals. Monetary calculations use integer minor units to avoid floating-point rounding errors. The parser reconciles itemized and paid totals; an unexplained difference requires confirmation before being treated as a tip.
- **Shared bills:** A same-origin API and Cloudflare D1 synchronize reviewed line items, participant names, selections, and bill names. No external identity service is required.
- **Data handling:** Local Scan does not upload receipt photos. Smart Scan sends images to Cloudflare AI after the user selects it; the app server does not persist the original image or raw transcription. Reviewed bill details are stored in D1 only when a shared bill is created.

## Limitations

- **OCR accuracy:** Blurry images, handwriting, unusual receipt layouts, and ambiguous totals can require manual correction. Local OCR currently bundles English recognition; multilingual Smart Scan results still need review.
- **Multiple documents:** An itemized receipt and its corresponding payment slip can be reconciled, but multiple unrelated bills, conflicting totals, and partial payments require manual review.
- **Connectivity and usage limits:** Smart Scan and shared bills require internet access. Cloudflare's free-tier AI, request, and storage quotas are shared across users; availability is not guaranteed. Local Scan and manual entry are alternatives when cloud inference is unavailable.
- **Shared-bill security:** Account-free, name-based recovery is designed for trusted groups rather than strong identity authentication. Keep room links private and verify final amounts before sharing. Stronger participant recovery and abuse protection remain priorities.
- **Platform:** Snaplit is a web app, not a native App Store or Google Play release. Native sharing depends on browser support; copying or selectable text is available as a fallback.

## Future Work

- **Improve receipt recognition:** Evaluate more lightweight VLMs and OCR models; improve accuracy across languages, countries, receipt formats, and low-quality images while measuring latency and resource usage.
- **Strengthen receipt reconciliation:** Expand support for complex discounts, tax-inclusive prices, multiple independent receipts, and partial payments. Add more receipt-based regression tests.
- **Make collaboration more secure:** Introduce authenticated participant recovery and stronger host authorization without requiring user accounts.
- **Harden the backend:** Improve request and image validation, rate limiting, bot protection, global inference-budget controls, security headers, and dependency monitoring.
- **Improve scalability and reliability:** Reduce unnecessary synchronization requests, improve quota handling, and provide graceful fallback when cloud services are unavailable.
- **Improve usability and accessibility:** Refine the mobile and PWA experience while keeping the interface minimal, free to use, and easy to access through a link.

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

1. Create a free Cloudflare account and enable your `workers.dev` subdomain.
2. Create a D1 database called `snaplit-db` (Workers & Pages > D1 or `pnpm exec wrangler d1 create snaplit-db`).
3. Authenticate locally with `pnpm exec wrangler login`; do **not** commit API tokens. In a CI environment, supply authorized Cloudflare credentials through secrets.
4. Set `SNAPLIT_D1_ID` to the database UUID shown by Cloudflare. It is an identifier, not an API token.

```sh
export SNAPLIT_D1_ID="your-actual-d1-database-uuid"
pnpm build
pnpm deploy
```

The deploy script checks the database binding, applies tracked schema migrations to the selected D1 database, and uploads the built Worker and its static OCR assets. It prints the deployed HTTPS URL, typically `https://snaplit.<your-subdomain>.workers.dev`. Share that URL, not the GitHub source page.

### Automatic deployment from GitHub

In the Cloudflare dashboard, create/connect a Worker named `snaplit` to the private or public GitHub repository. Select the `main` branch in Workers Builds, repository root, build command `pnpm build`, and deploy command `pnpm deploy`. Set the build variable `SNAPLIT_D1_ID` and Node.js version 24; the build token must have Workers deploy and D1 migration permissions. Use the production deploy command only for the intended production branch; do not apply production migrations from preview branches.

### Operational notes

- This project is standalone; no ChatGPT account or OpenAI deployment service is required.
- Keep the Cloudflare account on Workers Free to avoid model overage charges. Monitor the shared Workers AI allocation (10,000 neurons/day on the free plan at the time of deployment), request limits, and storage usage.
- Smart Scan limits JPEG inputs to 2 MiB, rejects cross-site browser calls, and applies IP-based request throttling. These mitigations do not guarantee service availability.
- A new Cloudflare account/database and origin do **not** inherit earlier shared rooms or browser local storage. Keep the old deployment available until existing room links are no longer needed.
- Bundled third-party OCR licenses are in `public/ocr`; vendored CSS attribution is in `vendor`.

## Maintenance

### After each code change

- Work in a separate branch when possible. Run `pnpm test`, `pnpm typecheck`, and `pnpm build` before merging into `main`.
- Test both Smart Scan and Local Scan, receipt/payment-slip reconciliation, taxes, tips, discounts, item editing, shared bills across two devices, and text/native sharing. Use synthetic or anonymized receipts for regression tests.
- Check GitHub Actions and Cloudflare Workers Builds after updating `main` to confirm that deployment succeeds. If automatic deployment is not configured, follow the manual deployment steps above.
- Open the deployed Snaplit URL on a mobile browser and verify the updated functionality.

### Weekly checks

- Review Cloudflare Workers AI usage, Worker requests/errors, and D1 reads, writes, and storage in the Cloudflare dashboard. Keep the service within the free-plan limits and investigate unusual spikes.
- Check for repeated failed scans, rate-limit responses, synchronization failures, or unexpected database growth.
- Verify that Local Scan and manual entry still work when Smart Scan is unavailable.

### Security and dependency updates

- Regularly run `pnpm audit --prod`, review GitHub Dependabot/security advisories, and update compatible dependencies. Re-run all tests before deploying.
- Keep Cloudflare and GitHub credentials in authorized secret storage; never commit API tokens or production database exports. Use unique passwords and enable multi-factor authentication.
- Review input validation, authorization, abuse prevention, and shared-bill data retention as functionality evolves. Do not publish live room links or sensitive receipt data.

### Database and recovery

- Before changing the D1 schema, back up the production database and test migrations locally. Preserve existing shared bills unless an explicit retention policy is introduced.
- If a deployment fails, inspect the build and Worker logs, correct the issue, and redeploy. If necessary, roll back to a known-good Worker version after checking database-schema compatibility.
- Keep a record of important changes in Git commit history; document fixes and new limitations in this README.
