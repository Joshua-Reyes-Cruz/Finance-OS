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
  cashRetained?: number;
  wealthAdded?: number;
  investmentContributions?: number;
  directPayrollInvestments?: number;
  cashFundedInvestments?: number;
  detectedInvestmentContributions?: number;
  estimatedInvestmentContributions?: number;
  investmentContributionSource?:
    | "transactions"
    | "snapshot-estimate"
    | "payroll"
    | "mixed"
    | "none";
  investmentDestinations?: MoneyFlowInvestmentDestination[];
  payroll?: PayrollFlow | null;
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

export type MoneyFlowInvestmentDestination = {
  name: string;
  accountType: string;
  amount: number;
  source: "transactions" | "snapshot-estimate" | "payroll";
};

export type PayrollFlow = {
  source: "payroll-import";
  statementCount: number;
  employers: string[];
  grossPay: number;
  basePay: number;
  stockAwardIncome: number;
  otherEarnings: number;
  federalTaxableWages: number;
  taxes: number;
  federalIncomeTax: number;
  socialSecurityTax: number;
  medicareTax: number;
  stateAndLocalTax: number;
  employeeBenefits: number;
  employeeDirectInvestments: number;
  retirementPretax: number;
  retirementRoth: number;
  hsaEmployee: number;
  espp: number;
  employerDirectInvestments: number;
  employer401kMatch: number;
  employerHsa: number;
  stockAwardNetValue: number;
  netPay: number;
  matchedNetPayCount: number;
  unmatchedNetPayCount: number;
  matchedDepositCount: number;
  wealthReceived: number;
  reconciliationDifference: number;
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
  source?: "plaid" | "manual" | "demo";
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
  id?: string;
  symbol: string;
  name: string;
  account: string;
  value: number;
  allocation: number;
  gain: number;
  totalGain?: number | null;
  quantity?: number | null;
  price?: number | null;
  costBasis?: number | null;
  asOfDate?: string | null;
  positionType?: string;
  source?: "plaid" | "manual";
};

export type PortfolioSnapshot = {
  asOfDate: string | null;
  totalValue: number;
  holdingsValue: number;
  reconciliation: number;
  costBasis: number;
  totalGain: number;
  gainPercent: number;
  accountCount: number;
  holdingCount: number;
  changeSincePriorSnapshot: number | null;
  accounts: Array<{
    id: string;
    institution: string;
    name: string;
    mask: string;
    type: Account["type"];
    balance: number;
    holdingsValue: number;
    holdingCount: number;
    costBasis: number | null;
    totalGain: number | null;
    asOfDate: string | null;
    allocation: number;
  }>;
  history: Array<{
    date: string;
    label: string;
    value: number;
  }>;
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
  type: "income" | "purchase" | "transfer" | "subscription" | "sync" | "balance" | "payroll" | "investment";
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
  tokenState: "manual" | "stored" | "reauthorize" | "key_mismatch";
  transactionState: string;
  investmentAccountCount: number;
  investmentTransactionCount: number;
  investmentState: string;
  investmentLastSyncAt: string | null;
  investmentErrorCode: string | null;
  investmentError: string | null;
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
  payrollStatementCount: number;
  oldestPayrollDate: string | null;
  newestPayrollDate: string | null;
  payrollMonths: number;
  investmentTransactionCount: number;
  oldestInvestmentTransactionDate: string | null;
  newestInvestmentTransactionDate: string | null;
  institutions: InstitutionDataCoverage[];
};

export type PayrollImportSummary = {
  id: string;
  fileName: string;
  rowCount: number;
  importedCount: number;
  duplicateCount: number;
  statementCount: number;
  firstPayDate: string | null;
  lastPayDate: string | null;
  importedAt: string;
};

export type PayrollSummary = {
  schemaVersion: "finance-os-payroll-v1";
  statementCount: number;
  monthCount: number;
  firstPayDate: string | null;
  lastPayDate: string | null;
  totalEarnings: number;
  totalTaxes: number;
  netPay: number;
  employeeDirectInvestments: number;
  employerDirectInvestments: number;
  stockAwardNetValue: number;
  wealthReceived: number;
  imports: PayrollImportSummary[];
};

export type SetupStatus = {
  apiReady: boolean;
  databaseReady: boolean;
  plaidConfigured: boolean;
  plaidEnvironment: string;
  investmentLinkEnabled: boolean;
  investmentHistoryEnabled: boolean;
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

export type InvestmentActivity = {
  enabled: boolean;
  total: number;
  oldestDate: string | null;
  newestDate: string | null;
  entries: Array<{
    id: string;
    date: string;
    name: string;
    symbol: string | null;
    institution: string;
    account: string;
    type: string | null;
    subtype: string | null;
    amount: number;
    quantity: number | null;
    price: number | null;
    fees: number | null;
    currency: string | null;
    cancelTransactionId: string | null;
  }>;
};

export type TimelinePage = { total: number; events: FinancialEvent[] };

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
  portfolioSnapshot?: PortfolioSnapshot;
  payroll?: PayrollSummary;
  insights: Insight[];
  timeline: FinancialEvent[];
  profile: FinancialProfile;
};
