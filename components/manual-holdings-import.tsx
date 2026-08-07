"use client";

import {
  AlertTriangle,
  BriefcaseBusiness,
  CheckCircle2,
  FileUp,
  ShieldCheck,
  TrendingUp,
} from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  detectHoldingsCsvMapping,
  normalizeHoldingsCsv,
  parseCsv,
  type CsvRecord,
  type HoldingsCsvColumnMapping,
} from "@/lib/csv-import";
import { financeApiBase, financeApiEnabled } from "@/lib/use-finance-data";
import { formatCurrency } from "@/lib/utils";

type ManualHoldingsImportProps = {
  onImported: () => Promise<void> | void;
};

type HoldingsImportResult = {
  batchId: string;
  institution: string;
  snapshotDate: string;
  accountCount: number;
  holdingCount: number;
  totalBalance: number;
  accounts: Array<{
    id: string;
    name: string;
    mask: string | null;
    type: string;
    balance: number;
    holdings: number;
    current: boolean;
  }>;
};

const emptyMapping: HoldingsCsvColumnMapping = {
  asOfDate: "",
  institution: "",
  accountName: "",
  accountMask: "",
  accountType: "",
  positionType: "",
  symbol: "",
  description: "",
  quantity: "",
  price: "",
  marketValue: "",
  costBasis: "",
  totalGain: "",
  gainPercent: "",
};

