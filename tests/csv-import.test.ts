import assert from "node:assert/strict";
import test from "node:test";
import {
  detectAmountConvention,
  detectCsvMapping,
  normalizeCsvTransactions,
  parseCsv,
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
