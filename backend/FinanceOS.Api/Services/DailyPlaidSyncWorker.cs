using FinanceOS.Api.Data;
using FinanceOS.Api.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace FinanceOS.Api.Services;

public sealed class DailyPlaidSyncWorker(
    IServiceScopeFactory scopeFactory,
    IOptions<FinanceOsOptions> options,
    ILogger<DailyPlaidSyncWorker> logger) : BackgroundService
{
    private readonly FinanceOsOptions _options = options.Value;

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (_options.RunSyncOnStartup)
        {
            try
            {
                await Task.Delay(TimeSpan.FromSeconds(15), stoppingToken);
                await SyncOnceAsync(stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
        }

        while (!stoppingToken.IsCancellationRequested)
        {
            var nextRun = GetNextRun(DateTimeOffset.UtcNow);
            await Task.Delay(nextRun - DateTimeOffset.UtcNow, stoppingToken);

            try
            {
                await SyncOnceAsync(stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception exception)
            {
                logger.LogError(exception, "The scheduled Plaid sync failed.");
            }
        }
    }

    private async Task SyncOnceAsync(CancellationToken cancellationToken)
    {
        try
        {
            using var scope = scopeFactory.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<FinanceDbContext>();
            var hasConnections = await db.Institutions.AnyAsync(
                x =>
                    x.UserId == FinanceUser.LocalUserId &&
                    x.PlaidAccessToken != null,
                cancellationToken);
            if (!hasConnections) return;

            var sync = scope.ServiceProvider.GetRequiredService<PlaidSyncService>();
            await sync.SyncAllAsync(cancellationToken);
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            throw;
        }
        catch (Exception exception)
        {
            logger.LogError(exception, "The scheduled Plaid sync failed.");
        }
    }

    private DateTimeOffset GetNextRun(DateTimeOffset now)
    {
        TimeZoneInfo timeZone;
        try
        {
            timeZone = TimeZoneInfo.FindSystemTimeZoneById(_options.TimeZone);
        }
        catch (TimeZoneNotFoundException)
        {
            timeZone = TimeZoneInfo.Utc;
        }

        var localNow = TimeZoneInfo.ConvertTime(now, timeZone);
        var hours = _options.SyncHours.Length > 0
            ? _options.SyncHours.Distinct().Order().ToArray()
            : [6, 18];

        foreach (var hour in hours)
        {
            var localCandidate = new DateTime(
                localNow.Year,
                localNow.Month,
                localNow.Day,
                Math.Clamp(hour, 0, 23),
                0,
                0,
                DateTimeKind.Unspecified);
            var utcCandidate = TimeZoneInfo.ConvertTimeToUtc(localCandidate, timeZone);
            if (utcCandidate > now.UtcDateTime)
            {
                return new DateTimeOffset(utcCandidate, TimeSpan.Zero);
            }
        }

        var tomorrow = localNow.Date.AddDays(1);
        var firstHour = Math.Clamp(hours[0], 0, 23);
        var nextLocal = DateTime.SpecifyKind(
            tomorrow.AddHours(firstHour),
            DateTimeKind.Unspecified);
        return new DateTimeOffset(
            TimeZoneInfo.ConvertTimeToUtc(nextLocal, timeZone),
            TimeSpan.Zero);
    }
}
