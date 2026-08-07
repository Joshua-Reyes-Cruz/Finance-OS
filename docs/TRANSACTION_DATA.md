# Transaction data, diagnostics, and manual institutions

Finance OS treats transaction ingestion as an observable pipeline. The
Transactions page reports the result for every institution instead of turning
every failure into the same empty table.

## Why a connected account can show no transactions

An account connection and a transaction-history update are separate operations.
Finance OS can receive account names and balances before Plaid finishes preparing
historical transactions. Other common causes are:

- Plaid is still preparing the initial history window.
- The institution requires the user to reconnect or complete setup.
- The selected institution/account does not support the Transactions product.
- The connection contains only investment accounts. Standard Plaid Transactions
  does not include investment activity.
- Plaid returned an institution-specific or transient error.
- The local application is not running, so the browser cannot reach the API.

The pipeline card exposes the stored row count, oldest and newest dates, state,
last error code, and a recommended action for each institution.

## Pipeline states

| State | Meaning | Next action |
| --- | --- | --- |
| Ready | Stored transactions are available. | None. |
| Ready · stale | Existing rows remain available, but the latest update failed. | Review the Plaid code and reconnect if required. |
| Preparing history | Plaid has not finished the first history update. | Keep Finance OS open, select **Refresh history**, then sync again. |
| Refreshing | Plaid accepted a refresh request. | Wait for the automatic retries or sync again later. |
| Reconnect needed | Plaid reported an Item/login problem. | Reconnect the institution through Plaid Link. |
| Not supported | Plaid cannot provide Transactions for this Item. | Import a CSV statement. |
| Investment activity | Only investment accounts were detected. | Import activity by CSV for now. Holdings still use Plaid. |
| Manual CSV | Rows came from a local statement import. | Import a newer or overlapping statement when needed. |

## Plaid recovery controls

**Sync Plaid** applies each Item's transaction cursor and continues through all
institutions even if one fails. **Refresh history** calls Plaid's transaction
refresh endpoint and schedules local retries. A refresh can still fail if the
institution does not support the product or the Item needs repair.

New Plaid Link sessions request up to 730 days. This is a request, not a promise:
the actual date range depends on what the institution and Plaid return. Finance
OS preserves all rows it receives and displays the actual oldest/newest dates.

## Manual CSV import

Open **Accounts → Add manual institution** when Plaid does not cover an institution.

1. Name the institution and account.
2. Select the account type and optionally enter the last four digits and current
   balance. The current balance is what lets the account affect net worth.
3. Choose a CSV smaller than 10 MB.
4. Verify the detected date, description, amount, category, and transaction-ID
   columns.
5. Confirm that income is positive and spending is negative in the preview. If
   not, change the amount convention.
6. Import the normalized rows.

The parser supports comma-, tab-, and semicolon-delimited files, quoted fields,
common U.S. and ISO dates, currency symbols, commas, parenthetical negatives,
and separate debit/credit columns. Invalid rows are excluded from the preview
count and surfaced before import.

### Duplicate handling

If a source transaction-ID column exists, map it; that produces the strongest
deduplication. Without one, Finance OS fingerprints the institution, account,
date, description, normalized amount, and same-file occurrence. Reimporting the
same statement is idempotent. Two genuinely different transactions with the
same date, description, and amount are preserved when both appear in the same
file.

## Local privacy boundary

- The original statement is read by the local browser and is not retained.
- Only normalized rows are sent to the Finance OS API on `127.0.0.1` and written
  to the current local SQLite vault.
- The hosted demo cannot import or store a statement.
- Git ignores `.env.local` and `.finance-os/`.
- Plaid access tokens are encrypted with AES-256-GCM before storage. Transaction
  rows are not field-encrypted; protect them with full-disk encryption, a strong
  operating-system login, and normal device security.

## Current boundary

Manual institutions do not synchronize automatically. Import overlapping CSVs
as new statements become available; duplicate rows are ignored. OFX/QFX, PDF
statement extraction, brokerage lots, and Plaid's separate Investments
Transactions endpoint are logical follow-on integrations. Payroll deductions
that never reach a bank account use the separate, reversible payroll-ledger
workflow described in [Payroll data](PAYROLL_DATA.md).
