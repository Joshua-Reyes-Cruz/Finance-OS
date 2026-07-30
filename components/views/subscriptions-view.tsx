"use client";

import { CalendarClock, CircleAlert, Repeat2 } from "lucide-react";
import { FinanceShell } from "@/components/finance-shell";
import { Card } from "@/components/ui/card";
import { useFinanceData } from "@/lib/use-finance-data";
import { cn, formatCurrency } from "@/lib/utils";

export function SubscriptionsView() {
  const { data } = useFinanceData();
  const monthly = data.subscriptions.reduce(
    (sum, subscription) =>
      sum + (subscription.cadence === "Annual" ? subscription.amount / 12 : subscription.amount),
    0,
  );
  const review = data.subscriptions.filter((subscription) => subscription.status === "Review");

  return (
    <FinanceShell title="Subscriptions" description="Recurring charges detected automatically from transaction patterns.">
      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="p-5">
          <p className="text-xs font-medium text-[#71808e]">Monthly recurring</p>
          <p className="mt-2 text-3xl font-bold">{formatCurrency(monthly, { minimumFractionDigits: 2 })}</p>
          <p className="mt-2 text-xs text-[#7b8792]">{data.subscriptions.length} active services</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs font-medium text-[#71808e]">Annualized cost</p>
          <p className="mt-2 text-3xl font-bold">{formatCurrency(monthly * 12)}</p>
          <p className="mt-2 text-xs text-[#7b8792]">If nothing changes</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs font-medium text-[#71808e]">Needs review</p>
          <p className="mt-2 text-3xl font-bold text-[#c87a2e]">{review.length}</p>
          <p className="mt-2 text-xs text-[#7b8792]">Potential duplicate or low-use services</p>
        </Card>
      </div>

      {review.length ? (
        <div className="mt-4 flex items-start gap-3 rounded-xl border border-[#e5cba9] bg-[#fff9ee] p-4">
          <CircleAlert className="mt-0.5 size-5 shrink-0 text-[#c87a2e]" />
          <div>
            <p className="text-sm font-semibold">Two subscriptions may overlap</p>
            <p className="mt-1 text-xs leading-5 text-[#7d6a53]">
              iCloud+ and Google Photos both provide cloud photo storage. LeetCode Premium has not appeared in recent usage notes.
            </p>
          </div>
        </div>
      ) : null}

      <Card className="mt-4 overflow-hidden">
        <div className="border-b px-5 py-4">
          <h2 className="text-lg font-semibold">Detected recurring charges</h2>
        </div>
        <div className="divide-y">
          {data.subscriptions.map((subscription) => (
            <div key={subscription.id} className="grid gap-3 px-5 py-4 sm:grid-cols-[1.4fr_1fr_1fr_auto] sm:items-center">
              <div className="flex items-center gap-3">
                <div className="grid size-10 place-items-center rounded-full bg-[#edf4ee] text-[#168467]">
                  <Repeat2 className="size-4" />
                </div>
                <div>
                  <p className="text-sm font-semibold">{subscription.merchant}</p>
                  <p className="mt-0.5 text-xs text-[#7b8792]">{subscription.category}</p>
                </div>
              </div>
              <div className="flex items-center gap-2 text-xs text-[#64717f]">
                <CalendarClock className="size-4" /> Next charge {subscription.nextCharge}
              </div>
              <p className="text-sm font-semibold">
                {formatCurrency(subscription.amount, { minimumFractionDigits: 2 })}
                <span className="ml-1 text-xs font-normal text-[#7b8792]">/{subscription.cadence === "Monthly" ? "mo" : "yr"}</span>
              </p>
              <span
                className={cn(
                  "w-fit rounded-full px-2.5 py-1 text-[11px] font-semibold",
                  subscription.status === "Review"
                    ? "bg-[#fff4df] text-[#a5611f]"
                    : "bg-[#edf4ee] text-[#168467]",
                )}
              >
                {subscription.status}
              </span>
            </div>
          ))}
        </div>
      </Card>
    </FinanceShell>
  );
}
