namespace FinanceOS.Api.Contracts;

public sealed record MetricDto(
    string Id,
    string Label,
    decimal Value,
    decimal Change,
    string Direction);

public sealed record CashFlowPointDto(string Month, decimal Income, decimal Spending);

public sealed record NetWorthPointDto(
    string Date,
    string Label,
    decimal NetWorth,
    decimal Assets,
    decimal Liabilities,
    string Source);

public sealed record CashForecastPointDto(
    string Date,
    string Label,
    decimal Balance,
    decimal Floor,
    string Source);

public sealed record InvestmentProjectionPointDto(
    int Year,
    string Label,
    decimal Contributions,
    decimal Conservative,
    decimal Expected,
    decimal Aggressive);

public sealed record SpendingCategoryDto(string Name, decimal Amount, string Color);

public sealed record TransactionDto(
    Guid Id,
    string Merchant,
    string Category,
    string Account,
    string Date,
    decimal Amount,
    bool Pending,
    string? PaymentChannel);

public sealed record AccountDto(
    Guid Id,
    string Institution,
    string Name,
    string Mask,
    string Type,
    decimal Balance,
    decimal? AvailableBalance,
    decimal? CreditLimit,
    string LastSync);

public sealed record SubscriptionDto(
    Guid Id,
    string Merchant,
    string Category,
    decimal Amount,
    string Cadence,
    string NextCharge,
    string Status);

public sealed record HoldingDto(
    string Symbol,
    string Name,
    string Account,
    decimal Value,
    decimal Allocation,
    decimal Gain);

public sealed record InsightDto(
    string Id,
    string Title,
    string Detail,
    string Type,
    string Severity);

public sealed record FinancialEventDto(
    string Id,
    string Date,
    string Title,
    string Detail,
    string Type,
    string Severity,
    decimal? Amount);

public sealed record FinancialProfileDto(
    decimal CheckingFloor,
    decimal EmergencyFundTarget,
    decimal MonthlyInvestmentContribution,
    string PrimaryGoal,
    decimal PrimaryGoalTarget,
    string PrimaryGoalDate,
    string TimeZone);

public sealed record FinanceSnapshotDto(
    string AsOf,
    IReadOnlyList<MetricDto> Metrics,
    IReadOnlyList<CashFlowPointDto> CashFlow,
    IReadOnlyList<NetWorthPointDto> NetWorthHistory,
    IReadOnlyList<CashForecastPointDto> CashForecast,
    IReadOnlyList<InvestmentProjectionPointDto> InvestmentProjection,
    IReadOnlyList<SpendingCategoryDto> Categories,
    IReadOnlyList<TransactionDto> Transactions,
    IReadOnlyList<AccountDto> Accounts,
    IReadOnlyList<SubscriptionDto> Subscriptions,
    IReadOnlyList<HoldingDto> Holdings,
    IReadOnlyList<InsightDto> Insights,
    IReadOnlyList<FinancialEventDto> Timeline,
    FinancialProfileDto Profile);

public sealed record SetupStatusDto(
    bool ApiReady,
    bool DatabaseReady,
    bool PlaidConfigured,
    string PlaidEnvironment,
    int ConnectedInstitutions,
    int ConnectedAccounts,
    int SuccessfulSyncs,
    int FailedSyncs,
    string? LastSync,
    bool LiveDataReady,
    string DataMode);

public sealed record ExchangeTokenRequest(string PublicToken);

public sealed record LinkTokenResponse(string LinkToken);

public sealed record SyncResult(int Institutions, int Added, int Modified, int Removed);
