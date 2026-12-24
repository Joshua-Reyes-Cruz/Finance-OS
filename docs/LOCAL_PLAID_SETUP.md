# Local Plaid setup

This guide takes Finance OS from a downloaded repository to a verified Plaid
Sandbox connection. Nothing needs to be deployed.

## What runs

| Component | Location | Purpose |
| --- | --- | --- |
| Dashboard | `http://127.0.0.1:3000` | Displays local financial data |
| Local API | Same address under `/api/*` | Plaid calls and calculations |
| Sandbox SQLite | `.finance-os/finance-os.db` | Fake accounts, transactions, and snapshots |
| Sandbox key | `.finance-os/token.key` | Encrypts and decrypts Sandbox access tokens |
| Real-data vault | `.finance-os/real/` | Separate database and key, used only by the real-data launcher |
| Plaid | External HTTPS API | Supplies fake Sandbox financial data |

The dashboard and API are one Node/Vite process. There are no Docker containers,
database servers, or backend ports to manage.

## 1. Install Node.js

Install [Node.js 24 LTS](https://nodejs.org/), then close and reopen the
terminal. Verify:

```bash
node --version
npm --version
```

If `node` or `npm` is not recognized on Windows, restart the computer once. If
it is still not recognized, reinstall Node.js and ensure its installer adds
Node to `PATH`.

## 2. Open the correct project folder

The terminal must be inside the folder containing:

```text
package.json
README.md
START_FINANCE_OS.cmd
```

Windows PowerShell example:

```powershell
cd "$HOME\Downloads\Finance-OS"
dir package.json
```

If `dir package.json` cannot find the file, locate the extracted repository and
`cd` into that exact folder before running npm.

## 3. Install dependencies

```bash
npm ci
```

Use `npm ci`, not a globally installed Vite or Next.js command. It installs the
versions locked by `package-lock.json`.

## 4. Create the private local configuration

```bash
npm run setup
```

This safely creates:

```text
.env.local
.finance-os/
```

Existing `.env.local` files are never overwritten.

## 5. Add Plaid Sandbox keys

In the [Plaid dashboard](https://dashboard.plaid.com/developers/keys), copy the
Client ID and **Sandbox** secret. Put them only in `.env.local`:

```dotenv
NEXT_PUBLIC_FINANCE_API=true
NEXT_PUBLIC_API_BASE_URL=

PLAID_CLIENT_ID=your_client_id
PLAID_SANDBOX_SECRET=your_sandbox_secret
```

Rules:

- Do not put quotes around the values.
- Do not add spaces before or after `=`.
- Do not use the Plaid fake bank username as an API key.
- Do not paste keys into chat, GitHub, an issue, or a screenshot.
- Restart `npm run dev` after changing `.env.local`.

Check only whether values are present:

```bash
npm run local:check
```

The check never prints the credential values.

### Connect a brokerage or retirement account separately

Use **Local setup → Connect investment account** rather than the standard bank
connection. The dedicated Link session requests `investments`, not required
`transactions`, so Plaid can offer institutions that support only investment
accounts. In Sandbox this Link flow is available by default. For real mode,
first obtain Plaid Production Investments access, verify institution coverage
and billing in the Plaid Dashboard, then add to your existing `.env.local`:

```dotenv
FINANCE_OS_PLAID_INVESTMENTS_ENABLED=true
```

To opt into **separate investment transaction history**, review the additional
Plaid Investments Transactions product/subscription cost and enable:

```dotenv
FINANCE_OS_PLAID_INVESTMENT_HISTORY_ENABLED=true
```

Restart Finance OS after editing `.env.local`. On Sync, Finance OS requests up
to 730 days of provider-authorized history, reads every returned page, and
stores the results in a distinct investment activity ledger. It does not treat
trades, dividends, or investment-account cash movements as bank income,
spending, or verified contributions. A short history, empty result, or
`PRODUCT_NOT_READY` does not imply missing money; the provider may still be
preparing history or may not support that institution/account. A local retry
can pull more history when Plaid makes it available. Fidelity brokerage and
NetBenefits workplace-plan availability must be tested in the authorized real
Link session; this code cannot grant access that Plaid has not approved.

### Repair an existing connection

Open **Local setup → Coverage by institution → Repair connection**. This opens
Plaid Link in update mode using the existing encrypted Item token. It does not
exchange another public token or create a duplicate Item. Finance OS syncs the
same institution after authorization and preserves the original local history.

The setup page distinguishes a readable encrypted local token from a connection
that needs reauthorization. A readable token does not prove remote consent is
current; Sync now checks the institution through Plaid. If the local vault key
is missing or mismatched, restore the original `token.key` and its matching
database from a private backup. Never replace a lost key with a new one or share
either file. Do not paste any actual Plaid credential or access token into chat
or GitHub.

## 6. Start Finance OS

```bash
npm run dev
```

Wait for:

```text
Local: http://127.0.0.1:3000/
```

Keep that terminal open. Visit:

```text
http://127.0.0.1:3000/setup
```

The setup page should mark **Local API**, **SQLite**, and **Plaid credentials**
as ready.

### Windows shortcut

Instead of steps 3–6, double-click `START_FINANCE_OS.cmd`. It:

1. verifies Node exists;
2. runs `npm ci` when dependencies are missing;
3. runs the safe setup command;
4. opens `.env.local` in Notepad when credentials are missing; and
5. starts Finance OS.

The launcher explicitly selects Sandbox mode. `START_REAL_DATA.cmd` is a
separate locked launcher and cannot open the Sandbox database.

## 7. Connect a Sandbox institution

1. Select **Connect account**.
2. Choose a Sandbox institution.
3. Enter Plaid's fake bank credentials:

```text
user_good
pass_good
```

4. Complete Plaid Link.

These fake credentials are not the Client ID and Sandbox secret. Plaid Link
handles the fake institution login; Finance OS receives only the public token.

After Link succeeds, the local API exchanges the public token, encrypts the
access token, and performs the first synchronization.

## 8. Verify the data

The setup screen should show:

- one or more connected institutions;
- one or more connected accounts;
- at least one successful sync;
- a latest sync time; and
- **Live local data** mode.

From a second terminal in the project folder:

```bash
npm run local:verify
```

Then check:

1. **Overview** shows balances and calculated totals.
2. **Accounts** shows institution, account type, and last sync.
3. **Transactions** can find a merchant such as `Uber` or `Chipotle`.
4. **Spending** shows posted outflows by month and category.
5. **Subscriptions** shows recurring streams when supported.
6. **Investments** shows holdings when the Item supports investments.
7. **Net worth** starts with an observed balance point.
8. **Planning** uses the synchronized investment total.

## Connecting multiple institutions

Select **Connect account** once for each Plaid Item. Each institution gets its
own encrypted access token and transaction cursor.

Sandbox does not connect actual Chase, Capital One, or Fidelity credentials. It
proves the integration with generated data. Real accounts require Plaid Trial
or Production access and may require product approval, institution OAuth setup,
or additional Plaid onboarding. Follow
[Real-data setup](REAL_DATA_SETUP.md); do not change the Sandbox secret or
database paths in place.

Do not switch to Production until Sandbox totals and transaction behavior have
been reconciled.

## Automatic synchronization

While the app is running, Finance OS checks whether its configured daily sync is
due. Defaults are stored in `.env.local`:

```dotenv
FINANCE_OS_AUTO_SYNC=true
FINANCE_OS_MORNING_SYNC_HOUR=6
FINANCE_OS_EVENING_SYNC_HOUR=18
FINANCE_OS_TIME_ZONE=America/Los_Angeles
```

A sync also runs immediately after a successful account connection and whenever
**Sync now** is selected. Because this is local software, scheduled sync cannot
run while the computer is asleep or Finance OS is closed.

## Troubleshooting

### `npm` is not recognized

Node.js is missing from `PATH`. Install Node.js 24 LTS, restart the terminal,
and run:

```bash
node --version
npm --version
```

### `npm ci` says it cannot find `package.json`

The terminal is in the wrong folder. Change into the extracted `Finance-OS`
folder and confirm:

```bash
dir package.json
```

On macOS or Linux, use `ls package.json`.

### Port 3000 is already in use

Stop the other process using port 3000 or close old Finance OS terminals. Then
run `npm run dev` again.

### Plaid credentials stay in “Waiting”

Run:

```bash
npm run local:check
```

Confirm the values are in `.env.local`, save the file, stop Finance OS with
`Ctrl+C`, and restart it.

### Plaid Link does not open

Open `http://127.0.0.1:3000/setup` rather than the hosted demo. Confirm that the
page says **Local setup**, not **Hosted demo**.

### The first sync fails

Check the terminal running Finance OS for the sanitized error. Account and
transaction sync are core; recurring streams and investment holdings are
optional because not every Item supports them. Select **Sync now** after Plaid
finishes preparing transactions.

### The net-worth graph has one point

That is correct immediately after first connection. Plaid does not provide
trustworthy historical investment market values. Finance OS records observed
snapshots over time instead of inventing history.

### A deposit is missing from income

Finance OS intentionally requires income or payroll evidence. Refunds,
reimbursements, loan proceeds, investment sales, and ambiguous deposits should
not silently inflate income.

## Back up or reset local data

Stop the app with `Ctrl+C` before copying local files.

An encrypted, usable backup needs both:

```text
.finance-os/finance-os.db
.finance-os/token.key
```

Treat both as sensitive. The token cannot be decrypted without the key, and the
key should not be uploaded publicly.

To intentionally reset Sandbox data, close Finance OS and delete the
`.finance-os` folder. This permanently removes the local database, access
tokens, sync cursors, and history. `npm run setup` will recreate an empty folder
the next time.
