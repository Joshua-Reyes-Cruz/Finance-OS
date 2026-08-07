"use client";

import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BadgeDollarSign,
  Banknote,
  CircleCheck,
  CircleDollarSign,
  CircleHelp,
  Landmark,
  MoveRight,
  Repeat2,
  SearchCheck,
  WalletCards,
} from "lucide-react";
import { useState } from "react";
import { FinanceShell } from "@/components/finance-shell";
import { Card } from "@/components/ui/card";
import { useFinanceData } from "@/lib/use-finance-data";
import { formatCurrency } from "@/lib/utils";

const destinationColors = [
  "#168467",
  "#2d6f9f",
  "#d8893b",
  "#8a62a5",
  "#4b9c7f",
  "#637b93",
  "#b8c1c7",
];

export function MoneyFlowView() {
  const { data } = useFinanceData();
  const history = data.moneyFlowHistory?.length ? data.moneyFlowHistory : [data.moneyFlow];
  const [selectedMonth, setSelectedMonth] = useState(history[0]?.month);
  const selectedIndex = Math.max(history.findIndex((period) => period.month === selectedMonth), 0);
  const flow = history[selectedIndex] ?? data.moneyFlow;
  const priorFlow = history[selectedIndex + 1];
  const income = flow?.externalIncome ?? 0;
  const spending = flow?.actualSpending ?? 0;
  const retained = flow?.netRetained ?? income - spending;
  const totalUses = Math.max(spending + Math.max(retained, 0), 1);
  const categories = (flow.categories?.length ? flow.categories : data.categories)
    .filter((category) => category.amount > 0);
  const topCategories = categories.slice(0, 6);
  const otherSpending = categories
    .slice(6)
    .reduce((sum, category) => sum + category.amount, 0);
  const destinations = [
    ...topCategories,
    ...(otherSpending > 0
      ? [{ name: "Other spending", amount: otherSpending, color: "#87939f" }]
      : []),
    ...(retained >= 0
      ? [{ name: "Retained this month", amount: retained, color: "#10233f" }]
      : []),
  ];
  const largestDestination = Math.max(
    ...destinations.map((destination) => destination.amount),
    1,
  );
  const incomeTransactions = data.transactions
    .filter((transaction) => transaction.amount > 0 && transaction.category === "Income")
    .slice(0, 4);

  return (
    <FinanceShell
      title="Money Flow"
      description={`Every dollar in, every dollar out · ${flow?.periodLabel ?? "Current month"}`}
    >
      <Card className="mb-4 p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.13em] text-[#6e7a89]">Historical ledger</p>
            <h2 className="mt-1 text-lg font-semibold">Choose any synced month</h2>
            <p className="mt-1 text-xs text-[#74808d]">Every locally stored month is available when Plaid supplies that history.</p>
          </div>
          <select
            className="h-10 rounded-lg border bg-white px-3 text-sm font-semibold text-[#10233f]"
            value={flow.month}
            onChange={(event) => setSelectedMonth(event.target.value)}
            aria-label="Select money flow month"
          >
            {history.map((period) => <option key={period.month} value={period.month}>{period.periodLabel}</option>)}
          </select>
        </div>
        <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
          {history.slice(0, 6).map((period) => (
            <button
              key={period.month}
              onClick={() => setSelectedMonth(period.month)}
              className={`rounded-xl border p-3 text-left transition ${period.month === flow.month ? "border-[#168467] bg-[#edf7f2]" : "hover:bg-[#f7f9f7]"}`}
            >
              <p className="text-xs font-semibold text-[#607080]">{period.periodLabel}</p>
              <p className="mt-1 font-bold text-[#10233f]">{formatCurrency(period.netRetained)}</p>
              <p className="mt-1 text-[11px] text-[#7b8792]">retained · {period.transactionCount} entries</p>
            </button>
          ))}
        </div>
        {priorFlow ? (
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 border-t pt-3 text-xs text-[#607080]">
            <MonthChange label="Income" current={flow.externalIncome} prior={priorFlow.externalIncome} />
            <MonthChange label="Spending" current={flow.actualSpending} prior={priorFlow.actualSpending} />
            <MonthChange label="Retained" current={flow.netRetained} prior={priorFlow.netRetained} />
          </div>
        ) : null}
      </Card>
      <section className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <FlowMetric
          icon={ArrowDownRight}
          label="External income"
          value={income}
          detail="Money entering your financial system"
          tone="income"
        />
        <FlowMetric
          icon={ArrowUpRight}
          label="Actual spending"
          value={spending}
          detail="Transfers and card payments excluded"
          tone="spending"
        />
        <FlowMetric
          icon={WalletCards}
          label={retained >= 0 ? "Net retained" : "Cash-flow deficit"}
          value={Math.abs(retained)}
          detail={retained >= 0 ? "Income not consumed this month" : "Spending above detected income"}
          tone={retained >= 0 ? "retained" : "spending"}
        />
        <FlowMetric
          icon={Repeat2}
          label="Internal movement"
          value={flow?.internalTransfers ?? 0}
          detail="Visible, but never counted as spending"
          tone="transfer"
        />
      </section>

      <section className="mt-4 grid gap-4 2xl:grid-cols-[1.65fr_.7fr]">
        <Card className="overflow-hidden p-0">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b bg-[#fbfcfa] px-5 py-4">
            <div>
              <div className="flex items-center gap-2">
                <CircleDollarSign className="size-5 text-[#168467]" />
                <h2 className="text-lg font-semibold">Where this month&apos;s money went</h2>
              </div>
              <p className="mt-1 text-xs text-[#74808d]">
                Economic activity—not bank noise. Internal transfers stay outside the spending total.
              </p>
            </div>
            <span className="rounded-full border bg-white px-3 py-1.5 text-xs font-semibold text-[#526171]">
              {flow?.periodLabel ?? "Current month"}
            </span>
          </div>

          <div className="p-5 lg:p-6">
            <div className="grid items-stretch gap-4 lg:grid-cols-[.82fr_46px_1fr_46px_1.2fr]">
              <div className="flex flex-col justify-center rounded-2xl border border-[#cfe5dc] bg-[#edf7f2] p-5">
                <div className="grid size-10 place-items-center rounded-xl bg-[#168467] text-white">
                  <Banknote className="size-5" />
                </div>
                <p className="mt-4 text-xs font-semibold uppercase tracking-[0.13em] text-[#537566]">
                  Sources
                </p>
                <p className="mt-1 text-2xl font-bold tracking-tight text-[#10233f]">
                  {formatCurrency(income)}
                </p>
                <div className="mt-4 space-y-2 border-t border-[#cfe5dc] pt-3">
                  {incomeTransactions.length ? (
                    incomeTransactions.map((transaction) => (
                      <div key={transaction.id} className="flex items-center justify-between gap-3 text-xs">
                        <span className="truncate font-medium text-[#526171]">{transaction.merchant}</span>
                        <span className="font-semibold text-[#168467]">{formatCurrency(transaction.amount)}</span>
                      </div>
                    ))
                  ) : (
                    <p className="text-xs leading-5 text-[#6e7a89]">No external income has been classified for this period.</p>
                  )}
                </div>
              </div>

              <FlowConnector />

              <div className="flex flex-col justify-center rounded-2xl bg-[#10233f] p-5 text-white shadow-[0_14px_38px_rgba(16,35,63,.14)]">
                <div className="grid size-10 place-items-center rounded-xl bg-white/10 text-[#8ed9bc]">
                  <Landmark className="size-5" />
                </div>
                <p className="mt-4 text-xs font-semibold uppercase tracking-[0.13em] text-[#9eb0c5]">
                  Available to allocate
                </p>
                <p className="mt-1 text-2xl font-bold tracking-tight">{formatCurrency(income)}</p>
                <div className="mt-4 grid grid-cols-2 gap-2 border-t border-white/10 pt-3 text-xs">
                  <div>
                    <p className="text-[#9eb0c5]">Consumed</p>
                    <p className="mt-1 font-bold">{income > 0 ? `${Math.min((spending / income) * 100, 999).toFixed(1)}%` : "—"}</p>
                  </div>
                  <div>
                    <p className="text-[#9eb0c5]">Retained</p>
                    <p className="mt-1 font-bold text-[#8ed9bc]">{income > 0 ? `${Math.max((retained / income) * 100, 0).toFixed(1)}%` : "—"}</p>
                  </div>
                </div>
              </div>

              <FlowConnector />

              <div className="rounded-2xl border bg-[#fbfcfa] p-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.13em] text-[#6e7a89]">Destinations</p>
                    <p className="mt-1 text-sm font-semibold text-[#10233f]">Actual uses of money</p>
                  </div>
                  <BadgeDollarSign className="size-5 text-[#168467]" />
                </div>
                <div className="mt-4 space-y-3">
                  {destinations.length ? destinations.map((destination, index) => (
                    <a
                      key={destination.name}
                      href={destination.name === "Retained this month" ? "/accounts" : `/transactions?category=${encodeURIComponent(destination.name)}`}
                      className="group block"
                    >
                      <div className="flex items-center justify-between gap-3 text-xs">
                        <span className="font-medium text-[#526171] group-hover:text-[#10233f]">{destination.name}</span>
                        <span className="font-bold text-[#10233f]">{formatCurrency(destination.amount)}</span>
                      </div>
                      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[#e8ecea]">
                        <div
                          className="h-full rounded-full transition-all group-hover:brightness-95"
                          style={{
                            width: `${Math.max((destination.amount / largestDestination) * 100, 2)}%`,
                            backgroundColor: destination.color || destinationColors[index % destinationColors.length],
                          }}
                        />
                      </div>
                    </a>
                  )) : (
                    <div className="rounded-xl border border-dashed p-4 text-xs leading-5 text-[#6e7a89]">
                      Connect and sync an account to populate the flow.
                    </div>
                  )}
                </div>
                <p className="mt-4 border-t pt-3 text-[11px] leading-5 text-[#7b8792]">
                  {formatCurrency(totalUses)} allocated across detected spending and retained cash flow.
                </p>
              </div>
            </div>

            <div className="mt-5 grid gap-3 border-t pt-5 sm:grid-cols-3">
              <MiniStat label="Income detected" value={formatCurrency(income)} />
              <MiniStat label="Lifestyle consumed" value={formatCurrency(spending)} />
              <MiniStat label="Surplus / deficit" value={`${retained >= 0 ? "+" : "−"}${formatCurrency(Math.abs(retained))}`} highlight={retained >= 0} />
            </div>
          </div>
        </Card>

        <div className="space-y-4">
          <Card className="p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <SearchCheck className="size-5 text-[#168467]" />
                  <h2 className="text-lg font-semibold">Flow confidence</h2>
                </div>
                <p className="mt-1 text-xs text-[#75808d]">How much of this month is classified</p>
              </div>
              <span className="text-2xl font-bold tracking-tight text-[#10233f]">
                {(flow?.classificationCoverage ?? 100).toFixed(1)}%
              </span>
            </div>
            <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-[#e7ebe9]">
              <div className="h-full rounded-full bg-[#168467]" style={{ width: `${Math.min(flow?.classificationCoverage ?? 100, 100)}%` }} />
            </div>
            <div className="mt-5 space-y-3 text-xs">
              <ConfidenceRow icon={CircleCheck} label="Matched internal transfers" value={`${flow?.matchedTransferCount ?? 0}`} positive />
              <ConfidenceRow icon={CircleHelp} label="Transfers needing review" value={`${flow?.reviewTransferCount ?? 0}`} positive={(flow?.reviewTransferCount ?? 0) === 0} />
              <ConfidenceRow icon={CircleCheck} label="Pending transactions" value={`${data.transactions.filter((transaction) => transaction.pending).length}`} positive={data.transactions.every((transaction) => !transaction.pending)} />
            </div>
            <a href="/transactions" className="mt-5 flex items-center justify-between rounded-lg border px-3 py-2.5 text-xs font-semibold text-[#10233f] transition hover:bg-[#f4f6f3]">
              Review the transaction ledger
              <ArrowRight className="size-4 text-[#168467]" />
            </a>
          </Card>

          <Card className="p-5">
            <div className="flex items-center gap-2">
              <Repeat2 className="size-5 text-[#2d6f9f]" />
              <h2 className="text-lg font-semibold">Money that only moved</h2>
            </div>
            <p className="mt-2 text-3xl font-bold tracking-tight text-[#10233f]">{formatCurrency(flow?.internalTransfers ?? 0)}</p>
            <p className="mt-2 text-xs leading-5 text-[#6e7a89]">
              Account transfers and matched payment movements remain visible without inflating income or spending.
            </p>
            <div className="mt-4 flex items-center gap-2 rounded-lg bg-[#eef4f8] px-3 py-2.5 text-xs font-medium text-[#365c78]">
              <MoveRight className="size-4" />
              Internal movement has no net-worth effect
            </div>
          </Card>
        </div>
      </section>

      <Card className="mt-4 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Accounting boundary</h2>
            <p className="mt-1 text-xs text-[#75808d]">What this page counts—and what it deliberately keeps separate</p>
          </div>
          <span className="rounded-full bg-[#edf4ee] px-3 py-1.5 text-xs font-semibold text-[#168467]">Personal cash flow</span>
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          <BoundaryItem icon={CircleDollarSign} title="Income" detail="Only external deposits with payroll or income evidence." />
          <BoundaryItem icon={BadgeDollarSign} title="Spending" detail="Purchases and bills. Transfers and matched card payments are excluded." />
          <BoundaryItem icon={Repeat2} title="Movement" detail="Money changing accounts is shown for visibility, never counted twice." />
        </div>
      </Card>
    </FinanceShell>
  );
}

function MonthChange({ label, current, prior }: { label: string; current: number; prior: number }) {
  const change = prior === 0 ? null : ((current - prior) / Math.abs(prior)) * 100;
  return <span><strong className="text-[#10233f]">{label}:</strong> {change == null ? "no prior baseline" : `${change >= 0 ? "+" : ""}${change.toFixed(1)}% vs prior month`}</span>;
}

function FlowMetric({ icon: Icon, label, value, detail, tone }: { icon: typeof Banknote; label: string; value: number; detail: string; tone: "income" | "spending" | "retained" | "transfer" }) {
  const colors = {
    income: "bg-[#edf7f2] text-[#168467]",
    spending: "bg-[#fbefef] text-[#c84c58]",
    retained: "bg-[#eef1f6] text-[#10233f]",
    transfer: "bg-[#eef4f8] text-[#2d6f9f]",
  };
  return (
    <Card className="p-4">
      <div className={`grid size-9 place-items-center rounded-full ${colors[tone]}`}><Icon className="size-[18px]" /></div>
      <p className="mt-4 text-xs font-medium text-[#6e7a89]">{label}</p>
      <p className="mt-1 text-[27px] font-bold tracking-[-0.035em] text-[#10233f]">{formatCurrency(value)}</p>
      <p className="mt-1 text-[11px] text-[#8a949f]">{detail}</p>
    </Card>
  );
}

function FlowConnector() {
  return <div className="hidden items-center justify-center text-[#89a69b] lg:flex"><div className="h-px flex-1 bg-[#bdd1c9]" /><ArrowRight className="size-5 shrink-0" /></div>;
}

function MiniStat({ label, value, highlight = false }: { label: string; value: string; highlight?: boolean }) {
  return <div className="rounded-xl bg-[#f5f6f3] px-4 py-3"><p className="text-[11px] font-medium text-[#7a8591]">{label}</p><p className={`mt-1 text-lg font-bold ${highlight ? "text-[#168467]" : "text-[#10233f]"}`}>{value}</p></div>;
}

function ConfidenceRow({ icon: Icon, label, value, positive }: { icon: typeof CircleCheck; label: string; value: string; positive: boolean }) {
  return <div className="flex items-center gap-2"><Icon className={`size-4 ${positive ? "text-[#168467]" : "text-[#c87a2e]"}`} /><span className="flex-1 text-[#526171]">{label}</span><span className="font-bold text-[#10233f]">{value}</span></div>;
}

function BoundaryItem({ icon: Icon, title, detail }: { icon: typeof CircleCheck; title: string; detail: string }) {
  return <div className="rounded-xl border bg-[#fbfcfa] p-4"><Icon className="size-5 text-[#168467]" /><p className="mt-3 text-sm font-semibold text-[#10233f]">{title}</p><p className="mt-1 text-xs leading-5 text-[#6e7a89]">{detail}</p></div>;
}
