"use client";

import { useQuery, type QueryClient } from "@tanstack/react-query";
import { demoSnapshot } from "./demo-data";
import type {
  CalendarMonthData,
  FinanceSnapshot,
  SetupStatus,
  Transaction,
  TransactionDiagnostics,
} from "./types";

export const financeApiBase = process.env.NEXT_PUBLIC_API_BASE_URL ?? "";
export const financeApiEnabled =
  process.env.NEXT_PUBLIC_FINANCE_API === "true" ||
  Boolean(process.env.NEXT_PUBLIC_API_BASE_URL);

export async function invalidateAllFinanceData(queryClient: QueryClient) {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ["finance-snapshot"] }),
    queryClient.invalidateQueries({ queryKey: ["finance-transactions"] }),
    queryClient.invalidateQueries({ queryKey: ["finance-transaction-diagnostics"] }),
    queryClient.invalidateQueries({ queryKey: ["finance-calendar-month"] }),
    queryClient.invalidateQueries({ queryKey: ["finance-setup-status"] }),
  ]);
}

async function getSnapshot(): Promise<FinanceSnapshot> {
  if (!financeApiEnabled) {
    return demoSnapshot;
  }

  const response = await fetch(`${financeApiBase}/api/dashboard`, {
    headers: { Accept: "application/json" },
  });

  if (!response.ok) {
    throw new Error("Finance data is temporarily unavailable.");
  }

  return response.json() as Promise<FinanceSnapshot>;
}

export function useFinanceData() {
  return useQuery({
    queryKey: ["finance-snapshot"],
    queryFn: getSnapshot,
    placeholderData: demoSnapshot,
    staleTime: 60_000,
    retry: 1,
    refetchOnWindowFocus: false,
  });
}

async function getTransactions() {
  if (!financeApiEnabled) return demoSnapshot.transactions;
  const response = await fetch(`${financeApiBase}/api/transactions`, {
    headers: { Accept: "application/json" },
  });
  if (!response.ok) {
    throw new Error("Transactions are temporarily unavailable.");
  }
  return response.json() as Promise<FinanceSnapshot["transactions"]>;
}

export function useTransactionsData() {
  return useQuery({
    queryKey: ["finance-transactions"],
    queryFn: getTransactions,
    placeholderData: financeApiEnabled ? [] : demoSnapshot.transactions,
    staleTime: 60_000,
    retry: 1,
    refetchOnWindowFocus: false,
  });
}

async function getTransactionDiagnostics(): Promise<TransactionDiagnostics> {
  if (!financeApiEnabled) {
    return {
      storedTransactions: demoSnapshot.transactions.length,
      postedTransactions: demoSnapshot.transactions.filter((item) => !item.pending).length,
      pendingTransactions: demoSnapshot.transactions.filter((item) => item.pending).length,
      oldestDate: "2026-07-08",
      newestDate: "2026-07-26",
      institutions: [
        {
          id: "demo-institution",
          institution: "Demo connected accounts",
          source: "plaid",
          state: "ready",
          accountCount: demoSnapshot.accounts.length,
          transactionCount: demoSnapshot.transactions.length,
          oldestDate: "2026-07-08",
          newestDate: "2026-07-26",
          lastAttempt: null,
          lastSuccessfulUpdate: null,
          lastSyncedAt: null,
          lastSyncStatus: "succeeded",
          cursorPresent: true,
          errorCode: null,
          error: null,
          recommendedAction: "Transactions are stored locally and available to the table.",
        },
      ],
    };
  }
  const response = await fetch(`${financeApiBase}/api/transactions/diagnostics`, {
    headers: { Accept: "application/json" },
  });
  if (!response.ok) {
    throw new Error("Transaction diagnostics are temporarily unavailable.");
  }
  return response.json() as Promise<TransactionDiagnostics>;
}

export function useTransactionDiagnostics() {
  return useQuery({
    queryKey: ["finance-transaction-diagnostics"],
    queryFn: getTransactionDiagnostics,
    staleTime: 15_000,
    retry: 1,
    refetchOnWindowFocus: false,
  });
}

