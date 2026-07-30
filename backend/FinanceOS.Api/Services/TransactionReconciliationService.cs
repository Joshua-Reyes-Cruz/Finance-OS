using FinanceOS.Api.Data;
using FinanceOS.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace FinanceOS.Api.Services;

public sealed class TransactionReconciliationService(FinanceDbContext db)
{
    public async Task ReconcileInternalTransfersAsync(
        CancellationToken cancellationToken = default)
    {
        var start = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(-90));
        var rows = await db.Transactions
            .Include(x => x.Account)
            .ThenInclude(x => x!.Institution)
            .Where(x =>
                x.Account!.Institution!.UserId == FinanceUser.LocalUserId &&
                x.Date >= start &&
                !x.Pending)
            .OrderBy(x => x.Date)
            .ToListAsync(cancellationToken);

        var changed = false;
        foreach (var left in rows)
        {
            if (left.Amount == 0) continue;

            var match = rows.FirstOrDefault(right =>
                right.Id != left.Id &&
                right.AccountId != left.AccountId &&
                right.Amount == -left.Amount &&
                Math.Abs(right.Date.DayNumber - left.Date.DayNumber) <= 3 &&
                (LooksLikeTransfer(left) || LooksLikeTransfer(right)));

            if (match is null) continue;
            if (!string.Equals(
                    left.CategoryPrimary,
                    "TRANSFER_INTERNAL",
                    StringComparison.OrdinalIgnoreCase))
            {
                left.CategoryPrimary = "TRANSFER_INTERNAL";
                changed = true;
            }
            if (!string.Equals(
                    match.CategoryPrimary,
                    "TRANSFER_INTERNAL",
                    StringComparison.OrdinalIgnoreCase))
            {
                match.CategoryPrimary = "TRANSFER_INTERNAL";
                changed = true;
            }
        }

        if (changed) await db.SaveChangesAsync(cancellationToken);
    }

    private static bool LooksLikeTransfer(Transaction transaction)
    {
        var combined =
            $"{transaction.CategoryPrimary} {transaction.CategoryDetailed} {transaction.Name} {transaction.MerchantName}";
        return combined.Contains("TRANSFER", StringComparison.OrdinalIgnoreCase) ||
               combined.Contains("PAYMENT", StringComparison.OrdinalIgnoreCase);
    }
}
