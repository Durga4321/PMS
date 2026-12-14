using AuthDemo.Data;
using AuthDemo.Models;
using Microsoft.EntityFrameworkCore;

namespace AuthDemo.Services;

public sealed class PharmacySubscriptionEmailWorker(
    IServiceScopeFactory scopes,
    ILogger<PharmacySubscriptionEmailWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(30));
        do
        {
            try
            {
                await ProcessBatchAsync(stoppingToken);
            }
            catch (Exception ex) when (!(ex is OperationCanceledException && stoppingToken.IsCancellationRequested))
            {
                logger.LogError(ex, "Error while processing subscription email outbox.");
            }
        } while (await timer.WaitForNextTickAsync(stoppingToken));
    }

    private async Task ProcessBatchAsync(CancellationToken ct)
    {
        await using var readScope = scopes.CreateAsyncScope();
        var db = readScope.ServiceProvider.GetRequiredService<AppDbContext>();
        var now = DateTime.UtcNow;

        var dueIds = await db.PharmacySubscriptionEmailOutboxes.AsNoTracking()
            .Where(x => x.Status == PharmacySubscriptionEmailOutbox.StatusPending && x.NextAttemptAt <= now)
            .OrderBy(x => x.NextAttemptAt)
            .Take(20)
            .Select(x => x.Id)
            .ToListAsync(ct);

        foreach (var id in dueIds)
        {
            if (ct.IsCancellationRequested) break;
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                await scope.ServiceProvider
                    .GetRequiredService<PharmacySubscriptionProvisioningService>()
                    .TryDeliverOutboxAsync(id, ct);
            }
            catch (Exception ex) when (!(ex is OperationCanceledException && ct.IsCancellationRequested))
            {
                logger.LogWarning(ex, "Failed to deliver subscription outbox email {OutboxId}.", id);
            }
        }
    }
}
