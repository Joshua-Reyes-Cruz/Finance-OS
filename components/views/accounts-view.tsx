"use client";

import { Building2, CreditCard, Landmark, RefreshCw, TrendingUp } from "lucide-react";
import { FinanceShell } from "@/components/finance-shell";
import { Card } from "@/components/ui/card";
import { useFinanceData } from "@/lib/use-finance-data";
import { cn, formatCurrency } from "@/lib/utils";

const accountTypeIcon = (type: string) =>
  type === "Credit card" ? CreditCard : ["Brokerage", "401(k)", "HSA", "Roth IRA"].includes(type) ? TrendingUp : Landmark;

export function AccountsView() {
  const { data } = useFinanceData();
  const institutions = Array.from(new Set(data.accounts.map((account) => account.institution)));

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
