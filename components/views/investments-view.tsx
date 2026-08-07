"use client";

import {
  ArrowRight,
  ArrowUpRight,
  BriefcaseBusiness,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import {
  InvestmentDonut,
  InvestmentProjectionChart,
  PortfolioHistoryChart,
} from "@/components/charts";
import { FinanceShell } from "@/components/finance-shell";
import { Card } from "@/components/ui/card";
import { useFinanceData } from "@/lib/use-finance-data";
import { formatCurrency } from "@/lib/utils";

export function InvestmentsView() {
  const { data } = useFinanceData();
  const portfolio = data.portfolioSnapshot;
  const total = portfolio?.totalValue ?? data.holdings.reduce((sum, holding) => sum + holding.value, 0);
  const investmentAccounts = data.accounts.filter((account) =>
    ["Brokerage", "401(k)", "HSA", "Roth IRA"].includes(account.type),
  );
  const projection = data.investmentProjection ?? [];
  const projectionEnd = projection.at(-1);
  const projectedMarketGrowth = projectionEnd
    ? projectionEnd.expected - projectionEnd.contributions
    : 0;
  const largestHolding = data.holdings[0];

  return (
    <FinanceShell title="Investments" description="Allocation, holdings, and account values—without the trading noise.">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="p-5">
          <p className="text-xs font-medium text-[#71808e]">Total invested</p>
          <p className="mt-2 text-3xl font-bold">{formatCurrency(total)}</p>
          <p className={`mt-2 flex items-center text-xs font-semibold ${(portfolio?.changeSincePriorSnapshot ?? 0) >= 0 ? "text-[#168467]" : "text-[#c84c58]"}`}>
            <ArrowUpRight className="mr-1 size-4" />
            {portfolio?.changeSincePriorSnapshot == null
              ? "First holdings snapshot"
              : `${portfolio.changeSincePriorSnapshot >= 0 ? "+" : ""}${formatCurrency(portfolio.changeSincePriorSnapshot)} since prior snapshot`}
          </p>
        </Card>
        <Card className="p-5">
          <p className="text-xs font-medium text-[#71808e]">Measured gain / loss</p>
          <p className={`mt-2 text-3xl font-bold ${(portfolio?.totalGain ?? 0) >= 0 ? "text-[#168467]" : "text-[#c84c58]"}`}>
            {formatCurrency(portfolio?.totalGain ?? 0)}
          </p>
          <p className="mt-2 text-xs text-[#7b8792]">
            {portfolio?.costBasis ? `${(portfolio.gainPercent ?? 0).toFixed(2)}% on ${formatCurrency(portfolio.costBasis)} cost basis` : "Add cost basis to measure market impact"}
          </p>
        </Card>
        <Card className="p-5">
          <p className="text-xs font-medium text-[#71808e]">Investment accounts</p>
          <p className="mt-2 text-3xl font-bold">{investmentAccounts.length}</p>
          <p className="mt-2 text-xs text-[#7b8792]">{portfolio?.holdingCount ?? data.holdings.length} current positions</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs font-medium text-[#71808e]">Largest position</p>
          <p className="mt-2 text-3xl font-bold">{largestHolding?.symbol ?? "—"}</p>
          <p className="mt-2 text-xs text-[#7b8792]">
            {largestHolding ? `${largestHolding.allocation.toFixed(1)}% of invested assets` : "Connect an investment account"}
          </p>
        </Card>
      </div>

      <Card className="mt-4 min-w-0 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <TrendingUp className="size-5 text-[#168467]" />
              <h2 className="text-lg font-semibold">Observed portfolio value</h2>
            </div>
            <p className="mt-1 text-xs text-[#7b8792]">
              Dated holdings snapshots only; Finance OS does not backfill invented market values.
            </p>
          </div>
          <span className="rounded-full bg-[#edf4ee] px-3 py-1.5 text-xs font-semibold text-[#168467]">
            {portfolio?.asOfDate ? `As of ${portfolio.asOfDate}` : "Waiting for first snapshot"}
          </span>
        </div>
        {portfolio?.history?.length ? (
          <PortfolioHistoryChart data={portfolio.history} />
        ) : (
          <div className="grid h-44 place-items-center text-center text-xs text-[#74808d]">
            Import a dated holdings snapshot from Accounts to begin the observed history.
          </div>
        )}
      </Card>

      <Card className="mt-4 min-w-0 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles className="size-5 text-[#168467]" />
              <h2 className="text-lg font-semibold">How contributions compound</h2>
            </div>
            <p className="mt-1 text-xs text-[#7b8792]">
              Ten-year range using your current balance and a {formatCurrency(data.profile?.monthlyInvestmentContribution ?? 1750)} monthly contribution
            </p>
          </div>
          <div className="grid grid-cols-2 gap-6 rounded-lg bg-[#fbfcfa] px-4 py-3">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[#81909d]">Expected value</p>
              <p className="mt-1 text-lg font-bold text-[#168467]">
                {formatCurrency(projectionEnd?.expected ?? total)}
              </p>
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[#81909d]">Market impact</p>
              <p className="mt-1 text-lg font-bold">
                +{formatCurrency(projectedMarketGrowth)}
              </p>
            </div>
          </div>
        </div>
        <InvestmentProjectionChart data={projection} />
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t pt-3 text-[11px] font-medium text-[#687583]">
          <span className="flex items-center gap-2"><span className="h-0.5 w-3 bg-[#9aa4ad]" />Contributed</span>
          <span className="flex items-center gap-2"><span className="size-2 rounded-full bg-[#637b93]" />3% conservative</span>
          <span className="flex items-center gap-2"><span className="size-2 rounded-full bg-[#168467]" />7% expected</span>
          <span className="flex items-center gap-2"><span className="size-2 rounded-full bg-[#10233f]" />10% aggressive</span>
          <a href="/planning" className="ml-auto flex items-center gap-1 font-semibold text-[#168467]">
            Change assumptions <ArrowRight className="size-3.5" />
          </a>
        </div>
      </Card>

      <div className="mt-4 grid gap-4 xl:grid-cols-[.8fr_1.2fr]">
        <Card className="p-5">
          <div className="flex items-center gap-2">
            <TrendingUp className="size-5 text-[#168467]" />
            <h2 className="text-lg font-semibold">Allocation</h2>
          </div>
          <InvestmentDonut data={data.holdings} />
          <div className="grid grid-cols-2 gap-2">
            {data.holdings.map((holding, index) => {
              const colors = ["#10233f", "#168467", "#2d6f9f", "#d8893b", "#8a62a5", "#8aa49b"];
              return (
                <div key={holding.id ?? `${holding.account}-${holding.symbol}-${holding.name}`} className="flex items-center gap-2 text-xs">
                  <span className="size-2 rounded-full" style={{ background: colors[index % colors.length] }} />
                  <span className="font-semibold">{holding.symbol}</span>
                  <span className="ml-auto text-[#76828e]">{holding.allocation.toFixed(1)}%</span>
                </div>
              );
            })}
          </div>
        </Card>

        <Card className="overflow-hidden">
          <div className="flex items-center gap-2 border-b px-5 py-4">
            <BriefcaseBusiness className="size-5 text-[#168467]" />
            <h2 className="text-lg font-semibold">Holdings</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="bg-[#fbfcfa] text-[11px] uppercase tracking-wide text-[#7d8893]">
                <tr>
                  <th className="px-5 py-3 font-semibold">Asset</th>
                  <th className="px-5 py-3 font-semibold">Account</th>
                  <th className="px-5 py-3 text-right font-semibold">Value</th>
                  <th className="px-5 py-3 text-right font-semibold">Allocation</th>
                  <th className="px-5 py-3 text-right font-semibold">Gain</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {data.holdings.map((holding) => (
                  <tr key={holding.id ?? `${holding.account}-${holding.symbol}-${holding.name}`} className="hover:bg-[#fbfcfa]">
                    <td className="px-5 py-4">
                      <p className="font-bold">{holding.symbol}</p>
                      <p className="mt-0.5 text-xs text-[#77838f]">{holding.name}</p>
                    </td>
                    <td className="px-5 py-4 text-[#607080]">{holding.account}</td>
                    <td className="px-5 py-4 text-right font-semibold">{formatCurrency(holding.value)}</td>
                    <td className="px-5 py-4 text-right text-[#607080]">{holding.allocation.toFixed(1)}%</td>
                    <td className={`px-5 py-4 text-right font-semibold ${holding.gain >= 0 ? "text-[#168467]" : "text-[#c84c58]"}`}>
                      {holding.gain >= 0 ? "+" : ""}{holding.gain.toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </FinanceShell>
  );
}