async function getCalendarMonth(month: string): Promise<CalendarMonthData> {
  if (!financeApiEnabled) return buildDemoCalendarMonth(month);
  const response = await fetch(
    `${financeApiBase}/api/calendar?month=${encodeURIComponent(month)}`,
    { headers: { Accept: "application/json" } },
  );
  if (!response.ok) {
    throw new Error("The daily ledger could not be loaded from local storage.");
  }
  return response.json() as Promise<CalendarMonthData>;
}

export function useCalendarMonthData(month: string, enabled = true) {
  return useQuery({
    queryKey: ["finance-calendar-month", month],
    queryFn: () => getCalendarMonth(month),
    enabled,
    staleTime: 60_000,
    retry: 1,
    refetchOnWindowFocus: false,
  });
}

function buildDemoCalendarMonth(month: string): CalendarMonthData {
  const flow =
    demoSnapshot.moneyFlowHistory.find((period) => period.month === month) ??
    demoSnapshot.moneyFlow;
  const transactions: Transaction[] = [];
  const monthDays = daysInMonth(month);
  const inferredActiveDays = Math.max(
    1,
    Math.min(Math.round(flow.transactionCount * 0.55), 24),
  );
  const activeDays = Math.max(
    Math.min(flow.activeSpendDays ?? inferredActiveDays, monthDays),
    1,
  );
  const incomeSources = flow.incomeSources?.length
    ? flow.incomeSources
    : flow.externalIncome > 0
      ? [{
          name: "Detected income",
          amount: flow.externalIncome,
          transactionCount: 2,
          color: "#3f8587",
        }]
      : [];
  let sequence = 0;

  const addTransaction = (
    merchant: string,
    category: string,
    amount: number,
    flowType: NonNullable<Transaction["flowType"]>,
    account: string,
  ) => {
    const day = 1 + (sequence % activeDays);
    const isoDate = `${month}-${String(day).padStart(2, "0")}`;
    transactions.push({
      id: `demo-${month}-${sequence}`,
      merchant,
      category,
      account,
      date: new Intl.DateTimeFormat("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        timeZone: "UTC",
      }).format(new Date(`${isoDate}T00:00:00.000Z`)),
      isoDate,
      amount,
      pending: false,
      paymentChannel: flowType === "income" || flowType === "transfer" ? "ach" : "online",
      flowType,
    });
    sequence += 1;
  };

  for (const source of incomeSources) {
    const count = Math.max(source.transactionCount, 1);
    let allocated = 0;
    for (let index = 0; index < count; index += 1) {
      const amount = index === count - 1
        ? Math.round((source.amount - allocated) * 100) / 100
        : Math.round((source.amount / count) * 100) / 100;
      allocated += amount;
      addTransaction(source.name, "Income", amount, "income", "Demo Checking •• 8821");
    }
  }

  if (flow.internalTransfers > 0) {
    addTransaction("Transfer to brokerage", "Transfer", -flow.internalTransfers, "transfer", "Demo Checking •• 8821");
    addTransaction("Transfer from checking", "Transfer", flow.internalTransfers, "transfer", "Demo Brokerage •• 4102");
  }

  const spendingEntryTarget = Math.max(
    flow.transactionCount - transactions.length,
    flow.categories.length,
  );
  const categoryCounts = flow.categories.map((category) =>
    Math.max(1, Math.floor((category.amount / Math.max(flow.actualSpending, 1)) * spendingEntryTarget)),
  );
  while (categoryCounts.reduce((sum, count) => sum + count, 0) < spendingEntryTarget) {
    const index = categoryCounts.indexOf(Math.min(...categoryCounts));
    categoryCounts[index] += 1;
  }
  while (categoryCounts.reduce((sum, count) => sum + count, 0) > spendingEntryTarget) {
    const index = categoryCounts.findIndex((count) => count > 1);
    if (index < 0) break;
    categoryCounts[index] -= 1;
  }
  flow.categories.forEach((category, categoryIndex) => {
    const count = categoryCounts[categoryIndex];
    let allocated = 0;
    for (let index = 0; index < count; index += 1) {
      const amount = index === count - 1
        ? Math.round((category.amount - allocated) * 100) / 100
        : Math.round((category.amount / count) * 100) / 100;
      allocated += amount;
      addTransaction(
        `${category.name} activity`,
        category.name,
        -amount,
        "spending",
        "Demo Card •• 5678",
      );
    }
  });

  const dayMap = new Map<string, CalendarMonthData["days"][number]>();
  for (const transaction of transactions) {
    const date = transaction.isoDate as string;
    const day = dayMap.get(date) ?? {
      date,
      income: 0,
      spending: 0,
      internalTransfers: 0,
      transactionCount: 0,
      pendingCount: 0,
      transferCount: 0,
    };
    day.transactionCount += 1;
    if (transaction.flowType === "income") day.income += transaction.amount;
    if (transaction.flowType === "spending") day.spending += Math.abs(transaction.amount);
    if (transaction.flowType === "transfer") {
      day.transferCount += 1;
      day.internalTransfers += Math.abs(transaction.amount) / 2;
    }
    dayMap.set(date, day);
  }

  const spendingDays = Array.from(dayMap.values()).filter((day) => day.spending > 0);
  return {
    ...flow,
    activeSpendDays: spendingDays.length,
    averageDailySpend: spendingDays.length
      ? flow.actualSpending / spendingDays.length
      : 0,
    largestSpendDay: spendingDays.length
      ? Math.max(...spendingDays.map((day) => day.spending))
      : 0,
    incomeSources,
    activeTransactionDays: dayMap.size,
    days: Array.from(dayMap.values()).sort((a, b) => a.date.localeCompare(b.date)),
    transactions: transactions.sort((a, b) =>
      String(b.isoDate).localeCompare(String(a.isoDate)),
    ),
  };
}

