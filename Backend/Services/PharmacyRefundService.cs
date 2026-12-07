using System.Data;
using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using AuthDemo.Data;
using AuthDemo.Models;
using Microsoft.EntityFrameworkCore;

namespace AuthDemo.Services;

public sealed class PharmacyRefundService(AppDbContext db, PmsCashfreeSupport cashfree)
{
    public async Task<(PharmacyPaymentRefund? Refund, string? Error)> ReserveAsync(
        PharmacyPayment original, string? key, decimal amount, string reason, int actorId, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        var bill = await LockBill(original.PharmacyBillId, original.PharmacyId, original.BranchId, ct);
        var payment = await db.PharmacyPayments.SingleOrDefaultAsync(x => x.Id == original.Id &&
            x.PharmacyBillId == original.PharmacyBillId && x.PharmacyId == original.PharmacyId &&
            x.BranchId == original.BranchId, ct);
        if (bill == null || payment == null) return (null, "The original payment or bill was not found.");

        var online = payment.PaymentMode.Equals("Cashfree", StringComparison.OrdinalIgnoreCase);
        if (online && key == null) return (null, "Idempotency-Key is required for Cashfree refunds.");
        key ??= Guid.NewGuid().ToString("N");
        var previous = await db.PharmacyPaymentRefunds.AsNoTracking()
            .SingleOrDefaultAsync(x => x.PaymentId == payment.Id && x.RequestKey == key, ct);
        if (previous != null)
            return previous.Amount == amount && previous.Reason == reason
                ? (previous, null)
                : (null, "Idempotency-Key was already used with a different amount or reason.");

        if (payment.Status is not ("Paid" or "PartiallyRefunded"))
            return (null, "Only paid payments with a remaining balance can be refunded.");
        var reserved = await db.PharmacyPaymentRefunds.Where(x => x.PaymentId == payment.Id &&
            (x.Status == PharmacyPaymentRefund.Reserved || x.Status == PharmacyPaymentRefund.Pending))
            .SumAsync(x => (decimal?)x.Amount, ct) ?? 0m;
        if (amount > payment.PaidAmount - payment.RefundedAmount - reserved)
            return (null, "Refund amount exceeds the balance after completed and pending refunds.");

        var refund = new PharmacyPaymentRefund
        {
            PaymentId = payment.Id,
            BillId = payment.PharmacyBillId,
            PharmacyId = payment.PharmacyId,
            BranchId = payment.BranchId,
            RequestedByUserId = actorId,
            RequestKey = key,
            Amount = amount,
            Reason = reason
        };

        if (online)
        {
            var attempts = await db.PharmacyGatewayAttempts.AsNoTracking().Where(x =>
                    x.BillId == refund.BillId && x.PharmacyId == refund.PharmacyId && x.BranchId == refund.BranchId &&
                    x.Status == "Captured" && ((x.CashfreeLinkId != null && x.CashfreeLinkId == payment.TransactionId) ||
                        (x.CashfreeOrderId != null && x.CashfreeOrderId == payment.TransactionId)) &&
                    x.Amount == payment.PaidAmount)
                .Take(2).ToListAsync(ct);
            if (attempts.Count != 1 || attempts[0].GatewaySettingsId is not int merchantId)
                return (null, "The original Cashfree payment reference could not be verified.");
            var merchant = await Merchant(merchantId, refund.PharmacyId, ct);
            if (merchant == null || string.IsNullOrWhiteSpace(merchant.KeyId) ||
                string.IsNullOrWhiteSpace(merchant.EncryptedKeySecret) || merchant.Environment is not ("Live" or "Test"))
                return (null, "The original pharmacy Cashfree merchant is unavailable.");
            refund.GatewaySettingsId = merchant.Id;
            refund.MerchantIdentityHash = MerchantIdentity(merchant);
            refund.CashfreeLinkId = attempts[0].CashfreeLinkId;
            refund.CashfreeOrderId = attempts[0].CashfreeOrderId;
            refund.NextCheckAt = DateTime.UtcNow;
        }
        else
        {
            await ApplySuccess(refund, payment, bill, ct);
        }

        db.PharmacyPaymentRefunds.Add(refund);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return (refund, null);
    }

