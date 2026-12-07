using AuthDemo.Data;
using Microsoft.EntityFrameworkCore;

namespace AuthDemo.Services;

public sealed class PharmacyRefundWorker(IServiceScopeFactory scopes, ILogger<PharmacyRefundWorker> logger)
    : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(15));
        do
        {
            try
            {
                await ProcessBatch(stoppingToken);
            }
            catch (Exception ex) when (!(ex is OperationCanceledException && stoppingToken.IsCancellationRequested))
            {
                logger.LogError(ex, "Could not load pending pharmacy refunds.");
            }
        } while (await timer.WaitForNextTickAsync(stoppingToken));
    }

    private async Task ProcessBatch(CancellationToken ct)
    {
        await using var readScope = scopes.CreateAsyncScope();
        var db = readScope.ServiceProvider.GetRequiredService<AppDbContext>();
        var dueAt = DateTime.UtcNow;
        var ids = await db.PharmacyPaymentRefunds.AsNoTracking().Where(x => x.NextCheckAt <= dueAt)
            .OrderBy(x => x.NextCheckAt).Take(20).Select(x => x.Id).ToListAsync(ct);

        await Parallel.ForEachAsync(ids, new ParallelOptions { MaxDegreeOfParallelism = 4, CancellationToken = ct },
            async (id, token) =>
            {
                try
                {
                    await using var scope = scopes.CreateAsyncScope();
                    await scope.ServiceProvider.GetRequiredService<PharmacyRefundService>().ProcessAsync(id, token);
                }
                catch (Exception ex) when (!(ex is OperationCanceledException && token.IsCancellationRequested))
                {
                    logger.LogError(ex, "Could not reconcile pharmacy refund {RefundId}.", id);
                }
            });
    }
}
