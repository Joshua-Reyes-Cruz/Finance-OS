import assert from "node:assert/strict";
import test from "node:test";
import {
  detectAmountConvention,
  detectCsvMapping,
  normalizeCsvTransactions,
  normalizePayrollCsv,
  parseCsv,
  PAYROLL_CSV_HEADERS,
} from "../lib/csv-import.ts";

test("CSV parsing detects common columns and preserves quoted merchants", () => {
  const parsed = parseCsv([
    "Posted Date,Description,Amount,Category,Transaction ID",
    "07/01/2026,Payroll,2500.00,Income,pay-1",
    "07/02/2026,\"Coffee, Inc.\",(5.25),Dining,coffee-1",
  ].join("\n"));
  const mapping = detectCsvMapping(parsed.headers);
  const normalized = normalizeCsvTransactions(
    parsed.records,
    mapping,
    detectAmountConvention(mapping),
  );

  assert.equal(parsed.delimiter, ",");
  assert.equal(mapping.date, "Posted Date");
  assert.equal(mapping.description, "Description");
  assert.equal(mapping.sourceId, "Transaction ID");
  assert.deepEqual(normalized.errors, []);
  assert.deepEqual(normalized.transactions.map((row) => ({
    date: row.date,
    description: row.description,
    amount: row.amount,
    sourceId: row.sourceId,
  })), [
    { date: "2026-07-01", description: "Payroll", amount: 2500, sourceId: "pay-1" },
    { date: "2026-07-02", description: "Coffee, Inc.", amount: -5.25, sourceId: "coffee-1" },
  ]);
});

test("CSV normalization supports separate debit and credit columns", () => {
  const parsed = parseCsv([
    "Date;Details;Debit;Credit",
    "2026-07-03;Electric Utility;110.00;",
    "2026-07-04;Interest;;3.25",
  ].join("\n"));
  const mapping = detectCsvMapping(parsed.headers);
  const normalized = normalizeCsvTransactions(parsed.records, mapping, "debit-credit");

  assert.equal(parsed.delimiter, ";");
  assert.equal(detectAmountConvention(mapping), "debit-credit");
  assert.deepEqual(normalized.transactions.map((row) => row.amount), [-110, 3.25]);
  assert.deepEqual(normalized.errors, []);
});

test("CSV normalization excludes invalid rows with their source line", () => {
  const parsed = parseCsv([
    "Date\tMerchant\tAmount",
    "not-a-date\tBroken row\t12.00",
    "2026-07-05\tValid purchase\t18.00",
  ].join("\n"));
  const mapping = detectCsvMapping(parsed.headers);
  const normalized = normalizeCsvTransactions(parsed.records, mapping, "expenses-positive");

  assert.equal(parsed.delimiter, "\t");
  assert.equal(normalized.transactions.length, 1);
  assert.equal(normalized.transactions[0].amount, -18);
  assert.deepEqual(normalized.errors, [
    { row: 2, message: "Missing or invalid date." },
  ]);
});

test("payroll CSV normalization reconciles gross pay, net pay, and direct investments", () => {
  const statement = {
    schema_version: "finance-os-payroll-v1",
    statement_id: `payroll:${"b".repeat(32)}`,
    employer: "Example Employer",
    pay_date: "2026-07-15",
    period_start: "2026-07-01",
    period_end: "2026-07-15",
    pay_frequency: "semimonthly",
    base_salary: 5000,
    stock_award_income: 0,
    other_earnings: 0,
    total_earnings: 5000,
    federal_income_tax: 700,
    social_security_tax: 300,
    medicare_tax: 70,
    wa_cares_tax: 30,
    total_taxes: 1100,
    hsa_employee_contribution: 100,
    employee_life_insurance: 10,
    long_term_disability_imputed_income: 0,
    espp_contribution: 400,
    total_benefits: 510,
    retirement_401k_pretax: 1000,
    retirement_401k_roth: 0,
    total_retirement: 1000,
    imputed_life_insurance: 0,
    espp_disqualifying_disposition: 0,
    employer_401k_match: 500,
    employer_hsa_contribution: 50,
    stock_award_taxes_offset: 0,
    long_term_disability_offset: 0,
    stock_award_income_offset: 0,
    total_other_deductions: 0,
    federal_taxable_wages: 3900,
    net_pay: 2390,
    employee_direct_investments: 1500,
    employer_direct_investments: 550,
    stock_award_net_value: 0,
    wealth_received: 4440,
    paystub_reconciliation_difference: 0,
    source_file: "demo-pay-statement.pdf",
    source_document_sha256: "a".repeat(64),
  };
  const csv = [
    PAYROLL_CSV_HEADERS.join(","),
    PAYROLL_CSV_HEADERS.map((header) => String(statement[header as keyof typeof statement])).join(","),
  ].join("\n");
  const parsed = parseCsv(csv);
  const normalized = normalizePayrollCsv(parsed.records, parsed.headers);

  assert.deepEqual(normalized.errors, []);
  assert.equal(normalized.statements.length, 1);
  assert.equal(normalized.totalEarnings, 5000);
  assert.equal(normalized.netPay, 2390);
  assert.equal(normalized.employeeDirectInvestments, 1500);
  assert.equal(normalized.employerDirectInvestments, 550);
  assert.equal(normalized.wealthReceived, 4440);

  const broken = parseCsv(csv.replace(",2390,1500,", ",999,1500,"));
  assert.match(
    normalizePayrollCsv(broken.records, broken.headers).errors[0].message,
    /net pay does not reconcile/i,
  );
});
