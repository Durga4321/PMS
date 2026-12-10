using System.Data;
using AuthDemo.Constants;
using AuthDemo.Data;
using AuthDemo.Helpers;
using AuthDemo.Models;
using AuthDemo.Services.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace AuthDemo.Services;

public sealed record ProvisionedPharmacyResult(
    bool AlreadyProvisioned,
    int PharmacyId,
    int BranchId,
    int AdminId,
    string Email,
    string LoginUrl,
    bool CredentialsEmailed);

public sealed class PharmacySubscriptionProvisioningService(
    AppDbContext db,
    IEmailService emailService,
    PmsCashfreeSupport cashfreeSupport,
    IConfiguration configuration,
    ILogger<PharmacySubscriptionProvisioningService> logger)
{
    private const int MaxEmailAttempts = 10;

    public string ResolveLoginUrl()
    {
        var configured = configuration["PharmacyFrontend:LoginUrl"];
        return !string.IsNullOrWhiteSpace(configured)
            ? configured.Trim()
            : "http://localhost:5000/pharmacy/login";
    }

    public async Task<ProvisionedPharmacyResult> ProvisionFromPaidOrderAsync(
        int subscriptionRequestId,
        CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        var loginUrl = ResolveLoginUrl();
        int? outboxIdToSend = null;

        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);

        var request = await db.PharmacySubscriptionRequests
            .SingleAsync(x => x.Id == subscriptionRequestId, ct);

        if (request.Status == "Paid" && request.PharmacyId.HasValue && request.AdminId.HasValue)
        {
            var existingBranchId = await db.Branches.AsNoTracking()
                .Where(b => b.PharmacyId == request.PharmacyId.Value && b.IsMainBranch)
                .Select(b => (int?)b.Id)
                .FirstOrDefaultAsync(ct) ?? 0;

            var alreadySent = await db.PharmacySubscriptionEmailOutboxes.AsNoTracking()
                .AnyAsync(o => o.SubscriptionRequestId == request.Id &&
                               o.Status == PharmacySubscriptionEmailOutbox.StatusSent, ct);

            await tx.CommitAsync(ct);
            return new ProvisionedPharmacyResult(
                AlreadyProvisioned: true,
                PharmacyId: request.PharmacyId.Value,
                BranchId: existingBranchId,
                AdminId: request.AdminId.Value,
                Email: request.Email,
                LoginUrl: loginUrl,
                CredentialsEmailed: alreadySent);
        }

        var normalizedEmail = request.Email.Trim().ToLowerInvariant();
        var existingUser = await db.Users
            .SingleOrDefaultAsync(u => u.Email != null && u.Email.ToLower() == normalizedEmail, ct);

        if (existingUser is not null)
        {
            if (existingUser.PharmacyId.HasValue && existingUser.BranchId.HasValue)
            {
                request.Status = "Paid";
                request.PaidAt ??= now;
                request.ActivatedAt ??= now;
                request.ExpiresAt ??= now.AddMonths(Math.Max(1, request.BillingIntervalMonths));
                request.AdminId = existingUser.Id;
                request.PharmacyId = existingUser.PharmacyId.Value;
                await db.SaveChangesAsync(ct);
                await tx.CommitAsync(ct);

                return new ProvisionedPharmacyResult(
                    AlreadyProvisioned: true,
                    PharmacyId: existingUser.PharmacyId.Value,
                    BranchId: existingUser.BranchId.Value,
                    AdminId: existingUser.Id,
                    Email: existingUser.Email ?? request.Email,
                    LoginUrl: loginUrl,
                    CredentialsEmailed: false);
            }

            throw new InvalidOperationException("An account with this email already exists.");
        }

        var pharmacy = new PharmacyTenant
        {
            Name = request.PharmacyName.Trim(),
            Phone = request.Phone.Trim(),
            Email = normalizedEmail,
            City = request.City?.Trim(),
            IsActive = true,
            CreatedAt = now,
            UpdatedAt = now
        };
        db.Pharmacies.Add(pharmacy);
        await db.SaveChangesAsync(ct);

        var mainBranch = new Branch
        {
            PharmacyId = pharmacy.Id,
            Name = $"{pharmacy.Name} - Main Branch",
            IsMainBranch = true,
            IsActive = true,
            Phone = pharmacy.Phone,
            Email = pharmacy.Email,
            City = pharmacy.City
        };
        db.Branches.Add(mainBranch);
        await db.SaveChangesAsync(ct);

        db.PharmacyBranchIdentities.Add(new PharmacyBranchIdentity
        {
            PharmacyId = pharmacy.Id,
            BranchId = 1,
            ExistingBranchId = mainBranch.Id
        });

        var temporaryPassword = PasswordGenerator.Generate(14);
        var admin = new User
        {
            Name = request.FullName.Trim(),
            Email = normalizedEmail,
            MobileNumber = request.Phone.Trim(),
            City = request.City?.Trim(),
            PasswordHash = BCrypt.Net.BCrypt.HashPassword(temporaryPassword),
            Role = "PharmacyAdmin",
            AccountStatus = "Active",
            IsActive = true,
            MustChangePassword = true,
            PharmacyId = pharmacy.Id,
            BranchId = mainBranch.Id,
            PharmacyAssignedAt = now,
            CreatedAt = now
        };
        db.Users.Add(admin);
        await db.SaveChangesAsync(ct);

        db.UserPermissions.AddRange(PermissionModules.PharmacyAdmin
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .Select(module => new UserPermission
            {
                UserId = admin.Id,
                Module = module,
                CanView = true,
                CanCreate = true,
                CanEdit = true,
                CanDelete = true,
                AssignedByUserId = admin.Id,
                UpdatedAt = now
            }));

        request.Status = "Paid";
        request.PaidAt ??= now;
        request.ActivatedAt ??= now;
        request.ExpiresAt ??= now.AddMonths(Math.Max(1, request.BillingIntervalMonths));
        request.AdminId = admin.Id;
        request.PharmacyId = pharmacy.Id;

        var outbox = new PharmacySubscriptionEmailOutbox
        {
            SubscriptionRequestId = request.Id,
            RecipientEmail = admin.Email!,
            RecipientName = admin.Name ?? request.FullName,
            PharmacyName = pharmacy.Name,
            EncryptedTemporaryPassword = cashfreeSupport.Encrypt(temporaryPassword),
            LoginUrl = loginUrl,
            Status = PharmacySubscriptionEmailOutbox.StatusPending,
            NextAttemptAt = now,
            CreatedAt = now
        };
        db.PharmacySubscriptionEmailOutboxes.Add(outbox);

        await db.SaveChangesAsync(ct);
        outboxIdToSend = outbox.Id;
        await tx.CommitAsync(ct);

        var emailed = outboxIdToSend.HasValue && await TryDeliverOutboxAsync(outboxIdToSend.Value, ct);

        return new ProvisionedPharmacyResult(
            AlreadyProvisioned: false,
            PharmacyId: pharmacy.Id,
            BranchId: mainBranch.Id,
            AdminId: admin.Id,
            Email: admin.Email!,
            LoginUrl: loginUrl,
            CredentialsEmailed: emailed);
    }

    public async Task<bool> TryDeliverOutboxAsync(int outboxId, CancellationToken ct)
    {
        var outbox = await db.PharmacySubscriptionEmailOutboxes
            .SingleOrDefaultAsync(x => x.Id == outboxId, ct);

        if (outbox is null)
            return false;

        if (outbox.Status == PharmacySubscriptionEmailOutbox.StatusSent)
            return true;

        if (outbox.Status == PharmacySubscriptionEmailOutbox.StatusFailed || outbox.AttemptCount >= MaxEmailAttempts)
            return false;

        try
        {
            var temporaryPassword = cashfreeSupport.Decrypt(outbox.EncryptedTemporaryPassword);
            await emailService.SendPharmacyAdminWelcomeEmailAsync(
                outbox.RecipientEmail,
                outbox.RecipientName,
                temporaryPassword,
                outbox.LoginUrl);

            outbox.Status = PharmacySubscriptionEmailOutbox.StatusSent;
            outbox.SentAt = DateTime.UtcNow;
            outbox.AttemptCount += 1;
            outbox.LastError = null;
            outbox.EncryptedTemporaryPassword = string.Empty;
            await db.SaveChangesAsync(ct);
            return true;
        }
        catch (Exception ex) when (!(ex is OperationCanceledException && ct.IsCancellationRequested))
        {
            outbox.AttemptCount += 1;
            var msg = ex.Message;
            outbox.LastError = msg.Length > 500 ? msg[..500] : msg;

            if (outbox.AttemptCount >= MaxEmailAttempts)
            {
                outbox.Status = PharmacySubscriptionEmailOutbox.StatusFailed;
            }
            else
            {
                var delayMinutes = Math.Min(60, (int)Math.Pow(2, outbox.AttemptCount - 1));
                outbox.NextAttemptAt = DateTime.UtcNow.AddMinutes(delayMinutes);
            }

            await db.SaveChangesAsync(ct);
            logger.LogWarning(
                "Deferred welcome email delivery for subscription {RequestId} (attempt {Attempt}/{Max}).",
                outbox.SubscriptionRequestId, outbox.AttemptCount, MaxEmailAttempts);
            return false;
        }
    }
}
