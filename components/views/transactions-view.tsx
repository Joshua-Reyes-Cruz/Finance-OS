"use client";

import { Download, RefreshCw, Search, SlidersHorizontal, X } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { FinanceShell } from "@/components/finance-shell";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  useFinanceData,
  useTransactionsData,
  financeApiBase,
  financeApiEnabled,
} from "@/lib/use-finance-data";
import { cn, formatSignedCurrency } from "@/lib/utils";

export function TransactionsView() {
  const searchParams = useSearchParams();
  const { data } = useFinanceData();
  const { data: transactions, isFetching, isError, refetch } = useTransactionsData();
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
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
      const result = await response.json() as { added: number; modified: number };
      await refetch();
      setSyncMessage(`Sync complete · ${result.added} new · ${result.modified} updated.`);
    } catch {
      setSyncMessage("Sync failed. Check the local API window for Plaid's message.");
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
            <Button variant="outline" onClick={syncNow} disabled={isFetching}>
              <RefreshCw className={`size-4 ${isFetching ? "animate-spin" : ""}`} />
              Sync Plaid
            </Button>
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
              <p className="mt-1 text-sm text-[#73808d]">{transactions.length ? "Try another merchant or category." : "Plaid builds initial history asynchronously. Click Sync Plaid again after a short wait."}</p>
            </div>
          ) : null}
        </div>
      </Card>
    </FinanceShell>
  );
}
