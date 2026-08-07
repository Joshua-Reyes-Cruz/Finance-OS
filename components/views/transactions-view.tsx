"use client";

import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Download,
  RefreshCw,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { FinanceShell } from "@/components/finance-shell";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  useFinanceData,
  useTransactionDiagnostics,
  useTransactionsData,
  financeApiBase,
  financeApiEnabled,
} from "@/lib/use-finance-data";
import { cn, formatSignedCurrency } from "@/lib/utils";

export function TransactionsView() {
  const searchParams = useSearchParams();
  const { data, refetch: refetchFinanceData } = useFinanceData();
  const { data: transactions, isFetching, isError, refetch } = useTransactionsData();
  const {
    data: diagnostics,
    isFetching: diagnosticsFetching,
    isError: diagnosticsError,
    refetch: refetchDiagnostics,
  } = useTransactionDiagnostics();
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [refreshingHistory, setRefreshingHistory] = useState(false);
  const [search, setSearch] = useState(searchParams.get("q") ?? "");
  const [category, setCategory] = useState("All categories");
  const [account, setAccount] = useState("All accounts");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [minimumAmount, setMinimumAmount] = useState("");
  const [maximumAmount, setMaximumAmount] = useState("");
  const [postingStatus, setPostingStatus] = useState("All activity");
  const [showFilters, setShowFilters] = useState(false);

  const categories = ["All categories", ...Array.from(new Set(transactions.map((transaction) => transaction.category)))];
  const accounts = ["All accounts", ...Array.from(new Set(transactions.map((transaction) => transaction.account)))];
  const filtered = useMemo(
    () =>
      transactions.filter((transaction) => {
        const query = search.toLowerCase();
        const matchesSearch =
          !query ||
          transaction.merchant.toLowerCase().includes(query) ||
          transaction.category.toLowerCase().includes(query) ||
          transaction.account.toLowerCase().includes(query);
        const matchesCategory = category === "All categories" || transaction.category === category;
        const matchesAccount = account === "All accounts" || transaction.account === account;
        const transactionDate = new Date(`${transaction.isoDate ?? transaction.date}T12:00:00`);
        const matchesFrom =
          !fromDate || transactionDate >= new Date(`${fromDate}T00:00:00`);
        const matchesTo =
          !toDate || transactionDate <= new Date(`${toDate}T23:59:59`);
        const absoluteAmount = Math.abs(transaction.amount);
        const matchesMinimum =
          !minimumAmount || absoluteAmount >= Number(minimumAmount);
        const matchesMaximum =
          !maximumAmount || absoluteAmount <= Number(maximumAmount);
        const matchesPostingStatus =
          postingStatus === "All activity" ||
          (postingStatus === "Pending" && transaction.pending) ||
          (postingStatus === "Posted" && !transaction.pending);
        return (
          matchesSearch &&
          matchesCategory &&
          matchesAccount &&
          matchesFrom &&
          matchesTo &&
          matchesMinimum &&
          matchesMaximum &&
          matchesPostingStatus
        );
      }),
    [
      account,
      category,
      fromDate,
      maximumAmount,
      minimumAmount,
      postingStatus,
      search,
      toDate,
      transactions,
    ],
  );

  function clearFilters() {
    setCategory("All categories");
    setAccount("All accounts");
    setFromDate("");
    setToDate("");
    setMinimumAmount("");
    setMaximumAmount("");
    setPostingStatus("All activity");
  }

  async function syncNow() {
    if (!financeApiEnabled) return;
    setSyncMessage("Asking Plaid for new and historical transactions…");
    try {
      const response = await fetch(`${financeApiBase}/api/sync/plaid`, { method: "POST" });
      if (!response.ok) throw new Error();
      const result = await response.json() as {
        added: number;
        modified: number;
        failedInstitutions: number;
        attentionInstitutions: number;
        failures: Array<{ institution: string; code: string }>;
      };
      await Promise.all([refetch(), refetchDiagnostics(), refetchFinanceData()]);
      const attention = result.failedInstitutions + result.attentionInstitutions;
      setSyncMessage(
        attention
          ? `Sync finished · ${result.added} new · ${attention} institution${attention === 1 ? "" : "s"} need attention${result.failures[0] ? ` · ${result.failures[0].institution}: ${result.failures[0].code}` : ""}.`
          : `Sync complete · ${result.added} new · ${result.modified} updated.`,
      );
    } catch {
      setSyncMessage("Sync could not start. The pipeline report below preserves the institution-specific reason.");
    }
  }

  async function refreshHistory() {
    if (!financeApiEnabled) return;
    setRefreshingHistory(true);
    setSyncMessage("Asking Plaid to prepare a fresh transaction update…");
    try {
      const response = await fetch(`${financeApiBase}/api/transactions/refresh`, {
        method: "POST",
      });
      if (!response.ok) throw new Error();
      const result = await response.json() as {
        requested: number;
        failed: number;
        failures: Array<{ institution: string; code: string }>;
      };
      await refetchDiagnostics();
      setSyncMessage(
        result.failed
          ? `Refresh requested for ${result.requested} institution${result.requested === 1 ? "" : "s"}; ${result.failed} could not refresh${result.failures[0] ? ` · ${result.failures[0].institution}: ${result.failures[0].code}` : ""}.`
          : `Plaid refresh requested for ${result.requested} institution${result.requested === 1 ? "" : "s"}. Finance OS will retry automatically.`,
      );
    } catch {
      setSyncMessage("Plaid refresh was unavailable. Use the institution report below for the exact state.");
    } finally {
      setRefreshingHistory(false);
    }
  }

  function exportFilteredRows() {
    const escape = (value: string | number) =>
      `"${String(value).replaceAll('"', '""')}"`;
    const rows = [
      ["Merchant", "Category", "Account", "Date", "Amount", "Status"],
      ...filtered.map((transaction) => [
        transaction.merchant,
        transaction.category,
        transaction.account,
        transaction.date,
        transaction.amount,
        transaction.pending ? "Pending" : "Posted",
      ]),
    ];
    const csv = rows.map((row) => row.map(escape).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "finance-os-transactions.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <FinanceShell title="Transactions" description="Your searchable replacement for bank and credit-card statements.">
      <Card className="p-4">
        <div className="flex flex-col gap-3 lg:flex-row">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#7a8691]" />
            <Input
              className="pl-9"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search Chipotle, travel, Chase…"
            />
          </div>
          <select
            className="h-10 rounded-lg border bg-white px-3 text-sm text-[#10233f] focus:border-[#168467] focus:outline-none"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
            aria-label="Filter by category"
          >
            {categories.map((option) => <option key={option}>{option}</option>)}
          </select>
          <Button variant="outline" onClick={() => setShowFilters((value) => !value)}>
            <SlidersHorizontal className="size-4" />
            More filters
          </Button>
          <Button variant="outline" onClick={exportFilteredRows}>
            <Download className="size-4" />
            Export
          </Button>
          {financeApiEnabled ? (
            <>
              <Button variant="outline" onClick={refreshHistory} disabled={refreshingHistory}>
                <RefreshCw className={`size-4 ${refreshingHistory ? "animate-spin" : ""}`} />
                Refresh history
              </Button>
              <Button variant="outline" onClick={syncNow} disabled={isFetching}>
                <RefreshCw className={`size-4 ${isFetching ? "animate-spin" : ""}`} />
                Sync Plaid
              </Button>
            </>
          ) : null}
        </div>
        {syncMessage ? <p className="mt-3 text-xs font-medium text-[#526171]">{syncMessage}</p> : null}
        {showFilters ? (
          <div className="mt-4 grid gap-3 border-t pt-4 sm:grid-cols-2 xl:grid-cols-6">
            <label className="text-[11px] font-semibold text-[#71808e]">
              Account
              <select
                className="mt-1 h-10 w-full rounded-lg border bg-white px-3 text-sm font-normal text-[#10233f]"
                value={account}
                onChange={(event) => setAccount(event.target.value)}
              >
                {accounts.map((option) => <option key={option}>{option}</option>)}
              </select>
            </label>
            <label className="text-[11px] font-semibold text-[#71808e]">
              From
              <Input className="mt-1 font-normal" type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} />
            </label>
            <label className="text-[11px] font-semibold text-[#71808e]">
              To
              <Input className="mt-1 font-normal" type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} />
            </label>
            <label className="text-[11px] font-semibold text-[#71808e]">
              Min amount
              <Input className="mt-1 font-normal" type="number" min="0" step="0.01" placeholder="$0" value={minimumAmount} onChange={(event) => setMinimumAmount(event.target.value)} />
            </label>
            <label className="text-[11px] font-semibold text-[#71808e]">
              Max amount
              <Input className="mt-1 font-normal" type="number" min="0" step="0.01" placeholder="Any" value={maximumAmount} onChange={(event) => setMaximumAmount(event.target.value)} />
            </label>
            <label className="text-[11px] font-semibold text-[#71808e]">
              Status
              <select
                className="mt-1 h-10 w-full rounded-lg border bg-white px-3 text-sm font-normal text-[#10233f]"
                value={postingStatus}
                onChange={(event) => setPostingStatus(event.target.value)}
              >
                {["All activity", "Posted", "Pending"].map((option) => <option key={option}>{option}</option>)}
              </select>
            </label>
            <button
              className="flex items-center gap-1 text-left text-xs font-semibold text-[#168467] xl:col-span-6"
              onClick={clearFilters}
            >
              <X className="size-3.5" />
              Clear detailed filters
            </button>
          </div>
        ) : null}
      </Card>

      <Card className="mt-4 overflow-hidden p-0">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b bg-[#fbfcfa] px-5 py-4">
          <div>
            <div className="flex items-center gap-2">
              <Database className="size-5 text-[#168467]" />
              <h2 className="text-lg font-semibold">Transaction pipeline</h2>
            </div>
            <p className="mt-1 text-xs leading-5 text-[#74808d]">
              Plaid connection → local synchronization → local SQLite rows → this table. Each institution reports its own stopping point.
            </p>
          </div>
          <span className="rounded-full bg-[#edf4ee] px-3 py-1.5 text-xs font-semibold text-[#168467]">
            {diagnosticsFetching ? "Checking local data…" : `${(diagnostics?.storedTransactions ?? transactions.length).toLocaleString()} rows stored`}
          </span>
        </div>

        <div className="grid sm:grid-cols-2 xl:grid-cols-4">
          <PipelineMetric
            label="Stored locally"
            value={(diagnostics?.storedTransactions ?? transactions.length).toLocaleString()}
            detail={`${(diagnostics?.postedTransactions ?? transactions.filter((item) => !item.pending).length).toLocaleString()} posted · ${(diagnostics?.pendingTransactions ?? transactions.filter((item) => item.pending).length).toLocaleString()} pending`}
          />
          <PipelineMetric
            label="Oldest row"
            value={formatDiagnosticDate(diagnostics?.oldestDate)}
            detail={diagnostics?.newestDate ? `Newest ${formatDiagnosticDate(diagnostics.newestDate)}` : "No transaction dates stored"}
          />
          <PipelineMetric
            label="Institutions reporting"
            value={(diagnostics?.institutions.length ?? 0).toLocaleString()}
            detail={`${diagnostics?.institutions.filter((item) => item.source === "manual").length ?? 0} manual CSV source${diagnostics?.institutions.filter((item) => item.source === "manual").length === 1 ? "" : "s"}`}
          />
          <PipelineMetric
            label="Needs attention"
            value={(diagnostics?.institutions.filter((item) => !["ready", "manual"].includes(item.state)).length ?? 0).toLocaleString()}
            detail="Waiting, unsupported, or connection-specific"
          />
        </div>

        {diagnosticsError ? (
          <div className="border-t px-5 py-5 text-sm text-[#9f3f49]">
            The diagnostic endpoint could not be reached. Restart Finance OS from the updated repository.
          </div>
        ) : diagnostics?.institutions.length ? (
          <div className="divide-y border-t">
            {diagnostics.institutions.map((institution) => {
              const healthy = ["ready", "manual"].includes(institution.state);
              const waiting = ["waiting", "refreshing", "initializing"].includes(institution.state);
              const Icon = healthy ? CheckCircle2 : AlertTriangle;
              return (
                <div key={institution.id} className="grid gap-3 px-5 py-4 lg:grid-cols-[220px_170px_1fr] lg:items-start">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className={cn(
                      "grid size-9 shrink-0 place-items-center rounded-full",
                      healthy ? "bg-[#e3f1e8] text-[#168467]" : waiting ? "bg-[#fff4df] text-[#a46725]" : "bg-[#fff0f1] text-[#b44754]",
                    )}>
                      <Icon className="size-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{institution.institution}</p>
                      <p className="mt-0.5 text-[11px] text-[#74808d]">
                        {institution.accountCount} account{institution.accountCount === 1 ? "" : "s"} · {institution.source === "manual" ? "CSV import" : "Plaid"}
                      </p>
                    </div>
                  </div>
                  <div>
                    <span className={cn(
                      "rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide",
                      healthy ? "bg-[#edf4ee] text-[#168467]" : waiting ? "bg-[#fff4df] text-[#a46725]" : "bg-[#fff0f1] text-[#b44754]",
                    )}>
                      {transactionStateLabel(institution.state)}
                    </span>
                    <p className="mt-2 text-xs font-semibold text-[#10233f]">
                      {institution.transactionCount.toLocaleString()} rows
                    </p>
                    <p className="mt-1 text-[11px] leading-4 text-[#74808d]">
                      {institution.oldestDate
                        ? `${formatDiagnosticDate(institution.oldestDate)} – ${formatDiagnosticDate(institution.newestDate)}`
                        : "No dates stored"}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs leading-5 text-[#607080]">{institution.recommendedAction}</p>
                    <p className="mt-1 text-[11px] leading-4 text-[#74808d]">
                      Last local attempt: {formatDiagnosticTimestamp(institution.lastAttempt)} · Plaid last update: {formatDiagnosticTimestamp(institution.lastSuccessfulUpdate)}
                    </p>
                    <p className="mt-1 text-[11px] leading-4 text-[#74808d]">
                      Cursor: {institution.cursorPresent ? "saved" : "not created"} · Last run: {institution.lastSyncStatus?.replaceAll("_", " ") || (institution.source === "manual" ? "manual import" : "not recorded")}
                    </p>
                    {institution.errorCode ? (
                      <p className="mt-1 text-[11px] font-semibold text-[#9f3f49]">
                        Plaid code: {institution.errorCode}
                      </p>
                    ) : null}
                    {institution.error ? (
                      <p className="mt-1 text-[11px] leading-4 text-[#9f3f49]">
                        {institution.error}
                      </p>
                    ) : null}
                    {["unavailable", "investment_only"].includes(institution.state) ? (
                      <a
                        className="mt-2 inline-flex text-xs font-semibold text-[#168467] hover:underline"
                        href="/accounts?add=manual"
                      >
                        Add a manual institution in Accounts →
                      </a>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="border-t px-5 py-5 text-sm text-[#74808d]">
            No institution has supplied transaction data yet. Connect through Plaid or <a className="font-semibold text-[#168467] hover:underline" href="/accounts?add=manual">add a manual institution from Accounts</a>.
          </div>
        )}
      </Card>

      <Card className="mt-4 overflow-hidden">
        <div className="flex items-center justify-between border-b px-5 py-4">
          <p className="text-sm font-semibold">{filtered.length} transactions</p>
          <p className="text-xs text-[#788491]">Available data as of {data.asOf}</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="bg-[#fbfcfa] text-[11px] uppercase tracking-wide text-[#7d8893]">
              <tr>
                <th className="px-5 py-3 font-semibold">Merchant</th>
                <th className="px-5 py-3 font-semibold">Category</th>
                <th className="px-5 py-3 font-semibold">Account</th>
                <th className="px-5 py-3 font-semibold">Date</th>
                <th className="px-5 py-3 text-right font-semibold">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {filtered.map((transaction) => (
                <tr key={transaction.id} className="hover:bg-[#fbfcfa]">
                  <td className="px-5 py-4 font-semibold">
                    <span>{transaction.merchant}</span>
                    {transaction.source === "manual" ? (
                      <span className="ml-2 rounded-full bg-[#edf4ee] px-2 py-0.5 text-[10px] font-semibold text-[#168467]">
                        CSV
                      </span>
                    ) : null}
                    {transaction.pending ? (
                      <span className="ml-2 rounded-full bg-[#fff4df] px-2 py-0.5 text-[10px] font-semibold text-[#a46725]">
                        Pending
                      </span>
                    ) : null}
                  </td>
                  <td className="px-5 py-4 text-[#607080]">{transaction.category}</td>
                  <td className="px-5 py-4 text-[#607080]">{transaction.account}</td>
                  <td className="px-5 py-4 text-[#607080]">{transaction.date}</td>
                  <td
                    className={cn(
                      "px-5 py-4 text-right font-semibold",
                      transaction.amount > 0 ? "text-[#168467]" : "text-[#10233f]",
                    )}
                  >
                    {formatSignedCurrency(transaction.amount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {isError ? (
            <div className="px-5 py-16 text-center">
              <p className="font-semibold">The transaction API could not be reached</p>
              <p className="mt-1 text-sm text-[#73808d]">Keep the local API window open, then try Sync Plaid again.</p>
            </div>
          ) : filtered.length === 0 ? (
            <div className="px-5 py-16 text-center">
              <p className="font-semibold">{transactions.length ? "No matching transactions" : "No transactions have arrived yet"}</p>
              <p className="mt-1 text-sm text-[#73808d]">
                {transactions.length
                  ? "Try another merchant, category, account, date, or amount filter."
                  : "Check the transaction pipeline above. It will tell you whether Plaid is still preparing history, needs the connection repaired, or does not support this account."}
              </p>
            </div>
          ) : null}
        </div>
      </Card>
    </FinanceShell>
  );
}

function PipelineMetric({
  label,
  value,
  detail,
}: {
  label: string;
  value: string;
  detail: string;
}) {
  return (
    <div className="border-b px-5 py-4 sm:border-r xl:border-b-0 last:border-r-0">
      <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#7d8893]">{label}</p>
      <p className="mt-1 text-xl font-semibold text-[#10233f]">{value}</p>
      <p className="mt-1 text-xs leading-5 text-[#74808d]">{detail}</p>
    </div>
  );
}

function formatDiagnosticDate(value: string | null | undefined) {
  if (!value) return "No data";
  const date = new Date(`${value.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

function formatDiagnosticTimestamp(value: string | null | undefined) {
  if (!value) return "not reported";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function transactionStateLabel(state: string) {
  return {
    ready: "Ready",
    ready_stale: "Ready · stale",
    ready_empty: "Ready · empty",
    waiting: "Preparing history",
    refreshing: "Refreshing",
    needs_attention: "Reconnect needed",
    unavailable: "Not supported",
    investment_only: "Investment activity",
    error: "Sync error",
    not_started: "Not started",
    initializing: "Initializing",
    manual: "Manual CSV",
  }[state] ?? state.replaceAll("_", " ");
}
