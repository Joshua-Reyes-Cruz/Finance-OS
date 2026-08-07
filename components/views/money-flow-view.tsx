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
  Info,
  MoveRight,
  Repeat2,
  SearchCheck,
  WalletCards,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Sankey } from "recharts";
import type {
  LinkProps as RechartsSankeyLinkProps,
  NodeProps as RechartsSankeyNodeProps,
} from "recharts/types/chart/Sankey";
import { FinanceShell } from "@/components/finance-shell";
import { Card } from "@/components/ui/card";
import { useFinanceData } from "@/lib/use-finance-data";
import type { MoneyFlow } from "@/lib/types";
import { formatCurrency } from "@/lib/utils";

const sourceColors = ["#3f8587", "#57a0a1", "#78b8b7", "#2d6f9f", "#6f8fa6"];
const destinationColors = [
  "#bd5356",
  "#cf6d70",
  "#df8f91",
  "#a94a59",
  "#c67b68",
  "#9b647d",
  "#d19a76",
];

type FlowNodeDatum = {
  name: string;
  amount: number;
  percentage: number;
  color: string;
  role: "income-source" | "income-pool" | "shortfall" | "spending-pool" | "category" | "retained";
};

type FlowLinkDatum = {
  source: number;
  target: number;
  value: number;
  color: string;
  label: string;
};

