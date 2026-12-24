# Finance OS product roadmap

The product is organized around six layers, but the build order remains
disciplined. Later layers may be visible as honest previews only when the
underlying data is sufficient.

## Current layer status

| Layer | Purpose | Current status |
| --- | --- | --- |
| 1. Financial Data Foundation | Trust where money is and where it went | MVP implementation |
| 2. Financial Intelligence | Explain, forecast, and prioritize | Deterministic baseline |
| 3. Personal Context | Store goals, thresholds, and preferences | Local configuration |
| 4. Planning Engine | Model decisions using real finances | Investment decision slice |
| 5. Automation Engine | Sync and monitor without manual checking | Local scheduler and action center foundation |
| 6. AI Financial Copilot | Grounded conversational analysis | Intentionally not built |

## Phase 1 — trustworthy data

Implemented now:

- Plaid Link and encrypted Item tokens
- In-place Link update mode and local token-key diagnostics
- Dedicated, opt-in investment-only Link and paginated investment activity ingestion
- Account, transaction, recurring, and holdings sync
- Atomic cursor-based incremental updates and same-Item sync coalescing
- Conservative income classification
- Plaid transfer-category exclusions
- Current financial totals
- Daily balance snapshots
- Search and filters
- Sync history and readiness checks

Exit criteria before expanding scope:

- connected account coverage is understood;
- current balances reconcile with source institutions;
- transfers do not distort income or spending;
- pending and posted rows behave correctly;
- sync failures are visible and recoverable; and
- the user trusts the dashboard totals.

## Phase 2 — financial intelligence

Implemented baseline:

- month-over-month spending comparisons;
- merchant and category observations;
- recurring-charge summaries;
- 30-day cash projection;
- checking-floor warning;
- anomaly severity labels; and
- financial timeline with pagination for bank transactions, payroll, investment activity, snapshot imports, and sync outcomes.

Next:

- verify Fidelity/NetBenefits Production access and actual account/field coverage;
- create an independently reconciled contribution ledger across provider investment activity, bank transfers, and payroll (including employer match, HSA and ESPP);
- six-month category and merchant baselines;
- median and normal-range calculations;
- duplicate-charge detection;
- subscription price-change history;
- paycheck schedule learning;
- forecast confidence bands;
- data-quality explanations; and
- weekly and monthly review reports.

All intelligence remains deterministic until there is enough history to justify
more complex modeling.

## Phase 3 — personal context

Implemented baseline:

- checking floor;
- emergency-fund target;
- monthly investment contribution;
- primary goal, target, and date; and
- local timezone and sync schedule.

These values currently live in `.env.local` to keep the schema and first-run
experience small.

Next:

- editable local profile UI;
- goal records and progress;
- priority ordering;
- account-to-goal assignments;
- user-confirmed transaction rules; and
- history of preference changes.

## Phase 4 — planning

Implemented first slice:

- one-time cash-to-investment choice;
- monthly contribution change;
- immediate cash and safety-rule impact;
- conservative, expected, and aggressive paths;
- principal-versus-market-growth visualization; and
- comparison with the current contribution baseline.
- monthly calendar plans persisted in each private SQLite vault.

Next, only after Phase 1 exit criteria:

- safe-to-move cash;
- major purchase simulator;
- contribution optimizer;
- goal-delay analysis;
- rent/move/housing scenarios;
- job-loss and market-decline stress tests; and
- persisted scenario comparison.

## Phase 5 — automation

Implemented baseline:

- sync shortly after startup;
- morning and evening scheduled sync;
- immediate post-Link sync;
- Link update mode for existing institution authorization;
- manual refresh;
- sync outcomes and failure counts; and
- severity-based insight surfaces.

Next:

- Plaid webhooks;
- event grouping;
- local daily brief;
- weekly review;
- monthly close; and
- explicit action states such as review, correct, dismiss, or accept.

External notifications remain out of scope while the system is local-only.

## Phase 6 — grounded AI copilot

Not built yet.

The copilot should arrive only after calculations, context, scenarios, and data
quality are independently reliable. Its job will be to retrieve those trusted
results and explain them, not invent numbers from raw transaction text.

Required answer shape:

1. direct conclusion;
2. supporting numbers;
3. main drivers;
4. risk or uncertainty;
5. next action; and
6. deep link to the relevant account, transaction set, insight, or scenario.

## Still outside the MVP

- budgets;
- bill payment;
- credit scores;
- tax filing;
- estate planning;
- loan applications;
- options trading;
- crypto wallets;
- multi-user households;
- native mobile apps; and
- public remote access.
