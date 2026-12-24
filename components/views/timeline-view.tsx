"use client";

import {
  ArrowDownRight,
  ArrowLeftRight,
  ArrowUpRight,
  BriefcaseBusiness,
  CalendarClock,
  CircleAlert,
  RefreshCw,
  Repeat2,
  WalletCards,
} from "lucide-react";
import { FinanceShell } from "@/components/finance-shell";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { financeApiEnabled, useFinanceData, useTimelineData } from "@/lib/use-finance-data";
import { cn, formatSignedCurrency } from "@/lib/utils";
import type { FinancialEvent } from "@/lib/types";

const eventIcons = {
  income: ArrowUpRight,
  purchase: ArrowDownRight,
  transfer: ArrowLeftRight,
  subscription: Repeat2,
  sync: RefreshCw,
  balance: WalletCards,
  payroll: WalletCards,
  investment: BriefcaseBusiness,
} satisfies Record<FinancialEvent["type"], typeof CalendarClock>;

export function TimelineView() {
  const { data } = useFinanceData();
  const timeline = useTimelineData();
  const events = timeline.data?.pages.flatMap(page => page.events) ?? (financeApiEnabled ? [] : data.timeline ?? []);
  const uniqueEvents = Array.from(new Map(events.map(event => [event.id, event])).values());
  const total = timeline.data?.pages[0]?.total ?? uniqueEvents.length;

  return (
    <FinanceShell
      title="Financial timeline"
      description="The important events behind the numbers, in one chronological view."
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="p-5">
          <p className="text-xs font-medium text-[#71808e]">Meaningful events</p>
          <p className="mt-2 text-3xl font-bold">{total.toLocaleString()}</p>
          <p className="mt-2 text-xs text-[#7b8792]">Across all observed transactions, payroll, investment activity, and syncs</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs font-medium text-[#71808e]">Needs review</p>
          <p className="mt-2 text-3xl font-bold">
            {uniqueEvents.filter((event) => event.severity === "attention").length}
          </p>
          <p className="mt-2 text-xs text-[#7b8792]">Among loaded events; unusual does not mean fraudulent</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs font-medium text-[#71808e]">Last refresh</p>
          <p className="mt-2 text-2xl font-bold">{data.asOf}</p>
          <p className="mt-2 text-xs text-[#7b8792]">Latest available account snapshot</p>
        </Card>
      </div>

      <Card className="mt-4 p-5 sm:p-6">
        <div className="flex items-center gap-2">
          <CalendarClock className="size-5 text-[#168467]" />
          <h2 className="text-lg font-semibold">Financial activity history</h2>
        </div>
        <p className="mt-1 text-xs text-[#74808d]">Showing {uniqueEvents.length.toLocaleString()} of {total.toLocaleString()} events. Newest first; older events can be loaded below.</p>
        {timeline.isError ? <p className="mt-4 text-sm text-[#c84c58]">Timeline could not be loaded. Try refreshing.</p> : null}
        {timeline.isLoading ? <p className="mt-4 text-sm text-[#74808d]">Loading history…</p> : null}
        {!timeline.isLoading && !timeline.isError && uniqueEvents.length === 0 ? <p className="mt-4 text-sm text-[#74808d]">No observed events yet. Connect an account or import data.</p> : null}
        <div className="relative mt-6">
          <div className="absolute bottom-4 left-5 top-4 w-px bg-[#dce2df]" />
          <div className="space-y-3">
            {uniqueEvents.map((event) => {
              const Icon = eventIcons[event.type];
              return (
                <div key={event.id} className="relative flex gap-4">
                  <div
                    className={cn(
                      "relative z-10 grid size-10 shrink-0 place-items-center rounded-full border-4 border-white",
                      event.severity === "attention"
                        ? "bg-[#fff0df] text-[#b76c23]"
                        : event.severity === "positive"
                          ? "bg-[#e3f1e8] text-[#168467]"
                          : "bg-[#edf2f6] text-[#476987]",
                    )}
                  >
                    {event.severity === "attention" ? (
                      <CircleAlert className="size-4" />
                    ) : (
                      <Icon className="size-4" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1 rounded-xl border bg-[#fbfcfa] p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-[#81909d]">
                          {event.date} · {event.type}
                        </p>
                        <h3 className="mt-1 text-sm font-semibold">{event.title}</h3>
                      </div>
                      {typeof event.amount === "number" ? (
                        <span
                          className={cn(
                            "text-sm font-bold",
                            event.amount > 0 ? "text-[#168467]" : "text-[#10233f]",
                          )}
                        >
                          {formatSignedCurrency(event.amount)}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-2 text-sm leading-6 text-[#6e7a89]">{event.detail}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        {timeline.hasNextPage && <Button variant="outline" className="mt-6 w-full" onClick={() => void timeline.fetchNextPage()} disabled={timeline.isFetchingNextPage}>
          {timeline.isFetchingNextPage ? "Loading earlier events…" : "Load more earlier events"}
        </Button>}
      </Card>
    </FinanceShell>
  );
}
