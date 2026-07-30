using System.Text.Json;
using FinanceOS.Api.Models;
using FinanceOS.Api.Services;
using Microsoft.EntityFrameworkCore;

namespace FinanceOS.Api.Data;

public static class SeedData
{
    public static async Task EnsureLocalUserAsync(
        FinanceDbContext db,
        CancellationToken cancellationToken = default)
    {
        if (await db.Users.AnyAsync(
                x => x.Id == FinanceUser.LocalUserId,
                cancellationToken))
        {
            return;
        }

        db.Users.Add(new User
        {
            Id = FinanceUser.LocalUserId,
            DisplayName = "Joshua",
        });
        await db.SaveChangesAsync(cancellationToken);
    }

    public static async Task InitializeAsync(
        FinanceDbContext db,
        CancellationToken cancellationToken = default)
    {
        if (await db.Institutions.AnyAsync(cancellationToken)) return;

        await EnsureLocalUserAsync(db, cancellationToken);
        var user = await db.Users.SingleAsync(
            x => x.Id == FinanceUser.LocalUserId,
            cancellationToken);

        var chase = new Institution { User = user, Name = "Chase" };
        var capitalOne = new Institution { User = user, Name = "Capital One" };
        var fidelity = new Institution { User = user, Name = "Fidelity" };
        var schwab = new Institution { User = user, Name = "Schwab" };

        var now = DateTimeOffset.UtcNow;
        var accounts = new[]
        {
            NewAccount(chase, "demo-chase-checking", "Checking", "1034", "depository", "checking", 7420, now),
            NewAccount(chase, "demo-chase-savings", "Savings", "9312", "depository", "savings", 35, now),
            NewAccount(chase, "demo-chase-card", "Sapphire Preferred", "5678", "credit", "credit card", 1840, now),
            NewAccount(capitalOne, "demo-capital-checking", "360 Checking", "8821", "depository", "checking", 3140, now),
            NewAccount(capitalOne, "demo-capital-savings", "360 Performance Savings", "4489", "depository", "savings", 2245, now),
            NewAccount(capitalOne, "demo-capital-card", "Quicksilver", "2482", "credit", "credit card", 2340, now),
            NewInvestmentAccount(
                fidelity,
                "demo-fidelity-brokerage",
                "Brokerage",
                "1190",
                "brokerage",
                [new("MSFT", "Microsoft", 12540, 9.8m)],
                now),
            NewInvestmentAccount(
                fidelity,
                "demo-fidelity-401k",
                "Microsoft 401(k)",
                "7713",
                "401k",
                [
                    new("VINIX", "Vanguard Institutional Index", 54830, 12.4m),
                    new("VBTIX", "Vanguard Total Bond Market", 21600, 2.1m),
                ],
                now),
            NewInvestmentAccount(
                fidelity,
                "demo-fidelity-hsa",
                "HSA",
                "3318",
                "hsa",
                [
                    new("FDRXX", "Fidelity Government Cash", 2790, 4.7m),
                    new("VTI", "Vanguard Total Stock Market", 4000, 8.3m),
                ],
                now),
            NewInvestmentAccount(
                schwab,
                "demo-schwab-roth",
                "Roth IRA",
                "9044",
                "roth_ira",
                [new("SCHB", "Schwab U.S. Broad Market", 4000, 7.6m)],
                now.AddDays(-1)),
        };
        db.Accounts.AddRange(accounts);

        var currentMonth = new DateOnly(now.Year, now.Month, 1);
        var checking = accounts[3];
        var chaseCard = accounts[2];
        var capitalCard = accounts[5];
        var transactions = new[]
        {
            NewTransaction(checking, "demo-payroll-1", "Microsoft Payroll", "Microsoft Payroll", 3930, "INCOME", currentMonth.AddDays(11)),
            NewTransaction(checking, "demo-payroll-2", "Microsoft Payroll", "Microsoft Payroll", 3930, "INCOME", currentMonth.AddDays(25)),
            NewTransaction(accounts[0], "demo-rent", "1075 Lenora", "1075 Lenora", -2180, "RENT_AND_UTILITIES", currentMonth.AddDays(24)),
            NewTransaction(chaseCard, "demo-united", "United Airlines", "United Airlines", -438.17m, "TRAVEL", currentMonth.AddDays(23)),
            NewTransaction(chaseCard, "demo-groceries", "Whole Foods", "Whole Foods", -82.64m, "FOOD_AND_DRINK_GROCERIES", currentMonth.AddDays(22)),
            NewTransaction(capitalCard, "demo-chipotle", "Chipotle", "Chipotle", -14.75m, "FOOD_AND_DRINK", currentMonth.AddDays(21)),
            NewTransaction(chaseCard, "demo-amazon", "Amazon", "Amazon", -129, "GENERAL_MERCHANDISE", currentMonth.AddDays(20)),
            NewTransaction(capitalCard, "demo-spotify", "Spotify", "Spotify", -11.99m, "ENTERTAINMENT", currentMonth.AddDays(19)),
            NewTransaction(chaseCard, "demo-uber", "Uber", "Uber", -23.41m, "TRANSPORTATION", currentMonth.AddDays(18)),
            NewTransaction(capitalCard, "demo-chatgpt", "ChatGPT", "ChatGPT", -20, "GENERAL_SERVICES", currentMonth.AddDays(17)),
            NewTransaction(capitalCard, "demo-google", "Google Photos", "Google Photos", -2.99m, "GENERAL_SERVICES", currentMonth.AddDays(9)),
            NewTransaction(chaseCard, "demo-rei", "REI", "REI", -286.50m, "GENERAL_MERCHANDISE", currentMonth.AddDays(7)),
            NewTransaction(chaseCard, "demo-restaurants", "Local dining", "Restaurants", -905.25m, "FOOD_AND_DRINK", currentMonth.AddDays(14)),
            NewTransaction(chaseCard, "demo-travel-extra", "Travel activity", "Travel activity", -241.83m, "TRAVEL", currentMonth.AddDays(12)),
            NewTransaction(chaseCard, "demo-shopping-extra", "Shopping activity", "Shopping activity", -124.50m, "GENERAL_MERCHANDISE", currentMonth.AddDays(10)),
            NewTransaction(chaseCard, "demo-grocery-extra", "Groceries", "Groceries", -377.36m, "FOOD_AND_DRINK_GROCERIES", currentMonth.AddDays(8)),
            NewTransaction(chaseCard, "demo-transport-extra", "Transit", "Transit", -256.59m, "TRANSPORTATION", currentMonth.AddDays(6)),
            NewTransaction(accounts[0], "demo-bills", "Utilities", "Utilities", -180, "RENT_AND_UTILITIES", currentMonth.AddDays(5)),
        };
        db.Transactions.AddRange(transactions);

        db.RecurringTransactions.AddRange(
            NewRecurring(capitalCard, "demo-rec-chatgpt", "ChatGPT", 20, currentMonth.AddMonths(1).AddDays(17)),
            NewRecurring(capitalCard, "demo-rec-spotify", "Spotify", 11.99m, currentMonth.AddMonths(1).AddDays(19)),
            NewRecurring(capitalCard, "demo-rec-icloud", "iCloud+", 9.99m, currentMonth.AddMonths(1).AddDays(2)),
            NewRecurring(capitalCard, "demo-rec-google", "Google Photos", 2.99m, currentMonth.AddMonths(1).AddDays(9)),
            NewRecurring(accounts[0], "demo-rec-gym", "LA Fitness", 44.99m, currentMonth.AddMonths(1)),
            NewRecurring(capitalCard, "demo-rec-leetcode", "LeetCode Premium", 13.25m, currentMonth.AddMonths(1).AddDays(11)));

        await db.SaveChangesAsync(cancellationToken);
        await SeedBalanceSnapshotsAsync(
            db,
            accounts,
            now,
            cancellationToken);
    }

