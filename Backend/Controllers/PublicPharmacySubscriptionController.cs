using System.Data;
using System.Security.Cryptography;
using AuthDemo.Data;
using AuthDemo.DTOs;
using AuthDemo.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;

namespace AuthDemo.Controllers;

[ApiController]
[AllowAnonymous]
[Route("api/public")]
public sealed class PublicPharmacySubscriptionController(AppDbContext db) : ControllerBase
{
    [HttpGet("pharmacy-subscription-plans")]
    public async Task<IActionResult> Plans(CancellationToken ct)
    {
        var plans = await db.PharmacySubscriptionPlans.AsNoTracking()
            .Where(plan => plan.IsPublished).OrderBy(plan => plan.Id).ToListAsync(ct);
        return Ok(plans.Select(plan => new
        {
            plan.Id, plan.Code, plan.Name, plan.BranchLimit, Currency = "INR",
            MonthlyAmountPaise = PharmacyPublicPlanPricing.MonthlyAmountPaise(plan),
            AnnualAmountPaise = PharmacyPublicPlanPricing.AnnualQuote(plan)
        }));
    }

    [EnableRateLimiting("PublicSubscriptionWrites")]
    [HttpPost("pharmacy-subscription-requests")]
    public async Task<IActionResult> Submit(SubmitPharmacySubscriptionRequest input, CancellationToken ct)
    {
        var plan = await db.PharmacySubscriptionPlans.AsNoTracking()
            .SingleOrDefaultAsync(x => x.Id == input.PlanId && x.IsPublished, ct);
        if (plan is null)
            return NotFound(new { message = "This plan is unavailable." });

        var annual = input.BillingFrequency == "annual";
        var amount = annual ? PharmacyPublicPlanPricing.AnnualQuote(plan)
            : PharmacyPublicPlanPricing.MonthlyAmountPaise(plan);
        if (amount is null)
            return BadRequest(new { message = "This billing frequency is unavailable for the selected plan." });
        if (plan.BranchLimit is int limit && input.BranchCount > limit)
            return BadRequest(new { message = "The requested branch count exceeds the selected plan limit." });

        var reviewers = await db.Users.AsNoTracking()
            .Where(x => x.Role == "PharmacySuperAdmin" && x.IsActive)
            .Select(x => x.Id).ToListAsync(ct);
        if (reviewers.Count == 0)
            return StatusCode(503, new { message = "Subscription requests are temporarily unavailable." });

        var request = new PharmacySubscriptionRequest
        {
            PlanId = plan.Id, PlanName = plan.Name, BranchLimit = plan.BranchLimit,
            QuotedAmountPaise = amount.Value, BillingIntervalMonths = annual ? 12 : 1,
            FullName = input.FullName.Trim(), PharmacyName = input.PharmacyName.Trim(),
            Email = input.Email.Trim().ToLowerInvariant(), Phone = input.Phone.Trim(),
            City = input.City?.Trim(), BranchCount = input.BranchCount, Message = input.Message?.Trim(),
            CreatedAt = DateTime.UtcNow
        };
        if (request.PharmacyName.Length < 2)
            return BadRequest(new { message = "Enter a pharmacy name with at least two characters." });

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        db.PharmacySubscriptionRequests.Add(request);
        await db.SaveChangesAsync(ct);
        db.PharmacyNotifications.AddRange(reviewers.Select(reviewerId => new PharmacyNotification
        {
            Title = "New pharmacy subscription request",
            Message = $"Subscription request #{request.Id} is ready to review.",
            RecipientType = "User", UserId = reviewerId, CreatedByUserId = reviewerId
        }));
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return StatusCode(201, new { request.Id, request.Status });
    }

    [EnableRateLimiting("PublicSubscriptionWrites")]
    [HttpPost("pharmacy-subscription-invitations/accept")]
    public async Task<IActionResult> Accept(AcceptPharmacyInvitationRequest input, CancellationToken ct)
    {
        var hash = Convert.ToHexString(SHA256.HashData(Convert.FromHexString(input.Token)));
        var now = DateTime.UtcNow;
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        var request = await db.PharmacySubscriptionRequests.SingleOrDefaultAsync(x =>
            x.InvitationHash == hash && x.Status == "Approved" && x.AdminId == null &&
            x.InvitationExpiresAt > now && (x.PaymentReference == null || x.PaidAt != null), ct);
        if (request is null)
            return BadRequest(new { message = "The invitation is invalid, expired or already used." });
        if (await db.Users.AnyAsync(x => x.Email != null && x.Email.ToLower() == request.Email, ct))
            return Conflict(new { message = "An account already exists. Contact the Pharmacy Super Admin." });

        var admin = new User
        {
            Name = request.FullName, Email = request.Email, City = request.City,
            PasswordHash = BCrypt.Net.BCrypt.HashPassword(input.Password),
            Role = "PharmacyAdmin", AccountStatus = "Pending", IsActive = true, MustChangePassword = false,
            CreatedByUserId = request.ReviewedByUserId, CreatedAt = now
        };
        db.Users.Add(admin);
        await db.SaveChangesAsync(ct);
        db.UserPermissions.AddRange(AuthDemo.Constants.PermissionModules.PharmacyAdmin
            .Distinct(StringComparer.OrdinalIgnoreCase).Select(module => new UserPermission
            {
                UserId = admin.Id, Module = module, CanView = true, CanCreate = true,
                CanEdit = true, CanDelete = true, AssignedByUserId = request.ReviewedByUserId!.Value,
                UpdatedAt = now
            }));
        request.AdminId = admin.Id;
        request.InvitationHash = null;
        request.InvitationExpiresAt = null;
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return Ok(new { status = "PendingPharmacySetup", admin.Email, request.PharmacyName, request.Phone, request.City });
    }
}
