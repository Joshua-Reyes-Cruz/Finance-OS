using System.Globalization;
using System.Text.Json;
using FinanceOS.Api.Contracts;
using FinanceOS.Api.Data;
using FinanceOS.Api.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace FinanceOS.Api.Services;

public sealed class FinanceSnapshotService(
    FinanceDbContext db,
    IOptions<FinanceOsOptions> financeOptions)
{
    private readonly FinanceOsOptions _options = financeOptions.Value;

    private sealed record HoldingRow(
        string Symbol,
        string Name,
        string Account,
        decimal Value,
        decimal Gain);

    private static readonly Dictionary<string, string> CategoryColors =
        new(StringComparer.OrdinalIgnoreCase)
        {
            ["Housing"] = "#168467",
            ["Dining"] = "#2d6f9f",
            ["Travel"] = "#d8893b",
            ["Shopping"] = "#8a62a5",
            ["Groceries"] = "#4b9c7f",
            ["Transportation"] = "#637b93",
            ["Bills"] = "#b8c1c7",
            ["Other"] = "#87939f",
        };

    public async Task<FinanceSnapshotDto> BuildAsync(
        CancellationToken cancellationToken = default)
    {
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var monthStart = new DateOnly(today.Year, today.Month, 1);
        var nextMonth = monthStart.AddMonths(1);
        var previousMonth = monthStart.AddMonths(-1);

        var accounts = await db.Accounts
            .AsNoTracking()
            .Include(x => x.Institution)
            .Where(x => x.Institution!.UserId == FinanceUser.LocalUserId)
            .OrderBy(x => x.Institution!.Name)
            .ThenBy(x => x.Name)
            .ToListAsync(cancellationToken);

        var currentTransactions = await db.Transactions
            .AsNoTracking()
            .Include(x => x.Account)
            .ThenInclude(x => x!.Institution)
            .Where(x =>
                x.Account!.Institution!.UserId == FinanceUser.LocalUserId &&
                x.Date >= monthStart &&
                x.Date < nextMonth &&
                !x.Pending)
            .OrderByDescending(x => x.Date)
            .ThenByDescending(x => x.UpdatedAt)
            .ToListAsync(cancellationToken);

        var previousTransactions = await db.Transactions
            .AsNoTracking()
            .Where(x =>
                x.Account!.Institution!.UserId == FinanceUser.LocalUserId &&
                x.Date >= previousMonth &&
                x.Date < monthStart &&
                !x.Pending)
            .ToListAsync(cancellationToken);

        var cash = accounts
            .Where(IsCashAccount)
            .Sum(x => x.CurrentBalance);
        var investments = accounts
            .Where(IsInvestmentAccount)
            .Sum(x => x.CurrentBalance);
        var creditCards = accounts
            .Where(IsCreditCard)
            .Sum(x => x.CurrentBalance);
        var netWorth = cash + investments - creditCards;
        var netWorthHistory = await BuildNetWorthHistoryAsync(
            accounts,
            today,
            cancellationToken);
        var priorNetWorth = netWorthHistory.Count > 1
            ? netWorthHistory[^2].NetWorth
            : netWorth;

        var income = currentTransactions
            .Where(IsIncome)
            .Sum(x => x.Amount);
        var spending = Math.Abs(currentTransactions
            .Where(IsSpending)
            .Sum(x => x.Amount));
        var previousIncome = previousTransactions
            .Where(IsIncome)
            .Sum(x => x.Amount);
        var previousSpending = Math.Abs(previousTransactions
            .Where(IsSpending)
            .Sum(x => x.Amount));

        var metrics = new[]
        {
            Metric(
                "net-worth",
                "Net Worth",
                netWorth,
                PercentChange(netWorth, priorNetWorth),
                false),
            Metric("cash", "Cash", cash, 0, false),
            Metric("investments", "Investments", investments, 0, false),
            Metric("credit-cards", "Credit Card Debt", creditCards, 0, true),
            Metric("income", "Monthly Income", income, PercentChange(income, previousIncome), false),
            Metric("spending", "Monthly Spending", spending, PercentChange(spending, previousSpending), true),
        };

        var cashFlow = await BuildCashFlowAsync(monthStart, cancellationToken);
        var categories = currentTransactions
            .Where(IsSpending)
            .GroupBy(x => HumanizeCategory(x.CategoryPrimary))
            .Select(group => new SpendingCategoryDto(
                group.Key,
                Math.Abs(group.Sum(x => x.Amount)),
                CategoryColors.GetValueOrDefault(group.Key, CategoryColors["Other"])))
            .OrderByDescending(x => x.Amount)
            .ToList();

        var transactionDtos = currentTransactions
            .Take(100)
            .Select(ToTransactionDto)
            .ToList();

        var accountDtos = accounts.Select(ToAccountDto).ToList();
        var recurring = await BuildSubscriptionsAsync(cancellationToken);
        var holdings = BuildHoldings(accounts);
        var cashForecast = BuildCashForecast(
            today,
            cash,
            cashFlow,
            recurring);
        var investmentProjection = BuildInvestmentProjection(
            investments,
            _options.MonthlyInvestmentContribution,
            10);
        var insights = BuildInsights(
            currentTransactions,
            previousTransactions,
            recurring,
            cashForecast,
            income,
            spending,
            _options.CheckingFloor);
        var timeline = await BuildTimelineAsync(cancellationToken);
        var profile = new FinancialProfileDto(
            _options.CheckingFloor,
            _options.EmergencyFundTarget,
            _options.MonthlyInvestmentContribution,
            _options.PrimaryGoal,
            _options.PrimaryGoalTarget,
            _options.PrimaryGoalDate,
            _options.TimeZone);

        var latestSync = accounts
            .Where(x => x.LastSyncedAt.HasValue)
            .Select(x => x.LastSyncedAt!.Value)
            .DefaultIfEmpty(DateTimeOffset.UtcNow)
            .Max();

        return new FinanceSnapshotDto(
            latestSync.ToLocalTime().ToString("MMM d, h:mm tt", CultureInfo.InvariantCulture),
            metrics,
            cashFlow,
            netWorthHistory,
            cashForecast,
            investmentProjection,
            categories,
            transactionDtos,
            accountDtos,
            recurring,
            holdings,
            insights,
            timeline,
            profile);
    }

    public async Task<IReadOnlyList<TransactionDto>> SearchTransactionsAsync(
        string? search,
        string? category,
        string? account,
        DateOnly? from,
        DateOnly? to,
        decimal? minimumAmount,
        decimal? maximumAmount,
        bool? pending,
        CancellationToken cancellationToken = default)
    {
        var query = db.Transactions
            .AsNoTracking()
            .Include(x => x.Account)
            .ThenInclude(x => x!.Institution)
            .Where(x => x.Account!.Institution!.UserId == FinanceUser.LocalUserId);

        if (!string.IsNullOrWhiteSpace(search))
        {
            var pattern = $"%{search.Trim()}%";
            query = query.Where(x =>
                EF.Functions.ILike(x.MerchantName ?? string.Empty, pattern) ||
                EF.Functions.ILike(x.Name, pattern) ||
                EF.Functions.ILike(x.CategoryPrimary, pattern));
        }

        if (!string.IsNullOrWhiteSpace(category))
        {
            query = query.Where(x => x.CategoryPrimary == category);
        }

        if (!string.IsNullOrWhiteSpace(account))
        {
            var accountPattern = $"%{account.Trim()}%";
            query = query.Where(x =>
                EF.Functions.ILike(x.Account!.Name, accountPattern) ||
                EF.Functions.ILike(x.Account.Institution!.Name, accountPattern));
        }

        if (from.HasValue) query = query.Where(x => x.Date >= from.Value);
        if (to.HasValue) query = query.Where(x => x.Date <= to.Value);
        if (minimumAmount.HasValue)
        {
            query = query.Where(x => Math.Abs(x.Amount) >= minimumAmount.Value);
        }
        if (maximumAmount.HasValue)
        {
            query = query.Where(x => Math.Abs(x.Amount) <= maximumAmount.Value);
        }
        if (pending.HasValue) query = query.Where(x => x.Pending == pending.Value);

        var rows = await query
            .OrderByDescending(x => x.Date)
            .Take(500)
            .ToListAsync(cancellationToken);
        return rows.Select(ToTransactionDto).ToList();
    }

    private async Task<IReadOnlyList<NetWorthPointDto>> BuildNetWorthHistoryAsync(
        IReadOnlyList<Account> accounts,
        DateOnly today,
        CancellationToken cancellationToken)
    {
        var start = today.AddMonths(-12);
        var snapshots = await db.AccountBalanceSnapshots
            .AsNoTracking()
            .Include(x => x.Account)
            .ThenInclude(x => x!.Institution)
            .Where(x =>
                x.Account!.Institution!.UserId == FinanceUser.LocalUserId &&
                x.SnapshotDate >= start)
            .OrderBy(x => x.SnapshotDate)
            .ThenBy(x => x.RecordedAt)
            .ToListAsync(cancellationToken);

        if (snapshots.Count == 0)
        {
            var currentAssets = accounts
                .Where(x => IsCashAccount(x) || IsInvestmentAccount(x))
                .Sum(x => x.CurrentBalance);
            var currentLiabilities = accounts
                .Where(IsCreditCard)
                .Sum(x => x.CurrentBalance);
            return
            [
                new NetWorthPointDto(
                    today.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
                    today.ToString("MMM", CultureInfo.InvariantCulture),
                    currentAssets - currentLiabilities,
                    currentAssets,
                    currentLiabilities,
                    "observed"),
            ];
        }

        return snapshots
            .GroupBy(x => new { x.SnapshotDate.Year, x.SnapshotDate.Month })
            .Select(group =>
            {
                var accountRows = group
                    .GroupBy(x => x.AccountId)
                    .Select(accountGroup => accountGroup
                        .OrderByDescending(x => x.SnapshotDate)
                        .ThenByDescending(x => x.RecordedAt)
                        .First())
                    .ToList();
                var pointDate = accountRows.Max(x => x.SnapshotDate);
                var assets = accountRows
                    .Where(x =>
                        IsCashAccount(x.Account!) ||
                        IsInvestmentAccount(x.Account!))
                    .Sum(x => x.CurrentBalance);
                var liabilities = accountRows
                    .Where(x => IsCreditCard(x.Account!))
                    .Sum(x => x.CurrentBalance);
                return new NetWorthPointDto(
                    pointDate.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
                    pointDate.ToString("MMM", CultureInfo.InvariantCulture),
                    assets - liabilities,
                    assets,
                    liabilities,
                    "observed");
            })
            .OrderBy(x => x.Date)
            .ToList();
    }

    private IReadOnlyList<CashForecastPointDto> BuildCashForecast(
        DateOnly today,
        decimal currentCash,
        IReadOnlyList<CashFlowPointDto> cashFlow,
        IReadOnlyList<SubscriptionDto> recurring)
    {
        var monthsWithIncome = cashFlow.Where(x => x.Income > 0).ToList();
        var monthsWithSpending = cashFlow.Where(x => x.Spending > 0).ToList();
        var averageIncome = monthsWithIncome.Count > 0
            ? monthsWithIncome.Average(x => x.Income)
            : 0;
        var averageSpending = monthsWithSpending.Count > 0
            ? monthsWithSpending.Average(x => x.Spending)
            : recurring.Sum(x =>
                string.Equals(
                    x.Cadence,
                    "Annual",
                    StringComparison.OrdinalIgnoreCase)
                    ? x.Amount / 12
                    : x.Amount);
        var dailySpending = averageSpending / 30;

        return Enumerable.Range(0, 7)
            .Select(index => index * 5)
            .Select(dayOffset =>
            {
                var date = today.AddDays(dayOffset);
                var payCycles = Enumerable.Range(1, dayOffset)
                    .Select(today.AddDays)
                    .Count(day => day.Day is 1 or 15);
                var expectedIncome = payCycles * (averageIncome / 2);
                var expectedBalance =
                    currentCash -
                    dailySpending * dayOffset +
                    expectedIncome;
                return new CashForecastPointDto(
                    date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
                    dayOffset == 0
                        ? "Today"
                        : date.ToString("MMM d", CultureInfo.InvariantCulture),
                    decimal.Round(expectedBalance, 0),
                    _options.CheckingFloor,
                    dayOffset == 0 ? "observed" : "forecast");
            })
            .ToList();
    }

    private static IReadOnlyList<InvestmentProjectionPointDto>
        BuildInvestmentProjection(
            decimal startingValue,
            decimal monthlyContribution,
            int years) =>
        Enumerable.Range(0, years + 1)
            .Select(year => new InvestmentProjectionPointDto(
                year,
                year == 0 ? "Today" : $"{year}Y",
                startingValue + monthlyContribution * year * 12,
                FutureValue(startingValue, monthlyContribution, year, 0.03m),
                FutureValue(startingValue, monthlyContribution, year, 0.07m),
                FutureValue(startingValue, monthlyContribution, year, 0.10m)))
            .ToList();

    private static decimal FutureValue(
        decimal principal,
        decimal monthlyContribution,
        int years,
        decimal annualRate)
    {
        var monthlyRate = (double)(annualRate / 12);
        var months = years * 12;
        var compoundFactor = Math.Pow(1 + monthlyRate, months);
        var principalValue = (double)principal * compoundFactor;
        var contributionValue = monthlyRate == 0
            ? (double)monthlyContribution * months
            : (double)monthlyContribution *
              ((compoundFactor - 1) / monthlyRate);
        return decimal.Round(
            (decimal)(principalValue + contributionValue),
            0);
    }

    private async Task<IReadOnlyList<FinancialEventDto>> BuildTimelineAsync(
        CancellationToken cancellationToken)
    {
        var transactions = await db.Transactions
            .AsNoTracking()
            .Include(x => x.Account)
            .ThenInclude(x => x!.Institution)
            .Where(x =>
                x.Account!.Institution!.UserId == FinanceUser.LocalUserId &&
                !x.Pending)
            .OrderByDescending(x => x.Date)
            .ThenByDescending(x => x.UpdatedAt)
            .Take(10)
            .ToListAsync(cancellationToken);

        var events = transactions
            .Select(transaction =>
            {
                var merchant = transaction.MerchantName ?? transaction.Name;
                var transfer = IsTransfer(transaction);
                var income = IsIncome(transaction);
                var type = transfer ? "transfer" : income ? "income" : "purchase";
                var severity =
                    !income &&
                    !transfer &&
                    Math.Abs(transaction.Amount) >= 500
                        ? "attention"
                        : income
                            ? "positive"
                            : "info";
                var title = transfer
                    ? "Internal transfer matched"
                    : income
                        ? $"{merchant} deposited"
                        : $"{merchant} posted";
                var detail =
                    $"{HumanizeCategory(transaction.CategoryPrimary)} · " +
                    $"{transaction.Account!.Institution!.Name} {transaction.Account.Name}";
                var sortDate = new DateTimeOffset(
                    transaction.Date.ToDateTime(TimeOnly.MinValue),
                    TimeSpan.Zero);
                return (
                    SortDate: sortDate,
                    Event: new FinancialEventDto(
                        $"transaction-{transaction.Id}",
                        transaction.Date.ToString(
                            "MMM d",
                            CultureInfo.InvariantCulture),
                        title,
                        detail,
                        type,
                        severity,
                        transaction.Amount));
            })
            .ToList();

        var latestSync = await db.SyncHistory
            .AsNoTracking()
            .Include(x => x.Institution)
            .Where(x => x.Status == "succeeded" && x.CompletedAt.HasValue)
            .OrderByDescending(x => x.CompletedAt)
            .FirstOrDefaultAsync(cancellationToken);
        if (latestSync?.CompletedAt is { } completedAt)
        {
            events.Add((
                completedAt,
                new FinancialEventDto(
                    $"sync-{latestSync.Id}",
                    completedAt.ToLocalTime().ToString(
                        "MMM d · h:mm tt",
                        CultureInfo.InvariantCulture),
                    $"{latestSync.Institution!.Name} synced",
                    $"{latestSync.Added} new, {latestSync.Modified} updated, and {latestSync.Removed} removed transactions.",
                    "sync",
                    "positive",
                    null)));
        }

        return events
            .OrderByDescending(x => x.SortDate)
            .Take(10)
            .Select(x => x.Event)
            .ToList();
    }

    private async Task<IReadOnlyList<CashFlowPointDto>> BuildCashFlowAsync(
        DateOnly currentMonth,
        CancellationToken cancellationToken)
    {
        var start = currentMonth.AddMonths(-5);
        var end = currentMonth.AddMonths(1);
        var transactions = await db.Transactions
            .AsNoTracking()
            .Where(x =>
                x.Account!.Institution!.UserId == FinanceUser.LocalUserId &&
                x.Date >= start &&
                x.Date < end &&
                !x.Pending)
            .ToListAsync(cancellationToken);

        return Enumerable.Range(0, 6)
            .Select(offset => start.AddMonths(offset))
            .Select(month =>
            {
                var monthEnd = month.AddMonths(1);
                var rows = transactions.Where(x => x.Date >= month && x.Date < monthEnd);
                return new CashFlowPointDto(
                    month.ToString("MMM", CultureInfo.InvariantCulture),
                    rows.Where(IsIncome).Sum(x => x.Amount),
                    Math.Abs(rows.Where(IsSpending).Sum(x => x.Amount)));
            })
            .ToList();
    }

    private async Task<IReadOnlyList<SubscriptionDto>> BuildSubscriptionsAsync(
        CancellationToken cancellationToken)
    {
        var rows = await db.RecurringTransactions
            .AsNoTracking()
            .Include(x => x.Account)
            .ThenInclude(x => x!.Institution)
            .Where(x =>
                x.Account!.Institution!.UserId == FinanceUser.LocalUserId &&
                x.IsActive)
            .OrderByDescending(x => x.Amount)
            .ToListAsync(cancellationToken);

        return rows
            .Select(x => new SubscriptionDto(
                x.Id,
                x.MerchantName,
                "Recurring",
                x.Amount,
                Humanize(x.Cadence),
                x.NextExpectedDate.HasValue
                    ? x.NextExpectedDate.Value.ToString("MMM d", CultureInfo.InvariantCulture)
                    : "Estimating",
                "Active"))
            .ToList();
    }

    private static IReadOnlyList<HoldingDto> BuildHoldings(IEnumerable<Account> accounts)
    {
        var rows = accounts
            .Where(x => !string.IsNullOrWhiteSpace(x.HoldingsJson))
            .SelectMany(account =>
            {
                try
                {
                    var holdings = JsonSerializer.Deserialize<List<HoldingSnapshot>>(
                        account.HoldingsJson!) ?? [];
                    return holdings.Select(holding => new HoldingRow(
                        holding.Symbol,
                        holding.Name,
                        $"{account.Institution!.Name} {account.Name}",
                        holding.Value,
                        holding.Gain));
                }
                catch (JsonException)
                {
                    return Enumerable.Empty<HoldingRow>();
                }
            })
            .ToList();

        var total = rows.Sum(x => x.Value);
        return rows
            .OrderByDescending(x => x.Value)
            .Select(x => new HoldingDto(
                x.Symbol,
                x.Name,
                x.Account,
                x.Value,
                total > 0 ? x.Value / total * 100 : 0,
                x.Gain))
            .ToList();
    }

    private static IReadOnlyList<InsightDto> BuildInsights(
        IReadOnlyList<Transaction> current,
        IReadOnlyList<Transaction> previous,
        IReadOnlyList<SubscriptionDto> subscriptions,
        IReadOnlyList<CashForecastPointDto> cashForecast,
        decimal income,
        decimal spending,
        decimal checkingFloor)
    {
        var insights = new List<InsightDto>();
        var diningNow = Math.Abs(current
            .Where(x => x.CategoryPrimary.Contains("FOOD", StringComparison.OrdinalIgnoreCase))
            .Sum(x => x.Amount));
        var diningPrevious = Math.Abs(previous
            .Where(x => x.CategoryPrimary.Contains("FOOD", StringComparison.OrdinalIgnoreCase))
            .Sum(x => x.Amount));

        if (diningNow > 0)
        {
            var change = PercentChange(diningNow, diningPrevious);
            insights.Add(new InsightDto(
                "dining-change",
                $"Dining is running {Math.Abs(change):0}% {(change >= 0 ? "above" : "below")} last month",
                $"You have spent {diningNow:C0} on dining so far this month.",
                "spending",
                change > 20 ? "attention" : "info"));
        }

        var amazon = Math.Abs(current
            .Where(x => (x.MerchantName ?? x.Name).Contains("Amazon", StringComparison.OrdinalIgnoreCase))
            .Sum(x => x.Amount));
        if (amazon > 0)
        {
            insights.Add(new InsightDto(
                "amazon-spending",
                $"Amazon accounts for {amazon:C0} this month",
                "Review the underlying purchases to separate planned spending from convenience spending.",
                "spending",
                amazon > 200 ? "attention" : "info"));
        }

        if (subscriptions.Count > 0)
        {
            insights.Add(new InsightDto(
                "subscription-renewals",
                $"{subscriptions.Count} recurring charges are currently active",
                $"Detected monthly recurring cost is approximately {subscriptions.Sum(x => x.Amount):C0}.",
                "subscription",
                "info"));
        }

        var projectedCash = cashForecast.Count > 0
            ? cashForecast.Min(x => x.Balance)
            : 0;
        insights.Add(new InsightDto(
            "cash-floor",
            projectedCash >= checkingFloor
                ? $"Cash remains above your {checkingFloor:C0} floor"
                : $"Cash may drop below your {checkingFloor:C0} floor",
            $"The lowest modeled cash balance over the next 30 days is {projectedCash:C0}.",
            "cash",
            projectedCash >= checkingFloor ? "positive" : "attention"));

        if (income > spending && income > 0)
        {
            insights.Add(new InsightDto(
                "savings-rate",
                $"Your current savings rate is {(income - spending) / income:P0}",
                "Income is outpacing posted spending this month.",
                "income",
                "positive"));
        }

        return insights;
    }

    private static TransactionDto ToTransactionDto(Transaction transaction) =>
        new(
            transaction.Id,
            transaction.MerchantName ?? transaction.Name,
            HumanizeCategory(transaction.CategoryPrimary),
            $"{transaction.Account!.Institution!.Name} {transaction.Account.Name} •• {transaction.Account.Mask}",
            transaction.Date.ToString("MMM d, yyyy", CultureInfo.InvariantCulture),
            transaction.Amount,
            transaction.Pending,
            transaction.PaymentChannel);

    private static AccountDto ToAccountDto(Account account) =>
        new(
            account.Id,
            account.Institution!.Name,
            account.Name,
            account.Mask ?? "—",
            AccountType(account),
            account.CurrentBalance,
            account.AvailableBalance,
            account.CreditLimit,
            account.LastSyncedAt?.ToLocalTime().ToString("h:mm tt", CultureInfo.InvariantCulture)
                ?? "Not synced");

    private static MetricDto Metric(
        string id,
        string label,
        decimal value,
        decimal change,
        bool lowerIsBetter)
    {
        var favorable = lowerIsBetter ? change <= 0 : change >= 0;
        return new MetricDto(id, label, value, change, favorable ? "positive" : "negative");
    }

    private static decimal PercentChange(decimal current, decimal previous) =>
        previous == 0 ? 0 : (current - previous) / previous * 100;

    private static bool IsCashAccount(Account account) =>
        string.Equals(account.Type, "depository", StringComparison.OrdinalIgnoreCase);

    private static bool IsInvestmentAccount(Account account) =>
        string.Equals(account.Type, "investment", StringComparison.OrdinalIgnoreCase);

    private static bool IsCreditCard(Account account) =>
        string.Equals(account.Type, "credit", StringComparison.OrdinalIgnoreCase);

    private static bool IsIncome(Transaction transaction) =>
        transaction.Amount > 0 &&
        !IsTransfer(transaction) &&
        (
            transaction.CategoryPrimary.Contains(
                "INCOME",
                StringComparison.OrdinalIgnoreCase) ||
            (transaction.CategoryDetailed ?? string.Empty).Contains(
                "INCOME",
                StringComparison.OrdinalIgnoreCase) ||
            transaction.Name.Contains(
                "PAYROLL",
                StringComparison.OrdinalIgnoreCase)
        );

    private static bool IsSpending(Transaction transaction) =>
        transaction.Amount < 0 &&
        !IsTransfer(transaction);

    private static bool IsTransfer(Transaction transaction) =>
        transaction.CategoryPrimary.Contains(
            "TRANSFER",
            StringComparison.OrdinalIgnoreCase);

    private static string AccountType(Account account)
    {
        if (IsCreditCard(account)) return "Credit card";
        return account.Subtype.ToLowerInvariant() switch
        {
            "checking" => "Checking",
            "savings" => "Savings",
            "401k" => "401(k)",
            "hsa" => "HSA",
            "roth" or "roth_ira" => "Roth IRA",
            "brokerage" => "Brokerage",
            _ => Humanize(account.Subtype),
        };
    }

    private static string HumanizeCategory(string value)
    {
        var normalized = value.ToUpperInvariant();
        if (normalized.Contains("RENT") || normalized.Contains("HOME")) return "Housing";
        if (normalized.Contains("FOOD") || normalized.Contains("DINING")) return "Dining";
        if (normalized.Contains("TRAVEL")) return "Travel";
        if (normalized.Contains("GENERAL_MERCHANDISE") || normalized.Contains("SHOPPING")) return "Shopping";
        if (normalized.Contains("GROCER")) return "Groceries";
        if (normalized.Contains("TRANSPORT")) return "Transportation";
        if (normalized.Contains("UTILITY") || normalized.Contains("BILL")) return "Bills";
        if (normalized.Contains("INCOME")) return "Income";
        if (normalized.Contains("TRANSFER")) return "Transfer";
        return Humanize(value);
    }

    private static string Humanize(string value) =>
        CultureInfo.InvariantCulture.TextInfo.ToTitleCase(
            value.Replace("_", " ").ToLowerInvariant());
}
