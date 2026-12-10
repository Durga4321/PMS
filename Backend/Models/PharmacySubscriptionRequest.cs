using System.ComponentModel.DataAnnotations;

namespace AuthDemo.Models;

public sealed class PharmacySubscriptionRequest
{
    public int Id { get; set; }
    public int PlanId { get; set; }
    [MaxLength(100)] public string PlanName { get; set; } = "";
    public long QuotedAmountPaise { get; set; }
    public int BillingIntervalMonths { get; set; }
    public int? BranchLimit { get; set; }
    [MaxLength(150)] public string FullName { get; set; } = "";
    [MaxLength(200)] public string PharmacyName { get; set; } = "";
    [MaxLength(256)] public string Email { get; set; } = "";
    [MaxLength(20)] public string Phone { get; set; } = "";
    [MaxLength(100)] public string? City { get; set; }
    public int? BranchCount { get; set; }
    [MaxLength(2000)] public string? Message { get; set; }
    [MaxLength(16)] public string Status { get; set; } = "Pending";
    public DateTime CreatedAt { get; set; }
    public int? ReviewedByUserId { get; set; }
    public DateTime? ReviewedAt { get; set; }
    [MaxLength(64)] public string? InvitationHash { get; set; }
    public DateTime? InvitationExpiresAt { get; set; }
    public int? AdminId { get; set; }
    public int? PharmacyId { get; set; }
    public DateTime? ActivatedAt { get; set; }
    public DateTime? ExpiresAt { get; set; }
    [MaxLength(40)] public string? PaymentReference { get; set; }
    [MaxLength(100)] public string? CashfreePaymentLinkId { get; set; }
    [MaxLength(100)] public string? RazorpayPaymentLinkId { get; set; }
    [MaxLength(100)] public string? RazorpayPaymentId { get; set; }
    public DateTime? PaidAt { get; set; }
    public int? GatewaySettingsId { get; set; }
}
