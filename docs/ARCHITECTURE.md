# Finance OS architecture

## Design principle

The MVP has one promise:

> Connect every account, trust the totals, understand what changed, and model a
> choice before acting.

The simplest implementation that preserves that promise is one local Node
process and one local SQLite database.

```mermaid
flowchart TD
  L[Plaid Link] --> A[Local Node API]
  A --> P[Plaid HTTPS API]
  P --> A
  A --> S[(SQLite)]
  S --> C[Snapshot calculations]
  C --> D[React dashboard]
```

## Runtime boundary

| Component | Address or path | Sensitive data |
| --- | --- | --- |
| Dashboard | `127.0.0.1:3000` | Rendered balances in browser memory |
| Local API | Same origin under `/api/*` | Plaid server calls and calculations |
| SQLite (Sandbox) | `.finance-os/finance-os.db` | Fake accounts, transactions, encrypted Sandbox tokens |
| SQLite (real) | `.finance-os/real/finance-os.db` | Real accounts and transactions in an isolated vault |
| Encryption keys | `.finance-os/token.key`, `.finance-os/real/token.key` | Separate AES-256-GCM keys for each mode |
| Token key | `.finance-os/token.key` | Local AES-256-GCM encryption key |
| Plaid | External HTTPS | Institution connection and upstream data |

Vite binds to loopback in local-data mode. The API does not need CORS because
the browser and API share the same origin.

The hosted Sites deployment is a separate demo surface. It does not enable
`NEXT_PUBLIC_FINANCE_API`, so its browser query layer uses deterministic sample
data and has no route to a user's local SQLite database.

## Why SQLite

The MVP has one user, one computer, low write concurrency, and no need for a
networked database. SQLite removes:

- Docker installation;
- container lifecycle commands;
- database passwords;
- PostgreSQL port configuration;
- a second backend process; and
- migrations across local services.

SQLite still provides transactions, indexes, foreign keys, durable storage, and
portable backups. PostgreSQL becomes relevant only if Finance OS later becomes
a remote, multi-user service.

## Local API integration

`local-api/finance-api.mjs` is a Vite development-server plugin. It intercepts
`/health` and `/api/*` before the React route handler. Local mode is enabled by:

```dotenv
NEXT_PUBLIC_FINANCE_API=true
```

The frontend uses same-origin paths such as `/api/dashboard`. When local mode is
absent, it resolves to the hosted demo snapshot instead.

## Data model

The operational tables are:

- `institutions`
- `accounts`
- `transactions`
- `investment_transactions` (separate securities/cash activity, never bank-flow totals)
- `recurring_transactions`
- `sync_history`
- `monthly_plans` (per-month plan JSON in the isolated local vault)

Two evidence tables support graphs without inventing data:

- `holdings`
- `holding_snapshots`
- `balance_snapshots`

Three payroll-ledger tables preserve exact pay-statement evidence and reversible
import batches:

- `payroll_statements`
- `payroll_imports`
- `payroll_import_rows`

The app does not need a `users` table because V1 intentionally has one local
user and no authentication boundary.

## Token lifecycle

1. Plaid Link returns a short-lived public token to the browser.
2. The browser posts that public token to the same-origin local API.
3. The API exchanges it for an Item ID and access token.
4. A random 256-bit local key encrypts the access token with AES-256-GCM.
5. SQLite stores only versioned ciphertext, IV, and authentication tag.
6. The local API decrypts the token only in memory when calling Plaid.

The Plaid Client ID, secret, access token, and encryption key are never returned
by readiness or dashboard endpoints.

The local key and its database must be backed up together. If a database has
encrypted Plaid tokens but the matching key is missing, startup stops instead
of generating a replacement. Setup reports unreadable tokens without revealing
them. Link update mode obtains a short-lived Link token using the existing
Item access token and then syncs the same Item; it does not exchange a new
public token. OAuth stores only the expiring Link session and its routing
metadata locally in the browser until completion.

## Synchronization pipeline

