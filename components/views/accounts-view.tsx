"use client";

import { useQueryClient } from "@tanstack/react-query";
import {
  Building2,
  CreditCard,
  FileUp,
  Landmark,
  RefreshCw,
  Trash2,
  TrendingUp,
} from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { FinanceShell } from "@/components/finance-shell";
import { ManualCsvImport } from "@/components/manual-csv-import";
import { ManualHoldingsImport } from "@/components/manual-holdings-import";
import { PlaidConnectButton } from "@/components/plaid-connect-button";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  financeApiBase,
  invalidateAllFinanceData,
  useFinanceData,
} from "@/lib/use-finance-data";
import { cn, formatCurrency } from "@/lib/utils";

const accountTypeIcon = (type: string) =>
  type === "Credit card" ? CreditCard : ["Brokerage", "401(k)", "HSA", "Roth IRA"].includes(type) ? TrendingUp : Landmark;

export function AccountsView() {
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { data } = useFinanceData();
  const [showManualImport, setShowManualImport] = useState(
    ["manual", "holdings"].includes(searchParams.get("add") || ""),
  );
  const [manualMode, setManualMode] = useState<"transactions" | "holdings">(
    searchParams.get("add") === "holdings" ? "holdings" : "transactions",
  );
  const [deletingAccount, setDeletingAccount] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const institutions = Array.from(new Set(data.accounts.map((account) => account.institution)));

  async function refreshFinanceData() {
    await invalidateAllFinanceData(queryClient);
  }

  async function deleteManualAccount(accountId: string, accountName: string) {
    const confirmed = window.confirm(
      `Delete ${accountName}? This removes its manually imported transactions, holdings, and snapshots from this local Finance OS vault. Plaid accounts are never affected.`,
    );
    if (!confirmed) return;
    setDeletingAccount(accountId);
    setDeleteError(null);
    try {
      const response = await fetch(
        `${financeApiBase}/api/manual/accounts/${encodeURIComponent(accountId)}`,
        { method: "DELETE", headers: { Accept: "application/json" } },
      );
      const body = (await response.json()) as { title?: string };
      if (!response.ok) throw new Error(body.title || "The manual account could not be deleted.");
      await refreshFinanceData();
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : "The manual account could not be deleted.");
    } finally {
      setDeletingAccount(null);
    }
  }

  return (
    <FinanceShell title="Accounts" description="Every connected account, balance, and sync status in one place.">
      <div className="grid gap-4 sm:grid-cols-3">
        {[
          ["Institutions", institutions.length],
          ["Connected accounts", data.accounts.length],
          ["Synced today", data.accounts.filter((account) => account.lastSync !== "Yesterday").length],
        ].map(([label, value]) => (
          <Card key={label} className="p-5">
            <p className="text-xs font-medium text-[#71808e]">{label}</p>
            <p className="mt-2 text-3xl font-bold">{value}</p>
          </Card>
        ))}
      </div>

      <Card className="mt-4 flex flex-col gap-4 p-5 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-lg font-semibold">Add or update an institution</h2>
          <p className="mt-1 max-w-2xl text-xs leading-5 text-[#71808e]">
            Use Plaid for bank accounts or a separate investment-only connection. If an institution is unsupported, create a manual account from its CSV statement or holdings snapshot.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <PlaidConnectButton />
          <PlaidConnectButton mode="investments" />
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowManualImport((value) => !value)}
          >
            <FileUp className="size-4" />
            {showManualImport ? "Close manual setup" : "Add manual institution"}
          </Button>
        </div>
      </Card>

      {showManualImport ? (
        <>
          <Card className="mt-4 flex flex-wrap gap-2 p-2">
            <Button
              variant={manualMode === "transactions" ? "default" : "outline"}
              size="sm"
              onClick={() => setManualMode("transactions")}
            >
              Bank transactions
            </Button>
            <Button
              variant={manualMode === "holdings" ? "default" : "outline"}
              size="sm"
              onClick={() => setManualMode("holdings")}
            >
              Investment holdings snapshot
            </Button>
          </Card>
          {manualMode === "transactions" ? (
            <ManualCsvImport onImported={refreshFinanceData} />
          ) : (
            <ManualHoldingsImport onImported={refreshFinanceData} />
          )}
        </>
      ) : null}

      {deleteError ? (
        <div className="mt-4 rounded-lg bg-[#fff2e7] px-4 py-3 text-xs font-medium text-[#9a5b24]">
          {deleteError}
        </div>
      ) : null}

      <div className="mt-5 space-y-5">
        {institutions.map((institution) => (
          <section key={institution}>
            <div className="mb-3 flex items-center gap-2">
              <div className="grid size-8 place-items-center rounded-lg bg-[#edf4ee] text-[#168467]">
                <Building2 className="size-4" />
              </div>
              <h2 className="text-lg font-semibold">{institution}</h2>
            </div>
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {data.accounts
                .filter((account) => account.institution === institution)
                .map((account) => {
                  const Icon = accountTypeIcon(account.type);
                  const debt = account.type === "Credit card";
                  const utilization =
                    debt && account.creditLimit
                      ? (account.balance / account.creditLimit) * 100
                      : 0;
                  return (
                    <Card key={account.id} className="p-5 transition hover:border-[#bfc8c6]">
                      <div className="flex items-start justify-between">
                        <div className="grid size-10 place-items-center rounded-full bg-[#f1f3ef] text-[#526171]">
                          <Icon className="size-5" />
                        </div>
                        <span className="rounded-full bg-[#edf4ee] px-2.5 py-1 text-[11px] font-semibold text-[#168467]">
                          {account.type}
                        </span>
                      </div>
                      <p className="mt-5 text-sm font-semibold">{account.name}</p>
                      <p className="mt-1 text-xs text-[#788491]">•••• {account.mask}</p>
                      <p className={cn("mt-4 text-3xl font-bold", debt && "text-[#c84c58]")}>
                        {formatCurrency(account.balance)}
                      </p>
                      {account.source === "manual" ? (
                        <Button
                          className="mt-4 w-full"
                          variant="outline"
                          size="sm"
                          disabled={deletingAccount === account.id}
                          onClick={() => void deleteManualAccount(account.id, account.name)}
                        >
                          <Trash2 className="size-4" />
                          {deletingAccount === account.id ? "Deleting…" : "Delete local account"}
                        </Button>
                      ) : null}
                      {debt && account.creditLimit ? (
                        <div className="mt-3">
                          <div className="flex items-center justify-between text-[11px] text-[#7d8894]">
                            <span>{utilization.toFixed(1)}% utilization</span>
                            <span>{formatCurrency(account.creditLimit)} limit</span>
                          </div>
                          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#edf0ef]">
                            <div
                              className={cn(
                                "h-full rounded-full",
                                utilization > 30 ? "bg-[#c87a2e]" : "bg-[#168467]",
                              )}
                              style={{ width: `${Math.min(utilization, 100)}%` }}
                            />
                          </div>
                        </div>
                      ) : typeof account.availableBalance === "number" ? (
                        <p className="mt-2 text-[11px] text-[#7d8894]">
                          {formatCurrency(account.availableBalance)} available
                        </p>
                      ) : null}
                      <div className="mt-4 flex items-center gap-2 border-t pt-3 text-[11px] text-[#7d8894]">
                        <RefreshCw className="size-3.5 text-[#168467]" />
                        Last synced {account.lastSync}
                      </div>
                    </Card>
                  );
                })}
            </div>
          </section>
        ))}
      </div>
    </FinanceShell>
  );
}
