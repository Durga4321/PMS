using System.ComponentModel.DataAnnotations;
using System.Text;
using AuthDemo.Models;

namespace AuthDemo.DTOs;

public sealed class SubmitPharmacySubscriptionRequest
{
    [Range(1, int.MaxValue)] public int PlanId { get; init; }
    [Required, RegularExpression("^(monthly|annual)$")]
    public string BillingFrequency { get; init; } = "";
    [Required, StringLength(150)] public string FullName { get; init; } = "";
    [Required, StringLength(200, MinimumLength = 2)] public string PharmacyName { get; init; } = "";
    [Required, EmailAddress, StringLength(256)] public string Email { get; init; } = "";
    [Required, Phone, StringLength(20)] public string Phone { get; init; } = "";
    [StringLength(100)] public string? City { get; init; }
    [Range(1, int.MaxValue)] public int? BranchCount { get; init; }
    [StringLength(2000)] public string? Message { get; init; }
}

public sealed class AcceptPharmacyInvitationRequest : IValidatableObject
{
    [Required, RegularExpression("^[A-Fa-f0-9]{64}$")] public string Token { get; init; } = "";
    [Required, StringLength(72, MinimumLength = 12)] public string Password { get; init; } = "";

    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        if (Password is not null && Encoding.UTF8.GetByteCount(Password) > 72)
            yield return new ValidationResult("Password must be at most 72 UTF-8 bytes.", new[] { nameof(Password) });
    }
}

internal static class PharmacyPublicPlanPricing
{
    public static long? AnnualAmountPaise(PharmacySubscriptionPlan plan) =>
        plan.BillingIntervalMonths == 1 && plan.AmountPaise is int monthly
            ? (long)Math.Round(monthly * 12m * 0.8m, MidpointRounding.AwayFromZero)
            : null;

    public static long? MonthlyAmountPaise(PharmacySubscriptionPlan plan) =>
        plan.BillingIntervalMonths == 1 && plan.AmountPaise is int monthly ? monthly : null;

    public static long? AnnualQuote(PharmacySubscriptionPlan plan) =>
        plan.BillingIntervalMonths == 12 ? plan.AmountPaise : AnnualAmountPaise(plan);
}