function daysInMonth(month: string) {
  const [year, value] = month.split("-").map(Number);
  return new Date(Date.UTC(year, value, 0)).getUTCDate();
}

async function getSetupStatus(): Promise<SetupStatus> {
  if (!financeApiEnabled) {
    return {
      apiReady: false,
      databaseReady: false,
      plaidConfigured: false,
      plaidEnvironment: "demo",
      connectionMode: "sandbox",
      oauthConfigured: false,
      realDataAcknowledged: true,
      storageProfile: "Hosted demo",
      configuredHistoryDays: 730,
      dataCoverage: {
        configuredHistoryDays: 730,
        maximumHistoryDays: 730,
        storedTransactions: demoSnapshot.transactions.length,
        postedTransactions: demoSnapshot.transactions.filter((item) => !item.pending).length,
        pendingTransactions: demoSnapshot.transactions.filter((item) => item.pending).length,
        oldestTransactionDate: "2026-07-08",
        newestTransactionDate: "2026-07-26",
        calendarSpanDays: 19,
        calendarMonths: 1,
        balanceSnapshotCount: demoSnapshot.netWorthHistory.length,
        oldestBalanceSnapshotDate: demoSnapshot.netWorthHistory.at(0)?.date ?? null,
        newestBalanceSnapshotDate: demoSnapshot.netWorthHistory.at(-1)?.date ?? null,
        balanceSnapshotDays: demoSnapshot.netWorthHistory.length,
        payrollStatementCount: demoSnapshot.payroll?.statementCount ?? 0,
        oldestPayrollDate: demoSnapshot.payroll?.firstPayDate ?? null,
        newestPayrollDate: demoSnapshot.payroll?.lastPayDate ?? null,
        payrollMonths: demoSnapshot.payroll?.monthCount ?? 0,
        institutions: [],
      },
      connectedInstitutions: 0,
      connectedAccounts: 0,
      successfulSyncs: 0,
      partialSyncs: 0,
      failedSyncs: 0,
      lastSync: null,
      liveDataReady: false,
      dataMode: "demo",
    };
  }

  const response = await fetch(`${financeApiBase}/api/setup/status`, {
    headers: { Accept: "application/json" },
  });
  if (!response.ok) {
    throw new Error("Local Finance OS setup could not be reached.");
  }
  return response.json() as Promise<SetupStatus>;
}

export function useSetupStatus() {
  return useQuery({
    queryKey: ["finance-setup-status"],
    queryFn: getSetupStatus,
    staleTime: 15_000,
    retry: 1,
    refetchOnWindowFocus: false,
  });
}
