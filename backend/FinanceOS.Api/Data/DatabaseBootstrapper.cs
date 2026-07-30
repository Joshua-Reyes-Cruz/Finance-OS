using Microsoft.EntityFrameworkCore;

namespace FinanceOS.Api.Data;

public static class DatabaseBootstrapper
{
    public static async Task EnsureExtendedSchemaAsync(
        FinanceDbContext db,
        CancellationToken cancellationToken = default)
    {
        // EnsureCreated is sufficient for a new local database. These idempotent
        // statements also upgrade an early MVP database that predates balance
        // snapshots without asking the user to delete their local data.
        await db.Database.ExecuteSqlRawAsync(
            """
            CREATE TABLE IF NOT EXISTS account_balance_snapshots (
                "Id" uuid NOT NULL,
                "AccountId" uuid NOT NULL,
                "SnapshotDate" date NOT NULL,
                "RecordedAt" timestamp with time zone NOT NULL,
                "CurrentBalance" numeric(18,2) NOT NULL,
                "AvailableBalance" numeric(18,2) NULL,
                CONSTRAINT "PK_account_balance_snapshots" PRIMARY KEY ("Id"),
                CONSTRAINT "FK_account_balance_snapshots_accounts_AccountId"
                    FOREIGN KEY ("AccountId") REFERENCES accounts ("Id") ON DELETE CASCADE
            );
            """,
            cancellationToken);

        await db.Database.ExecuteSqlRawAsync(
            """
            ALTER TABLE accounts
            ADD COLUMN IF NOT EXISTS "CreditLimit" numeric(18,2) NULL;
            """,
            cancellationToken);

        await db.Database.ExecuteSqlRawAsync(
            """
            ALTER TABLE transactions
            ADD COLUMN IF NOT EXISTS "PaymentChannel" character varying(40) NULL;
            """,
            cancellationToken);

        await db.Database.ExecuteSqlRawAsync(
            """
            CREATE UNIQUE INDEX IF NOT EXISTS
                "IX_account_balance_snapshots_AccountId_SnapshotDate"
            ON account_balance_snapshots ("AccountId", "SnapshotDate");
            """,
            cancellationToken);
    }
}
