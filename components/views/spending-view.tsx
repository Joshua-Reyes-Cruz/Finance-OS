"use client";

import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { CashFlowChart, SpendingBarChart } from "@/components/charts";
import { FinanceShell } from "@/components/finance-shell";
import { Card } from "@/components/ui/card";
import { useFinanceData } from "@/lib/use-finance-data";
import { formatCurrency } from "@/lib/utils";

export function SpendingView() {
  const { data } = useFinanceData();
  const spending = data.metrics.find((metric) => metric.id === "spending")?.value ?? 0;
  const largest = data.transactions
    .filter((transaction) => transaction.amount < 0)
    .sort((a, b) => a.amount - b.amount)
    .slice(0, 5);

  return (
    <FinanceShell title="Spending" description="The patterns behind this month’s $5,240 of outflow.">
      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="p-5">
          <p className="text-xs font-medium text-[#71808e]">This month</p>
          <p className="mt-2 text-3xl font-bold">{formatCurrency(spending)}</p>
          <p className="mt-2 flex items-center text-xs font-semibold text-[#168467]">
            <ArrowDownRight className="mr-1 size-4" /> 1.7% below last month
          </p>
        </Card>
        <Card className="p-5">
          <p className="text-xs font-medium text-[#71808e]">Daily average</p>
          <p className="mt-2 text-3xl font-bold">{formatCurrency(spending / 28)}</p>
          <p className="mt-2 text-xs text-[#7b8792]">Across all posted transactions</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs font-medium text-[#71808e]">Largest category</p>
          <p className="mt-2 text-3xl font-bold">Housing</p>
          <p className="mt-2 flex items-center text-xs font-semibold text-[#c87a2e]">
            <ArrowUpRight className="mr-1 size-4" /> 42% of monthly outflow
          </p>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[1.2fr_.8fr]">
        <Card className="p-5">
          <h2 className="text-lg font-semibold">Category breakdown</h2>
          <p className="mt-1 text-xs text-[#7b8792]">Click a category to drill into its transactions</p>
          <div className="mt-4">
            <SpendingBarChart data={data.categories} />
          </div>
        </Card>
        <Card className="p-5">
          <h2 className="text-lg font-semibold">Month-over-month</h2>
          <p className="mt-1 text-xs text-[#7b8792]">Income compared with total spending</p>
          <CashFlowChart data={data.cashFlow} />
        </Card>
      </div>

      <Card className="mt-4 overflow-hidden">
        <div className="border-b px-5 py-4">
          <h2 className="text-lg font-semibold">Largest purchases this month</h2>
        </div>
        <div className="divide-y">
          {largest.map((transaction, index) => (
            <div key={transaction.id} className="flex items-center gap-4 px-5 py-4">
              <span className="grid size-8 place-items-center rounded-full bg-[#edf4ee] text-xs font-bold text-[#168467]">
                {index + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{transaction.merchant}</p>
                <p className="mt-0.5 text-xs text-[#7b8792]">{transaction.category} · {transaction.date}</p>
              </div>
              <p className="font-semibold">{formatCurrency(Math.abs(transaction.amount), { minimumFractionDigits: 2 })}</p>
            </div>
          ))}
        </div>
      </Card>
    </FinanceShell>
  );
}