export function MoneyFlowView() {
  const { data } = useFinanceData();
  const history = data.moneyFlowHistory?.length ? data.moneyFlowHistory : [data.moneyFlow];
  const [selectedMonth, setSelectedMonth] = useState(history[0]?.month);
  const selectedIndex = Math.max(
    history.findIndex((period) => period.month === selectedMonth),
    0,
  );
  const flow = history[selectedIndex] ?? data.moneyFlow;
  const priorFlow = history[selectedIndex + 1];
  const income = flow?.externalIncome ?? 0;
  const spending = flow?.actualSpending ?? 0;
  const retained = flow?.netRetained ?? income - spending;
  const incomeSourceCount = flow.incomeSources?.length || (income > 0 ? 1 : 0);
  const activeSpendDays = flow.activeSpendDays ?? Math.max(Math.min(flow.transactionCount, 30), 1);
  const averageDailySpend = flow.averageDailySpend ?? spending / activeSpendDays;
  const largestSpendDay = flow.largestSpendDay ?? Math.max(
    ...flow.categories.map((category) => category.amount),
    0,
  );
  const sankey = useMemo(() => buildSankeyData(flow), [flow]);
  const chartHeight = Math.max(
    500,
    Math.max(sankey.sourceCount, sankey.destinationCount) * 58 + 110,
  );

  return (
    <FinanceShell
      title="Money Flow"
      description={`Every dollar in, every dollar out · ${flow?.periodLabel ?? "Current month"}`}
    >
      <Card className="mb-4 p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.13em] text-[#6e7a89]">
              Historical ledger
            </p>
            <h2 className="mt-1 text-lg font-semibold">Choose any synced month</h2>
            <p className="mt-1 text-xs text-[#74808d]">
              Every locally stored month is available when Plaid supplies that history.
            </p>
          </div>
          <select
            className="h-10 rounded-lg border bg-white px-3 text-sm font-semibold text-[#10233f]"
            value={flow.month}
            onChange={(event) => setSelectedMonth(event.target.value)}
            aria-label="Select money flow month"
          >
            {history.map((period) => (
              <option key={period.month} value={period.month}>
                {period.periodLabel}
              </option>
            ))}
          </select>
        </div>
        <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
          {history.slice(0, 6).map((period) => (
            <button
              key={period.month}
              onClick={() => setSelectedMonth(period.month)}
              className={`rounded-xl border p-3 text-left transition ${
                period.month === flow.month
                  ? "border-[#168467] bg-[#edf7f2]"
                  : "hover:bg-[#f7f9f7]"
              }`}
            >
              <p className="text-xs font-semibold text-[#607080]">{period.periodLabel}</p>
              <p className="mt-1 font-bold text-[#10233f]">{formatCurrency(period.netRetained)}</p>
              <p className="mt-1 text-[11px] text-[#7b8792]">
                retained · {period.transactionCount} entries
              </p>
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

      <Card className="mt-4 overflow-hidden p-0">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b bg-[#fbfcfa] px-5 py-4">
          <div>
            <div className="flex items-center gap-2">
              <CircleDollarSign className="size-5 text-[#168467]" />
              <h2 className="text-lg font-semibold">Sources → monthly pool → actual uses</h2>
            </div>
            <p className="mt-1 text-xs text-[#74808d]">
              Band width equals dollars. Actual uses of money reconcile to the same monthly transaction ledger.
            </p>
          </div>
          <span className="rounded-full border bg-white px-3 py-1.5 text-xs font-semibold text-[#526171]">
            {flow?.periodLabel ?? "Current month"}
          </span>
        </div>

        {sankey.data.links.length ? (
          <div className="overflow-x-auto bg-white px-2 py-4 sm:px-4">
            <div className="mx-auto min-w-[1080px]" style={{ width: 1120, height: chartHeight }}>
              <Sankey
                width={1120}
                height={chartHeight}
                data={sankey.data}
                margin={{ top: 28, right: 195, bottom: 28, left: 195 }}
                nodeWidth={13}
                nodePadding={22}
                linkCurvature={0.55}
                iterations={48}
                sort
                node={renderSankeyNode}
                link={renderSankeyLink}
              />
            </div>
          </div>
        ) : (
          <div className="grid min-h-80 place-items-center p-8 text-center">
            <div>
              <CircleDollarSign className="mx-auto size-8 text-[#a4adb5]" />
              <p className="mt-3 text-sm font-semibold text-[#10233f]">No flow to draw for this month</p>
              <p className="mt-1 text-xs text-[#74808d]">Connect and sync transactions, or choose another historical month.</p>
            </div>
          </div>
        )}

        <div className="grid border-t bg-[#fbfcfa] md:grid-cols-3">
          <FlowNote
            icon={Banknote}
            title={`${incomeSourceCount} detected income source${incomeSourceCount === 1 ? "" : "s"}`}
            detail="Deposits are grouped by their Plaid merchant or transaction description."
          />
          <FlowNote
            icon={Repeat2}
            title={`${formatCurrency(flow.internalTransfers)} excluded from consumption`}
            detail={`${flow.matchedTransferCount} matched transfer pair${flow.matchedTransferCount === 1 ? "" : "s"} remain visible without double counting.`}
          />
          <FlowNote
            icon={Info}
            title="Net-pay boundary"
            detail="Plaid sees the paycheck after payroll deductions. Taxes, insurance, benefits, and withholding require payroll or paystub data, so Finance OS does not invent them."
          />
        </div>
      </Card>

      <section className="mt-4 grid gap-4 lg:grid-cols-3">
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
            <div
              className="h-full rounded-full bg-[#168467]"
              style={{ width: `${Math.min(flow?.classificationCoverage ?? 100, 100)}%` }}
            />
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

        <Card className="p-5">
          <div className="flex items-center gap-2">
            <BadgeDollarSign className="size-5 text-[#bd5356]" />
            <h2 className="text-lg font-semibold">Daily spending reality</h2>
          </div>
          <p className="mt-2 text-3xl font-bold tracking-tight text-[#10233f]">{formatCurrency(largestSpendDay)}</p>
          <p className="mt-1 text-xs text-[#6e7a89]">Largest spending day in {flow.periodLabel}</p>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <MiniStat label="Active spend days" value={`${activeSpendDays}`} />
            <MiniStat label="Average / active day" value={formatCurrency(averageDailySpend)} />
          </div>
        </Card>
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

function buildSankeyData(flow: MoneyFlow) {
  const income = Math.max(flow.externalIncome, 0);
  const spending = Math.max(flow.actualSpending, 0);
  const retained = Math.max(flow.netRetained, 0);
  const nodes: FlowNodeDatum[] = [];
  const links: FlowLinkDatum[] = [];
  const addNode = (node: FlowNodeDatum) => {
    nodes.push(node);
    return nodes.length - 1;
  };

  let incomePool: number | null = null;
  const sources = flow.incomeSources?.length
    ? flow.incomeSources
    : income > 0
      ? [{ name: "Detected income", amount: income, transactionCount: 0, color: sourceColors[0] }]
      : [];

  if (income > 0) {
    incomePool = addNode({
      name: "External income",
      amount: income,
      percentage: 100,
      color: "#2f7476",
      role: "income-pool",
    });
    sources.forEach((source, index) => {
      const sourceIndex = addNode({
        name: source.name,
        amount: source.amount,
        percentage: percentage(source.amount, income),
        color: source.color || sourceColors[index % sourceColors.length],
        role: "income-source",
      });
      links.push({
        source: sourceIndex,
        target: incomePool as number,
        value: Math.max(source.amount, 0.01),
        color: source.color || sourceColors[index % sourceColors.length],
        label: `${source.name} to external income`,
      });
    });
  }

  let spendingPool: number | null = null;
  if (spending > 0) {
    spendingPool = addNode({
      name: "Posted spending",
      amount: spending,
      percentage: percentage(spending, Math.max(income, spending)),
      color: "#b84e53",
      role: "spending-pool",
    });
    if (incomePool !== null) {
      const fundedByIncome = Math.min(income, spending);
      if (fundedByIncome > 0) {
        links.push({
          source: incomePool,
          target: spendingPool,
          value: fundedByIncome,
          color: "#d77779",
          label: "Income used for posted spending",
        });
      }
    }
    if (spending > income) {
      const shortfall = spending - income;
      const shortfallIndex = addNode({
        name: "Prior cash / credit",
        amount: shortfall,
        percentage: percentage(shortfall, spending),
        color: "#6f7f91",
        role: "shortfall",
      });
      links.push({
        source: shortfallIndex,
        target: spendingPool,
        value: shortfall,
        color: "#8795a3",
        label: "Spending funded beyond detected income",
      });
    }

    const topCategories = flow.categories.filter((category) => category.amount > 0).slice(0, 7);
    const otherAmount = flow.categories
      .filter((category) => category.amount > 0)
      .slice(7)
      .reduce((sum, category) => sum + category.amount, 0);
    const categories = [
      ...topCategories,
      ...(otherAmount > 0
        ? [{ name: "Other spending", amount: otherAmount, color: "#9d7e84" }]
        : []),
    ];
    if (!categories.length) {
      categories.push({ name: "Uncategorized spending", amount: spending, color: destinationColors[0] });
    }
    categories.forEach((category, index) => {
      const color = category.color || destinationColors[index % destinationColors.length];
      const categoryIndex = addNode({
        name: category.name,
        amount: category.amount,
        percentage: percentage(category.amount, spending),
        color,
        role: "category",
      });
      links.push({
        source: spendingPool as number,
        target: categoryIndex,
        value: Math.max(category.amount, 0.01),
        color,
        label: `Posted spending to ${category.name}`,
      });
    });
  }

  if (incomePool !== null && retained > 0) {
    const retainedIndex = addNode({
      name: "Net retained",
      amount: retained,
      percentage: percentage(retained, income),
      color: "#18324f",
      role: "retained",
    });
    links.push({
      source: incomePool,
      target: retainedIndex,
      value: retained,
      color: "#395672",
      label: "Income retained after spending",
    });
  }

  return {
    data: { nodes, links },
    sourceCount: nodes.filter((node) => node.role === "income-source" || node.role === "shortfall").length,
    destinationCount: nodes.filter((node) => node.role === "category" || node.role === "retained").length,
  };
}

function renderSankeyNode(props: RechartsSankeyNodeProps) {
  const { x, y, width, height } = props;
  const node = props.payload as typeof props.payload & FlowNodeDatum;
  const labelOnLeft = node.role === "income-source" || node.role === "shortfall";
  const labelX = labelOnLeft ? x - 10 : x + width + 10;
  const anchor = labelOnLeft ? "end" : "start";
  const labelY = y + Math.max(height / 2, 8) - 4;
  return (
    <g key={`flow-node-${props.index}`}>
      <title>{`${node.name}: ${formatCurrency(node.amount)} (${node.percentage.toFixed(1)}%)`}</title>
      <rect x={x} y={y} width={width} height={Math.max(height, 3)} rx={1.5} fill={node.color} />
      <text x={labelX} y={labelY} textAnchor={anchor} fill="#243443" fontSize={11.5} fontWeight={650}>
        {truncateLabel(node.name)}
        <tspan x={labelX} dy={15} fill="#6b7783" fontSize={10.5} fontWeight={500}>
          {formatCurrency(node.amount)} · {node.percentage.toFixed(1)}%
        </tspan>
      </text>
    </g>
  );
}

function renderSankeyLink(props: RechartsSankeyLinkProps) {
  const {
    sourceX,
    sourceY,
    sourceControlX,
    targetX,
    targetY,
    targetControlX,
    linkWidth,
  } = props;
  const link = props.payload as typeof props.payload & FlowLinkDatum;
  return (
    <path
      key={`flow-link-${props.index}`}
      d={`M${sourceX},${sourceY} C${sourceControlX},${sourceY} ${targetControlX},${targetY} ${targetX},${targetY}`}
      fill="none"
      stroke={link.color}
      strokeWidth={Math.max(linkWidth, 1)}
      strokeOpacity={0.42}
    >
      <title>{`${link.label}: ${formatCurrency(link.value)}`}</title>
    </path>
  );
}

function percentage(value: number, total: number) {
  return total > 0 ? (value / total) * 100 : 0;
}

function truncateLabel(value: string) {
  return value.length > 25 ? `${value.slice(0, 23)}…` : value;
}

function MonthChange({ label, current, prior }: { label: string; current: number; prior: number }) {
  const change = prior === 0 ? null : ((current - prior) / Math.abs(prior)) * 100;
  return (
    <span>
      <strong className="text-[#10233f]">{label}:</strong>{" "}
      {change == null
        ? "no prior baseline"
        : `${change >= 0 ? "+" : ""}${change.toFixed(1)}% vs prior month`}
    </span>
  );
}

function FlowMetric({
  icon: Icon,
  label,
  value,
  detail,
  tone,
}: {
  icon: typeof Banknote;
  label: string;
  value: number;
  detail: string;
  tone: "income" | "spending" | "retained" | "transfer";
}) {
  const colors = {
    income: "bg-[#edf7f2] text-[#168467]",
    spending: "bg-[#fbefef] text-[#c84c58]",
    retained: "bg-[#eef1f6] text-[#10233f]",
    transfer: "bg-[#eef4f8] text-[#2d6f9f]",
  };
  return (
    <Card className="p-4">
      <div className={`grid size-9 place-items-center rounded-full ${colors[tone]}`}>
        <Icon className="size-[18px]" />
      </div>
      <p className="mt-4 text-xs font-medium text-[#6e7a89]">{label}</p>
      <p className="mt-1 text-[27px] font-bold tracking-[-0.035em] text-[#10233f]">{formatCurrency(value)}</p>
      <p className="mt-1 text-[11px] text-[#8a949f]">{detail}</p>
    </Card>
  );
}

function FlowNote({ icon: Icon, title, detail }: { icon: typeof Banknote; title: string; detail: string }) {
  return (
    <div className="border-b p-4 last:border-b-0 md:border-b-0 md:border-r md:last:border-r-0">
      <div className="flex items-start gap-3">
        <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-white text-[#168467] shadow-sm">
          <Icon className="size-4" />
        </div>
        <div>
          <p className="text-xs font-semibold text-[#10233f]">{title}</p>
          <p className="mt-1 text-[11px] leading-5 text-[#6e7a89]">{detail}</p>
        </div>
      </div>
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-[#f5f6f3] px-3 py-3">
      <p className="text-[10px] font-medium text-[#7a8591]">{label}</p>
      <p className="mt-1 text-sm font-bold text-[#10233f]">{value}</p>
    </div>
  );
}

function ConfidenceRow({
  icon: Icon,
  label,
  value,
  positive,
}: {
  icon: typeof CircleCheck;
  label: string;
  value: string;
  positive: boolean;
}) {
  return (
    <div className="flex items-center gap-2">
      <Icon className={`size-4 ${positive ? "text-[#168467]" : "text-[#c87a2e]"}`} />
      <span className="flex-1 text-[#526171]">{label}</span>
      <span className="font-bold text-[#10233f]">{value}</span>
    </div>
  );
}

function BoundaryItem({
  icon: Icon,
  title,
  detail,
}: {
  icon: typeof CircleCheck;
  title: string;
  detail: string;
}) {
  return (
    <div className="rounded-xl border bg-[#fbfcfa] p-4">
      <Icon className="size-5 text-[#168467]" />
      <p className="mt-3 text-sm font-semibold text-[#10233f]">{title}</p>
      <p className="mt-1 text-xs leading-5 text-[#6e7a89]">{detail}</p>
    </div>
  );
}
