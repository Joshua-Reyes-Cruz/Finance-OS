using FinanceOS.Api.Data;
using FinanceOS.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace FinanceOS.Api.Services;

public sealed class BalanceSnapshotService(FinanceDbContext db)
{
    public async Task CaptureCurrentAsync(
        Guid? institutionId = null,
        CancellationToken cancellationToken = default)
    {
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var query = db.Accounts
            .Include(x => x.Institution)
            .Where(x => x.Institution!.UserId == FinanceUser.LocalUserId);
        if (institutionId.HasValue)
        {
            query = query.Where(x => x.InstitutionId == institutionId.Value);
        }

        var accounts = await query.ToListAsync(cancellationToken);
        if (accounts.Count == 0) return;

        var accountIds = accounts.Select(x => x.Id).ToList();
        var existing = await db.AccountBalanceSnapshots
            .Where(x =>
                accountIds.Contains(x.AccountId) &&
                x.SnapshotDate == today)
            .ToDictionaryAsync(x => x.AccountId, cancellationToken);

        var now = DateTimeOffset.UtcNow;
        foreach (var account in accounts)
        {
            if (!existing.TryGetValue(account.Id, out var snapshot))
            {
                snapshot = new AccountBalanceSnapshot
                {
                    AccountId = account.Id,
                    SnapshotDate = today,
                };
                db.AccountBalanceSnapshots.Add(snapshot);
            }

            snapshot.RecordedAt = now;
            snapshot.CurrentBalance = account.CurrentBalance;
            snapshot.AvailableBalance = account.AvailableBalance;
        }

        await db.SaveChangesAsync(cancellationToken);
    }
}
