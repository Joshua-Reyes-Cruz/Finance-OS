"use client";

import { useQueryClient } from "@tanstack/react-query";
import {
  BadgeDollarSign,
  CheckCircle2,
  FileUp,
  Landmark,
  RotateCcw,
  ShieldCheck,
  TriangleAlert,
} from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  normalizePayrollCsv,
  parseCsv,
  type CsvRecord,
} from "@/lib/csv-import";
import type { PayrollSummary } from "@/lib/types";
import {
  financeApiBase,
  financeApiEnabled,
  invalidateAllFinanceData,
} from "@/lib/use-finance-data";
import { formatCurrency } from "@/lib/utils";

type PayrollCsvImportProps = {
  payroll?: PayrollSummary;
};

const emptyPayrollSummary: PayrollSummary = {
  schemaVersion: "finance-os-payroll-v1",
  statementCount: 0,
  monthCount: 0,
  firstPayDate: null,
  lastPayDate: null,
  totalEarnings: 0,
  totalTaxes: 0,
  netPay: 0,
  employeeDirectInvestments: 0,
  employerDirectInvestments: 0,
  stockAwardNetValue: 0,
  wealthReceived: 0,
  imports: [],
};

type ImportResult = {
  batchId: string;
  rows: number;
  statements: number;
  imported: number;
  duplicates: number;
  firstPayDate: string | null;
  lastPayDate: string | null;
  totalEarnings: number;
  wealthReceived: number;
};

