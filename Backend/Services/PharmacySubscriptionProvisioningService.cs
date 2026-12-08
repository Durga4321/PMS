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
    string? TemporaryPassword,
    string LoginUrl);

public sealed class PharmacySubscriptionProvisioningService(
    AppDbContext db,
    IEmailService emailService,
    IConfiguration configuration,
    ILogger<PharmacySubscriptionProvisioningService> logger)
{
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

        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);

        var request = await db.PharmacySubscriptionRequests
            .SingleAsync(x => x.Id == subscriptionRequestId, ct);

        if (request.Status == "Paid" && request.PharmacyId.HasValue && request.AdminId.HasValue)
        {
            var existingBranchId = await db.Branches.AsNoTracking()
                .Where(b => b.PharmacyId == request.PharmacyId.Value && b.IsMainBranch)
                .Select(b => (int?)b.Id)
                .FirstOrDefaultAsync(ct) ?? 0;

            await tx.CommitAsync(ct);
            return new ProvisionedPharmacyResult(
                AlreadyProvisioned: true,
                PharmacyId: request.PharmacyId.Value,
                BranchId: existingBranchId,
                AdminId: request.AdminId.Value,
                Email: request.Email,
                TemporaryPassword: null,
                LoginUrl: loginUrl);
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
                    TemporaryPassword: null,
                    LoginUrl: loginUrl);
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

        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);

        try
        {
            await emailService.SendPharmacyAdminWelcomeEmailAsync(
                admin.Email!,
                admin.Name ?? request.FullName,
                temporaryPassword,
                loginUrl);
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex,
                "Failed to send welcome email after provisioning subscription {RequestId} for {Email}",
                request.Id, admin.Email);
        }

        return new ProvisionedPharmacyResult(
            AlreadyProvisioned: false,
            PharmacyId: pharmacy.Id,
            BranchId: mainBranch.Id,
            AdminId: admin.Id,
            Email: admin.Email!,
            TemporaryPassword: temporaryPassword,
            LoginUrl: loginUrl);
    }
}