1. `/accounts/get` upserts account identity, type, and balances.
2. `/transactions/sync` collects complete pages of added, modified, and removed rows and restarts from the original cursor if pagination is invalidated.
3. Each Institution stores its cursor in the same SQLite transaction as those rows; concurrent syncs for that Item coalesce.
4. `/transactions/recurring/get` imports supported recurring outflows.
5. `/investments/holdings/get` imports supported securities and holdings. An investment-only item skips standard transaction and recurring endpoints; separately opt-in `/investments/transactions/get` keeps provider activity in its own paginated ledger and preserves previously received history if a later request fails.
6. Current account balances are recorded as observed daily snapshots.
7. `sync_history` records success, failure, counts, and completion time.
8. Snapshot calculations derive cards, charts, insights, and forecasts.

Payroll CSVs use a separate local path. Each row is reconciled before insertion,
then matched one-to-one (or to a split set of up to three deposits) by net amount
and a five-day date window. Matched bank deposits remain in the transaction
ledger but are removed from aggregate income before paystub net pay is added
once. Payroll-direct assets supersede holdings cost-basis estimates for that
month; holdings snapshots remain the source of account balances and gains.

Optional recurring or investment endpoints can be unavailable without
discarding core account and transaction data.

The investment-activity ledger is evidence for future contribution reconciliation,
not an automatic contribution classifier. A trade, dividend, or internal transfer
is not necessarily new wealth. Payroll, bank transfers, investment movements,
and dated balances must be deduplicated before contributing to Money Flow.

## Sign and classification rules

Plaid represents purchases as positive amounts. Finance OS negates imported
amounts so its application convention is:

- positive = inflow;
- negative = outflow;
- transfer categories = excluded from income and spending; and
- income = positive row with persisted income or payroll evidence.

This avoids counting every deposit as income. Refunds, reimbursements, loan
proceeds, sales, and ambiguous external deposits need stronger classification
before being used for cash-flow conclusions.

## Net-worth history

Current net worth is:

```text
cash + investments - credit-card balances - loan balances
```

Transactions cannot reconstruct historical investment market values.
`balance_snapshots` therefore stores observed account balances. A real chart
starts with one point and becomes more valuable over time.

## Forecast and decision models

The 30-day cash baseline uses:

- current cash;
- average observed income;
- average observed spending; and
- a configured checking floor.

The investment projection separates contributed principal from hypothetical
market growth at 3%, 7%, and 10% annual returns. The Planning screen can vary
monthly contributions and one-time investments.

Both are deterministic scenarios, not guarantees or personalized investment
advice.

## API surface

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/health` | Local process health |
| `GET` | `/api/setup/status` | Safe readiness metadata |
| `GET` | `/api/dashboard` | Complete calculated snapshot |
| `GET` | `/api/accounts` | Account inventory |
| `GET` | `/api/transactions` | Searchable transaction ledger |
| `GET` | `/api/spending` | Categories and cash-flow history |
| `GET` | `/api/investments` | Holdings and allocation |
| `GET` | `/api/investment-activity?offset=&limit=` | Paginated investment activity (separate from bank transactions) |
| `GET` | `/api/subscriptions` | Recurring charges |
| `GET` | `/api/insights` | Prioritized deterministic observations |
| `GET` | `/api/timeline?offset=&limit=` | Paginated financial events |
| `GET/PUT` | `/api/monthly-plans/YYYY-MM` | Read/save a month in the local planning vault |
| `POST` | `/api/plaid/link-token` | Create Plaid Link token |
| `POST` | `/api/plaid/exchange` | Exchange token and perform first sync |
| `POST` | `/api/plaid/update-complete` | Sync an existing Item after Link update mode |
| `POST` | `/api/sync/plaid` | Manual incremental synchronization |

## Security posture

Implemented:

- loopback-only local server;
- same-origin browser/API requests;
- ignored credential and database files;
- encrypted Plaid access tokens;
- generic errors returned to the browser;
- no secrets in readiness output;
- no public backend deployment; and
- one local user.

Before any remote backend:

- add authentication and per-user authorization;
- use a managed secret store and database;
- use TLS end to end;
- encrypt backups;
- implement validated Plaid webhooks and remote-safe authorization around update mode;
- add structured logs without financial payloads;
- add data retention and deletion controls; and
- complete a formal threat model.

## Legacy reference

`backend/FinanceOS.Api/`, `docker-compose.yml`, and the original shell-based
local scripts remain in the repository as an architectural reference. They are
not called by `npm run dev` and are not required for the local MVP.