export function PayrollCsvImport({ payroll = emptyPayrollSummary }: PayrollCsvImportProps) {
  const queryClient = useQueryClient();
  const [fileName, setFileName] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [records, setRecords] = useState<CsvRecord[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const normalized = useMemo(
    () => normalizePayrollCsv(records, headers),
    [headers, records],
  );
  const ready = Boolean(
    financeApiEnabled && normalized.statements.length && !normalized.errors.length,
  );

  async function chooseFile(file: File | undefined) {
    setFileError(null);
    setSubmitError(null);
    setResult(null);
    if (!file) return;
    if (file.size > 10_000_000) {
      setFileError("Choose a payroll CSV smaller than 10 MB.");
      return;
    }
    try {
      const parsed = parseCsv(await file.text());
      setFileName(file.name);
      setHeaders(parsed.headers);
      setRecords(parsed.records);
    } catch (error) {
      setFileName("");
      setHeaders([]);
      setRecords([]);
      setFileError(error instanceof Error ? error.message : "The payroll CSV could not be read.");
    }
  }

  async function importPayroll() {
    if (!ready) return;
    setSubmitting(true);
    setSubmitError(null);
    setResult(null);
    try {
      const response = await fetch(`${financeApiBase}/api/manual/payroll/import`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ fileName, statements: normalized.statements }),
      });
      const body = (await response.json()) as ImportResult & { title?: string };
      if (!response.ok) throw new Error(body.title || "The payroll ledger could not be imported.");
      setResult(body);
      await invalidateAllFinanceData(queryClient);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "The payroll ledger could not be imported.");
    } finally {
      setSubmitting(false);
    }
  }

  async function undoImport(id: string, name: string) {
    if (!financeApiEnabled) return;
    if (!window.confirm(`Undo payroll import “${name}”? Statements used only by this import will be removed.`)) {
      return;
    }
    setDeletingId(id);
    setSubmitError(null);
    try {
      const response = await fetch(
        `${financeApiBase}/api/manual/payroll/imports/${encodeURIComponent(id)}`,
        { method: "DELETE", headers: { Accept: "application/json" } },
      );
      const body = (await response.json()) as { title?: string };
      if (!response.ok) throw new Error(body.title || "The payroll import could not be undone.");
      setResult(null);
      await invalidateAllFinanceData(queryClient);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "The payroll import could not be undone.");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <Card className="mt-4 overflow-hidden border-[#b8ccb9] p-0">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b bg-[#f3f8f3] px-5 py-4">
        <div>
          <div className="flex items-center gap-2">
            <Landmark className="size-5 text-[#168467]" />
            <h2 className="text-lg font-semibold">Payroll ledger</h2>
          </div>
          <p className="mt-1 max-w-3xl text-xs leading-5 text-[#647383]">
            Import the Finance OS payroll CSV to add exact gross pay, taxes, 401(k), HSA, ESPP,
            employer contributions, stock awards, and net pay without counting the bank deposit twice.
          </p>
        </div>
        <span className="rounded-full border border-[#c8d9c9] bg-white px-3 py-1.5 text-xs font-semibold text-[#168467]">
          {payroll.statementCount} saved statement{payroll.statementCount === 1 ? "" : "s"}
        </span>
      </div>

      <div className="grid gap-5 p-5 xl:grid-cols-[.8fr_1.2fr]">
        <div className="space-y-4">
          <label className="block cursor-pointer rounded-xl border border-dashed border-[#aabbb0] bg-[#fbfcfa] p-5 text-center">
            <FileUp className="mx-auto size-6 text-[#168467]" />
            <span className="mt-2 block text-sm font-semibold text-[#10233f]">
              {fileName || "Choose a Finance OS payroll CSV"}
            </span>
            <span className="mt-1 block text-xs text-[#74808d]">
              The file is checked in your browser before it reaches the local API
            </span>
            <input
              className="sr-only"
              type="file"
              accept=".csv,text/csv,text/plain"
              onChange={(event) => void chooseFile(event.target.files?.[0])}
            />
          </label>
          {fileError ? <Notice tone="error">{fileError}</Notice> : null}
          {normalized.errors[0] ? (
            <Notice tone="error">
              Row {normalized.errors[0].row}: {normalized.errors[0].message}
            </Notice>
          ) : null}
          {submitError ? <Notice tone="error">{submitError}</Notice> : null}
          {result ? (
            <Notice tone="success">
              Imported {result.imported} new statement{result.imported === 1 ? "" : "s"}; {result.duplicates} already existed.
            </Notice>
          ) : null}

          <div className="rounded-xl border bg-[#fbfcfa] p-4">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <ShieldCheck className="size-4 text-[#168467]" />
              Local and private
            </div>
            <p className="mt-2 text-xs leading-5 text-[#6d7986]">
              Normalized payroll rows stay in the same isolated local database as your real Finance OS data.
              The source PDF, employee ID, address, advice number, and bank fragments are not stored.
            </p>
          </div>
        </div>

        <div>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
            <Summary label="Statements" value={normalized.statements.length.toLocaleString()} />
            <Summary label="Gross earnings" value={formatCurrency(normalized.totalEarnings)} />
            <Summary label="Bank net pay" value={formatCurrency(normalized.netPay)} />
            <Summary label="Wealth received" value={formatCurrency(normalized.wealthReceived)} />
            <Summary label="Taxes" value={formatCurrency(normalized.totalTaxes)} />
            <Summary label="Employee invested" value={formatCurrency(normalized.employeeDirectInvestments)} />
            <Summary label="Employer added" value={formatCurrency(normalized.employerDirectInvestments)} />
            <Summary label="Net stock awards" value={formatCurrency(normalized.stockAwardNetValue)} />
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-[#fbfcfa] p-4">
            <div>
              <p className="text-sm font-semibold text-[#10233f]">Validated coverage</p>
              <p className="mt-1 text-xs text-[#74808d]">
                {normalized.firstPayDate && normalized.lastPayDate
                  ? `${normalized.firstPayDate} through ${normalized.lastPayDate}`
                  : "Choose the generated payroll ledger to preview its coverage."}
              </p>
            </div>
            <Button disabled={!ready || submitting} onClick={() => void importPayroll()}>
              <BadgeDollarSign className="size-4" />
              {submitting ? "Importing…" : "Import payroll ledger"}
            </Button>
          </div>

          {payroll.imports.length ? (
            <div className="mt-4 overflow-hidden rounded-xl border">
              <div className="border-b bg-[#fbfcfa] px-4 py-3">
                <p className="text-sm font-semibold">Import history</p>
                <p className="mt-0.5 text-xs text-[#74808d]">Undo a batch without deleting statements shared by another import.</p>
              </div>
              <div className="divide-y">
                {payroll.imports.map((item) => (
                  <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                    <div>
                      <p className="text-xs font-semibold text-[#10233f]">{item.fileName}</p>
                      <p className="mt-1 text-[11px] text-[#74808d]">
                        {item.statementCount} statements · {item.firstPayDate || "—"} to {item.lastPayDate || "—"}
                      </p>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={deletingId === item.id}
                      onClick={() => void undoImport(item.id, item.fileName)}
                    >
                      <RotateCcw className="size-3.5" />
                      {deletingId === item.id ? "Undoing…" : "Undo import"}
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </Card>
  );
}

function Summary({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border bg-white p-3">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-[#7d8893]">{label}</p>
      <p className="mt-1 text-sm font-bold text-[#10233f]">{value}</p>
    </div>
  );
}

function Notice({ tone, children }: { tone: "error" | "success"; children: ReactNode }) {
  const Icon = tone === "error" ? TriangleAlert : CheckCircle2;
  return (
    <div className={`flex items-start gap-2 rounded-lg px-3 py-2.5 text-xs ${
      tone === "error" ? "bg-[#fff0f0] text-[#a33f48]" : "bg-[#edf7f2] text-[#168467]"
    }`}>
      <Icon className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </div>
  );
}
