# Finance OS

Know where every dollar is, automatically.

Finance OS is a local-first personal finance dashboard for one user. It connects
accounts through Plaid, stores normalized data on your computer, and answers:

- What is my net worth?
- How much cash and credit-card debt do I have?
- How much did I earn and spend this month?
- Where did the money go?
- Which subscriptions are active?
- What changed, what looks unusual, and what may happen next?
- How could contribution choices affect long-term investment growth?

The MVP deliberately does **not** include budgets, bill payment, tax filing,
credit scores, trading, crypto wallets, multi-user households, or an AI chat.

## The simplified local architecture

```mermaid
flowchart LR
  P[Plaid] --> N[Node + Vite]
  C[Institution CSV] --> N
  Y[Payroll CSV] --> N
  N --> S[(SQLite)]
  N --> U[Finance dashboard]
```

There is one command and one local process:

```bash
npm run dev
```

The dashboard and API share `http://127.0.0.1:3000`. SQLite, encrypted Plaid
access tokens, and the encryption keys stay under the ignored `.finance-os`
folder. Sandbox and real accounts use different databases and different
encryption keys. Docker, PostgreSQL, .NET, and a public backend are not required.

The hosted Site remains a sample-data demo. Real credentials and financial
records are used only by the local mode.

## Fastest Windows setup

Requirements:

