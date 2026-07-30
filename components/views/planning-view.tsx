"use client";

import { useMemo, useState } from "react";
import {
  ArrowRight,
  CircleAlert,
  Landmark,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingUp,
} from "lucide-react";
import { InvestmentProjectionChart } from "@/components/charts";
import { FinanceShell } from "@/components/finance-shell";
import { Card } from "@/components/ui/card";
import { useFinanceData } from "@/lib/use-finance-data";
import { buildInvestmentProjection } from "@/lib/planning";
import { cn, formatCurrency } from "@/lib/utils";

const presetClass =
  "rounded-lg border px-3 py-2 text-left text-xs font-semibold transition hover:border-[#9db7ad] hover:bg-[#f5f8f5]";

export function PlanningView() {
  const { data } = useFinanceData();
  const cash =
    data.metrics.find((metric) => metric.id === "cash")?.value ?? 0;
  const investments =
    data.metrics.find((metric) => metric.id === "investments")?.value ?? 0;
  const income =
    data.metrics.find((metric) => metric.id === "income")?.value ?? 0;
  const spending =
    data.metrics.find((metric) => metric.id === "spending")?.value ?? 0;
  const profile = data.profile ?? {
    checkingFloor: 2000,
    emergencyFundTarget: 10000,
    monthlyInvestmentContribution: 1750,
    primaryGoal: "Primary goal",
    primaryGoalTarget: 120000,
    primaryGoalDate: "2030",
    timeZone: "Local",
  };

  const [oneTimeInvestment, setOneTimeInvestment] = useState(5000);
  const [monthlyContribution, setMonthlyContribution] = useState(
    profile.monthlyInvestmentContribution,
  );
  const [years, setYears] = useState(10);

  const projection = useMemo(
    () =>
      buildInvestmentProjection({
        startingValue: investments,
        oneTimeInvestment,
        monthlyContribution,
        years,
      }),
    [investments, monthlyContribution, oneTimeInvestment, years],
  );
  const baseline = useMemo(
    () =>
      buildInvestmentProjection({
        startingValue: investments,
        monthlyContribution: profile.monthlyInvestmentContribution,
        years,
      }),
    [investments, profile.monthlyInvestmentContribution, years],
  );

  const finalPoint = projection.at(-1);
  const baselinePoint = baseline.at(-1);
  const cashRemaining = cash - oneTimeInvestment;
  const cashBufferDifference =
    cashRemaining - profile.emergencyFundTarget;
  const monthlySurplus = income - spending;
  const contributionChange =
    monthlyContribution - profile.monthlyInvestmentContribution;
  const monthlyCapacityAfter = monthlySurplus - contributionChange;
  const expectedGain =
    (finalPoint?.expected ?? investments) -
    (finalPoint?.contributions ?? investments);
  const choiceImpact =
    (finalPoint?.expected ?? 0) - (baselinePoint?.expected ?? 0);
  const safetyStatus =
    cashRemaining < profile.emergencyFundTarget
      ? "crosses"
      : cashRemaining < profile.emergencyFundTarget * 1.25
        ? "tight"
        : "preserved";

  const decisionCopy =
    safetyStatus === "crosses"
      ? "This choice falls below your emergency-fund rule."
      : safetyStatus === "tight"
        ? "Affordable, but it leaves a narrow liquidity margin."
        : "This choice preserves your configured cash safety rule.";

  return (
    <FinanceShell
      title="Planning"
      description="See the immediate and long-term impact of a choice before money moves."
    >
      <Card className="overflow-hidden bg-[#10233f] p-6 text-white">
        <div className="grid gap-6 xl:grid-cols-[1.2fr_.8fr] xl:items-center">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-[#8ed9bc]">
              <Sparkles className="size-5" />
              Investment decision preview
            </div>
            <h2 className="mt-3 max-w-2xl text-2xl font-bold tracking-tight sm:text-3xl">
              What if you moved {formatCurrency(oneTimeInvestment)} into investments and contributed {formatCurrency(monthlyContribution)} each month?
            </h2>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-[#c3ced9]">
              The model starts with your current Finance OS snapshot, then compares conservative, expected, and aggressive return paths.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-white/10 bg-white/5 p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#9fb0c2]">Expected in {years} years</p>
              <p className="mt-2 text-2xl font-bold text-white">
                {formatCurrency(finalPoint?.expected ?? investments)}
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/5 p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#9fb0c2]">Choice impact</p>
              <p className="mt-2 text-2xl font-bold text-[#8ed9bc]">
                +{formatCurrency(Math.max(choiceImpact, 0))}
              </p>
            </div>
          </div>
        </div>
      </Card>

      <div className="mt-4 grid gap-4 xl:grid-cols-[340px_1fr]">
        <Card className="p-5">
          <div className="flex items-center gap-2">
            <Target className="size-5 text-[#168467]" />
            <h2 className="text-lg font-semibold">Assumptions</h2>
          </div>
          <p className="mt-1 text-xs leading-5 text-[#7b8792]">
            Adjust the decision. Every number and graph updates immediately.
          </p>

          <div className="mt-5 space-y-6">
            <label className="block">
              <span className="flex items-center justify-between text-xs font-semibold">
                One-time amount
                <strong className="text-sm text-[#10233f]">{formatCurrency(oneTimeInvestment)}</strong>
              </span>
              <input
                className="mt-3 w-full accent-[#168467]"
                type="range"
                min="0"
                max={Math.max(Math.floor(cash / 500) * 500, 5000)}
                step="500"
                value={oneTimeInvestment}
                onChange={(event) => setOneTimeInvestment(Number(event.target.value))}
                aria-label="One-time investment amount"
              />
              <span className="mt-1 flex justify-between text-[10px] text-[#89949f]">
                <span>$0</span>
                <span>{formatCurrency(cash)} available cash</span>
              </span>
            </label>

            <label className="block">
              <span className="flex items-center justify-between text-xs font-semibold">
                Monthly contribution
                <strong className="text-sm text-[#10233f]">{formatCurrency(monthlyContribution)}</strong>
              </span>
              <input
                className="mt-3 w-full accent-[#168467]"
                type="range"
                min="0"
                max="5000"
                step="50"
                value={monthlyContribution}
                onChange={(event) => setMonthlyContribution(Number(event.target.value))}
                aria-label="Monthly investment contribution"
              />
              <span className="mt-1 flex justify-between text-[10px] text-[#89949f]">
                <span>$0</span>
                <span>$5,000 / month</span>
              </span>
            </label>

            <label className="block">
              <span className="flex items-center justify-between text-xs font-semibold">
                Time horizon
                <strong className="text-sm text-[#10233f]">{years} years</strong>
              </span>
              <input
                className="mt-3 w-full accent-[#168467]"
                type="range"
                min="3"
                max="30"
                step="1"
                value={years}
                onChange={(event) => setYears(Number(event.target.value))}
                aria-label="Investment time horizon"
              />
              <span className="mt-1 flex justify-between text-[10px] text-[#89949f]">
                <span>3 years</span>
                <span>30 years</span>
              </span>
            </label>
          </div>

          <div className="mt-6 border-t pt-4">
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#81909d]">
              Quick scenarios
            </p>
            <div className="mt-2 grid gap-2">
              <button
                className={presetClass}
                onClick={() => {
                  setOneTimeInvestment(0);
                  setMonthlyContribution(profile.monthlyInvestmentContribution);
                }}
              >
                Keep current course
              </button>
              <button
                className={presetClass}
                onClick={() => {
                  setOneTimeInvestment(Math.min(5000, cash));
                  setMonthlyContribution(profile.monthlyInvestmentContribution);
                }}
              >
                Invest $5,000 now
              </button>
              <button
                className={presetClass}
                onClick={() => {
                  setOneTimeInvestment(0);
                  setMonthlyContribution(
                    Math.min(
                      5000,
                      profile.monthlyInvestmentContribution + 1000,
                    ),
                  );
                }}
              >
                Add $1,000 monthly
              </button>
            </div>
          </div>
        </Card>

        <Card className="min-w-0 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold">Long-term range</h2>
              <p className="mt-1 text-xs text-[#7b8792]">
                3%, 7%, and 10% annual-return paths; no guarantee is implied
              </p>
            </div>
            <div className="rounded-lg bg-[#edf4ee] px-3 py-2 text-right">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[#5e796e]">Expected market growth</p>
              <p className="mt-0.5 text-lg font-bold text-[#168467]">+{formatCurrency(expectedGain)}</p>
            </div>
          </div>
          <InvestmentProjectionChart data={projection} />
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t pt-3 text-[11px] font-medium text-[#687583]">
            <span className="flex items-center gap-2"><span className="h-0.5 w-3 bg-[#9aa4ad]" />Contributed</span>
            <span className="flex items-center gap-2"><span className="size-2 rounded-full bg-[#637b93]" />Conservative</span>
            <span className="flex items-center gap-2"><span className="size-2 rounded-full bg-[#168467]" />Expected</span>
            <span className="flex items-center gap-2"><span className="size-2 rounded-full bg-[#10233f]" />Aggressive</span>
          </div>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-3">
        <Card className="p-5">
          <div className="flex items-center gap-2 text-[#2d6f9f]">
            <Landmark className="size-5" />
            <p className="text-xs font-semibold uppercase tracking-wide">Cash after choice</p>
          </div>
          <p className="mt-3 text-3xl font-bold">{formatCurrency(cashRemaining)}</p>
          <p className="mt-2 text-xs leading-5 text-[#71808e]">
            {formatCurrency(Math.abs(cashBufferDifference))} {cashBufferDifference >= 0 ? "above" : "below"} your configured emergency target.
          </p>
        </Card>
        <Card className="p-5">
          <div className="flex items-center gap-2 text-[#168467]">
            <TrendingUp className="size-5" />
            <p className="text-xs font-semibold uppercase tracking-wide">Monthly capacity</p>
          </div>
          <p className="mt-3 text-3xl font-bold">{formatCurrency(monthlyCapacityAfter)}</p>
          <p className="mt-2 text-xs leading-5 text-[#71808e]">
            Estimated surplus after the contribution change, before unplanned expenses.
          </p>
        </Card>
        <Card
          className={cn(
            "p-5",
            safetyStatus === "crosses" && "border-[#e5b7bc] bg-[#fffafa]",
          )}
        >
          <div
            className={cn(
              "flex items-center gap-2",
              safetyStatus === "crosses" ? "text-[#c84c58]" : "text-[#168467]",
            )}
          >
            {safetyStatus === "crosses" ? (
              <CircleAlert className="size-5" />
            ) : (
              <ShieldCheck className="size-5" />
            )}
            <p className="text-xs font-semibold uppercase tracking-wide">Decision read</p>
          </div>
          <p className="mt-3 text-lg font-bold">{decisionCopy}</p>
          <a href="/setup" className="mt-3 flex items-center gap-1 text-xs font-semibold text-[#168467]">
            Review safety rules <ArrowRight className="size-3.5" />
          </a>
        </Card>
      </div>

      <p className="mt-5 text-center text-xs text-[#7d8894]">
        Planning outputs are scenario estimates based on available data and your configured assumptions—not financial advice.
      </p>
    </FinanceShell>
  );
}
