using System.Globalization;
using System.Text.Json;
using FinanceOS.Api.Contracts;
using FinanceOS.Api.Data;
using FinanceOS.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace FinanceOS.Api.Services;

public sealed record HoldingSnapshot(
    string Symbol,
    string Name,
    decimal Value,
    decimal Gain);

public sealed class PlaidSyncService(
    FinanceDbContext db,
    IPlaidClient plaid,
    PlaidTokenProtector tokenProtector,
    BalanceSnapshotService snapshots,
    TransactionReconciliationService reconciliation,
    ILogger<PlaidSyncService> logger)
{
    public async Task<SyncResult> SyncAllAsync(
        CancellationToken cancellationToken = default)
    {
        var institutions = await db.Institutions
            .Where(x => x.UserId == FinanceUser.LocalUserId && x.PlaidAccessToken != null)
            .ToListAsync(cancellationToken);

        var added = 0;
        var modified = 0;
        var removed = 0;

        foreach (var institution in institutions)
        {
            var result = await SyncInstitutionAsync(institution, cancellationToken);
            added += result.Added;
            modified += result.Modified;
            removed += result.Removed;
        }

        return new SyncResult(institutions.Count, added, modified, removed);
    }

    public async Task<SyncResult> SyncInstitutionAsync(
        Institution institution,
        CancellationToken cancellationToken = default)
    {
        var history = new SyncHistory
        {
            InstitutionId = institution.Id,
            Status = "running",
        };
        db.SyncHistory.Add(history);
        await db.SaveChangesAsync(cancellationToken);

        try
        {
            var accessToken = tokenProtector.Unprotect(
                institution.PlaidAccessToken ??
                throw new InvalidOperationException("The institution has no Plaid access token."));
            await SyncAccountsAsync(institution, accessToken, cancellationToken);
            var transactionResult = await SyncTransactionsAsync(
                institution,
                accessToken,
                cancellationToken);
            await SyncRecurringAsync(institution, accessToken, cancellationToken);
            await SyncInvestmentsAsync(institution, accessToken, cancellationToken);
            await reconciliation.ReconcileInternalTransfersAsync(cancellationToken);
            await snapshots.CaptureCurrentAsync(institution.Id, cancellationToken);

            institution.LastSyncedAt = DateTimeOffset.UtcNow;
            history.Status = "succeeded";
            history.CompletedAt = DateTimeOffset.UtcNow;
            history.Added = transactionResult.Added;
            history.Modified = transactionResult.Modified;
            history.Removed = transactionResult.Removed;
            await db.SaveChangesAsync(cancellationToken);

            return new SyncResult(1, history.Added, history.Modified, history.Removed);
        }
        catch (Exception exception)
        {
            logger.LogError(exception, "Plaid sync failed for {Institution}", institution.Name);
            history.Status = "failed";
            history.CompletedAt = DateTimeOffset.UtcNow;
            history.Error = exception.Message[..Math.Min(1000, exception.Message.Length)];
            await db.SaveChangesAsync(cancellationToken);
            throw;
        }
    }

    private async Task SyncAccountsAsync(
        Institution institution,
        string accessToken,
        CancellationToken cancellationToken)
    {
        using var response = await plaid.PostAsync(
            "/accounts/get",
            new { access_token = accessToken },
            cancellationToken);

        foreach (var accountElement in response.RootElement.GetProperty("accounts").EnumerateArray())
        {
            var plaidAccountId = accountElement.GetProperty("account_id").GetString()!;
            var account = await db.Accounts
                .SingleOrDefaultAsync(x => x.PlaidAccountId == plaidAccountId, cancellationToken);
            if (account is null)
            {
                account = new Account
                {
                    InstitutionId = institution.Id,
                    PlaidAccountId = plaidAccountId,
                    Name = accountElement.GetProperty("name").GetString() ?? "Account",
                    Type = accountElement.GetProperty("type").GetString() ?? "other",
                    Subtype = accountElement.GetProperty("subtype").GetString() ?? "other",
                };
                db.Accounts.Add(account);
            }

            account.OfficialName = GetNullableString(accountElement, "official_name");
            account.Mask = GetNullableString(accountElement, "mask");
            account.CurrentBalance = GetDecimal(
                accountElement.GetProperty("balances"),
                "current");
            account.AvailableBalance = GetNullableDecimal(
                accountElement.GetProperty("balances"),
                "available");
            account.CreditLimit = GetNullableDecimal(
                accountElement.GetProperty("balances"),
                "limit");
            account.Currency = GetNullableString(
                accountElement.GetProperty("balances"),
                "iso_currency_code") ?? "USD";
            account.LastSyncedAt = DateTimeOffset.UtcNow;
        }

        await db.SaveChangesAsync(cancellationToken);
    }

    private async Task<(int Added, int Modified, int Removed)> SyncTransactionsAsync(
        Institution institution,
        string accessToken,
        CancellationToken cancellationToken)
    {
        var addedCount = 0;
        var modifiedCount = 0;
        var removedCount = 0;
        var cursor = institution.TransactionsCursor;
        var hasMore = true;

        var accountIds = await db.Accounts
            .Where(x => x.InstitutionId == institution.Id)
            .ToDictionaryAsync(x => x.PlaidAccountId, x => x.Id, cancellationToken);

        while (hasMore)
        {
            var payload = new Dictionary<string, object?>
            {
                ["access_token"] = accessToken,
                ["count"] = 500,
            };
            if (!string.IsNullOrWhiteSpace(cursor))
            {
                payload["cursor"] = cursor;
            }

            using var response = await plaid.PostAsync(
                "/transactions/sync",
                payload,
                cancellationToken);

            foreach (var item in response.RootElement.GetProperty("added").EnumerateArray())
            {
                await UpsertTransactionAsync(item, accountIds, cancellationToken);
                addedCount++;
            }

            foreach (var item in response.RootElement.GetProperty("modified").EnumerateArray())
            {
                await UpsertTransactionAsync(item, accountIds, cancellationToken);
                modifiedCount++;
            }

            var removedIds = response.RootElement.GetProperty("removed")
                .EnumerateArray()
                .Select(item => item.GetProperty("transaction_id").GetString())
                .Where(id => id is not null)
                .Cast<string>()
                .ToList();

            if (removedIds.Count > 0)
            {
                var removedTransactions = await db.Transactions
                    .Where(x => removedIds.Contains(x.PlaidTransactionId))
                    .ToListAsync(cancellationToken);
                db.Transactions.RemoveRange(removedTransactions);
                removedCount += removedTransactions.Count;
            }

            cursor = response.RootElement.GetProperty("next_cursor").GetString();
            hasMore = response.RootElement.GetProperty("has_more").GetBoolean();
            await db.SaveChangesAsync(cancellationToken);
        }

        institution.TransactionsCursor = cursor;
        await db.SaveChangesAsync(cancellationToken);
        return (addedCount, modifiedCount, removedCount);
    }

    private async Task UpsertTransactionAsync(
        JsonElement item,
        IReadOnlyDictionary<string, Guid> accountIds,
        CancellationToken cancellationToken)
    {
        var plaidTransactionId = item.GetProperty("transaction_id").GetString()!;
        var plaidAccountId = item.GetProperty("account_id").GetString()!;
        if (!accountIds.TryGetValue(plaidAccountId, out var accountId))
        {
            return;
        }

        var transaction = await db.Transactions
            .SingleOrDefaultAsync(
                x => x.PlaidTransactionId == plaidTransactionId,
                cancellationToken);
        if (transaction is null)
        {
            transaction = new Transaction
            {
                AccountId = accountId,
                PlaidTransactionId = plaidTransactionId,
                Name = item.GetProperty("name").GetString() ?? "Transaction",
                CategoryPrimary = "OTHER",
                Date = DateOnly.FromDateTime(DateTime.UtcNow),
            };
            db.Transactions.Add(transaction);
        }

        transaction.AccountId = accountId;
        transaction.Name = item.GetProperty("name").GetString() ?? transaction.Name;
        transaction.MerchantName = MerchantNormalizer.Normalize(
            GetNullableString(item, "merchant_name"),
            transaction.Name);
        transaction.Amount = -GetDecimal(item, "amount");
        transaction.Pending = item.TryGetProperty("pending", out var pending) && pending.GetBoolean();
        transaction.PaymentChannel = GetNullableString(item, "payment_channel");
        transaction.Date = DateOnly.ParseExact(
            item.GetProperty("date").GetString()!,
            "yyyy-MM-dd",
            CultureInfo.InvariantCulture);
        transaction.UpdatedAt = DateTimeOffset.UtcNow;

        if (item.TryGetProperty("personal_finance_category", out var category) &&
            category.ValueKind == JsonValueKind.Object)
        {
            transaction.CategoryPrimary = GetNullableString(category, "primary") ?? "OTHER";
            transaction.CategoryDetailed = GetNullableString(category, "detailed");
        }
    }

    private async Task SyncRecurringAsync(
        Institution institution,
        string accessToken,
        CancellationToken cancellationToken)
    {
        try
        {
            using var response = await plaid.PostAsync(
                "/transactions/recurring/get",
                new { access_token = accessToken },
                cancellationToken);

            var accountIds = await db.Accounts
                .Where(x => x.InstitutionId == institution.Id)
                .ToDictionaryAsync(x => x.PlaidAccountId, x => x.Id, cancellationToken);

            foreach (var stream in response.RootElement.GetProperty("outflow_streams").EnumerateArray())
            {
                var plaidAccountId = stream.GetProperty("account_id").GetString()!;
                if (!accountIds.TryGetValue(plaidAccountId, out var accountId)) continue;

                var streamId = stream.GetProperty("stream_id").GetString()!;
                var recurring = await db.RecurringTransactions
                    .SingleOrDefaultAsync(x => x.PlaidStreamId == streamId, cancellationToken);
                if (recurring is null)
                {
                    recurring = new RecurringTransaction
                    {
                        AccountId = accountId,
                        PlaidStreamId = streamId,
                        MerchantName = "Recurring charge",
                    };
                    db.RecurringTransactions.Add(recurring);
                }

                recurring.AccountId = accountId;
                recurring.MerchantName = MerchantNormalizer.Normalize(
                    GetNullableString(stream, "merchant_name"),
                    GetNullableString(stream, "description") ?? "Recurring charge");
                recurring.Amount = stream.TryGetProperty("average_amount", out var average)
                    ? GetDecimal(average, "amount")
                    : 0;
                recurring.Cadence = GetNullableString(stream, "frequency") ?? "MONTHLY";
                recurring.NextExpectedDate = ParseNullableDate(
                    GetNullableString(stream, "predicted_next_date"));
                recurring.IsActive =
                    !string.Equals(
                        GetNullableString(stream, "status"),
                        "TOMBSTONED",
                        StringComparison.OrdinalIgnoreCase);
                recurring.UpdatedAt = DateTimeOffset.UtcNow;
            }

            await db.SaveChangesAsync(cancellationToken);
        }
        catch (Exception exception)
        {
            logger.LogWarning(
                exception,
                "Recurring transaction sync was unavailable for {Institution}",
                institution.Name);
        }
    }

    private async Task SyncInvestmentsAsync(
        Institution institution,
        string accessToken,
        CancellationToken cancellationToken)
    {
        try
        {
            using var response = await plaid.PostAsync(
                "/investments/holdings/get",
                new { access_token = accessToken },
                cancellationToken);

            var securities = response.RootElement.GetProperty("securities")
                .EnumerateArray()
                .ToDictionary(
                    item => item.GetProperty("security_id").GetString()!,
                    item => new
                    {
                        Symbol = GetNullableString(item, "ticker_symbol") ?? "—",
                        Name = GetNullableString(item, "name") ?? "Investment",
                    });

            var grouped = response.RootElement.GetProperty("holdings")
                .EnumerateArray()
                .GroupBy(item => item.GetProperty("account_id").GetString()!);

            foreach (var accountGroup in grouped)
            {
                var account = await db.Accounts
                    .SingleOrDefaultAsync(x => x.PlaidAccountId == accountGroup.Key, cancellationToken);
                if (account is null) continue;

                var holdings = accountGroup.Select(item =>
                {
                    var securityId = item.GetProperty("security_id").GetString()!;
                    var security = securities[securityId];
                    var value = GetDecimal(item, "institution_value");
                    var costBasis = GetNullableDecimal(item, "cost_basis");
                    var gain = costBasis is > 0
                        ? ((value - costBasis.Value) / costBasis.Value) * 100
                        : 0;
                    return new HoldingSnapshot(security.Symbol, security.Name, value, gain);
                }).ToList();

                account.HoldingsJson = JsonSerializer.Serialize(holdings);
                account.CurrentBalance = holdings.Sum(x => x.Value);
            }

            await db.SaveChangesAsync(cancellationToken);
        }
        catch (Exception exception)
        {
            logger.LogInformation(
                exception,
                "Investment holdings were unavailable for {Institution}",
                institution.Name);
        }
    }

    private static string? GetNullableString(JsonElement element, string propertyName) =>
        element.TryGetProperty(propertyName, out var property) &&
        property.ValueKind == JsonValueKind.String
            ? property.GetString()
            : null;

    private static decimal GetDecimal(JsonElement element, string propertyName) =>
        GetNullableDecimal(element, propertyName) ?? 0;

    private static decimal? GetNullableDecimal(JsonElement element, string propertyName) =>
        element.TryGetProperty(propertyName, out var property) &&
        property.ValueKind == JsonValueKind.Number
            ? property.GetDecimal()
            : null;

    private static DateOnly? ParseNullableDate(string? value) =>
        DateOnly.TryParse(value, CultureInfo.InvariantCulture, DateTimeStyles.None, out var date)
            ? date
            : null;
}
