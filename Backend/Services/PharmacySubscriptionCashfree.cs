using AuthDemo.Models;

namespace AuthDemo.Services;

public sealed class PharmacySubscriptionCashfree(IConfiguration config, PmsCashfreeSupport cashfree)
{
    public const string WebhookPath = "/api/webhooks/pharmacy-subscriptions/cashfree";
    public const string ReferencePrefix = "cfsub-";

    public string? Secret => config["SubscriptionCashfree:SecretKey"];
    private string? AppId => config["SubscriptionCashfree:AppId"];
    private string Environment => config["SubscriptionCashfree:Environment"] ?? "Test";

    public bool IsConfigured =>
        Environment is "Test" or "Live" &&
        !string.IsNullOrWhiteSpace(AppId) &&
        !string.IsNullOrWhiteSpace(Secret) &&
        cashfree.WebhookUrl(WebhookPath) != null;

    public async Task<CashfreeLink> GetOrCreateAsync(PharmacySubscriptionRequest request, CancellationToken ct)
    {
        using var client = cashfree.Client(Environment, AppId!, Secret!);
        return await PmsCashfreeSupport.GetOrCreateLinkAsync(client, request.PaymentReference!,
            request.QuotedAmountPaise / 100m, $"PMS subscription request #{request.Id}",
            new { customer_name = request.FullName, customer_email = request.Email, customer_phone = request.Phone },
            cashfree.WebhookUrl(WebhookPath)!, ct);
    }

    public async Task<CashfreeLink?> FindAsync(PharmacySubscriptionRequest request, CancellationToken ct)
    {
        using var client = cashfree.Client(Environment, AppId!, Secret!);
        return await PmsCashfreeSupport.FindLinkAsync(client, request.PaymentReference!, ct);
    }
}
