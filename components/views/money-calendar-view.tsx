"use client";

import {
  ArrowDownRight,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  Check,
  CircleDollarSign,
  Landmark,
  PiggyBank,
  Repeat2,
  Save,
  Sparkles,
  WalletCards,
} from "lucide-react";
import { useMemo, useState } from "react";
import { FinanceShell } from "@/components/finance-shell";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { financeApiEnabled, saveMonthlyPlan, useCalendarMonthData, useFinanceData, useMonthlyPlan } from "@/lib/use-finance-data";
import type { MonthlyPlanItem, MoneyFlow, Transaction } from "@/lib/types";
import { cn, formatCurrency, formatSignedCurrency } from "@/lib/utils";

const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const planStorageKey = "finance-os-monthly-plans-v1";

export function MoneyCalendarView() {
  const { data } = useFinanceData();
  const history = useMemo(
    () => data.moneyFlowHistory?.length ? data.moneyFlowHistory : [data.moneyFlow],
    [data.moneyFlow, data.moneyFlowHistory],
  );
  const latestActualMonth = history[0]?.month ?? monthKey(new Date());
  const earliestActualMonth = history.at(-1)?.month ?? latestActualMonth;
  const [selectedMonthOverride, setSelectedMonthOverride] = useState<string | null>(null);
  const selectedMonth = selectedMonthOverride ?? latestActualMonth;
  const [selectedDateOverride, setSelectedDateOverride] = useState<string | null>(null);
  const [legacyPlans, setLegacyPlans] = useState<Record<string, MonthlyPlanItem[]>>(() => {
    if (typeof window === "undefined") return {};
    try {
      const parsed = JSON.parse(localStorage.getItem(planStorageKey) || "{}");
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  });
  const [draftPlans, setDraftPlans] = useState<Record<string, MonthlyPlanItem[]>>({});
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const historicalFlow = history.find((period) => period.month === selectedMonth);
  const isFuture = selectedMonth > latestActualMonth;
  const monthlyPlanQuery = useMonthlyPlan(selectedMonth, isFuture);
  const calendarQuery = useCalendarMonthData(selectedMonth, !isFuture);
  const calendarData = calendarQuery.data;
  const selectedFlow = calendarData ?? historicalFlow;
  const transactionsByDate = useMemo(() => {
    const grouped = new Map<string, Transaction[]>();
    for (const transaction of calendarData?.transactions ?? []) {
      const key = transaction.isoDate;
      if (!key) continue;
      grouped.set(key, [...(grouped.get(key) ?? []), transaction]);
    }
    return grouped;
  }, [calendarData?.transactions]);
  const activityByDate = useMemo(
    () => new Map((calendarData?.days ?? []).map((day) => [day.date, day])),
    [calendarData?.days],
  );
  const suggestedPlan = useMemo(
    () => buildSuggestedPlan(history, data.subscriptions, data.profile.monthlyInvestmentContribution),
    [data.profile.monthlyInvestmentContribution, data.subscriptions, history],
  );
  const planItems = draftPlans[selectedMonth] ?? monthlyPlanQuery.data?.items ?? legacyPlans[selectedMonth] ?? suggestedPlan;
  const expectedIncome = average(history.slice(0, 3).map((period) => period.externalIncome));
  const plannedSpending = sum(
    planItems.filter((item) => item.kind !== "investing").map((item) => item.amount),
  );
  const plannedInvesting = sum(
    planItems.filter((item) => item.kind === "investing").map((item) => item.amount),
  );
  const projectedRemainder = expectedIncome - plannedSpending - plannedInvesting;
  const cells = calendarCells(selectedMonth);
  const firstActiveDate = calendarData?.days[0]?.date ?? `${selectedMonth}-01`;
  const selectedDate = selectedDateOverride?.startsWith(`${selectedMonth}-`)
    ? selectedDateOverride
    : firstActiveDate;
  const selectedDayRows = transactionsByDate.get(selectedDate) ?? [];
  const selectedDayPlan = isFuture
    ? planItems.filter((item) => item.dueDay === Number(selectedDate.slice(-2)))
    : [];

  const monthRows = useMemo(() => history.map(buildMonthRow), [history]);

  function moveMonth(offset: number) {
    const next = addMonths(selectedMonth, offset);
    if (next < earliestActualMonth || next > addMonths(latestActualMonth, 12)) return;
    setSelectedMonthOverride(next);
    setSelectedDateOverride(null);
    setSaved(false);
    setSaveError(null);
  }

  function updatePlan(id: string, field: "amount" | "dueDay", value: number) {
    const next = planItems.map((item) =>
      item.id === id
        ? {
            ...item,
            [field]: field === "dueDay"
              ? Math.min(Math.max(Math.round(value || 1), 1), daysInMonth(selectedMonth))
              : Math.max(value || 0, 0),
          }
        : item,
    );
    setDraftPlans((plans) => ({ ...plans, [selectedMonth]: next }));
    setSaved(false);
    setSaveError(null);
  }

  async function savePlan() {
    setSaving(true);
    setSaveError(null);
    try {
      if (financeApiEnabled) {
        const result = await saveMonthlyPlan(selectedMonth, planItems);
        setDraftPlans(plans => ({ ...plans, [selectedMonth]: result.items ?? planItems }));
        // Migrate this month only after the database confirms the write.
        const next = { ...legacyPlans };
        delete next[selectedMonth];
        try { localStorage.setItem(planStorageKey, JSON.stringify(next)); } catch { /* The confirmed vault write remains authoritative. */ }
        setLegacyPlans(next);
        await monthlyPlanQuery.refetch();
      } else {
        const next = { ...legacyPlans, [selectedMonth]: planItems };
        localStorage.setItem(planStorageKey, JSON.stringify(next));
        setLegacyPlans(next);
      }
      setSaved(true);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Plan could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <FinanceShell
      title="Money Calendar"
      description="Every posted transaction by day, every month compared, and future money assigned before it moves."
    >
      <Card className="overflow-hidden p-0">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b bg-[#fbfcfa] px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="grid size-10 place-items-center rounded-xl bg-[#edf7f2] text-[#168467]">
              <CalendarDays className="size-5" />
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.13em] text-[#74808d]">
                {isFuture ? "Planned month" : "Actual transaction history"}
              </p>
              <h2 className="text-xl font-bold tracking-tight text-[#10233f]">{monthLabel(selectedMonth)}</h2>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="icon" onClick={() => moveMonth(-1)} disabled={selectedMonth <= earliestActualMonth} aria-label="Previous month">
              <ArrowLeft className="size-4" />
            </Button>
            <select
              className="h-10 rounded-lg border bg-white px-3 text-sm font-semibold text-[#10233f]"
              value={selectedMonth}
              onChange={(event) => {
                setSelectedMonthOverride(event.target.value);
                setSelectedDateOverride(null);
                setSaved(false);
                setSaveError(null);
              }}
              aria-label="Select calendar month"
            >
              {monthOptions(earliestActualMonth, latestActualMonth).map((month) => (
                <option key={month} value={month}>{monthLabel(month)}{month > latestActualMonth ? " · Plan" : ""}</option>
              ))}
            </select>
            <Button variant="outline" size="icon" onClick={() => moveMonth(1)} disabled={selectedMonth >= addMonths(latestActualMonth, 12)} aria-label="Next month">
              <ArrowRight className="size-4" />
            </Button>
          </div>
        </div>

        <div className="grid border-b lg:grid-cols-4">
          {isFuture ? (
            <>
              <SummaryMetric label="Expected income" value={expectedIncome} icon={ArrowDownRight} tone="positive" />
              <SummaryMetric label="Planned spending" value={plannedSpending} icon={ArrowUpRight} />
              <SummaryMetric label="Planned investing" value={plannedInvesting} icon={PiggyBank} tone="blue" />
              <SummaryMetric label="Unassigned cash" value={projectedRemainder} icon={WalletCards} tone={projectedRemainder >= 0 ? "positive" : "negative"} />
            </>
          ) : (
            <>
              <SummaryMetric label="Income" value={selectedFlow?.externalIncome ?? 0} icon={ArrowDownRight} tone="positive" />
              <SummaryMetric label="Spent" value={selectedFlow?.actualSpending ?? 0} icon={ArrowUpRight} />
              <SummaryMetric label="Net retained" value={selectedFlow?.netRetained ?? 0} icon={PiggyBank} tone={(selectedFlow?.netRetained ?? 0) >= 0 ? "positive" : "negative"} />
              <SummaryMetric label="Internal movement" value={selectedFlow?.internalTransfers ?? 0} icon={Repeat2} tone="blue" />
            </>
          )}
        </div>

        {!isFuture ? (
          <div className="border-b bg-[#fbfcfa] px-5 py-3 text-xs">
            {calendarQuery.isError ? (
              <div className="flex flex-wrap items-center justify-between gap-3 text-[#9f3f49]" role="alert">
                <span>
                  Daily ledger failed to load. Monthly totals are still available, but calendar cells are intentionally not guessed.
                </span>
                <Button variant="outline" size="sm" onClick={() => calendarQuery.refetch()}>
                  Retry daily ledger
                </Button>
              </div>
            ) : calendarData ? (
              <div className="flex flex-wrap items-center justify-between gap-2 text-[#526171]">
                <span>
                  <strong className="text-[#10233f]">Daily ledger loaded:</strong>{" "}
                  {calendarData.transactions.length} stored entries across {calendarData.activeTransactionDays} active days.
                </span>
                <span className="font-semibold text-[#168467]">
                  Same SQLite rows as the monthly totals
                </span>
              </div>
            ) : (
              <span className="text-[#6f7c89]">Loading daily amounts from the local database…</span>
            )}
          </div>
        ) : null}

        <div className="grid min-w-0 xl:grid-cols-[minmax(0,1fr)_350px]">
          <div className="min-w-0 overflow-x-auto p-4 lg:p-5">
            <div className="min-w-[650px]">
              <div className="grid grid-cols-7 border-b pb-2">
                {weekdays.map((day) => <div key={day} className="px-2 text-[10px] font-semibold uppercase tracking-wide text-[#87919b]">{day}</div>)}
              </div>
              <div className="mt-2 grid grid-cols-7 overflow-hidden rounded-xl border bg-[#e8ece9] gap-px">
                {cells.map((date) => {
                  const inMonth = date.slice(0, 7) === selectedMonth;
                  const activity = activityByDate.get(date);
                  const spent = activity?.spending ?? 0;
                  const income = activity?.income ?? 0;
                  const movements = activity?.transferCount ?? 0;
                  const planned = isFuture && inMonth ? planItems.filter((item) => item.dueDay === Number(date.slice(-2))) : [];
                  const active = selectedDate === date;
                  return (
                    <button
                      key={date}
                      onClick={() => inMonth && setSelectedDateOverride(date)}
                      disabled={!inMonth}
                      className={cn(
                        "min-h-[126px] bg-white p-2 text-left align-top transition",
                        !inMonth && "bg-[#f5f5f1] text-[#b2b8bd]",
                        inMonth && "hover:bg-[#f7faf7]",
                        active && "relative z-10 ring-2 ring-inset ring-[#168467]",
                      )}
                    >
                      <div className="flex items-center justify-between">
                        <span className={cn("grid size-6 place-items-center rounded-full text-xs font-semibold", active && "bg-[#168467] text-white")}>{Number(date.slice(-2))}</span>
                        {(activity?.pendingCount ?? 0) > 0 ? <span className="size-1.5 rounded-full bg-[#d8893b]" title="Pending activity" /> : null}
                      </div>
                      {inMonth ? (
                        <div className="mt-2 space-y-1">
                          {income > 0 ? <DayAmount label="in" value={income} positive /> : null}
                          {spent > 0 ? <DayAmount label="out" value={spent} /> : null}
                          {movements > 0 ? <p className="text-[10px] font-medium text-[#52728c]">{movements} transfer{movements === 1 ? "" : "s"}</p> : null}
                          {planned.slice(0, 2).map((item) => (
                            <p key={item.id} className="truncate rounded bg-[#eef1f6] px-1.5 py-1 text-[10px] font-semibold text-[#40566d]">{item.label} · {formatCurrency(item.amount)}</p>
                          ))}
                          {(activity?.transactionCount ?? 0) > 0 ? <p className="pt-1 text-[10px] font-medium text-[#7d8893]">{activity?.transactionCount} transaction{activity?.transactionCount === 1 ? "" : "s"}</p> : null}
                        </div>
                      ) : null}
                    </button>
                  );
                })}
              </div>
              <div className="mt-3 flex flex-wrap gap-4 text-[11px] text-[#6f7c89]">
                <Legend color="bg-[#168467]" label="Income" />
                <Legend color="bg-[#c84c58]" label="Spending" />
                <Legend color="bg-[#2d6f9f]" label="Internal transfer" />
                <Legend color="bg-[#d8893b]" label="Pending" />
              </div>
            </div>
          </div>

          <aside className="border-t bg-[#fbfcfa] p-5 xl:border-l xl:border-t-0">
            {isFuture ? (
              <PlanEditor
                month={selectedMonth}
                items={planItems}
                selectedDate={selectedDate}
                selectedDayItems={selectedDayPlan}
                saved={saved}
                saving={saving}
                saveError={saveError ?? (monthlyPlanQuery.isError ? "Saved plan could not be loaded. Try refreshing before saving a replacement." : null)}
                canSave={!financeApiEnabled || !monthlyPlanQuery.isLoading && !monthlyPlanQuery.isError}
                onChange={updatePlan}
                onSave={savePlan}
              />
            ) : (
              <DailyLedger date={selectedDate} rows={selectedDayRows} />
            )}
          </aside>
        </div>
      </Card>

      <Card className="mt-4 overflow-hidden p-0">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4">
          <div>
            <h2 className="text-lg font-semibold">Month-by-month ledger</h2>
            <p className="mt-1 text-xs text-[#74808d]">Every month Plaid has supplied, labeled and comparable.</p>
          </div>
          <span className="rounded-full bg-[#edf4ee] px-3 py-1.5 text-xs font-semibold text-[#168467]">{monthRows.length} synced months</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[850px] text-left text-sm">
            <thead className="bg-[#fbfcfa] text-[10px] uppercase tracking-wide text-[#7d8893]">
              <tr>
                <th className="px-5 py-3 font-semibold">Month</th>
                <th className="px-5 py-3 text-right font-semibold">Income</th>
                <th className="px-5 py-3 text-right font-semibold">Spending</th>
                <th className="px-5 py-3 text-right font-semibold">Retained</th>
                <th className="px-5 py-3 text-right font-semibold">Entries</th>
                <th className="px-5 py-3 text-right font-semibold">Avg / active day</th>
                <th className="px-5 py-3 text-right font-semibold">Largest day</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {monthRows.map((row) => (
                <tr key={row.month} className="cursor-pointer transition hover:bg-[#f7f9f7]" onClick={() => { setSelectedMonthOverride(row.month); setSelectedDateOverride(null); }}>
                  <td className="px-5 py-4 font-semibold text-[#10233f]">{row.label}</td>
                  <td className="px-5 py-4 text-right font-semibold text-[#168467]">{formatCurrency(row.income)}</td>
                  <td className="px-5 py-4 text-right text-[#526171]">{formatCurrency(row.spending)}</td>
                  <td className={cn("px-5 py-4 text-right font-semibold", row.retained >= 0 ? "text-[#168467]" : "text-[#c84c58]")}>{formatSignedCurrency(row.retained)}</td>
                  <td className="px-5 py-4 text-right text-[#526171]">{row.transactionCount}</td>
                  <td className="px-5 py-4 text-right text-[#526171]">{formatCurrency(row.averageDailySpend)}</td>
                  <td className="px-5 py-4 text-right text-[#526171]">{formatCurrency(row.largestSpendDay)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="mt-4 border-[#cfe5dc] bg-[#edf7f2] p-5">
        <div className="flex items-start gap-3">
          <Sparkles className="mt-0.5 size-5 shrink-0 text-[#168467]" />
          <div>
            <p className="text-sm font-semibold text-[#10233f]">Why this is separate from Money Flow</p>
            <p className="mt-1 text-xs leading-5 text-[#587064]">Money Flow is the accounting explanation for one month. Money Calendar is the time layer: exactly when money moved, how months compare, and what future cash has already been assigned. Transfers stay visible in both without being counted as consumption.</p>
          </div>
        </div>
      </Card>
    </FinanceShell>
  );
}

function DailyLedger({ date, rows }: { date: string; rows: Transaction[] }) {
  const spent = sum(rows.filter((row) => !row.pending && flowType(row) === "spending").map((row) => Math.abs(row.amount)));
  const income = sum(rows.filter((row) => !row.pending && flowType(row) === "income").map((row) => Math.abs(row.amount)));
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-[0.13em] text-[#74808d]">Daily ledger</p>
      <h3 className="mt-1 text-lg font-semibold">{fullDateLabel(date)}</h3>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <MiniTotal label="Income" value={income} positive />
        <MiniTotal label="Spent" value={spent} />
      </div>
      <div className="mt-5 space-y-2">
        {rows.length ? rows.map((transaction) => (
          <a key={transaction.id} href={`/transactions?q=${encodeURIComponent(transaction.merchant)}`} className="block rounded-xl border bg-white p-3 transition hover:border-[#9fb8ae]">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-[#10233f]">{transaction.merchant}</p>
                <p className="mt-1 truncate text-[10px] text-[#7b8792]">{transaction.category} · {transaction.account}</p>
              </div>
              <p className={cn("shrink-0 text-xs font-bold", transaction.amount > 0 ? "text-[#168467]" : "text-[#10233f]")}>{formatSignedCurrency(transaction.amount)}</p>
            </div>
            {transaction.pending ? <span className="mt-2 inline-flex rounded-full bg-[#fff4df] px-2 py-0.5 text-[9px] font-semibold text-[#a46725]">Pending</span> : null}
          </a>
        )) : (
          <div className="rounded-xl border border-dashed bg-white p-6 text-center">
            <CircleDollarSign className="mx-auto size-6 text-[#a4adb5]" />
            <p className="mt-2 text-xs font-semibold">No transactions on this day</p>
            <p className="mt-1 text-[11px] leading-4 text-[#7b8792]">Choose a highlighted date to inspect every entry.</p>
          </div>
        )}
      </div>
    </div>
  );
}

function PlanEditor({ month, items, selectedDate, selectedDayItems, saved, saving, saveError, canSave, onChange, onSave }: {
  month: string;
  items: MonthlyPlanItem[];
  selectedDate: string;
  selectedDayItems: MonthlyPlanItem[];
  saved: boolean;
  saving: boolean;
  saveError: string | null;
  canSave: boolean;
  onChange: (id: string, field: "amount" | "dueDay", value: number) => void;
  onSave: () => Promise<void>;
}) {
  return (
    <div>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.13em] text-[#74808d]">Budget beside the calendar</p>
          <h3 className="mt-1 text-lg font-semibold">Assign {monthLabel(month)}</h3>
        </div>
        <Landmark className="size-5 text-[#168467]" />
      </div>
      <p className="mt-2 text-xs leading-5 text-[#74808d]">History-based starting amounts. Change the amount or expected day, then save {financeApiEnabled ? "to your private local SQLite vault" : "in this browser's demo storage"}.</p>
      <div className="mt-4 max-h-[535px] space-y-2 overflow-y-auto pr-1">
        {items.map((item) => (
          <div key={item.id} className="rounded-xl border bg-white p-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-[#10233f]">{item.label}</p>
                <p className="mt-0.5 text-[10px] capitalize text-[#7b8792]">{item.kind} · {item.category}</p>
              </div>
              <span className={cn("rounded-full px-2 py-1 text-[9px] font-semibold", item.kind === "investing" ? "bg-[#eef1f6] text-[#40566d]" : item.kind === "fixed" ? "bg-[#edf7f2] text-[#168467]" : "bg-[#fff4df] text-[#a46725]")}>{item.kind}</span>
            </div>
            <div className="mt-3 grid grid-cols-[1fr_76px] gap-2">
              <label className="text-[9px] font-semibold uppercase tracking-wide text-[#87919b]">Amount
                <Input className="mt-1 h-8 text-xs font-semibold" type="number" min="0" step="10" value={item.amount} onChange={(event) => onChange(item.id, "amount", Number(event.target.value))} />
              </label>
              <label className="text-[9px] font-semibold uppercase tracking-wide text-[#87919b]">Day
                <Input className="mt-1 h-8 text-xs font-semibold" type="number" min="1" max={daysInMonth(month)} value={item.dueDay} onChange={(event) => onChange(item.id, "dueDay", Number(event.target.value))} />
              </label>
            </div>
          </div>
        ))}
      </div>
      <Button className="mt-4 w-full" onClick={() => void onSave()} disabled={saving || !canSave}>
        {saved ? <Check className="size-4" /> : <Save className="size-4" />}
        {saving ? "Saving monthly plan…" : saved ? "Plan saved" : "Save monthly plan"}
      </Button>
      {saveError && <p className="mt-2 text-xs text-[#c84c58]">{saveError}</p>}
      {selectedDayItems.length ? (
        <div className="mt-4 border-t pt-4">
          <p className="text-xs font-semibold">Planned for {fullDateLabel(selectedDate)}</p>
          {selectedDayItems.map((item) => <p key={item.id} className="mt-2 flex justify-between text-xs text-[#607080]"><span>{item.label}</span><strong>{formatCurrency(item.amount)}</strong></p>)}
        </div>
      ) : null}
    </div>
  );
}

function SummaryMetric({ label, value, icon: Icon, tone = "default" }: { label: string; value: number; icon: typeof ArrowDownRight; tone?: "default" | "positive" | "negative" | "blue" }) {
  const color = tone === "positive" ? "text-[#168467]" : tone === "negative" ? "text-[#c84c58]" : tone === "blue" ? "text-[#2d6f9f]" : "text-[#10233f]";
  return <div className="border-b p-4 last:border-b-0 lg:border-b-0 lg:border-r lg:last:border-r-0"><div className="flex items-center gap-2 text-[11px] font-medium text-[#74808d]"><Icon className={cn("size-4", color)} />{label}</div><p className={cn("mt-2 text-xl font-bold tracking-tight", color)}>{formatCurrency(value)}</p></div>;
}

function MiniTotal({ label, value, positive = false }: { label: string; value: number; positive?: boolean }) {
  return <div className="rounded-xl bg-white p-3"><p className="text-[10px] text-[#7b8792]">{label}</p><p className={cn("mt-1 text-sm font-bold", positive ? "text-[#168467]" : "text-[#10233f]")}>{formatCurrency(value)}</p></div>;
}

function DayAmount({ label, value, positive = false }: { label: string; value: number; positive?: boolean }) {
  return <p className={cn("truncate text-[10px] font-bold", positive ? "text-[#168467]" : "text-[#c84c58]")}>{positive ? "+" : "−"}{formatCurrency(value)} {label}</p>;
}

function Legend({ color, label }: { color: string; label: string }) {
  return <span className="flex items-center gap-1.5"><span className={cn("size-2 rounded-full", color)} />{label}</span>;
}

function flowType(transaction: Transaction) {
  if (transaction.flowType) return transaction.flowType;
  const category = transaction.category.toLowerCase();
  if (category.includes("transfer") || category.includes("credit card payment")) return "transfer";
  if (category === "income" || transaction.amount > 0) return "income";
  return transaction.amount < 0 ? "spending" : "other";
}

function buildSuggestedPlan(history: MoneyFlow[], subscriptions: { amount: number; cadence: string }[], investment: number): MonthlyPlanItem[] {
  const periods = history.slice(0, 3);
  const categoryAverage = (names: string[]) => average(periods.map((period) => sum((period.categories ?? []).filter((category) => names.some((name) => category.name.toLowerCase().includes(name))).map((category) => category.amount))));
  const monthlySubscriptions = sum(subscriptions.map((subscription) => subscription.cadence === "Annual" ? subscription.amount / 12 : subscription.amount));
  const fallbackSpending = average(periods.map((period) => period.actualSpending));
  return [
    planItem("housing", "Rent / housing", "Housing", categoryAverage(["housing", "rent"]), 1, "fixed"),
    planItem("utilities", "Utilities", "Utilities", categoryAverage(["utilities", "bills"]), 5, "fixed"),
    planItem("subscriptions", "Subscriptions", "Subscriptions", monthlySubscriptions, 12, "fixed"),
    planItem("groceries", "Groceries", "Groceries", categoryAverage(["groceries"]), 7, "flexible"),
    planItem("dining", "Dining", "Dining", categoryAverage(["dining"]), 10, "flexible"),
    planItem("transportation", "Transportation", "Transportation", categoryAverage(["transportation", "gas"]), 15, "flexible"),
    planItem("travel", "Travel", "Travel", categoryAverage(["travel"]), 18, "flexible"),
    planItem("shopping", "Shopping", "Shopping", categoryAverage(["shopping"]), 20, "flexible"),
    planItem("misc", "Miscellaneous buffer", "Other", Math.round(fallbackSpending * 0.05), 24, "flexible"),
    planItem("investing", "Investment allocation", "Investing", investment, 15, "investing"),
  ];
}

function planItem(id: string, label: string, category: string, amount: number, dueDay: number, kind: MonthlyPlanItem["kind"]): MonthlyPlanItem {
  return { id, label, category, amount: Math.round(amount * 100) / 100, dueDay, kind };
}

function buildMonthRow(period: MoneyFlow) {
  const activeSpendDays = period.activeSpendDays ?? Math.max(daysInMonth(period.month), 1);
  return {
    month: period.month,
    label: period.periodLabel,
    income: period.externalIncome,
    spending: period.actualSpending,
    retained: period.netRetained,
    transactionCount: period.transactionCount,
    averageDailySpend:
      period.averageDailySpend ?? period.actualSpending / activeSpendDays,
    largestSpendDay:
      period.largestSpendDay ?? Math.max(...period.categories.map((category) => category.amount), 0),
  };
}

function calendarCells(month: string) {
  const start = parseMonth(month);
  const first = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1 - start.getUTCDay()));
  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(first);
    date.setUTCDate(first.getUTCDate() + index);
    return date.toISOString().slice(0, 10);
  });
}

function monthOptions(earliest: string, latest: string) {
  const result: string[] = [];
  let current = earliest;
  const end = addMonths(latest, 12);
  while (current <= end) {
    result.push(current);
    current = addMonths(current, 1);
  }
  return result.reverse();
}

function addMonths(month: string, offset: number) {
  const date = parseMonth(month);
  date.setUTCMonth(date.getUTCMonth() + offset);
  return monthKey(date);
}

function parseMonth(month: string) {
  const [year, value] = month.split("-").map(Number);
  return new Date(Date.UTC(year, value - 1, 1));
}

function monthKey(date: Date) {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

function monthLabel(month: string) {
  return new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" }).format(parseMonth(month));
}

function fullDateLabel(date: string) {
  return new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));
}

function daysInMonth(month: string) {
  const date = parseMonth(month);
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
}

function sum(values: number[]) {
  return values.reduce((total, value) => total + Number(value || 0), 0);
}

function average(values: number[]) {
  const usable = values.filter((value) => Number.isFinite(value) && value > 0);
  return usable.length ? sum(usable) / usable.length : 0;
}
