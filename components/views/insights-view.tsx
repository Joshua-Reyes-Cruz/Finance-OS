"use client";

import { Banknote, CheckCircle2, CircleAlert, Lightbulb, ReceiptText, Repeat2 } from "lucide-react";
import { FinanceShell } from "@/components/finance-shell";
import { Card } from "@/components/ui/card";
import { useFinanceData } from "@/lib/use-finance-data";
import { cn } from "@/lib/utils";

const typeIcons = {
  spending: ReceiptText,
  cash: Banknote,
  subscription: Repeat2,
  income: CheckCircle2,
};

export function InsightsView() {
  const { data } = useFinanceData();

  return (
    <FinanceShell title="Insights" description="Useful observations surfaced automatically—no chat box required.">
      <Card className="relative overflow-hidden bg-[#10233f] p-6 text-white">
        <div className="relative z-10 max-w-2xl">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#8ed9bc]">
            <Lightbulb className="size-5" />
            This week’s financial read
          </div>
          <h2 className="mt-4 text-2xl font-bold tracking-tight sm:text-3xl">
            Your savings rate is healthy, but dining and duplicate cloud storage deserve attention.
          </h2>
          <p className="mt-3 text-sm leading-6 text-[#c3ced9]">
            These observations are generated from posted transaction patterns, recurring-charge detection, and month-over-month comparisons.
          </p>
        </div>
        <div className="absolute -right-16 -top-20 size-64 rounded-full bg-[#168467]/25 blur-3xl" />
      </Card>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        {data.insights.map((insight) => {
          const Icon = typeIcons[insight.type];
          return (
            <Card key={insight.id} className="p-5">
              <div className="flex items-start gap-4">
                <div
                  className={cn(
                    "grid size-10 shrink-0 place-items-center rounded-full",
                    insight.severity === "attention"
                      ? "bg-[#fff4df] text-[#b76c23]"
                      : insight.severity === "positive"
                        ? "bg-[#edf4ee] text-[#168467]"
                        : "bg-[#edf2f6] text-[#476987]",
                  )}
                >
                  {insight.severity === "attention" ? <CircleAlert className="size-5" /> : <Icon className="size-5" />}
                </div>
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#81909d]">
                    {insight.type}
                  </span>
                  <h3 className="mt-1 text-base font-semibold">{insight.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-[#6e7a89]">{insight.detail}</p>
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      <p className="mt-5 text-center text-xs text-[#7d8894]">
        Insights are informational and based on available posted data—not financial advice.
      </p>
    </FinanceShell>
  );
}
