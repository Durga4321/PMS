using System.ComponentModel.DataAnnotations;
using System.Data;
using System.Net;
using System.Security.Claims;
using System.Security.Cryptography;
using AuthDemo.Data;
using AuthDemo.Models;
using AuthDemo.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AuthDemo.Controllers;

[ApiController]
[Authorize(Roles = "PharmacyAdmin,PharmacySuperAdmin,Pharmacist")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class PharmacyPaymentProfilesController(
    AppDbContext db, PharmacyWorkflowAccess access, PmsCashfreeSupport cashfree) : ControllerBase
{
    private const int PlatformScope = 0;

    public sealed record BankDetailsRequest(
        [Required, StringLength(160)] string AccountHolder,
        [Required, StringLength(120)] string BankName,
        [Required, RegularExpression(@"^[A-Za-z]{4}0[A-Za-z0-9]{6}$")] string Ifsc,
        [StringLength(120)] string? BranchCity,
        [StringLength(100), RegularExpression(@"^[A-Za-z0-9.\-_]+@[A-Za-z0-9.\-_]+$")] string? UpiVpa,
        [RegularExpression(@"^[0-9]{6,34}$")] string? AccountNumber);

    public sealed record PlatformSettingsRequest(
        [Required, RegularExpression("^(Test|Live)$")] string Environment,
        [Required, StringLength(120)] string CashfreeAppId,
        [StringLength(512)] string? CashfreeSecretKey,
        BankDetailsRequest? BankDetails);

    [HttpGet("/api/payment-settings/pharmacy/bank-details")]
    [HttpGet("/api/payment-settings/branches/{branchId:int}/bank-details")]
    [Authorize(Roles = "PharmacyAdmin")]
    public async Task<IActionResult> GetBank(int? branchId, CancellationToken ct)
    {
        var pharmacy = await PharmacyScope(branchId, "View", ct);
        if (pharmacy == null) return Forbid();
        return Ok(new { data = DescribeBank(await Find(pharmacy.Value, ct)) });
    }

    [HttpPut("/api/payment-settings/pharmacy/bank-details")]
    [HttpPut("/api/payment-settings/branches/{branchId:int}/bank-details")]
    [Authorize(Roles = "PharmacyAdmin")]
    public async Task<IActionResult> PutBank(int? branchId, BankDetailsRequest request, CancellationToken ct)
    {
        var pharmacy = await PharmacyScope(branchId, "Edit", ct);
        if (pharmacy == null) return Forbid();
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        var profile = await Edit(pharmacy.Value, ct);
        var result = UpdateBank(profile, request);
        if (result != null) return result;
        profile.UpdatedAt = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return Ok(new { data = DescribeBank(profile) });
    }

    [HttpGet("/api/payments/bills/{billId:int}/bank-transfer-details")]
    [Authorize(Roles = "PharmacyAdmin,Pharmacist")]
    public async Task<IActionResult> BillBankDetails(int billId, CancellationToken ct)
    {
        var bill = await db.PharmacyBills.AsNoTracking().SingleOrDefaultAsync(x => x.Id == billId, ct);
        if (bill == null) return NotFound();
        var scope = await access.ResolveAsync(User, null, bill.BranchId);
        if (scope.Error != null || scope.Pharmacy != bill.PharmacyId ||
            !await access.CanAsync(scope.User, "Bills", "Create")) return Forbid();
        if (bill.PaymentStatus == "Cancelled") return Conflict(new { message = "This bill is cancelled." });
        var enabled = await db.BranchGatewaySettings.AsNoTracking().AnyAsync(x => x.PharmacyId == scope.Pharmacy &&
            x.BranchId == PmsCashfreeSupport.SharedMerchantBranchId && x.BankEnabled, ct);
        var profile = enabled ? await Find(scope.Pharmacy, ct) : null;
        if (profile?.EncryptedAccountNumber == null)
            return Conflict(new { message = "Bank transfer details are unavailable for this pharmacy." });
        try
        {
            return Ok(new { data = new { billId, profile.AccountHolder, profile.BankName, profile.Ifsc,
                profile.BranchCity, profile.UpiVpa, accountNumber = cashfree.Decrypt(profile.EncryptedAccountNumber) } });
        }
        catch (Exception ex) when (ex is InvalidOperationException or CryptographicException or FormatException)
        {
            return StatusCode(503, new { message = "Bank transfer details could not be decrypted." });
        }
    }

    [HttpGet("/api/payment-settings/platform")]
    [Authorize(Roles = "PharmacySuperAdmin")]
    public async Task<IActionResult> GetPlatform(CancellationToken ct)
    {
        if (!await IsActiveSuperAdmin(ct)) return Forbid();
        return Ok(new { data = DescribePlatform(await Find(PlatformScope, ct)) });
    }

    [HttpPut("/api/payment-settings/platform")]
    [Authorize(Roles = "PharmacySuperAdmin")]
    public async Task<IActionResult> PutPlatform(PlatformSettingsRequest request, CancellationToken ct)
    {
        if (!await IsActiveSuperAdmin(ct)) return Forbid();
        var appId = request.CashfreeAppId.Trim();
        if (appId.Length == 0 || appId.Any(char.IsWhiteSpace))
            return BadRequest(new { message = "A valid Cashfree App ID is required." });
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        var profile = await Edit(PlatformScope, ct);
        var credentialsRotating = profile.PlatformAppId != appId || profile.PlatformEnvironment != request.Environment;
        if (!string.IsNullOrWhiteSpace(request.CashfreeSecretKey) && profile.EncryptedPlatformSecret != null)
        {
            try
            {
                credentialsRotating |= !string.Equals(cashfree.Decrypt(profile.EncryptedPlatformSecret),
                    request.CashfreeSecretKey.Trim(), StringComparison.Ordinal);
            }
            catch (Exception ex) when (ex is CryptographicException or FormatException or InvalidOperationException)
            {
                credentialsRotating = true;
            }
        }
        if (credentialsRotating && await db.PharmacySubscriptionRequests.AsNoTracking().AnyAsync(x =>
                x.Status == "AwaitingPayment" && x.PaymentReference != null &&
                x.PaymentReference.StartsWith(PharmacySubscriptionCashfree.ReferencePrefix), ct))
            return Conflict(new { message = "Resolve pending subscription payments before rotating platform Cashfree credentials." });
        if (string.IsNullOrWhiteSpace(request.CashfreeSecretKey) &&
            (profile.EncryptedPlatformSecret == null || profile.PlatformAppId != appId ||
             profile.PlatformEnvironment != request.Environment))
            return BadRequest(new { message = "Supply the secret when setting or changing the platform account or environment." });
        if (request.BankDetails != null && UpdateBank(profile, request.BankDetails) is IActionResult error)
            return error;
        try
        {
            if (!string.IsNullOrWhiteSpace(request.CashfreeSecretKey))
                profile.EncryptedPlatformSecret = cashfree.Encrypt(request.CashfreeSecretKey.Trim());
        }
        catch (InvalidOperationException)
        {
            return StatusCode(503, new { message = "The server encryption key is unavailable." });
        }
        profile.PlatformAppId = appId;
        profile.PlatformEnvironment = request.Environment;
        profile.UpdatedAt = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return Ok(new { data = DescribePlatform(profile) });
    }

    [HttpPost("/api/payment-settings/platform/verify")]
    [Authorize(Roles = "PharmacySuperAdmin")]
    public async Task<IActionResult> VerifyPlatform(CancellationToken ct)
    {
        if (!await IsActiveSuperAdmin(ct)) return Forbid();
        var profile = await Find(PlatformScope, ct);
        if (profile?.PlatformAppId == null || profile.EncryptedPlatformSecret == null || profile.PlatformEnvironment == null)
            return Conflict(new { message = "Configure the platform Cashfree profile first." });
        try
        {
            using var client = cashfree.Client(profile.PlatformEnvironment, profile.PlatformAppId,
                cashfree.Decrypt(profile.EncryptedPlatformSecret));
            using var response = await client.GetAsync("orders/pms-connectivity-probe", ct);
            if (!response.IsSuccessStatusCode && response.StatusCode != HttpStatusCode.NotFound)
                return StatusCode(502, new { message = "Cashfree did not verify access to the platform account." });
            return Ok(new { data = new { environment = profile.PlatformEnvironment, apiAccessVerified = true } });
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or InvalidOperationException or
            CryptographicException or FormatException)
        {
            return StatusCode(503, new { message = "Platform merchant connectivity could not be verified." });
        }
    }

    private async Task<int?> PharmacyScope(int? branchId, string action, CancellationToken ct)
    {
        if (branchId.HasValue)
        {
            var scope = await access.ResolveAsync(User, branchId);
            return scope.Error == null && await access.CanAsync(scope.User, "Settings", action) ? scope.Pharmacy : null;
        }

        if (!TryUserId(out var userId)) return null;
        var pharmacy = await db.Users.AsNoTracking().Where(x => x.Id == userId && x.IsActive &&
            x.Role == "PharmacyAdmin" && x.AccountStatus == "Active" && x.PharmacyId > 0)
            .Select(x => x.PharmacyId).SingleOrDefaultAsync(ct);
        return pharmacy.HasValue && await access.CanAsync(userId, "Settings", action) ? pharmacy : null;
    }

    private bool TryUserId(out int id) =>
        int.TryParse(User.FindFirst(ClaimTypes.NameIdentifier)?.Value ?? User.FindFirst("userId")?.Value, out id);

    private async Task<bool> IsActiveSuperAdmin(CancellationToken ct) =>
        TryUserId(out var id) && await db.Users.AsNoTracking().AnyAsync(x =>
            x.Id == id && x.IsActive && x.AccountStatus == "Active" && x.Role == "PharmacySuperAdmin", ct);

    private Task<PharmacyPaymentProfile?> Find(int pharmacyId, CancellationToken ct) =>
        db.PharmacyPaymentProfiles.AsNoTracking().SingleOrDefaultAsync(x => x.PharmacyId == pharmacyId, ct);

    private async Task<PharmacyPaymentProfile> Edit(int pharmacyId, CancellationToken ct)
    {
        var profile = await db.PharmacyPaymentProfiles.FromSqlInterpolated(
            $"SELECT * FROM [PharmacyPaymentProfiles] WITH (UPDLOCK, HOLDLOCK) WHERE [PharmacyId] = {pharmacyId}")
            .SingleOrDefaultAsync(ct);
        if (profile != null) return profile;
        profile = new PharmacyPaymentProfile { PharmacyId = pharmacyId };
        db.PharmacyPaymentProfiles.Add(profile);
        return profile;
    }

    private IActionResult? UpdateBank(PharmacyPaymentProfile profile, BankDetailsRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.AccountHolder) || string.IsNullOrWhiteSpace(request.BankName))
            return BadRequest(new { message = "Account holder and bank name are required." });
        if (request.AccountNumber == null && profile.EncryptedAccountNumber == null)
            return BadRequest(new { message = "An account number is required when setting up bank details." });
        if (request.AccountNumber is string number)
        {
            if (number.Length < 6) return BadRequest(new { message = "Enter a valid account number." });
            try
            {
                profile.EncryptedAccountNumber = cashfree.Encrypt(number);
                profile.AccountLastFour = number[^4..];
            }
            catch (InvalidOperationException)
            {
                return StatusCode(503, new { message = "The server encryption key is unavailable." });
            }
        }
        profile.AccountHolder = request.AccountHolder.Trim();
        profile.BankName = request.BankName.Trim();
        profile.Ifsc = request.Ifsc.ToUpperInvariant();
        profile.BranchCity = request.BranchCity?.Trim();
        profile.UpiVpa = request.UpiVpa?.Trim();
        return null;
    }

    private static object DescribeBank(PharmacyPaymentProfile? profile) => new
    {
        configured = profile?.EncryptedAccountNumber != null,
        accountHolder = profile?.AccountHolder, bankName = profile?.BankName, ifsc = profile?.Ifsc,
        branchCity = profile?.BranchCity, upiVpa = profile?.UpiVpa,
        maskedAccountNumber = profile?.AccountLastFour is string suffix ? $"••••{suffix}" : null
    };

    private static object DescribePlatform(PharmacyPaymentProfile? profile) => new
    {
        provider = "Cashfree",
        cashfreeAppId = profile?.PlatformAppId,
        environment = profile?.PlatformEnvironment,
        credentialsConfigured = profile?.EncryptedPlatformSecret != null,
        bankDetails = DescribeBank(profile)
    };
}