    public async Task ProcessAsync(Guid id, CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        var lease = now.AddMinutes(3);
        var claimed = await db.PharmacyPaymentRefunds.Where(x => x.Id == id && x.NextCheckAt <= now)
            .ExecuteUpdateAsync(set => set.SetProperty(x => x.NextCheckAt, (DateTime?)lease), ct);
        if (claimed == 0) return;

        var refund = await db.PharmacyPaymentRefunds.AsNoTracking().SingleAsync(x => x.Id == id, ct);
        try
        {
            var merchant = await Merchant(refund.GatewaySettingsId!.Value, refund.PharmacyId, ct);
            if (merchant == null || MerchantIdentity(merchant) != refund.MerchantIdentityHash)
            {
                await Retry(id, lease, "Restore the original Cashfree merchant and environment.", ct);
                return;
            }

            using var client = cashfree.Client(merchant);
            if (refund.CashfreeOrderId == null)
            {
                var orders = await client.GetFromJsonAsync<CashfreeOrder[]>(
                    $"links/{Uri.EscapeDataString(refund.CashfreeLinkId!)}/orders", ct);
                var paid = orders?.Where(x => x.Status == "PAID").ToArray();
                var originalAmount = await db.PharmacyPayments.AsNoTracking()
                    .Where(x => x.Id == refund.PaymentId && x.PharmacyId == refund.PharmacyId &&
                        x.BranchId == refund.BranchId && x.PharmacyBillId == refund.BillId)
                    .Select(x => (decimal?)x.PaidAmount).SingleOrDefaultAsync(ct);
                if (paid?.Length != 1 || paid[0].Currency != "INR" || paid[0].Amount != originalAmount ||
                    string.IsNullOrWhiteSpace(paid[0].Id) || paid[0].Id.Length > 128)
                {
                    await Retry(id, lease, "Cashfree did not return one matching paid order.", ct);
                    return;
                }

                refund.CashfreeOrderId = paid[0].Id;
                var pinned = await db.PharmacyPaymentRefunds.Where(x =>
                        x.Id == id && x.NextCheckAt == lease && x.CashfreeOrderId == null)
                    .ExecuteUpdateAsync(set => set.SetProperty(x => x.CashfreeOrderId, refund.CashfreeOrderId), ct);
                if (pinned == 0) return;
            }

            var path = $"orders/{Uri.EscapeDataString(refund.CashfreeOrderId)}/refunds";
            using var lookup = await client.GetAsync($"{path}/{refund.CashfreeRefundId}", ct);
            CashfreeRefund? provider;
            if (lookup.StatusCode == HttpStatusCode.NotFound && refund.Status == PharmacyPaymentRefund.Reserved)
            {
                using var request = new HttpRequestMessage(HttpMethod.Post, path)
                {
                    Content = JsonContent.Create(new
                    {
                        refund_id = refund.CashfreeRefundId,
                        refund_amount = refund.Amount
                    })
                };
                request.Headers.Add("x-idempotency-key", refund.Id.ToString("D"));
                using var created = await client.SendAsync(request, ct);
                created.EnsureSuccessStatusCode();
                provider = await created.Content.ReadFromJsonAsync<CashfreeRefund>(ct);
            }
            else
            {
                lookup.EnsureSuccessStatusCode();
                provider = await lookup.Content.ReadFromJsonAsync<CashfreeRefund>(ct);
            }

            if (provider == null || provider.Id != refund.CashfreeRefundId || provider.OrderId != refund.CashfreeOrderId ||
                provider.Amount != refund.Amount || provider.Currency != "INR")
            {
                await Retry(id, lease, "Cashfree refund details could not be matched.", ct);
                return;
            }
            await RecordProviderStatus(refund, lease, provider.Status, ct);
        }
        catch (Exception ex) when (ex is HttpRequestException or JsonException or CryptographicException or
            FormatException or InvalidOperationException || ex is OperationCanceledException && !ct.IsCancellationRequested)
        {
            await Retry(id, lease, "Cashfree confirmation is unavailable. The refund remains reserved.", ct);
        }
    }