export function ManualHoldingsImport({ onImported }: ManualHoldingsImportProps) {
  const [institutionName, setInstitutionName] = useState("Fidelity");
  const [snapshotDate, setSnapshotDate] = useState("");
  const [fileName, setFileName] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [records, setRecords] = useState<CsvRecord[]>([]);
  const [mapping, setMapping] = useState<HoldingsCsvColumnMapping>(emptyMapping);
  const [fileError, setFileError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [result, setResult] = useState<HoldingsImportResult | null>(null);

  const normalized = useMemo(
    () =>
      normalizeHoldingsCsv(records, mapping, {
        institutionName,
        snapshotDate,
      }),
    [institutionName, mapping, records, snapshotDate],
  );
  const ready = Boolean(
    normalized.institutionName &&
      normalized.snapshotDate &&
      normalized.accounts.length &&
      normalized.holdingCount &&
      mapping.accountName &&
      mapping.marketValue &&
      (mapping.symbol || mapping.description) &&
      normalized.errors.length === 0 &&
      normalized.warnings.length === 0,
  );

  async function chooseFile(file: File | undefined) {
    setFileError(null);
    setSubmitError(null);
    setResult(null);
    if (!file) return;
    if (file.size > 10_000_000) {
      setFileError("Choose a CSV smaller than 10 MB.");
      return;
    }
    try {
      const parsed = parseCsv(await file.text());
      const detected = detectHoldingsCsvMapping(parsed.headers);
      setFileName(file.name);
      setHeaders(parsed.headers);
      setRecords(parsed.records);
      setMapping(detected);
    } catch (error) {
      setFileName("");
      setHeaders([]);
      setRecords([]);
      setMapping(emptyMapping);
      setFileError(error instanceof Error ? error.message : "The holdings CSV could not be read.");
    }
  }

  async function importSnapshot() {
    if (!financeApiEnabled || !ready) return;
    setSubmitting(true);
    setSubmitError(null);
    setResult(null);
    try {
      const response = await fetch(`${financeApiBase}/api/manual/holdings/import`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          institutionName: normalized.institutionName,
          snapshotDate: normalized.snapshotDate,
          fileName,
          accounts: normalized.accounts,
        }),
      });
      const body = (await response.json()) as HoldingsImportResult & { title?: string };
      if (!response.ok) throw new Error(body.title || "The holdings snapshot could not be imported.");
      setResult(body);
      await onImported();
    } catch (error) {
      setSubmitError(
        error instanceof Error ? error.message : "The holdings snapshot could not be imported.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card className="mt-4 overflow-hidden border-[#afc9d8] p-0">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b bg-[#f2f7fa] px-5 py-4">
        <div>
          <div className="flex items-center gap-2 text-[#2d6f9f]">
            <BriefcaseBusiness className="size-5" />
            <h2 className="text-lg font-semibold text-[#10233f]">Import an investment holdings snapshot</h2>
          </div>
          <p className="mt-1 max-w-3xl text-xs leading-5 text-[#647383]">
            For Fidelity NetBenefits and other institutions without a live connection. One file can create multiple accounts, replace their current holdings, and preserve the dated snapshot for future comparisons.
          </p>
        </div>
        <span className="rounded-full border border-[#c3d7e3] bg-white px-3 py-1.5 text-xs font-semibold text-[#2d6f9f]">
          Holdings—not transactions
        </span>
      </div>

      <div className="grid gap-5 p-5 xl:grid-cols-[.75fr_1.25fr]">
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Fallback institution">
              <Input
                value={institutionName}
                onChange={(event) => setInstitutionName(event.target.value)}
                placeholder="Fidelity"
              />
            </Field>
            <Field label="Fallback snapshot date">
              <Input
                type="date"
                value={snapshotDate}
                onChange={(event) => setSnapshotDate(event.target.value)}
              />
            </Field>
          </div>

          <label className="block rounded-xl border border-dashed border-[#aebbc3] bg-[#fbfcfd] p-5 text-center">
            <FileUp className="mx-auto size-6 text-[#2d6f9f]" />
            <span className="mt-2 block text-sm font-semibold text-[#10233f]">
              {fileName || "Choose a Fidelity or brokerage positions CSV"}
            </span>
            <span className="mt-1 block text-xs text-[#74808d]">
              The original file is read in your browser and is not retained
            </span>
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
              <TrendingUp className="size-4 text-[#168467]" />
              Snapshot contribution logic
            </div>
            <p className="mt-2 text-xs leading-5 text-[#6d7986]">
              The first upload establishes a baseline. Later dated snapshots estimate payroll-direct 401(k), HSA, and ESPP additions from cost-basis changes. Market-value growth is never counted as income or contributions.
            </p>
          </div>

          <div className="rounded-xl border bg-[#fbfcfa] p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#10233f]">
              <ShieldCheck className="size-4 text-[#168467]" />
              Local privacy boundary
            </div>
            <p className="mt-2 text-xs leading-5 text-[#6d7986]">
              Normalized holdings and dated snapshots stay in your local Finance OS vault. Nothing is uploaded to GitHub, Plaid, or the hosted demo.
            </p>
          </div>
        </div>

        <div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <ColumnSelect label="Snapshot date" value={mapping.asOfDate} headers={headers} onChange={(value) => setMapping((current) => ({ ...current, asOfDate: value }))} optional />
            <ColumnSelect label="Institution" value={mapping.institution} headers={headers} onChange={(value) => setMapping((current) => ({ ...current, institution: value }))} optional />
            <ColumnSelect label="Account name" value={mapping.accountName} headers={headers} onChange={(value) => setMapping((current) => ({ ...current, accountName: value }))} />
            <ColumnSelect label="Account mask" value={mapping.accountMask} headers={headers} onChange={(value) => setMapping((current) => ({ ...current, accountMask: value }))} optional />
            <ColumnSelect label="Account type" value={mapping.accountType} headers={headers} onChange={(value) => setMapping((current) => ({ ...current, accountType: value }))} optional />
            <ColumnSelect label="Position type" value={mapping.positionType} headers={headers} onChange={(value) => setMapping((current) => ({ ...current, positionType: value }))} optional />
            <ColumnSelect label="Symbol" value={mapping.symbol} headers={headers} onChange={(value) => setMapping((current) => ({ ...current, symbol: value }))} optional />
            <ColumnSelect label="Description" value={mapping.description} headers={headers} onChange={(value) => setMapping((current) => ({ ...current, description: value }))} optional />
            <ColumnSelect label="Market value" value={mapping.marketValue} headers={headers} onChange={(value) => setMapping((current) => ({ ...current, marketValue: value }))} />
            <ColumnSelect label="Quantity" value={mapping.quantity} headers={headers} onChange={(value) => setMapping((current) => ({ ...current, quantity: value }))} optional />
            <ColumnSelect label="Price" value={mapping.price} headers={headers} onChange={(value) => setMapping((current) => ({ ...current, price: value }))} optional />
            <ColumnSelect label="Cost basis" value={mapping.costBasis} headers={headers} onChange={(value) => setMapping((current) => ({ ...current, costBasis: value }))} optional />
            <ColumnSelect label="Total gain" value={mapping.totalGain} headers={headers} onChange={(value) => setMapping((current) => ({ ...current, totalGain: value }))} optional />
            <ColumnSelect label="Gain %" value={mapping.gainPercent} headers={headers} onChange={(value) => setMapping((current) => ({ ...current, gainPercent: value }))} optional />
          </div>

          <div className="mt-4 grid gap-2 sm:grid-cols-3">
            <Summary label="Accounts detected" value={normalized.accounts.length.toLocaleString()} />
            <Summary label="Holdings detected" value={normalized.holdingCount.toLocaleString()} />
            <Summary label="Portfolio balance" value={formatCurrency(normalized.totalBalance)} />
          </div>

          <div className="mt-4 overflow-hidden rounded-xl border">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-[#fbfcfa] px-4 py-3">
              <div>
                <p className="text-sm font-semibold">Account preview</p>
                <p className="mt-0.5 text-xs text-[#74808d]">
                  {normalized.institutionName || "Choose column mappings"} · {normalized.snapshotDate || "snapshot date required"}
                </p>
              </div>
              {normalized.errors.length || normalized.warnings.length ? (
                <span className="rounded-full bg-[#fff4df] px-2.5 py-1 text-[10px] font-semibold text-[#a46725]">
                  {normalized.errors[0]?.message || normalized.warnings[0]}
                </span>
              ) : null}
            </div>
            <div className="max-h-72 overflow-auto">
              <table className="w-full min-w-[640px] text-left text-xs">
                <thead className="sticky top-0 bg-white text-[10px] uppercase tracking-wide text-[#7d8893]">
                  <tr>
                    <th className="px-4 py-2">Account</th>
                    <th className="px-4 py-2">Type</th>
                    <th className="px-4 py-2 text-right">Holdings</th>
                    <th className="px-4 py-2 text-right">Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {normalized.accounts.map((account) => (
                    <tr key={`${account.name}-${account.mask}`}>
                      <td className="px-4 py-2.5 font-semibold">
                        {account.name}
                        <span className="ml-2 font-normal text-[#74808d]">•••• {account.mask || "—"}</span>
                      </td>
                      <td className="px-4 py-2.5 text-[#607080]">{account.type}</td>
                      <td className="px-4 py-2.5 text-right">{account.holdings.length}</td>
                      <td className="px-4 py-2.5 text-right font-semibold">{formatCurrency(account.balance)}</td>
                    </tr>
                  ))}
                  {!normalized.accounts.length ? (
                    <tr>
                      <td className="px-4 py-10 text-center text-[#74808d]" colSpan={4}>
                        Choose a positions CSV to preview the accounts Finance OS will create.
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
                Imported {result.holdingCount.toLocaleString()} holdings across {result.accountCount.toLocaleString()} accounts · {formatCurrency(result.totalBalance)} as of {result.snapshotDate}.
              </Notice>
            </div>
          ) : null}

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="max-w-xl text-xs leading-5 text-[#74808d]">
              Importing an older dated snapshot adds history without replacing a newer current balance.
            </p>
            <Button onClick={() => void importSnapshot()} disabled={!financeApiEnabled || !ready || submitting}>
              {submitting ? "Importing…" : `Import ${normalized.holdingCount.toLocaleString()} holdings`}
            </Button>
          </div>
          {!financeApiEnabled ? (
            <p className="mt-2 text-right text-xs font-medium text-[#a46725]">
              Holdings import is available only in your local Finance OS application.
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
        {headers.map((header) => <option key={header}>{header}</option>)}
      </select>
    </Field>
  );
}

function Summary({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border bg-[#fbfcfa] px-4 py-3">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-[#7a8793]">{label}</p>
      <p className="mt-1 text-lg font-bold text-[#10233f]">{value}</p>
    </div>
  );
}

function Notice({ tone, children }: { tone: "error" | "success"; children: ReactNode }) {
  const Icon = tone === "error" ? AlertTriangle : CheckCircle2;
  return (
    <div className={`flex items-start gap-2 rounded-lg px-3 py-2.5 text-xs ${
      tone === "error" ? "bg-[#fff2e7] text-[#9a5b24]" : "bg-[#edf7f2] text-[#167259]"
    }`}>
      <Icon className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </div>
  );
}
