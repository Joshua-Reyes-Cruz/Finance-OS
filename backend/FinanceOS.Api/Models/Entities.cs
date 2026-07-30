namespace FinanceOS.Api.Models;

public static class FinanceUser
{
    public static readonly Guid LocalUserId = Guid.Parse("7e733b19-e22a-4d5d-9d5f-816b5505d2c8");
}

public sealed class User
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public required string DisplayName { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public ICollection<Institution> Institutions { get; set; } = [];
}

public sealed class Institution
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid UserId { get; set; }
    public User? User { get; set; }
    public required string Name { get; set; }
    public string? PlaidInstitutionId { get; set; }
    public string? PlaidItemId { get; set; }
    public string? PlaidAccessToken { get; set; }
    public string? TransactionsCursor { get; set; }
    public DateTimeOffset? LastSyncedAt { get; set; }
    public ICollection<Account> Accounts { get; set; } = [];
    public ICollection<SyncHistory> SyncHistory { get; set; } = [];
}

public sealed class Account
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid InstitutionId { get; set; }
    public Institution? Institution { get; set; }
    public required string PlaidAccountId { get; set; }
    public required string Name { get; set; }
    public string? OfficialName { get; set; }
    public string? Mask { get; set; }
    public required string Type { get; set; }
    public required string Subtype { get; set; }
    public decimal CurrentBalance { get; set; }
    public decimal? AvailableBalance { get; set; }
    public decimal? CreditLimit { get; set; }
    public string Currency { get; set; } = "USD";
    public string? HoldingsJson { get; set; }
    public DateTimeOffset? LastSyncedAt { get; set; }
    public ICollection<Transaction> Transactions { get; set; } = [];
    public ICollection<RecurringTransaction> RecurringTransactions { get; set; } = [];
    public ICollection<AccountBalanceSnapshot> BalanceSnapshots { get; set; } = [];
}

public sealed class Transaction
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid AccountId { get; set; }
    public Account? Account { get; set; }
    public required string PlaidTransactionId { get; set; }
    public required string Name { get; set; }
    public string? MerchantName { get; set; }
    public decimal Amount { get; set; }
    public required string CategoryPrimary { get; set; }
    public string? CategoryDetailed { get; set; }
    public string? PaymentChannel { get; set; }
    public DateOnly Date { get; set; }
    public bool Pending { get; set; }
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class RecurringTransaction
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid AccountId { get; set; }
    public Account? Account { get; set; }
    public required string PlaidStreamId { get; set; }
    public required string MerchantName { get; set; }
    public decimal Amount { get; set; }
    public string Cadence { get; set; } = "MONTHLY";
    public DateOnly? NextExpectedDate { get; set; }
    public bool IsActive { get; set; } = true;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class SyncHistory
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid InstitutionId { get; set; }
    public Institution? Institution { get; set; }
    public DateTimeOffset StartedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset? CompletedAt { get; set; }
    public required string Status { get; set; }
    public int Added { get; set; }
    public int Modified { get; set; }
    public int Removed { get; set; }
    public string? Error { get; set; }
}

public sealed class AccountBalanceSnapshot
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid AccountId { get; set; }
    public Account? Account { get; set; }
    public DateOnly SnapshotDate { get; set; }
    public DateTimeOffset RecordedAt { get; set; } = DateTimeOffset.UtcNow;
    public decimal CurrentBalance { get; set; }
    public decimal? AvailableBalance { get; set; }
}
