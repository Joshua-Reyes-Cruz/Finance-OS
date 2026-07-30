using System.Globalization;
using System.Text.Json;
using FinanceOS.Api.Contracts;
using FinanceOS.Api.Data;
using FinanceOS.Api.Models;
using FinanceOS.Api.Services;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

var builder = WebApplication.CreateBuilder(args);

var connectionString = builder.Configuration.GetConnectionString("FinanceDb")
    ?? throw new InvalidOperationException(
        "ConnectionStrings:FinanceDb is required.");

builder.Services.AddDbContext<FinanceDbContext>(
    options => options.UseNpgsql(connectionString));
builder.Services.Configure<PlaidOptions>(
    builder.Configuration.GetSection("Plaid"));
builder.Services.Configure<FinanceOsOptions>(
    builder.Configuration.GetSection("FinanceOS"));

var keyPath = builder.Configuration["FinanceOS:DataProtectionKeyPath"];
if (string.IsNullOrWhiteSpace(keyPath))
{
    keyPath = Path.Combine(builder.Environment.ContentRootPath, ".local-keys");
}
Directory.CreateDirectory(keyPath);
builder.Services.AddDataProtection()
    .PersistKeysToFileSystem(new DirectoryInfo(keyPath))
    .SetApplicationName("FinanceOS.Local");

builder.Services.AddHttpClient<IPlaidClient, PlaidClient>();
builder.Services.AddScoped<PlaidLinkService>();
builder.Services.AddScoped<PlaidSyncService>();
builder.Services.AddScoped<FinanceSnapshotService>();
builder.Services.AddScoped<PlaidTokenProtector>();
builder.Services.AddScoped<BalanceSnapshotService>();
builder.Services.AddScoped<TransactionReconciliationService>();
builder.Services.AddHostedService<DailyPlaidSyncWorker>();

var allowedOrigins = builder.Configuration
    .GetSection("Cors:AllowedOrigins")
    .GetChildren()
    .Select(x => x.Value)
    .Where(x => !string.IsNullOrWhiteSpace(x))
    .Cast<string>()
    .ToArray();
if (allowedOrigins.Length == 0)
{
    allowedOrigins = ["http://localhost:3000", "http://localhost:4173"];
}
builder.Services.AddCors(options =>
    options.AddDefaultPolicy(policy =>
        policy.WithOrigins(allowedOrigins)
            .AllowAnyHeader()
            .AllowAnyMethod()));

builder.Services.ConfigureHttpJsonOptions(options =>
{
    options.SerializerOptions.PropertyNamingPolicy = JsonNamingPolicy.CamelCase;
    options.SerializerOptions.DictionaryKeyPolicy = JsonNamingPolicy.CamelCase;
});

var app = builder.Build();
app.UseExceptionHandler(errorApp =>
{
    errorApp.Run(async context =>
    {
        var exception = context.Features.Get<IExceptionHandlerFeature>()?.Error;
        var plaidSetupProblem =
            exception is InvalidOperationException &&
            exception.Message.Contains(
                "Plaid credentials are not configured",
                StringComparison.OrdinalIgnoreCase);
        context.Response.StatusCode = plaidSetupProblem
            ? StatusCodes.Status503ServiceUnavailable
            : StatusCodes.Status500InternalServerError;
        await context.Response.WriteAsJsonAsync(new
        {
            title = plaidSetupProblem
                ? "Plaid credentials are not configured."
                : "Finance OS could not complete the request.",
            status = context.Response.StatusCode,
        });
    });
});
app.UseCors();

await using (var scope = app.Services.CreateAsyncScope())
{
    var db = scope.ServiceProvider.GetRequiredService<FinanceDbContext>();
    await db.Database.EnsureCreatedAsync();
    await DatabaseBootstrapper.EnsureExtendedSchemaAsync(db);
    await SeedData.EnsureLocalUserAsync(db);
    var financeOptions = scope.ServiceProvider
        .GetRequiredService<IOptions<FinanceOsOptions>>()
        .Value;
    if (financeOptions.SeedDemoData)
    {
        await SeedData.InitializeAsync(db);
    }
    var snapshots = scope.ServiceProvider.GetRequiredService<BalanceSnapshotService>();
    await snapshots.CaptureCurrentAsync();
}

app.MapGet(
    "/health",
    () => Results.Ok(new
    {
        status = "healthy",
        scope = "local",
        timestamp = DateTimeOffset.UtcNow,
    }));

