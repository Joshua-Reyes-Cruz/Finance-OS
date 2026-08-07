export type Metric = {
  id: string;
  label: string;
  value: number;
  change: number;
  direction: "positive" | "negative" | "neutral";
};

export type CashFlowPoint = {
  month: string;
  income: number;
  spending: number;
};

export type MoneyFlow = {
  month: string;
  periodLabel: string;
  externalIncome: number;
  actualSpending: number;
  netRetained: number;
  internalTransfers: number;
  matchedTransferCount: number;
  reviewTransferCount: number;
  classificationCoverage: number;
  transactionCount: number;
  activeSpendDays?: number;
  averageDailySpend?: number;
  largestSpendDay?: number;
  incomeSources?: MoneyFlowSource[];
  categories: SpendingCategory[];
};

export type MoneyFlowSource = {
  name: string;
  amount: number;
  transactionCount: number;
  color: string;
};

export type NetWorthPoint = {
  date: string;
  label: string;
  netWorth: number;
  assets: number;
  liabilities: number;
  source: "observed" | "estimated";
};

export type CashForecastPoint = {
  date: string;
  label: string;
  balance: number;
  floor: number;
  source: "observed" | "forecast";
};

export type InvestmentProjectionPoint = {
  year: number;
  label: string;
  contributions: number;
  conservative: number;
  expected: number;
  aggressive: number;
};

export type SpendingCategory = {
  name: string;
  amount: number;
  color: string;
};

export type Transaction = {
  id: string;
  merchant: string;
  category: string;
  account: string;
  date: string;
  isoDate?: string;
  amount: number;
  pending?: boolean;
  paymentChannel?: string | null;
  source?: "plaid" | "manual" | "demo";
  flowType?: "income" | "spending" | "transfer" | "other";
};

export type DailyMoneyActivity = {
  date: string;
  income: number;
  spending: number;
  internalTransfers: number;
  transactionCount: number;
  pendingCount: number;
  transferCount: number;
};

export type CalendarMonthData = MoneyFlow & {
  activeTransactionDays: number;
  days: DailyMoneyActivity[];
  transactions: Transaction[];
};

export type MonthlyPlanItem = {
  id: string;
  label: string;
  category: string;
  amount: number;
  dueDay: number;
  kind: "fixed" | "flexible" | "investing";
};

export type Account = {
  id: string;
  institution: string;
  name: string;
  mask: string;
  type:
    | "Checking"
    | "Savings"
    | "Credit card"
    | "Brokerage"
    | "401(k)"
    | "HSA"
    | "Roth IRA"
    | "Loan"
    | "Other";
  balance: number;
  availableBalance?: number | null;
  creditLimit?: number | null;
  lastSync: string;
};

export type Subscription = {
  id: string;
  merchant: string;
  category: string;
  amount: number;
  cadence: "Monthly" | "Annual";
  nextCharge: string;
  status: "Active" | "Review";
};

export type Holding = {
  symbol: string;
  name: string;
  account: string;
  value: number;
  allocation: number;
  gain: number;
};

export type Insight = {
  id: string;
  title: string;
  detail: string;
  type: "spending" | "cash" | "subscription" | "income";
  severity: "info" | "attention" | "positive";
};

export type FinancialEvent = {
  id: string;
  date: string;
  title: string;
  detail: string;
  type: "income" | "purchase" | "transfer" | "subscription" | "sync" | "balance";
  severity: "info" | "attention" | "positive";
  amount?: number;
};

export type FinancialProfile = {
  checkingFloor: number;
  emergencyFundTarget: number;
  monthlyInvestmentContribution: number;
  primaryGoal: string;
  primaryGoalTarget: number;
  primaryGoalDate: string;
  timeZone: string;
};

export type InstitutionDataCoverage = {
  id: string;
  institution: string;
  source: "plaid" | "manual";
  transactionState: string;
  accountCount: number;
  transactionCount: number;
  requestedHistoryDays: number | null;
  oldestTransactionDate: string | null;
  newestTransactionDate: string | null;
  calendarSpanDays: number;
  calendarMonths: number;
};

export type DataCoverage = {
  configuredHistoryDays: number;
  maximumHistoryDays: number;
  storedTransactions: number;
  postedTransactions: number;
  pendingTransactions: number;
  oldestTransactionDate: string | null;
  newestTransactionDate: string | null;
  calendarSpanDays: number;
  calendarMonths: number;
  balanceSnapshotCount: number;
  oldestBalanceSnapshotDate: string | null;
  newestBalanceSnapshotDate: string | null;
  balanceSnapshotDays: number;
  institutions: InstitutionDataCoverage[];
};

export type SetupStatus = {
  apiReady: boolean;
  databaseReady: boolean;
  plaidConfigured: boolean;
  plaidEnvironment: string;
  connectionMode: "sandbox" | "real";
  oauthConfigured: boolean;
  realDataAcknowledged: boolean;
  storageProfile: string;
  configuredHistoryDays: number;
  dataCoverage: DataCoverage;
  connectedInstitutions: number;
  connectedAccounts: number;
  successfulSyncs: number;
  partialSyncs: number;
  failedSyncs: number;
  lastSync: string | null;
  liveDataReady: boolean;
  dataMode: "demo" | "local-empty" | "local-live";
};

export type TransactionInstitutionDiagnostic = {
  id: string;
  institution: string;
  source: "plaid" | "manual";
  state:
    | "ready"
    | "ready_stale"
    | "ready_empty"
    | "waiting"
    | "refreshing"
    | "needs_attention"
    | "unavailable"
    | "investment_only"
    | "error"
    | "not_started"
    | "initializing"
    | "manual";
  accountCount: number;
  transactionCount: number;
  oldestDate: string | null;
  newestDate: string | null;
  lastAttempt: string | null;
  lastSuccessfulUpdate: string | null;
  lastSyncedAt: string | null;
  lastSyncStatus: string | null;
  cursorPresent: boolean;
  errorCode: string | null;
  error: string | null;
  recommendedAction: string;
};

export type TransactionDiagnostics = {
  storedTransactions: number;
  postedTransactions: number;
  pendingTransactions: number;
  oldestDate: string | null;
  newestDate: string | null;
  institutions: TransactionInstitutionDiagnostic[];
};

export type FinanceSnapshot = {
  asOf: string;
  metrics: Metric[];
  cashFlow: CashFlowPoint[];
  moneyFlow: MoneyFlow;
  moneyFlowHistory: MoneyFlow[];
  netWorthHistory: NetWorthPoint[];
  cashForecast: CashForecastPoint[];
  investmentProjection: InvestmentProjectionPoint[];
  categories: SpendingCategory[];
  transactions: Transaction[];
  accounts: Account[];
  subscriptions: Subscription[];
  holdings: Holding[];
  insights: Insight[];
  timeline: FinancialEvent[];
  profile: FinancialProfile;
};
