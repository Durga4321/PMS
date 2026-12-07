using AuthDemo.Data;
using AuthDemo.DTOs;
using AuthDemo.Models;
using Microsoft.EntityFrameworkCore;

namespace AuthDemo.Services;

public sealed record PharmacyNotificationSendResult(PharmacyNotification? Notification, string? Error);

// Enforces tenant ownership server-side. Never trust pharmacy/branch IDs from a Pharmacy Admin.
public static class PharmacyNotificationSender
{
    public static async Task<PharmacyNotificationSendResult> SendAsync(
        AppDbContext db, SendPharmacyNotificationDto dto, int senderUserId,
        int? senderPharmacyId, bool pharmacistOnly)
    {
        if (senderUserId <= 0)
            return new(null, "A valid authenticated sender is required.");

        var title = dto.Title?.Trim();
        var message = dto.Message?.Trim();
        if (string.IsNullOrWhiteSpace(title) || title.Length > 250)
            return new(null, "Title must be between 1 and 250 characters.");
        if (string.IsNullOrWhiteSpace(message) || message.Length > 4000)
            return new(null, "Message must be between 1 and 4000 characters.");

        var rawType = string.IsNullOrWhiteSpace(dto.RecipientType)
            ? "All" : dto.RecipientType.Trim();
        var recipientType = new[] { "All", "Branch", "User" }
            .FirstOrDefault(x => x.Equals(rawType, StringComparison.OrdinalIgnoreCase));
        if (recipientType is null)
            return new(null, "RecipientType must be All, Branch or User.");

        // For Pharmacy Admin, a valid pharmacy is mandatory and cannot be overridden.
        if (pharmacistOnly && (!senderPharmacyId.HasValue || senderPharmacyId.Value <= 0))
            return new(null, "An assigned pharmacy is required.");
        if (pharmacistOnly && dto.PharmacyId.HasValue && dto.PharmacyId != senderPharmacyId)
            return new(null, "Cannot send notifications outside your pharmacy.");

        int? pharmacyId = senderPharmacyId ?? dto.PharmacyId;
        int? branchId = null;
        int? userId = null;

        if (recipientType == "Branch")
        {
            if (!dto.BranchId.HasValue || dto.BranchId.Value <= 0)
                return new(null, "Valid BranchId is required.");
            var branch = await db.Branches.AsNoTracking()
                .Where(b => b.Id == dto.BranchId.Value && b.IsActive && b.PharmacyId.HasValue)
                .Select(b => new { b.Id, b.PharmacyId }).FirstOrDefaultAsync();
            if (branch is null || (senderPharmacyId.HasValue && branch.PharmacyId != senderPharmacyId))
                return new(null, "Branch does not belong to the allowed pharmacy.");
            if (dto.PharmacyId.HasValue && branch.PharmacyId != dto.PharmacyId)
                return new(null, "Branch and PharmacyId do not match.");
            branchId = branch.Id;
            pharmacyId = branch.PharmacyId;
        }
        else if (recipientType == "User")
        {
            if (!dto.UserId.HasValue || dto.UserId.Value <= 0)
                return new(null, "Valid UserId is required.");
            var recipient = await db.Users.AsNoTracking()
                .Where(u => u.Id == dto.UserId.Value && u.IsActive && u.PharmacyId.HasValue)
                .Select(u => new { u.Id, u.PharmacyId, u.BranchId, u.Role }).FirstOrDefaultAsync();
            if (recipient is null || (senderPharmacyId.HasValue && recipient.PharmacyId != senderPharmacyId))
                return new(null, "Recipient does not belong to the allowed pharmacy.");
            if (dto.PharmacyId.HasValue && recipient.PharmacyId != dto.PharmacyId)
                return new(null, "Recipient and PharmacyId do not match.");
            if (pharmacistOnly && !string.Equals(recipient.Role, "Pharmacist", StringComparison.OrdinalIgnoreCase))
                return new(null, "Pharmacy Admin can send only to pharmacists.");
            userId = recipient.Id;
            branchId = recipient.BranchId;
            pharmacyId = recipient.PharmacyId;
        }
        else if (pharmacistOnly)
        {
            // "All" means all pharmacists in this pharmacy, not all tenant accounts.
            pharmacyId = senderPharmacyId;
        }

        // Validate explicit All -> Pharmacy tenant. Null is reserved for deliberate
        // Super Admin global All broadcasts and previously existing notifications.
        if (pharmacyId.HasValue && !await db.Pharmacies.AsNoTracking()
                .AnyAsync(p => p.Id == pharmacyId.Value && p.IsActive && !p.IsDeleted))
            return new(null, "Valid active pharmacy is required.");

        var item = new PharmacyNotification
        {
            Title = title,
            Message = message,
            RecipientType = recipientType,
            PharmacyId = pharmacyId,
            RecipientRole = pharmacistOnly ? "Pharmacist" : null,
            BranchId = branchId,
            UserId = userId,
            CreatedByUserId = senderUserId,
            IsRead = false,
            IsSent = true,
            CreatedAt = DateTime.UtcNow
        };
        db.PharmacyNotifications.Add(item);
        await db.SaveChangesAsync();
        return new(item, null);
    }
}
