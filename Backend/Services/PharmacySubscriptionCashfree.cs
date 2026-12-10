using System.Net.Http.Json;
using System.Text.Json;
using AuthDemo.Data;
using AuthDemo.Models;
using Microsoft.EntityFrameworkCore;

namespace AuthDemo.Services;

public sealed record PlatformCashfreeCredentials(
    int? GatewaySettingsId,
    string Environment,
    string AppId,
    string SecretKey,
    string WebhookSecret);

public sealed record CheckoutOrderCreationResult(
    PmsCashfreeOrders.Order Order,
    int? GatewaySettingsId,
    string CheckoutMode);

public sealed class PharmacySubscriptionCashfree(
    IConfiguration config,
    PmsCashfreeSupport cashfree,
    AppDbContext db)
{
    public const string WebhookPath = "/api/webhooks/pharmacy-subscriptions/cashfree";
    public const string ReferencePrefix = "cfsub-";
    public const int PlatformPharmacyId = 0;
    public const int PlatformActiveBranchId = 0;

    public string? Secret => config["SubscriptionCashfree:SecretKey"];
    private string? AppId => config["SubscriptionCashfree:AppId"];
    private string Environment => config["SubscriptionCashfree:Environment"] ?? "Test";
    public string CheckoutMode => Environment == "Live" ? "production" : "sandbox";

    public bool IsConfigured =>
        Environment is "Test" or "Live" &&
        !string.IsNullOrWhiteSpace(AppId) &&
        !string.IsNullOrWhiteSpace(Secret) &&
        cashfree.WebhookUrl(WebhookPath) != null;

    public bool IsOrderGatewayConfigured =>
        Environment is "Test" or "Live" &&
        !string.IsNullOrWhiteSpace(AppId) &&
        !string.IsNullOrWhiteSpace(Secret);

    public async Task<PlatformCashfreeCredentials?> ResolveActiveCredentialsAsync(CancellationToken ct)
    {
        var profile = await db.BranchGatewaySettings.AsNoTracking()
            .FirstOrDefaultAsync(x => x.PharmacyId == PlatformPharmacyId && x.BranchId == PlatformActiveBranchId, ct);

        if (profile is not null &&
            profile.Environment is "Test" or "Live" &&
            !string.IsNullOrWhiteSpace(profile.KeyId) &&
            !string.IsNullOrWhiteSpace(profile.EncryptedKeySecret))
        {
            var secretKey = cashfree.Decrypt(profile.EncryptedKeySecret);
            var webhookSecret = !string.IsNullOrWhiteSpace(profile.EncryptedWebhookSecret)
                ? cashfree.Decrypt(profile.EncryptedWebhookSecret)
                : secretKey;

            return new PlatformCashfreeCredentials(
                profile.Id,
                profile.Environment,
                profile.KeyId,
                secretKey,
                webhookSecret);
        }

        if (Environment is "Test" or "Live" &&
            !string.IsNullOrWhiteSpace(AppId) &&
            !string.IsNullOrWhiteSpace(Secret))
        {
            return new PlatformCashfreeCredentials(
                null,
                Environment,
                AppId!,
                Secret!,
                Secret!);
        }

        return null;
    }

    public async Task<PlatformCashfreeCredentials?> ResolveCredentialsForRequestAsync(
        PharmacySubscriptionRequest request,
        CancellationToken ct)
    {
        if (request.GatewaySettingsId.HasValue)
        {
            var profile = await db.BranchGatewaySettings.AsNoTracking()
                .FirstOrDefaultAsync(
                    x => x.Id == request.GatewaySettingsId.Value && x.PharmacyId == PlatformPharmacyId,
                    ct);

            if (profile is not null &&
                profile.Environment is "Test" or "Live" &&
                !string.IsNullOrWhiteSpace(profile.KeyId) &&
                !string.IsNullOrWhiteSpace(profile.EncryptedKeySecret))
            {
                var secretKey = cashfree.Decrypt(profile.EncryptedKeySecret);
                var webhookSecret = !string.IsNullOrWhiteSpace(profile.EncryptedWebhookSecret)
                    ? cashfree.Decrypt(profile.EncryptedWebhookSecret)
                    : secretKey;

                return new PlatformCashfreeCredentials(
                    profile.Id,
                    profile.Environment,
                    profile.KeyId,
                    secretKey,
                    webhookSecret);
            }
        }

        return await ResolveActiveCredentialsAsync(ct);
    }

    public async Task<bool> IsOrderGatewayConfiguredAsync(CancellationToken ct) =>
        await ResolveActiveCredentialsAsync(ct) is not null;

    public async Task<bool> VerifyWebhookSignatureAsync(
        byte[] rawBody,
        string timestamp,
        string signature,
        CancellationToken ct)
    {
        var profiles = await db.BranchGatewaySettings.AsNoTracking()
            .Where(x => x.PharmacyId == PlatformPharmacyId)
            .OrderByDescending(x => x.BranchId == PlatformActiveBranchId)
            .ThenByDescending(x => x.Id)
            .ToListAsync(ct);

        foreach (var profile in profiles)
        {
            if (string.IsNullOrWhiteSpace(profile.EncryptedWebhookSecret) &&
                string.IsNullOrWhiteSpace(profile.EncryptedKeySecret))
                continue;

            try
            {
                var secret = !string.IsNullOrWhiteSpace(profile.EncryptedWebhookSecret)
                    ? cashfree.Decrypt(profile.EncryptedWebhookSecret)
                    : cashfree.Decrypt(profile.EncryptedKeySecret);

                if (PmsCashfreeSupport.VerifyWebhook(rawBody, timestamp, signature, secret))
                    return true;
            }
            catch
            {
                // Continue checking older credential versions or config fallback.
            }
        }

        if (!string.IsNullOrWhiteSpace(Secret) &&
            PmsCashfreeSupport.VerifyWebhook(rawBody, timestamp, signature, Secret!))
        {
            return true;
        }

        return false;
    }

    public async Task<CheckoutOrderCreationResult> CreateCheckoutOrderAsync(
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
        var creds = await ResolveActiveCredentialsAsync(ct)
            ?? throw new InvalidOperationException("Platform Cashfree credentials are not configured.");

        using var client = cashfree.Client(creds.Environment, creds.AppId, creds.SecretKey);
        var existing = await PmsCashfreeOrders.FindAsync(client, orderId, ct);
        if (existing != null)
            return new CheckoutOrderCreationResult(existing, creds.GatewaySettingsId, ToCheckoutMode(creds.Environment));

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
                return new CheckoutOrderCreationResult(existing, creds.GatewaySettingsId, ToCheckoutMode(creds.Environment));
            response.EnsureSuccessStatusCode();
        }

        var order = await response.Content.ReadFromJsonAsync<PmsCashfreeOrders.Order>(ct)
            ?? throw new JsonException("Missing Cashfree order.");
        return new CheckoutOrderCreationResult(order, creds.GatewaySettingsId, ToCheckoutMode(creds.Environment));
    }

    public async Task<PmsCashfreeOrders.Order?> FindOrderAsync(PharmacySubscriptionRequest request, CancellationToken ct)
    {
        var creds = await ResolveCredentialsForRequestAsync(request, ct)
            ?? throw new InvalidOperationException("Platform Cashfree credentials are not configured.");

        using var client = cashfree.Client(creds.Environment, creds.AppId, creds.SecretKey);
        return await PmsCashfreeOrders.FindAsync(client, request.PaymentReference!, ct);
    }

    public async Task<PmsCashfreeOrders.Order?> FindOrderAsync(string orderId, CancellationToken ct)
    {
        var creds = await ResolveActiveCredentialsAsync(ct)
            ?? throw new InvalidOperationException("Platform Cashfree credentials are not configured.");

        using var client = cashfree.Client(creds.Environment, creds.AppId, creds.SecretKey);
        return await PmsCashfreeOrders.FindAsync(client, orderId, ct);
    }

    public async Task<CashfreeLink> GetOrCreateAsync(PharmacySubscriptionRequest request, CancellationToken ct)
    {
        var creds = await ResolveCredentialsForRequestAsync(request, ct)
            ?? throw new InvalidOperationException("Platform Cashfree credentials are not configured.");
        using var client = cashfree.Client(creds.Environment, creds.AppId, creds.SecretKey);
        return await PmsCashfreeSupport.GetOrCreateLinkAsync(client, request.PaymentReference!,
            request.QuotedAmountPaise / 100m, $"PMS subscription request #{request.Id}",
            new { customer_name = request.FullName, customer_email = request.Email, customer_phone = request.Phone },
            cashfree.WebhookUrl(WebhookPath)!, ct);
    }

    public async Task<CashfreeLink?> FindAsync(PharmacySubscriptionRequest request, CancellationToken ct)
    {
        var creds = await ResolveCredentialsForRequestAsync(request, ct)
            ?? throw new InvalidOperationException("Platform Cashfree credentials are not configured.");
        using var client = cashfree.Client(creds.Environment, creds.AppId, creds.SecretKey);
        return await PmsCashfreeSupport.FindLinkAsync(client, request.PaymentReference!, ct);
    }

    public static string ToCheckoutMode(string environment) =>
        environment == "Live" ? "production" : "sandbox";
}
