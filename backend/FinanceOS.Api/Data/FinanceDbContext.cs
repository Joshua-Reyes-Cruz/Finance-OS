using FinanceOS.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace FinanceOS.Api.Data;

public sealed class FinanceDbContext(DbContextOptions<FinanceDbContext> options)
    : DbContext(options)
{
    public DbSet<User> Users => Set<User>();
    public DbSet<Institution> Institutions => Set<Institution>();
    public DbSet<Account> Accounts => Set<Account>();
    public DbSet<Transaction> Transactions => Set<Transaction>();
    public DbSet<RecurringTransaction> RecurringTransactions => Set<RecurringTransaction>();
    public DbSet<SyncHistory> SyncHistory => Set<SyncHistory>();
    public DbSet<AccountBalanceSnapshot> AccountBalanceSnapshots =>
        Set<AccountBalanceSnapshot>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<User>(entity =>
        {
            entity.ToTable("users");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.DisplayName).HasMaxLength(120);
        });

        modelBuilder.Entity<Institution>(entity =>
        {
            entity.ToTable("institutions");
            entity.HasKey(x => x.Id);
            entity.HasIndex(x => x.PlaidItemId).IsUnique();
            entity.Property(x => x.Name).HasMaxLength(160);
            entity.HasOne(x => x.User)
                .WithMany(x => x.Institutions)
                .HasForeignKey(x => x.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<Account>(entity =>
        {
            entity.ToTable("accounts");
            entity.HasKey(x => x.Id);
            entity.HasIndex(x => x.PlaidAccountId).IsUnique();
            entity.Property(x => x.Name).HasMaxLength(180);
            entity.Property(x => x.Type).HasMaxLength(40);
            entity.Property(x => x.Subtype).HasMaxLength(60);
            entity.Property(x => x.CurrentBalance).HasPrecision(18, 2);
            entity.Property(x => x.AvailableBalance).HasPrecision(18, 2);
            entity.Property(x => x.CreditLimit).HasPrecision(18, 2);
            entity.Property(x => x.HoldingsJson).HasColumnType("jsonb");
            entity.HasOne(x => x.Institution)
                .WithMany(x => x.Accounts)
                .HasForeignKey(x => x.InstitutionId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<Transaction>(entity =>
        {
            entity.ToTable("transactions");
            entity.HasKey(x => x.Id);
            entity.HasIndex(x => x.PlaidTransactionId).IsUnique();
            entity.HasIndex(x => new { x.Date, x.CategoryPrimary });
            entity.HasIndex(x => x.MerchantName);
            entity.Property(x => x.Amount).HasPrecision(18, 2);
            entity.Property(x => x.CategoryPrimary).HasMaxLength(80);
            entity.Property(x => x.PaymentChannel).HasMaxLength(40);
            entity.HasOne(x => x.Account)
                .WithMany(x => x.Transactions)
                .HasForeignKey(x => x.AccountId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<RecurringTransaction>(entity =>
        {
            entity.ToTable("recurring_transactions");
            entity.HasKey(x => x.Id);
            entity.HasIndex(x => x.PlaidStreamId).IsUnique();
            entity.Property(x => x.Amount).HasPrecision(18, 2);
            entity.HasOne(x => x.Account)
                .WithMany(x => x.RecurringTransactions)
                .HasForeignKey(x => x.AccountId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<SyncHistory>(entity =>
        {
            entity.ToTable("sync_history");
            entity.HasKey(x => x.Id);
            entity.HasIndex(x => x.StartedAt);
            entity.HasOne(x => x.Institution)
                .WithMany(x => x.SyncHistory)
                .HasForeignKey(x => x.InstitutionId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<AccountBalanceSnapshot>(entity =>
        {
            entity.ToTable("account_balance_snapshots");
            entity.HasKey(x => x.Id);
            entity.HasIndex(x => new { x.AccountId, x.SnapshotDate }).IsUnique();
            entity.Property(x => x.CurrentBalance).HasPrecision(18, 2);
            entity.Property(x => x.AvailableBalance).HasPrecision(18, 2);
            entity.HasOne(x => x.Account)
                .WithMany(x => x.BalanceSnapshots)
                .HasForeignKey(x => x.AccountId)
                .OnDelete(DeleteBehavior.Cascade);
        });
    }
}
