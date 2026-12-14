using System.Net.Http.Json;
using System.Text.Json;
using AuthDemo.Data;
using AuthDemo.Models;
using Microsoft.EntityFrameworkCore;

namespace AuthDemo.Services;

/// <summary>
/// Cashfree merchant used for platform subscription payments. The Super Admin's encrypted
/// platform profile is authoritative; appsettings remains a migration fallback until it is set.
/// </summary>
public sealed class PharmacySubscriptionCashfree(
    IConfiguration config,
    PmsCashfreeSupport cashfree,
    AppDbContext db)
{
    public const string WebhookPath = "/api/webhooks/pharmacy-subscriptions/cashfree";
    public const string ReferencePrefix = "cfsub-";
    private const int PlatformProfileId = 0;

    private sealed record MerchantCredentials(string Environment, string AppId, string Secret);

    private async Task<MerchantCredentials?> GetCredentialsAsync(CancellationToken ct)
    {
        var profile = await db.PharmacyPaymentProfiles.AsNoTracking()
            .SingleOrDefaultAsync(x => x.PharmacyId == PlatformProfileId, ct);

        if (!string.IsNullOrWhiteSpace(profile?.PlatformAppId) &&
            !string.IsNullOrWhiteSpace(profile.EncryptedPlatformSecret) &&
            profile.PlatformEnvironment is ("Test" or "Live"))
        {
            return new MerchantCredentials(profile.PlatformEnvironment, profile.PlatformAppId,
                cashfree.Decrypt(profile.EncryptedPlatformSecret));
        }

        var appId = config["SubscriptionCashfree:AppId"];
        var secret = config["SubscriptionCashfree:SecretKey"];
        var environment = config["SubscriptionCashfree:Environment"] ?? "Test";
        return environment is ("Test" or "Live") && !string.IsNullOrWhiteSpace(appId) && !string.IsNullOrWhiteSpace(secret)
            ? new MerchantCredentials(environment, appId, secret)
            : null;
    }

    public async Task<bool> IsOrderGatewayConfiguredAsync(CancellationToken ct) =>
        await GetCredentialsAsync(ct) is not null;

    public async Task<bool> IsConfiguredAsync(CancellationToken ct) =>
        await IsOrderGatewayConfiguredAsync(ct) && cashfree.WebhookUrl(WebhookPath) is not null;

    public async Task<string> CheckoutModeAsync(CancellationToken ct)
    {
        var credentials = await GetCredentialsAsync(ct)
            ?? throw new InvalidOperationException("Platform Cashfree credentials are not configured.");
        return credentials.Environment == "Live" ? "production" : "sandbox";
    }

    public async Task<bool> VerifyWebhookAsync(byte[] body, string timestamp, string signature, CancellationToken ct)
    {
        var credentials = await GetCredentialsAsync(ct);
        return credentials is not null && PmsCashfreeSupport.VerifyWebhook(body, timestamp, signature, credentials.Secret);
    }

    public async Task<PmsCashfreeOrders.Order> CreateCheckoutOrderAsync(
        string orderId,
        decimal amountInr,
        string customerId,
        string customerName,
        string customerEmail,
        string customerPhone,
        string returnUrl,
        string idempotencyKey,
        CancellationToken ct)
    {
        var credentials = await RequireCredentialsAsync(ct);
        using var client = cashfree.Client(credentials.Environment, credentials.AppId, credentials.Secret);
        var existing = await PmsCashfreeOrders.FindAsync(client, orderId, ct);
        if (existing != null)
            return existing;

        var notifyUrl = cashfree.WebhookUrl(WebhookPath);
        var orderMeta = string.IsNullOrWhiteSpace(notifyUrl)
            ? (object)new { return_url = returnUrl }
            : new { return_url = returnUrl, notify_url = notifyUrl };

        using var message = new HttpRequestMessage(HttpMethod.Post, "orders")
        {
            Content = JsonContent.Create(new
            {
                order_id = orderId,
                order_amount = amountInr,
                order_currency = "INR",
                customer_details = new
                {
                    customer_id = customerId,
                    customer_name = customerName,
                    customer_email = customerEmail,
                    customer_phone = customerPhone
                },
                order_meta = orderMeta
            })
        };
        message.Headers.Add("x-idempotency-key", idempotencyKey);

        using var response = await client.SendAsync(message, ct);
        if (!response.IsSuccessStatusCode)
        {
            existing = await PmsCashfreeOrders.FindAsync(client, orderId, ct);
            if (existing != null)
                return existing;
            response.EnsureSuccessStatusCode();
        }

        return await response.Content.ReadFromJsonAsync<PmsCashfreeOrders.Order>(ct)
            ?? throw new JsonException("Missing Cashfree order.");
    }

    public async Task<PmsCashfreeOrders.Order?> FindOrderAsync(string orderId, CancellationToken ct)
    {
        var credentials = await RequireCredentialsAsync(ct);
        using var client = cashfree.Client(credentials.Environment, credentials.AppId, credentials.Secret);
        return await PmsCashfreeOrders.FindAsync(client, orderId, ct);
    }

    public async Task<CashfreeLink> GetOrCreateAsync(PharmacySubscriptionRequest request, CancellationToken ct)
    {
        var credentials = await RequireCredentialsAsync(ct);
        using var client = cashfree.Client(credentials.Environment, credentials.AppId, credentials.Secret);
        return await PmsCashfreeSupport.GetOrCreateLinkAsync(client, request.PaymentReference!,
            request.QuotedAmountPaise / 100m, $"PMS subscription request #{request.Id}",
            new { customer_name = request.FullName, customer_email = request.Email, customer_phone = request.Phone },
            cashfree.WebhookUrl(WebhookPath)!, ct);
    }

    public async Task<CashfreeLink?> FindAsync(PharmacySubscriptionRequest request, CancellationToken ct)
    {
        var credentials = await RequireCredentialsAsync(ct);
        using var client = cashfree.Client(credentials.Environment, credentials.AppId, credentials.Secret);
        return await PmsCashfreeSupport.FindLinkAsync(client, request.PaymentReference!, ct);
    }

    private async Task<MerchantCredentials> RequireCredentialsAsync(CancellationToken ct) =>
        await GetCredentialsAsync(ct)
        ?? throw new InvalidOperationException("Platform Cashfree credentials are not configured.");
}