- [Node.js 24 LTS](https://nodejs.org/)
- Plaid Sandbox Client ID and secret
- No Docker
- No .NET SDK
- No PostgreSQL

After downloading or cloning this repository, double-click:

```text
START_FINANCE_OS.cmd
```

The launcher installs dependencies the first time, creates `.env.local`, opens
that file in Notepad when Plaid Sandbox keys are missing, and starts the app.
It always opens the isolated Sandbox vault. Open:

```text
http://127.0.0.1:3000/setup
```

Stop Finance OS by pressing `Ctrl+C` in its terminal.

After Plaid Trial or Production access is approved, use:

```text
START_REAL_DATA.cmd
```

Real-data mode requires a separate Production secret and an explicit
acknowledgement in `.env.local`. It writes to `.finance-os/real/finance-os.db`
with `.finance-os/real/token.key`; it never opens the Sandbox database.

## Manual setup on Windows, macOS, or Linux

Run these commands from the folder containing this README and `package.json`:

```bash
npm ci
npm run setup
```

Open `.env.local` and fill in:

```dotenv
PLAID_CLIENT_ID=your_client_id
PLAID_SANDBOX_SECRET=your_sandbox_secret
```

Do not paste these values into chat, GitHub, screenshots, or source files.
Then run:

```bash
npm run local:check
npm run dev
```

Open `http://127.0.0.1:3000/setup`, select **Connect account**, and use Plaid's
fake Sandbox institution credentials:

```text
user_good
pass_good
```

Verify the running app from a second terminal:

```bash
npm run local:verify
```

See [Local Plaid setup](docs/LOCAL_PLAID_SETUP.md) for the full walkthrough and
troubleshooting guide.

See [Real-data setup](docs/REAL_DATA_SETUP.md) before connecting a real
institution. Some OAuth institutions require an allowlisted HTTPS return URI;
Finance OS includes the `/oauth` return route but does not expose the rest of
the local application automatically.

## Updates without losing local data

`.env.local` and `.finance-os/` are ignored by Git, so source updates do not
replace credentials, databases, or encryption keys. A Git-backed installation
can update by double-clicking:

```text
UPDATE_FINANCE_OS.cmd
```

ZIP installations need a one-time transition to the GitHub-backed folder. See
[GitHub updates](docs/GITHUB_UPDATES.md).

## What synchronizes

After each Plaid connection, Finance OS:

1. exchanges the short-lived public token for a new Item only;
2. immediately encrypts and saves the returned Plaid access token with AES-256-GCM, even if subsequent metadata or sync calls fail;
3. synchronizes accounts and balances;
4. applies complete incremental transaction pages and the cursor atomically;
5. imports supported recurring-charge streams;
6. imports supported investment holdings and, only when enabled, investment transaction history into a separate ledger;
7. records an observed balance snapshot; and
8. recalculates the dashboard, forecasts, insights, and projections.

New Plaid Link sessions request the Transactions product maximum of 730 days.
Open `http://127.0.0.1:3000/setup` after synchronization to compare that request
with the transaction dates and counts actually returned by each institution.
Plaid history is prepared asynchronously, so the app retries the initial import
in the background and **Sync now** can be used again afterward. Existing Items
created with a shorter request must be re-linked to request a longer window.
Finance OS retains every transaction it receives; month and transaction views no
longer impose a separate 24-month or 5,000-row history cap.

The Transactions page includes an institution-level pipeline report. It shows
whether history is ready, still preparing, stale, blocked by reauthentication,
unsupported, or investment-only. **Refresh history** requests a Plaid refresh;
one failing institution no longer prevents the remaining institutions from
synchronizing.

Use **Local setup → Repair connection** for an existing Plaid Item that needs
reauthorization. This preserves the Item, encrypted token, and local history.
Use **Connect investment account** for an eligible brokerage or retirement
institution: the dedicated Link flow does not require bank Transactions.
Production Investments access and investment-history billing are separate
opt-ins; see [Local Plaid setup](docs/LOCAL_PLAID_SETUP.md). Fidelity and
NetBenefits coverage depends on the actual approved Plaid institution and
account permissions and is not guaranteed by Finance OS.

The **Investments** page shows paginated provider-reported investment activity
separate from bank transactions, and **Timeline** can load all observed events
in date order. Monthly calendar plans save in the private SQLite vault. Older
browser-only plans can be migrated by opening and saving each month. Investment
activity alone is not evidence of external contributions or employer matches;
the current payroll reconciliation remains authoritative for those flows.

For institutions Plaid cannot support, select **Accounts → Add manual institution**.
Finance OS detects common statement columns, lets you verify date/description/
amount mappings and sign direction, previews normalized rows, and creates a
manual local institution and account. The original CSV is not retained. Stable
transaction IDs and deterministic fingerprints prevent the same statement from
being imported twice. See [Transaction data and CSV imports](docs/TRANSACTION_DATA.md).

For deductions that never touch a bank account, open **Money Flow → Payroll
ledger** and import a `finance-os-payroll-v1` CSV. The importer validates the
paystub accounting identities, matches net pay to nearby bank deposits, and
routes employee and employer 401(k), HSA, ESPP, and stock-award value to the
investment side of the flow. Imports can be undone by batch. See
[Payroll data](docs/PAYROLL_DATA.md).

Sync also runs when **Sync now** is selected and, while the local app is open,
at the configured daily synchronization time.

## Screens included

- **Overview:** net worth, cash, investments, card debt, income, spending,
  net-worth growth, cash flow, forecast, categories, and recent transactions
- **Money Flow:** a weighted Sankey from detected income sources through the
  gross-pay, tax, bank cash, investment, spending, and retained-cash branches.
  Imported pay statements are matched to bank net-pay deposits so income is not
  counted twice
- **Money Calendar:** backend-calculated daily transaction activity from the
  same reconciled SQLite rows as the monthly totals, complete month comparisons,
  and editable plans for future months
- **Accounts:** every institution and account with balances, sync times, Plaid
  connection controls, and manual CSV institution setup
- **Transactions:** searchable, filterable activity, institution-level Plaid
  diagnostics, forced refresh, and source labels
- **Spending:** category and month-over-month charts
- **Investments:** holdings, allocation, gains, and 3%/7%/10% projections
- **Planning:** adjustable contribution and one-time-investment scenarios
- **Subscriptions:** Plaid-supported recurring charges
- **Insights:** deterministic observations grounded in local data
- **Timeline:** transactions and sync events in chronological order
- **Local setup:** safe readiness checks without displaying credential values
  plus actual stored-history coverage for every institution

## Privacy and security boundary

- Vite binds to `127.0.0.1`; the local API is not intentionally exposed to the
  public internet or your LAN.
- `.env.local`, `.finance-os/`, SQLite files, and key files are ignored by Git.
- The Sandbox database and real-data database are mode-stamped; Finance OS
  refuses to open either database from the other mode.
- Access tokens are encrypted before database persistence.
- API credentials are sent only from the local Node process to Plaid over HTTPS.
- The browser never receives the Plaid Client ID, secret, or access token.
- The hosted demo has no connection to the local database.
- Manual CSV statements are parsed in the browser and sent only to the local
  loopback API; the original file is not retained.

Local-only software still depends on the security of the computer. Use full-disk
encryption, a strong OS login, automatic security updates, and normal malware
protection. Do not copy `.env.local`, `token.key`, or `finance-os.db` into
cloud-synced or public folders without an intentional encrypted backup plan.

## Truthfulness boundaries

- Real net-worth history begins with the first observed balance snapshot. The
  app does not invent historical investment values.
- A 730-day Plaid request is a maximum request, not a guarantee that every
  institution will return 730 days. The setup coverage report shows the actual
  oldest and newest locally stored transaction dates.
- Income is counted only when a positive transaction has income or payroll
  evidence. Transfers are excluded from income and spending.
- Plaid bank transactions show net paycheck deposits, not gross pay. The payroll
  importer adds exact statement earnings, taxes, benefits, 401(k), HSA, ESPP,
  employer contributions, and stock awards. When no payroll statement exists,
  Finance OS keeps the net-pay boundary and does not invent deductions.
- Recurring charges and holdings depend on what the selected Plaid Item and
  products make available.
- Standard Plaid Transactions does not include investment transactions. Finance
  OS imports investment holdings. Payroll-direct contributions come from the
  payroll ledger; later holdings snapshots measure balances and market results.
  A dedicated Investments Transactions integration remains future work.
- Cash forecasts are transparent baselines, not guarantees.
- Investment paths are illustrative scenarios, not financial advice.
- Sandbox confirms the software flow with fake data. Real institutions require
  Plaid Production access and may have OAuth or product-approval requirements.

## Repository map

```text
app/                         routes
components/                  dashboard views, charts, and Plaid Link UI
lib/                         types, demo data, planning, and browser queries
local-api/                   local SQLite API and Plaid synchronization
scripts/*.mjs                cross-platform setup and verification
tests/                       rendering and local Plaid pipeline tests
docs/                        setup, architecture, and roadmap
backend/FinanceOS.Api/       legacy .NET/PostgreSQL reference; not required
docker-compose.yml           legacy reference; not used by local startup
```

## Development checks

```bash
npm run lint
npm test
```

`npm test` validates the hosted build, rendered routes, empty local state, token
encryption, a mocked Plaid exchange, accounts, transactions, subscriptions,
holdings, snapshots, delayed Plaid history, CSV deduplication, and dashboard
calculations.