    private static Account NewAccount(
        Institution institution,
        string plaidId,
        string name,
        string mask,
        string type,
        string subtype,
        decimal balance,
        DateTimeOffset syncedAt) =>
        new()
        {
            Institution = institution,
            PlaidAccountId = plaidId,
            Name = name,
            Mask = mask,
            Type = type,
            Subtype = subtype,
            CurrentBalance = balance,
            AvailableBalance = type == "depository" ? balance : null,
            CreditLimit = type == "credit" ? 10000 : null,
            LastSyncedAt = syncedAt,
        };

    private static Account NewInvestmentAccount(
        Institution institution,
        string plaidId,
        string name,
        string mask,
        string subtype,
        IReadOnlyCollection<HoldingSnapshot> holdings,
        DateTimeOffset syncedAt)
    {
        var account = NewAccount(
            institution,
            plaidId,
            name,
            mask,
            "investment",
            subtype,
            holdings.Sum(x => x.Value),
            syncedAt);
        account.HoldingsJson = JsonSerializer.Serialize(holdings);
        return account;
    }

    private static Transaction NewTransaction(
        Account account,
        string plaidId,
        string name,
        string merchant,
        decimal amount,
        string category,
        DateOnly date) =>
        new()
        {
            Account = account,
            PlaidTransactionId = plaidId,
            Name = name,
            MerchantName = merchant,
            Amount = amount,
            CategoryPrimary = category,
            Date = date,
        };

    private static RecurringTransaction NewRecurring(
        Account account,
        string streamId,
        string merchant,
        decimal amount,
        DateOnly nextDate) =>
        new()
        {
            Account = account,
            PlaidStreamId = streamId,
            MerchantName = merchant,
            Amount = amount,
            NextExpectedDate = nextDate,
        };

    private static async Task SeedBalanceSnapshotsAsync(
        FinanceDbContext db,
        IReadOnlyCollection<Account> accounts,
        DateTimeOffset now,
        CancellationToken cancellationToken)
    {
        var currentMonth = new DateOnly(now.Year, now.Month, 1);
        for (var index = 0; index < 12; index++)
        {
            var progress = index / 11m;
            var date = index == 11
                ? DateOnly.FromDateTime(now.UtcDateTime)
                : currentMonth.AddMonths(index - 11);

            foreach (var account in accounts)
            {
                var factor = account.Type.ToLowerInvariant() switch
                {
                    "investment" => 0.72m + 0.28m * progress,
                    "credit" => 1.35m - 0.35m * progress,
                    _ => 0.82m + 0.18m * progress,
                };
                db.AccountBalanceSnapshots.Add(new AccountBalanceSnapshot
                {
                    AccountId = account.Id,
                    SnapshotDate = date,
                    RecordedAt = new DateTimeOffset(
                        date.ToDateTime(new TimeOnly(8, 0)),
                        TimeSpan.Zero),
                    CurrentBalance = decimal.Round(
                        account.CurrentBalance * factor,
                        2),
                    AvailableBalance = account.AvailableBalance.HasValue
                        ? decimal.Round(
                            account.AvailableBalance.Value * factor,
                            2)
                        : null,
                });
            }
        }

        await db.SaveChangesAsync(cancellationToken);
    }
}
