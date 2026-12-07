namespace AuthDemo.Models;

public sealed class PharmacySubscriptionPlan
{
    public int Id { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public int? AmountPaise { get; set; }
    public int BillingIntervalMonths { get; set; }
    public int? BranchLimit { get; set; }
    public bool IsPublished { get; set; }
}
