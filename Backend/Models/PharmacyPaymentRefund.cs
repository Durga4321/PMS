using System.ComponentModel.DataAnnotations;
using Microsoft.EntityFrameworkCore;

namespace AuthDemo.Models;

[Index(nameof(PaymentId), nameof(RequestKey), IsUnique = true)]
[Index(nameof(NextCheckAt))]
public sealed class PharmacyPaymentRefund
{
    public const string Reserved = "Reserved";
    public const string Pending = "Pending";
    public const string Succeeded = "Succeeded";
    public const string Failed = "Failed";

    public Guid Id { get; set; } = Guid.NewGuid();
    public int PaymentId { get; set; }
    public int PharmacyId { get; set; }
    public int BranchId { get; set; }
    public int BillId { get; set; }
    public int RequestedByUserId { get; set; }
    [MaxLength(128)]
    public string RequestKey { get; set; } = "";
    [Precision(18, 2)]
    public decimal Amount { get; set; }
    [MaxLength(500)]
    public string Reason { get; set; } = "";
    [MaxLength(16)]
    public string Status { get; set; } = Reserved;
    public int? GatewaySettingsId { get; set; }
    [MaxLength(128)]
    public string? CashfreeLinkId { get; set; }
    [MaxLength(64)]
    public string? MerchantIdentityHash { get; set; }
    [MaxLength(128)]
    public string? CashfreeOrderId { get; set; }
    [MaxLength(32)]
    public string? ProviderStatus { get; set; }
    [MaxLength(160)]
    public string? LastIssue { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? CompletedAt { get; set; }
    public DateTime? NextCheckAt { get; set; }

    public string CashfreeRefundId => $"r{Id:N}";
}
