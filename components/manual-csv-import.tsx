"use client";

import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileUp,
  ShieldCheck,
} from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  detectAmountConvention,
  detectCsvMapping,
  normalizeCsvTransactions,
  parseCsv,
  type CsvAmountConvention,
  type CsvColumnMapping,
  type CsvRecord,
} from "@/lib/csv-import";
import { financeApiBase, financeApiEnabled } from "@/lib/use-finance-data";
import { formatSignedCurrency } from "@/lib/utils";

type ManualCsvImportProps = {
  onImported: () => Promise<void> | void;
};

type ImportResult = {
  institution: string;
  account: string;
  rows: number;
  imported: number;
  duplicates: number;
  transactionCount: number;
};

const emptyMapping: CsvColumnMapping = {
  date: "",
  description: "",
  amount: "",
  debit: "",
  credit: "",
  category: "",
  sourceId: "",
};

export function ManualCsvImport({ onImported }: ManualCsvImportProps) {
  const [institutionName, setInstitutionName] = useState("");
  const [accountName, setAccountName] = useState("");
  const [accountType, setAccountType] = useState("checking");
  const [accountMask, setAccountMask] = useState("");
  const [currentBalance, setCurrentBalance] = useState("");
  const [fileName, setFileName] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [records, setRecords] = useState<CsvRecord[]>([]);
  const [mapping, setMapping] = useState<CsvColumnMapping>(emptyMapping);
  const [convention, setConvention] = useState<CsvAmountConvention>("expenses-negative");
  const [fileError, setFileError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const normalized = useMemo(
    () => normalizeCsvTransactions(records, mapping, convention),
    [convention, mapping, records],
  );
  const amountMapped = convention === "debit-credit"
    ? Boolean(mapping.debit || mapping.credit)
    : Boolean(mapping.amount);
  const ready = Boolean(
    institutionName.trim() &&
      accountName.trim() &&
      mapping.date &&
      mapping.description &&
      amountMapped &&
      normalized.transactions.length,
  );

  async function chooseFile(file: File | undefined) {
    setFileError(null);
    setResult(null);
    setSubmitError(null);
    if (!file) return;
    if (file.size > 10_000_000) {
      setFileError("Choose a CSV smaller than 10 MB.");
      return;
    }
    try {
      const parsed = parseCsv(await file.text());
      const detectedMapping = detectCsvMapping(parsed.headers);
      setFileName(file.name);
      setHeaders(parsed.headers);
      setRecords(parsed.records);
      setMapping(detectedMapping);
      setConvention(detectAmountConvention(detectedMapping));
    } catch (error) {
      setHeaders([]);
      setRecords([]);
      setMapping(emptyMapping);
      setFileError(error instanceof Error ? error.message : "The CSV could not be read.");
    }
  }

  async function importRows() {
    if (!financeApiEnabled || !ready) return;
    setSubmitting(true);
    setSubmitError(null);
    setResult(null);
    try {
      const response = await fetch(`${financeApiBase}/api/manual/import`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          institutionName: institutionName.trim(),
          accountName: accountName.trim(),
          accountType,
          accountMask,
          currentBalance: currentBalance.trim() ? Number(currentBalance) : null,
          fileName,
          transactions: normalized.transactions.map((transaction) => ({
            date: transaction.date,
            description: transaction.description,
            amount: transaction.amount,
            category: transaction.category,
            sourceId: transaction.sourceId,
          })),
        }),
      });
      const body = await response.json() as ImportResult & { title?: string };
      if (!response.ok) throw new Error(body.title || "The statement could not be imported.");
      setResult(body);
      await onImported();
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "The statement could not be imported.");
    } finally {
      setSubmitting(false);
    }
  }

  function downloadTemplate() {
    const csv = [
      "Date,Description,Amount,Category,Transaction ID",
      "2026-07-01,Example paycheck,2500.00,Income,pay-001",
      "2026-07-02,Example purchase,-24.75,Dining,purchase-001",
    ].join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "finance-os-import-template.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <Card className="mt-4 overflow-hidden border-[#b7d7cb] p-0">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b bg-[#f3faf6] px-5 py-4">
        <div>
          <div className="flex items-center gap-2 text-[#168467]">
            <FileSpreadsheet className="size-5" />
            <h2 className="text-lg font-semibold text-[#10233f]">Add a manual institution from CSV</h2>
          </div>
          <p className="mt-1 max-w-3xl text-xs leading-5 text-[#647383]">
            For institutions Plaid cannot connect. Finance OS reads the statement in your browser, stores only normalized rows in your local SQLite vault, and ignores duplicates on later uploads.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={downloadTemplate}>
          <Download className="size-4" />
          CSV template
        </Button>
      </div>

      <div className="grid gap-5 p-5 xl:grid-cols-[.8fr_1.2fr]">
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Institution name">
              <Input
                value={institutionName}
                onChange={(event) => setInstitutionName(event.target.value)}
                placeholder="Fidelity NetBenefits"
              />
            </Field>
            <Field label="Account name">
              <Input
                value={accountName}
                onChange={(event) => setAccountName(event.target.value)}
                placeholder="401(k) statement"
              />
            </Field>
            <Field label="Account type">
              <select
                className="h-10 w-full rounded-lg border bg-white px-3 text-sm text-[#10233f]"
                value={accountType}
                onChange={(event) => setAccountType(event.target.value)}
              >
                <option value="checking">Checking</option>
                <option value="savings">Savings</option>
                <option value="credit">Credit card</option>
                <option value="investment">Investment</option>
                <option value="loan">Loan</option>
                <option value="other">Other</option>
              </select>
            </Field>
            <Field label="Last four digits (optional)">
              <Input
                inputMode="numeric"
                maxLength={4}
                value={accountMask}
                onChange={(event) => setAccountMask(event.target.value.replace(/\D/g, "").slice(0, 4))}
                placeholder="1234"
              />
            </Field>
            <Field label="Current balance (optional)">
              <Input
                type="number"
                step="0.01"
                value={currentBalance}
                onChange={(event) => setCurrentBalance(event.target.value)}
                placeholder="Used for net worth"
              />
            </Field>
          </div>

          <label className="block rounded-xl border border-dashed border-[#aebbb8] bg-[#fbfcfa] p-5 text-center">
            <FileUp className="mx-auto size-6 text-[#168467]" />
            <span className="mt-2 block text-sm font-semibold text-[#10233f]">
              {fileName || "Choose a bank or brokerage CSV"}
            </span>
            <span className="mt-1 block text-xs text-[#74808d]">Up to 10 MB · the original file is not retained</span>
            <input
              className="sr-only"
              type="file"
              accept=".csv,text/csv,text/plain"
              onChange={(event) => void chooseFile(event.target.files?.[0])}
            />
          </label>
          {fileError ? <Notice tone="error">{fileError}</Notice> : null}

          <div className="rounded-xl border bg-[#fbfcfa] p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#10233f]">
              <ShieldCheck className="size-4 text-[#168467]" />
              Local privacy boundary
            </div>
            <p className="mt-2 text-xs leading-5 text-[#6d7986]">
              No CSV is uploaded to GitHub, ChatGPT, Plaid, or the hosted demo. Imports work only while your local Finance OS process is running.
            </p>
          </div>
        </div>

        <div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <ColumnSelect label="Date" value={mapping.date} headers={headers} onChange={(value) => setMapping((current) => ({ ...current, date: value }))} />
            <ColumnSelect label="Description / merchant" value={mapping.description} headers={headers} onChange={(value) => setMapping((current) => ({ ...current, description: value }))} />
            <Field label="Amount convention">
              <select
                className="h-10 w-full rounded-lg border bg-white px-3 text-sm text-[#10233f]"
                value={convention}
                onChange={(event) => setConvention(event.target.value as CsvAmountConvention)}
              >
                <option value="expenses-negative">Spending is negative</option>
                <option value="expenses-positive">Spending is positive</option>
                <option value="debit-credit">Separate debit / credit</option>
              </select>
            </Field>
            {convention === "debit-credit" ? (
              <>
                <ColumnSelect label="Debit / money out" value={mapping.debit} headers={headers} onChange={(value) => setMapping((current) => ({ ...current, debit: value }))} optional />
                <ColumnSelect label="Credit / money in" value={mapping.credit} headers={headers} onChange={(value) => setMapping((current) => ({ ...current, credit: value }))} optional />
              </>
            ) : (
              <ColumnSelect label="Amount" value={mapping.amount} headers={headers} onChange={(value) => setMapping((current) => ({ ...current, amount: value }))} />
            )}
            <ColumnSelect label="Category" value={mapping.category} headers={headers} onChange={(value) => setMapping((current) => ({ ...current, category: value }))} optional />
            <ColumnSelect label="Transaction ID" value={mapping.sourceId} headers={headers} onChange={(value) => setMapping((current) => ({ ...current, sourceId: value }))} optional />
          </div>

          <div className="mt-4 overflow-hidden rounded-xl border">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-[#fbfcfa] px-4 py-3">
              <div>
                <p className="text-sm font-semibold">Import preview</p>
                <p className="mt-0.5 text-xs text-[#74808d]">
                  {normalized.transactions.length.toLocaleString()} valid rows · {normalized.errors.length.toLocaleString()} need attention
                </p>
              </div>
              {normalized.errors.length ? (
                <span className="rounded-full bg-[#fff4df] px-2.5 py-1 text-[10px] font-semibold text-[#a46725]">
                  First issue: row {normalized.errors[0].row}
                </span>
              ) : null}
            </div>
            <div className="max-h-72 overflow-auto">
              <table className="w-full min-w-[620px] text-left text-xs">
                <thead className="sticky top-0 bg-white text-[10px] uppercase tracking-wide text-[#7d8893]">
                  <tr>
                    <th className="px-4 py-2">Date</th>
                    <th className="px-4 py-2">Description</th>
                    <th className="px-4 py-2">Category</th>
                    <th className="px-4 py-2 text-right">Normalized amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {normalized.transactions.slice(0, 10).map((transaction) => (
                    <tr key={`${transaction.sourceRow}-${transaction.date}-${transaction.description}`}>
                      <td className="px-4 py-2.5 text-[#607080]">{transaction.date}</td>
                      <td className="px-4 py-2.5 font-semibold">{transaction.description}</td>
                      <td className="px-4 py-2.5 text-[#607080]">{transaction.category || "Auto-detect"}</td>
                      <td className="px-4 py-2.5 text-right font-semibold">{formatSignedCurrency(transaction.amount)}</td>
                    </tr>
                  ))}
                  {!normalized.transactions.length ? (
                    <tr>
                      <td className="px-4 py-10 text-center text-[#74808d]" colSpan={4}>
                        Choose a CSV and map its columns to see exactly what will be imported.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </div>

          {submitError ? <div className="mt-3"><Notice tone="error">{submitError}</Notice></div> : null}
          {result ? (
            <div className="mt-3">
              <Notice tone="success">
                Imported {result.imported.toLocaleString()} rows into {result.institution} · {result.duplicates.toLocaleString()} duplicates skipped · {result.transactionCount.toLocaleString()} total account transactions.
              </Notice>
            </div>
          ) : null}

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="max-w-xl text-xs leading-5 text-[#74808d]">
              Income must end positive and spending negative in the preview. Change the amount convention if the signs are reversed.
            </p>
            <Button onClick={() => void importRows()} disabled={!financeApiEnabled || !ready || submitting}>
              {submitting ? "Importing…" : `Import ${normalized.transactions.length.toLocaleString()} rows`}
            </Button>
          </div>
          {!financeApiEnabled ? (
            <p className="mt-2 text-right text-xs font-medium text-[#a46725]">
              Import is enabled only in the local application; this hosted demo stores nothing.
            </p>
          ) : null}
        </div>
      </div>
    </Card>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block text-[11px] font-semibold text-[#657483]">
      {label}
      <div className="mt-1">{children}</div>
    </label>
  );
}

function ColumnSelect({
  label,
  value,
  headers,
  onChange,
  optional = false,
}: {
  label: string;
  value: string;
  headers: string[];
  onChange: (value: string) => void;
  optional?: boolean;
}) {
  return (
    <Field label={`${label}${optional ? " (optional)" : ""}`}>
      <select
        className="h-10 w-full rounded-lg border bg-white px-3 text-sm text-[#10233f]"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">{headers.length ? "Choose column" : "Upload CSV first"}</option>
        {headers.map((header) => <option key={header} value={header}>{header}</option>)}
      </select>
    </Field>
  );
}

function Notice({ children, tone }: { children: ReactNode; tone: "error" | "success" }) {
  const success = tone === "success";
  const Icon = success ? CheckCircle2 : AlertTriangle;
  return (
    <div className={`flex items-start gap-2 rounded-lg border px-3 py-2.5 text-xs ${success ? "border-[#b7d7cb] bg-[#f3faf6] text-[#176d57]" : "border-[#ecc9c9] bg-[#fff4f4] text-[#9f3f49]"}`}>
      <Icon className="mt-0.5 size-4 shrink-0" />
      <span className="leading-5">{children}</span>
    </div>
  );
}