app.MapGet(
    "/api/setup/status",
    async (
        FinanceDbContext db,
        IOptions<PlaidOptions> plaidOptions,
        CancellationToken cancellationToken) =>
    {
        var databaseReady = await db.Database.CanConnectAsync(cancellationToken);
        var configured =
            !string.IsNullOrWhiteSpace(plaidOptions.Value.ClientId) &&
            !string.IsNullOrWhiteSpace(plaidOptions.Value.Secret);
        var institutions = await db.Institutions
            .CountAsync(
                x =>
                    x.UserId == FinanceUser.LocalUserId &&
                    x.PlaidAccessToken != null,
                cancellationToken);
        var accounts = await db.Accounts
            .CountAsync(
                x => x.Institution!.UserId == FinanceUser.LocalUserId,
                cancellationToken);
        var successfulSyncs = await db.SyncHistory
            .CountAsync(x => x.Status == "succeeded", cancellationToken);
        var failedSyncs = await db.SyncHistory
            .CountAsync(x => x.Status == "failed", cancellationToken);
        var lastSync = await db.SyncHistory
            .Where(x => x.Status == "succeeded" && x.CompletedAt.HasValue)
            .Select(x => x.CompletedAt)
            .MaxAsync(cancellationToken);
        var liveDataReady =
            configured &&
            institutions > 0 &&
            accounts > 0 &&
            successfulSyncs > 0;

        return Results.Ok(new SetupStatusDto(
            true,
            databaseReady,
            configured,
            plaidOptions.Value.Environment,
            institutions,
            accounts,
            successfulSyncs,
            failedSyncs,
            lastSync?.ToLocalTime().ToString(
                "MMM d, h:mm tt",
                CultureInfo.InvariantCulture),
            liveDataReady,
            liveDataReady ? "local-live" : "local-empty"));
    });

app.MapGet(
    "/api/dashboard",
    async (FinanceSnapshotService service, CancellationToken cancellationToken) =>
        Results.Ok(await service.BuildAsync(cancellationToken)));

app.MapGet(
    "/api/accounts",
    async (FinanceSnapshotService service, CancellationToken cancellationToken) =>
        Results.Ok((await service.BuildAsync(cancellationToken)).Accounts));

app.MapGet(
    "/api/transactions",
    async (
        string? search,
        string? category,
        string? account,
        DateOnly? from,
        DateOnly? to,
        decimal? minimumAmount,
        decimal? maximumAmount,
        bool? pending,
        FinanceSnapshotService service,
        CancellationToken cancellationToken) =>
        Results.Ok(await service.SearchTransactionsAsync(
            search,
            category,
            account,
            from,
            to,
            minimumAmount,
            maximumAmount,
            pending,
            cancellationToken)));

app.MapGet(
    "/api/spending",
    async (FinanceSnapshotService service, CancellationToken cancellationToken) =>
    {
        var snapshot = await service.BuildAsync(cancellationToken);
        return Results.Ok(new { snapshot.Categories, snapshot.CashFlow });
    });

app.MapGet(
    "/api/investments",
    async (FinanceSnapshotService service, CancellationToken cancellationToken) =>
        Results.Ok((await service.BuildAsync(cancellationToken)).Holdings));

app.MapGet(
    "/api/subscriptions",
    async (FinanceSnapshotService service, CancellationToken cancellationToken) =>
        Results.Ok((await service.BuildAsync(cancellationToken)).Subscriptions));

app.MapGet(
    "/api/insights",
    async (FinanceSnapshotService service, CancellationToken cancellationToken) =>
        Results.Ok((await service.BuildAsync(cancellationToken)).Insights));

app.MapGet(
    "/api/timeline",
    async (FinanceSnapshotService service, CancellationToken cancellationToken) =>
        Results.Ok((await service.BuildAsync(cancellationToken)).Timeline));

app.MapPost(
    "/api/plaid/link-token",
    async (PlaidLinkService plaid, CancellationToken cancellationToken) =>
        Results.Ok(await plaid.CreateLinkTokenAsync(cancellationToken)));

app.MapPost(
    "/api/plaid/exchange",
    async (
        ExchangeTokenRequest request,
        PlaidLinkService link,
        PlaidSyncService sync,
        FinanceDbContext db,
        CancellationToken cancellationToken) =>
    {
        var institutionId = await link.ExchangePublicTokenAsync(
            request.PublicToken,
            cancellationToken);
        var institution = await db.Institutions.SingleAsync(
            x => x.Id == institutionId,
            cancellationToken);
        var result = await sync.SyncInstitutionAsync(institution, cancellationToken);
        return Results.Ok(result);
    });

app.MapPost(
    "/api/sync/plaid",
    async (PlaidSyncService sync, CancellationToken cancellationToken) =>
        Results.Ok(await sync.SyncAllAsync(cancellationToken)));

app.Run();

public partial class Program { }
