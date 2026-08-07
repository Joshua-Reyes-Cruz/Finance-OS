# Payroll data and direct investment flow

Plaid sees the amount deposited into a bank account. It does not see gross pay,
tax withholding, payroll-only 401(k) or HSA contributions, ESPP purchases,
employer match, or stock awards that never pass through checking. Finance OS
uses a dedicated payroll ledger for that missing evidence.

## Import

Open **Money Flow → Payroll ledger**, choose a `finance-os-payroll-v1` CSV, review
the preview totals, and select **Import payroll ledger**. The browser validates
the schema first; the local API repeats the validation before SQLite is changed.

Every statement must reconcile within five cents:

```text
total earnings
- total taxes
- total benefits
- total retirement
- total other deductions
= net pay
```

Finance OS also validates the tax components, employee direct investments,
employer direct investments, net stock-award value, federal taxable wages, and
the total wealth received calculation. A row that fails any identity is rejected.

## Source-of-truth boundaries

| Question | Source |
| --- | --- |
| What reached checking? | Plaid or imported bank transactions |
| Gross pay and taxes | Payroll statement |
| 401(k), HSA, ESPP, employer match | Payroll statement |
| Stock-award income and net retained value | Payroll statement |
| Current investment balance and holdings | Plaid holdings or a dated holdings snapshot |
| Market gain or loss | Holdings snapshot / cost basis |

A payroll contribution changes asset allocation but does not create a bank
transfer. A holdings snapshot changes the measured balance but does not create
income. Keeping these facts separate prevents double counting.

## Net-pay matching

For each pay statement, Finance OS searches posted income transactions within
five days of the pay date. It accepts an amount within two cents and can match a
single deposit or a split across up to three deposits. A matched deposit remains
searchable in Transactions and visible on the daily calendar, but aggregate
monthly income excludes that bank row before adding payroll net pay once.

If no match is found, the statement still supplies gross-pay and investment
facts. Money Flow shows the unmatched count so the user can review dates,
amounts, or split deposits instead of silently assuming a match.

## Investment precedence

For a month with payroll statements:

1. exact payroll contributions are used for 401(k), HSA, ESPP, employer match,
   and stock awards;
2. separate cash-funded brokerage transfers detected in bank transactions are
   added on top; and
3. holdings cost-basis changes are not counted as contributions.

For a month without payroll statements, detected bank investment transfers are
preferred. A holdings cost-basis increase is used only as a labeled snapshot
estimate when no detected transfer exists.

## Undo and privacy

Every upload creates an import batch. **Undo import** removes the batch and
deletes only statements not referenced by another batch, so reimporting an
overlapping file remains safe.

The original CSV is not retained. Normalized rows are stored only in the active
local SQLite vault. Source PDFs, employee IDs, addresses, advice numbers, and
bank-account fragments do not belong in the CSV. Do not commit personal payroll
exports to GitHub.