    private async Task RecordProviderStatus(PharmacyPaymentRefund refund, DateTime lease, string? status, CancellationToken ct)
    {
        if (status is "PENDING" or "PENDING_APPROVAL" or "ONHOLD")
        {
            await db.PharmacyPaymentRefunds.Where(x => x.Id == refund.Id && x.NextCheckAt == lease)
                .ExecuteUpdateAsync(set => set
                    .SetProperty(x => x.Status, PharmacyPaymentRefund.Pending)
                    .SetProperty(x => x.ProviderStatus, status)
                    .SetProperty(x => x.LastIssue, (string?)null)
                    .SetProperty(x => x.NextCheckAt, (DateTime?)DateTime.UtcNow.AddMinutes(2)), ct);
            return;
        }

        if (status is not ("SUCCESS" or "CANCELLED" or "REJECTED"))
        {
            await Retry(refund.Id, lease, "Cashfree returned an unrecognized refund status.", ct);
            return;
        }

        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        var bill = await LockBill(refund.BillId, refund.PharmacyId, refund.BranchId, ct);
        var current = await db.PharmacyPaymentRefunds.SingleOrDefaultAsync(x => x.Id == refund.Id && x.NextCheckAt == lease, ct);
        if (current == null) return;
        current.ProviderStatus = status;
        if (status == "SUCCESS")
        {
            var payment = await db.PharmacyPayments.SingleOrDefaultAsync(x => x.Id == refund.PaymentId &&
                x.PharmacyId == refund.PharmacyId && x.BranchId == refund.BranchId && x.PharmacyBillId == refund.BillId, ct);
            if (bill == null || payment == null || refund.Amount > payment.PaidAmount - payment.RefundedAmount)
            {
                current.Status = PharmacyPaymentRefund.Pending;
                current.LastIssue = "Cashfree confirmed the refund. The local payment balance needs review.";
                current.NextCheckAt = DateTime.UtcNow.AddMinutes(10);
                await db.SaveChangesAsync(ct);
                await tx.CommitAsync(ct);
                return;
            }
            await ApplySuccess(current, payment, bill, ct);
        }
        else
        {
            current.Status = PharmacyPaymentRefund.Failed;
            current.CompletedAt = DateTime.UtcNow;
            current.NextCheckAt = null;
        }
        current.LastIssue = null;
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
    }

    private async Task ApplySuccess(PharmacyPaymentRefund refund, PharmacyPayment payment, PharmacyBill bill, CancellationToken ct)
    {
        var remainingOnOtherPayments = await db.PharmacyPayments.Where(x => x.Id != payment.Id &&
            x.PharmacyBillId == bill.Id && x.PharmacyId == refund.PharmacyId && x.BranchId == refund.BranchId)
            .SumAsync(x => (decimal?)(x.PaidAmount - x.RefundedAmount), ct) ?? 0m;
        payment.RefundedAmount += refund.Amount;
        var remaining = payment.PaidAmount - payment.RefundedAmount;
        payment.Status = remaining == 0 ? "Refunded" : "PartiallyRefunded";
        if (bill.PaymentStatus != "Cancelled")
            bill.PaymentStatus = remaining + remainingOnOtherPayments == 0 ? "Refunded" : "PartiallyRefunded";
        refund.Status = PharmacyPaymentRefund.Succeeded;
        refund.CompletedAt = DateTime.UtcNow;
        refund.NextCheckAt = null;
    }

    private Task<PharmacyBill?> LockBill(int id, int pharmacy, int branch, CancellationToken ct) =>
        db.PharmacyBills.FromSqlInterpolated($"""
            SELECT * FROM [PharmacyBills] WITH (UPDLOCK)
            WHERE [Id] = {id} AND [PharmacyId] = {pharmacy} AND [BranchId] = {branch}
            """).SingleOrDefaultAsync(ct);

    private Task<BranchGatewaySettings?> Merchant(int id, int pharmacy, CancellationToken ct) =>
        db.BranchGatewaySettings.AsNoTracking().SingleOrDefaultAsync(x => x.Id == id &&
            x.PharmacyId == pharmacy && x.BranchId == PmsCashfreeSupport.SharedMerchantBranchId, ct);

    private static string MerchantIdentity(BranchGatewaySettings merchant) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes($"{merchant.Environment}:{merchant.KeyId}")));

    private Task<int> Retry(Guid id, DateTime lease, string issue, CancellationToken ct) =>
        db.PharmacyPaymentRefunds.Where(x => x.Id == id && x.NextCheckAt == lease)
            .ExecuteUpdateAsync(set => set.SetProperty(x => x.LastIssue, issue)
                .SetProperty(x => x.NextCheckAt, (DateTime?)DateTime.UtcNow.AddMinutes(2)), ct);

    private sealed record CashfreeOrder(
        [property: JsonPropertyName("order_id")] string Id,
        [property: JsonPropertyName("order_status")] string Status,
        [property: JsonPropertyName("order_currency")] string Currency,
        [property: JsonPropertyName("order_amount")] decimal Amount);

    private sealed record CashfreeRefund(
        [property: JsonPropertyName("refund_id")] string Id,
        [property: JsonPropertyName("order_id")] string OrderId,
        [property: JsonPropertyName("refund_amount")] decimal Amount,
        [property: JsonPropertyName("refund_currency")] string Currency,
        [property: JsonPropertyName("refund_status")] string? Status);
}
