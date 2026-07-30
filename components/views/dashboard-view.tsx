"use client";

import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Banknote,
  CreditCard,
  Landmark,
  PiggyBank,
  ReceiptText,
  ShieldCheck,
  Target,
  TrendingUp,
} from "lucide-react";
import {
  CashFlowChart,
  CashForecastChart,
  NetWorthChart,
  SpendingDonut,
} from "@/components/charts";
import { FinanceShell } from "@/components/finance-shell";
import { Card } from "@/components/ui/card";
import { useFinanceData } from "@/lib/use-finance-data";
import { cn, formatCurrency, formatSignedCurrency } from "@/lib/utils";

const metricIcons = [PiggyBank, Landmark, TrendingUp, CreditCard, Banknote, ReceiptText];

export function DashboardView() {
  const { data } = useFinanceData();
  const income = data.metrics.find((metric) => metric.id === "income")?.value ?? 0;
  const spending = data.metrics.find((metric) => metric.id === "spending")?.value ?? 0;
  const recent = data.transactions.slice(0, 6);
  const netWorthHistory = data.netWorthHistory ?? [];
  const firstNetWorth = netWorthHistory[0]?.netWorth ?? 0;
  const latestNetWorth =
    netWorthHistory.at(-1)?.netWorth ??
    data.metrics.find((metric) => metric.id === "net-worth")?.value ??
    0;
  const netWorthGrowth = latestNetWorth - firstNetWorth;
  const forecast = data.cashForecast ?? [];
  const lowestForecast = forecast.length
    ? Math.min(...forecast.map((point) => point.balance))
    : 0;

  return (
    <FinanceShell
      title="Good morning, Joshua"
      description="See clearly. Decide confidently. Act early."
    >
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        {data.metrics.map((metric, index) => {
          const Icon = metricIcons[index];
          const lowerIsBetter =
            metric.id === "credit-cards" || metric.id === "spending";
          const favorable = lowerIsBetter ? metric.change < 0 : metric.change > 0;
          return (
            <Card key={metric.id} className="p-4 transition hover:border-[#bfc8c6]">
              <div className="flex items-start justify-between gap-3">
                <div className="grid size-9 place-items-center rounded-full bg-[#edf4ee] text-[#168467]">
                  <Icon className="size-[18px]" />
                </div>
                <span
                  className={cn(
                    "inline-flex items-center text-xs font-semibold",
                    favorable ? "text-[#168467]" : "text-[#c84c58]",
                  )}
                >
                  {metric.change >= 0 ? (
                    <ArrowUpRight className="mr-0.5 size-3.5" />
                  ) : (
                    <ArrowDownRight className="mr-0.5 size-3.5" />
                  )}
                  {Math.abs(metric.change).toFixed(2)}%
                </span>
              </div>
              <p className="mt-5 text-xs font-medium text-[#6e7a89]">{metric.label}</p>
              <p className="mt-1 text-[27px] font-bold tracking-[-0.035em] text-[#10233f]">
                {formatCurrency(metric.value)}
              </p>
              <p className="mt-1 text-[11px] text-[#8a949f]">vs. last month</p>
            </Card>
          );
        })}
      </section>

      <section className="mt-4 grid gap-4 xl:grid-cols-[1.55fr_.75fr]">
        <Card className="min-w-0 p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <TrendingUp className="size-5 text-[#168467]" />
                <h2 className="text-lg font-semibold">Net worth trajectory</h2>
              </div>
              <p className="mt-1 text-xs text-[#7a8591]">
                Assets, liabilities, and the value you are building over time
              </p>
            </div>
            <div className="rounded-lg bg-[#edf4ee] px-3 py-2 text-right">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#5e796e]">
                12-month progress
              </p>
              <p className="mt-0.5 text-lg font-bold text-[#168467]">
                +{formatCurrency(netWorthGrowth)}
              </p>
            </div>
          </div>
          <NetWorthChart data={netWorthHistory} />
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t pt-3 text-[11px] font-medium text-[#687583]">
            <span className="flex items-center gap-2">
              <span className="size-2 rounded-full bg-[#168467]" />
              Net worth
            </span>
            <span className="flex items-center gap-2">
              <span className="size-2 rounded-full bg-[#10233f]" />
              Assets
            </span>
            <span className="flex items-center gap-2">
              <span className="h-0.5 w-3 bg-[#c84c58]" />
              Liabilities
            </span>
            <span className="ml-auto text-[#8a949f]">
              Live history begins when local account snapshots start
            </span>
          </div>
        </Card>

        <Card className="min-w-0 p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <ShieldCheck className="size-5 text-[#2d6f9f]" />
                <h2 className="text-lg font-semibold">30-day cash outlook</h2>
              </div>
              <p className="mt-1 text-xs text-[#7a8591]">
                Expected income, recurring charges, and normal spending
              </p>
            </div>
          </div>
          <CashForecastChart data={forecast} />
          <div className="grid grid-cols-2 gap-3 border-t pt-4">
            <div>
              <p className="text-[11px] font-medium text-[#7a8591]">Lowest expected</p>
              <p className="mt-1 text-lg font-bold">{formatCurrency(lowestForecast)}</p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-[#7a8591]">Safety floor</p>
              <p className="mt-1 text-lg font-bold">{formatCurrency(data.profile?.checkingFloor ?? 2000)}</p>
            </div>
          </div>
          <a
            href="/planning"
            className="mt-4 flex items-center justify-between rounded-lg bg-[#10233f] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#1c3557]"
          >
            Model a decision
            <Target className="size-4 text-[#8ed9bc]" />
          </a>
        </Card>
      </section>

      <section className="mt-4 grid gap-4 xl:grid-cols-[1.65fr_1fr]">
        <Card className="min-w-0 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold">Cash flow</h2>
              <p className="mt-1 text-xs text-[#7a8591]">Income and spending over six months</p>
            </div>
            <div className="flex items-center gap-4 text-xs font-medium text-[#687583]">
              <span className="flex items-center gap-2">
                <span className="size-2 rounded-full bg-[#10233f]" />
                Income
              </span>
              <span className="flex items-center gap-2">
                <span className="size-2 rounded-full bg-[#168467]" />
                Spending
              </span>
            </div>
          </div>
          <CashFlowChart data={data.cashFlow} />
          <div className="grid grid-cols-2 gap-3 rounded-lg border bg-[#fbfcfa] p-3 sm:grid-cols-4">
            {[
              ["Income", income],
              ["Spending", spending],
              ["Net cash flow", income - spending],
              ["Savings rate", `${(((income - spending) / income) * 100).toFixed(1)}%`],
            ].map(([label, value]) => (
              <div key={label} className="border-r last:border-0">
                <p className="text-[11px] font-medium text-[#7a8591]">{label}</p>
                <p className="mt-1 text-base font-bold text-[#10233f]">
                  {typeof value === "number" ? formatCurrency(value) : value}
                </p>
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold">Spending by category</h2>
              <p className="mt-1 text-xs text-[#7a8591]">Where your money went this month</p>
            </div>
            <a href="/spending" className="text-xs font-semibold text-[#168467]">
              View all
            </a>
          </div>
          <SpendingDonut data={data.categories} total={spending} />
          <div className="space-y-2">
            {data.categories.slice(0, 5).map((category) => (
              <div key={category.name} className="flex items-center gap-3 text-xs">
                <span className="size-2 rounded-full" style={{ backgroundColor: category.color }} />
                <span className="flex-1 font-medium text-[#526171]">{category.name}</span>
                <span className="font-semibold text-[#10233f]">{formatCurrency(category.amount)}</span>
                <span className="w-8 text-right text-[#8a949f]">
                  {Math.round((category.amount / spending) * 100)}%
                </span>
              </div>
            ))}
          </div>
        </Card>
      </section>

      <section className="mt-4 grid gap-4 xl:grid-cols-[1.35fr_.65fr]">
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b px-5 py-4">
            <div>
              <h2 className="text-lg font-semibold">Recent transactions</h2>
              <p className="mt-1 text-xs text-[#7a8591]">Latest posted activity across every account</p>
            </div>
            <a href="/transactions" className="flex items-center gap-1 text-xs font-semibold text-[#168467]">
              View all <ArrowRight className="size-3.5" />
            </a>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-sm">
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
                {recent.map((transaction) => (
                  <tr key={transaction.id} className="hover:bg-[#fbfcfa]">
                    <td className="px-5 py-3 font-semibold text-[#10233f]">{transaction.merchant}</td>
                    <td className="px-5 py-3 text-[#607080]">{transaction.category}</td>
                    <td className="px-5 py-3 text-[#607080]">{transaction.account}</td>
                    <td className="px-5 py-3 text-[#607080]">{transaction.date}</td>
                    <td
                      className={cn(
                        "px-5 py-3 text-right font-semibold",
                        transaction.amount > 0 ? "text-[#168467]" : "text-[#10233f]",
                      )}
                    >
                      {formatSignedCurrency(transaction.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold">What changed</h2>
              <p className="mt-1 text-xs text-[#7a8591]">Automatic financial observations</p>
            </div>
            <a href="/insights" className="text-xs font-semibold text-[#168467]">All insights</a>
          </div>
          <div className="mt-4 space-y-3">
            {data.insights.slice(0, 3).map((insight) => (
              <div key={insight.id} className="rounded-lg border bg-[#fbfcfa] p-3">
                <p className="text-sm font-semibold leading-5">{insight.title}</p>
                <p className="mt-1 line-clamp-2 text-xs leading-5 text-[#72808d]">{insight.detail}</p>
              </div>
            ))}
          </div>
        </Card>
      </section>
    </FinanceShell>
  );
}
