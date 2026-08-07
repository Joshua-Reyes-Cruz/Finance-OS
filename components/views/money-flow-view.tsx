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
import { useMemo, useState, type ReactNode } from "react";
import { Sankey } from "recharts";
import type {
  LinkProps as RechartsSankeyLinkProps,
  NodeProps as RechartsSankeyNodeProps,
} from "recharts/types/chart/Sankey";
import { FinanceShell } from "@/components/finance-shell";
import { PayrollCsvImport } from "@/components/payroll-csv-import";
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
  role: "source" | "pool" | "shortfall" | "use" | "category" | "retained";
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
  const payroll = flow.payroll;
  const invested = flow.investmentContributions ?? 0;
  const wealthAdded = flow.wealthAdded ?? retained + (flow.directPayrollInvestments ?? 0);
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

      <section className="grid gap-3 md:grid-cols-2 xl:grid-cols-6">
        <FlowMetric
          icon={Banknote}
          label={payroll ? "Gross payroll" : "Detected income"}
          value={payroll?.grossPay ?? income}
          detail={payroll ? "Before taxes and payroll allocations" : "Money entering your financial system"}
          tone="income"
        />
        <FlowMetric
          icon={ArrowDownRight}
          label="Bank net income"
          value={income}
          detail={payroll ? "Net pay plus other bank income" : "Money entering your financial system"}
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
          label="Invested / allocated"
          value={invested}
          detail="Payroll-direct plus cash-funded investing"
          tone="retained"
        />
        <FlowMetric
          icon={CircleDollarSign}
          label={wealthAdded >= 0 ? "Wealth added" : "Wealth draw"}
          value={Math.abs(wealthAdded)}
          detail="Cash retained plus direct asset additions"
          tone={wealthAdded >= 0 ? "retained" : "spending"}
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
              <h2 className="text-lg font-semibold">
                {payroll ? "Gross earnings → deductions → cash and investments" : "Sources → monthly pool → actual uses"}
              </h2>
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
            title={payroll ? `${payroll.statementCount} reconciled pay statement${payroll.statementCount === 1 ? "" : "s"}` : `${incomeSourceCount} detected income source${incomeSourceCount === 1 ? "" : "s"}`}
            detail={payroll ? `${formatCurrency(payroll.grossPay)} gross pay is separated from bank net pay.` : "Deposits are grouped by their Plaid merchant or transaction description."}
          />
          <FlowNote
            icon={Repeat2}
            title={`${formatCurrency(flow.internalTransfers)} excluded from consumption`}
            detail={`${flow.matchedTransferCount} matched transfer pair${flow.matchedTransferCount === 1 ? "" : "s"} remain visible without double counting.`}
          />
          <FlowNote
            icon={Info}
            title={payroll ? "Payroll-to-bank reconciliation" : "Net-pay boundary"}
            detail={payroll ? `${payroll.matchedNetPayCount} of ${payroll.statementCount} net-pay amounts matched bank deposits. Matched deposits are excluded from income before payroll net pay is added once.` : "Plaid sees the paycheck after payroll deductions. Import the payroll ledger to add exact taxes, benefits, and withholding."}
          />
        </div>
      </Card>

      {payroll ? (
        <Card className="mt-4 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold">Payroll reconciliation</h2>
              <p className="mt-1 text-xs text-[#75808d]">
                Exact statement values for {flow.periodLabel}; no tax or contribution estimates.
              </p>
            </div>
            <span className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
              payroll.unmatchedNetPayCount === 0
                ? "bg-[#edf7f2] text-[#168467]"
                : "bg-[#fff4df] text-[#a46725]"
            }`}>
              {payroll.matchedNetPayCount}/{payroll.statementCount} bank matches
            </span>
          </div>
          <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            <BreakdownGroup title="Earnings">
              <BreakdownRow label="Base salary" value={payroll.basePay} />
              <BreakdownRow label="Stock award income" value={payroll.stockAwardIncome} />
              <BreakdownRow label="Other earnings" value={payroll.otherEarnings} />
              <BreakdownRow label="Gross payroll" value={payroll.grossPay} strong />
            </BreakdownGroup>
            <BreakdownGroup title="Taxes">
              <BreakdownRow label="Federal income" value={payroll.federalIncomeTax} />
              <BreakdownRow label="Social Security" value={payroll.socialSecurityTax} />
              <BreakdownRow label="Medicare" value={payroll.medicareTax} />
              <BreakdownRow label="WA Cares / local" value={payroll.stateAndLocalTax} />
              <BreakdownRow label="Total taxes" value={payroll.taxes} strong />
            </BreakdownGroup>
            <BreakdownGroup title="Direct asset additions">
              <BreakdownRow label="401(k) employee" value={payroll.retirementPretax + payroll.retirementRoth} />
              <BreakdownRow label="HSA employee" value={payroll.hsaEmployee} />
              <BreakdownRow label="ESPP" value={payroll.espp} />
              <BreakdownRow label="Employer additions" value={payroll.employerDirectInvestments} />
              <BreakdownRow label="Net stock award" value={payroll.stockAwardNetValue} />
              <BreakdownRow label="Total direct" value={flow.directPayrollInvestments ?? 0} strong />
            </BreakdownGroup>
            <BreakdownGroup title="Monthly outcome">
              <BreakdownRow label="Bank net pay" value={payroll.netPay} />
              <BreakdownRow label="Other bank income" value={Math.max(flow.externalIncome - payroll.netPay, 0)} />
              <BreakdownRow label="Actual spending" value={flow.actualSpending} />
              <BreakdownRow label="Cash retained" value={flow.cashRetained ?? 0} />
              <BreakdownRow label="Wealth added" value={flow.wealthAdded ?? 0} strong />
            </BreakdownGroup>
          </div>
        </Card>
      ) : null}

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

      <PayrollCsvImport payroll={data.payroll} />
    </FinanceShell>
  );
}

function buildSankeyData(flow: MoneyFlow) {
  const income = Math.max(flow.externalIncome, 0);
  const spending = Math.max(flow.actualSpending, 0);
  const cashFunded = Math.max(flow.cashFundedInvestments ?? 0, 0);
  const directInvesting = Math.max(flow.directPayrollInvestments ?? 0, 0);
  const totalInvesting = directInvesting + cashFunded;
  const cashRetained = Math.max(
    flow.cashRetained ?? income - spending - cashFunded,
    0,
  );
  const denominator = Math.max(
    flow.payroll?.grossPay ?? income,
    income + directInvesting,
    spending,
    1,
  );
  const nodes: FlowNodeDatum[] = [];
  const links: FlowLinkDatum[] = [];
  const addNode = (node: FlowNodeDatum) => {
    nodes.push(node);
    return nodes.length - 1;
  };
  const addLink = (
    source: number,
    target: number,
    value: number,
    color: string,
    label: string,
  ) => {
    if (value > 0) links.push({ source, target, value, color, label });
  };

  let incomePool: number | null = null;
  let investmentPool: number | null = null;
  const payroll = flow.payroll;

  if (payroll) {
    const grossPool = addNode({
      name: "Gross payroll",
      amount: payroll.grossPay,
      percentage: 100,
      color: "#2f7476",
      role: "pool",
    });
    [
      { name: "Base salary", amount: payroll.basePay, color: sourceColors[0] },
      { name: "Stock award income", amount: payroll.stockAwardIncome, color: sourceColors[1] },
      { name: "Other earnings", amount: payroll.otherEarnings, color: sourceColors[2] },
    ]
      .filter((source) => source.amount > 0)
      .forEach((source) => {
        const sourceIndex = addNode({
          name: source.name,
          amount: source.amount,
          percentage: percentage(source.amount, payroll.grossPay),
          color: source.color,
          role: "source",
        });
        addLink(sourceIndex, grossPool, source.amount, source.color, `${source.name} to gross payroll`);
      });

    const taxNode = addNode({
      name: "Payroll taxes",
      amount: payroll.taxes,
      percentage: percentage(payroll.taxes, payroll.grossPay),
      color: "#bd5356",
      role: "use",
    });
    addLink(grossPool, taxNode, payroll.taxes, "#d77879", "Gross payroll to taxes");
    if (payroll.employeeBenefits > 0) {
      const benefitNode = addNode({
        name: "Insurance / benefits",
        amount: payroll.employeeBenefits,
        percentage: percentage(payroll.employeeBenefits, payroll.grossPay),
        color: "#c67b68",
        role: "use",
      });
      addLink(grossPool, benefitNode, payroll.employeeBenefits, "#d79580", "Gross payroll to benefits");
    }

    incomePool = addNode({
      name: "Bank cash pool",
      amount: income,
      percentage: percentage(income, denominator),
      color: "#347f81",
      role: "pool",
    });
    addLink(grossPool, incomePool, payroll.netPay, "#77b8b6", "Gross payroll to bank net pay");

    if (totalInvesting > 0) {
      investmentPool = addNode({
        name: "Invested / allocated",
        amount: totalInvesting,
        percentage: percentage(totalInvesting, denominator),
        color: "#315a7c",
        role: "pool",
      });
      addLink(
        grossPool,
        investmentPool,
        payroll.employeeDirectInvestments + payroll.stockAwardNetValue,
        "#7596b0",
        "Employee payroll allocations",
      );
      if (payroll.employerDirectInvestments > 0) {
        const employerNode = addNode({
          name: "Employer contributions",
          amount: payroll.employerDirectInvestments,
          percentage: percentage(payroll.employerDirectInvestments, denominator),
          color: "#6f8fa6",
          role: "source",
        });
        addLink(
          employerNode,
          investmentPool,
          payroll.employerDirectInvestments,
          "#8aa7b5",
          "Employer contributions to investments",
        );
      }
    }
    const otherBankIncome = Math.max(income - payroll.netPay, 0);
    if (otherBankIncome > 0) {
      const otherIncomeNode = addNode({
        name: "Other bank income",
        amount: otherBankIncome,
        percentage: percentage(otherBankIncome, denominator),
        color: sourceColors[3],
        role: "source",
      });
      addLink(otherIncomeNode, incomePool, otherBankIncome, sourceColors[3], "Other income to bank cash");
    }
  } else if (income > 0) {
    incomePool = addNode({
      name: "External income",
      amount: income,
      percentage: 100,
      color: "#2f7476",
      role: "pool",
    });
    const sources = flow.incomeSources?.length
      ? flow.incomeSources
      : [{ name: "Detected income", amount: income, transactionCount: 0, color: sourceColors[0] }];
    sources.forEach((source, index) => {
      const sourceIndex = addNode({
        name: source.name,
        amount: source.amount,
        percentage: percentage(source.amount, income),
        color: source.color || sourceColors[index % sourceColors.length],
        role: "source",
      });
      addLink(
        sourceIndex,
        incomePool as number,
        source.amount,
        source.color || sourceColors[index % sourceColors.length],
        `${source.name} to external income`,
      );
    });
  }

  let spendingPool: number | null = null;
  if (spending > 0) {
    spendingPool = addNode({
      name: "Posted spending",
      amount: spending,
      percentage: percentage(spending, Math.max(income, spending)),
      color: "#b84e53",
      role: "pool",
    });
    if (incomePool !== null) {
      const fundedByIncome = Math.min(income, spending);
      addLink(incomePool, spendingPool, fundedByIncome, "#d77779", "Bank cash used for spending");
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
      addLink(shortfallIndex, spendingPool, shortfall, "#8795a3", "Spending beyond detected income");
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
      addLink(spendingPool as number, categoryIndex, category.amount, color, `Posted spending to ${category.name}`);
    });
  }

  if (!investmentPool && totalInvesting > 0) {
    investmentPool = addNode({
      name: "Invested / allocated",
      amount: totalInvesting,
      percentage: percentage(totalInvesting, denominator),
      color: "#315a7c",
      role: "pool",
    });
    if (directInvesting > 0) {
      const directNode = addNode({
        name: flow.investmentContributionSource === "snapshot-estimate"
          ? "Estimated direct contributions"
          : "Direct contributions",
        amount: directInvesting,
        percentage: percentage(directInvesting, denominator),
        color: "#6f8fa6",
        role: "source",
      });
      addLink(directNode, investmentPool, directInvesting, "#8aa7b5", "Direct asset additions");
    }
  }
  if (investmentPool !== null && cashFunded > 0) {
    const availableAfterSpending = Math.max(income - spending, 0);
    const fundedByIncome = Math.min(availableAfterSpending, cashFunded);
    if (incomePool !== null) {
      addLink(incomePool, investmentPool, fundedByIncome, "#6485a0", "Bank cash invested");
    }
    const shortfall = Math.max(cashFunded - fundedByIncome, 0);
    if (shortfall > 0) {
      const priorCashNode = addNode({
        name: "Prior cash for investing",
        amount: shortfall,
        percentage: percentage(shortfall, totalInvesting),
        color: "#6f7f91",
        role: "shortfall",
      });
      addLink(priorCashNode, investmentPool, shortfall, "#8795a3", "Prior cash invested");
    }
  }

  if (investmentPool !== null) {
    const destinations = (flow.investmentDestinations ?? []).filter((item) => item.amount > 0);
    const assigned = destinations.reduce((sum, destination) => sum + destination.amount, 0);
    if (assigned + 0.01 < totalInvesting) {
      destinations.push({
        name: "Unassigned investments",
        accountType: "Other",
        amount: totalInvesting - assigned,
        source: "transactions",
      });
    }
    destinations.forEach((destination, index) => {
      const color = ["#416b91", "#5a80a1", "#7596b0", "#8aa7b5", "#557388"][index % 5];
      const destinationNode = addNode({
        name: destination.name,
        amount: destination.amount,
        percentage: percentage(destination.amount, totalInvesting),
        color,
        role: "category",
      });
      addLink(investmentPool as number, destinationNode, destination.amount, color, `Investing to ${destination.name}`);
    });
  }

  if (incomePool !== null && cashRetained > 0) {
    const retainedIndex = addNode({
      name: "Cash retained",
      amount: cashRetained,
      percentage: percentage(cashRetained, income),
      color: "#18324f",
      role: "retained",
    });
    addLink(incomePool, retainedIndex, cashRetained, "#395672", "Cash retained after spending and investing");
  }

  return {
    data: { nodes, links },
    sourceCount: nodes.filter((node) => node.role === "source" || node.role === "shortfall").length,
    destinationCount: nodes.filter((node) =>
      node.role === "category" || node.role === "retained" || node.role === "use",
    ).length,
  };
}

function renderSankeyNode(props: RechartsSankeyNodeProps) {
  const { x, y, width, height } = props;
  const node = props.payload as typeof props.payload & FlowNodeDatum;
  const labelOnLeft = node.role === "source" || node.role === "shortfall";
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

function BreakdownGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border bg-[#fbfcfa] p-4">
      <p className="mb-3 text-xs font-semibold uppercase tracking-[0.11em] text-[#697786]">{title}</p>
      <div className="space-y-2">{children}</div>
    </div>
  );
}

function BreakdownRow({
  label,
  value,
  strong = false,
}: {
  label: string;
  value: number;
  strong?: boolean;
}) {
  return (
    <div className={`flex items-center justify-between gap-3 text-xs ${strong ? "border-t pt-2 font-bold text-[#10233f]" : "text-[#607080]"}`}>
      <span>{label}</span>
      <span className="tabular-nums">{formatCurrency(value)}</span>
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
