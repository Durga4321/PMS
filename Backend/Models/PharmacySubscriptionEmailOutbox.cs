using System.ComponentModel.DataAnnotations;

namespace AuthDemo.Models;

public sealed class PharmacySubscriptionEmailOutbox
{
    public const string StatusPending = "Pending";
    public const string StatusSent = "Sent";
    public const string StatusFailed = "Failed";

    public int Id { get; set; }
    public int SubscriptionRequestId { get; set; }
    [MaxLength(256)] public string RecipientEmail { get; set; } = "";
    [MaxLength(150)] public string RecipientName { get; set; } = "";
    [MaxLength(200)] public string PharmacyName { get; set; } = "";
    [MaxLength(1000)] public string EncryptedTemporaryPassword { get; set; } = "";
    [MaxLength(500)] public string LoginUrl { get; set; } = "";
    [MaxLength(16)] public string Status { get; set; } = StatusPending;
    public int AttemptCount { get; set; }
    [MaxLength(500)] public string? LastError { get; set; }
    public DateTime NextAttemptAt { get; set; } = DateTime.UtcNow;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? SentAt { get; set; }
}
