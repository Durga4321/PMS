namespace AuthDemo.Models;

// Maps the table created by migration 20261112120000. Read state belongs to ONE recipient.
public sealed class PharmacyNotificationUserState
{
    public int NotificationId { get; set; }
    public int UserId { get; set; }
    public bool IsRead { get; set; }
    public DateTime? ReadAt { get; set; }
    public bool IsDeleted { get; set; }
    public DateTime? DeletedAt { get; set; }
}
