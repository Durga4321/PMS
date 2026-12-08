using System.Net.Http.Json;
using System.Text.Json;
using AuthDemo.Models;

namespace AuthDemo.Services;

public sealed class PharmacySubscriptionCashfree(IConfiguration config, PmsCashfreeSupport cashfree)
{
    public const string WebhookPath = "/api/webhooks/pharmacy-subscriptions/cashfree";
    public const string ReferencePrefix = "cfsub-";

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
        using var client = cashfree.Client(Environment, AppId!, Secret!);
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
        using var client = cashfree.Client(Environment, AppId!, Secret!);
        return await PmsCashfreeOrders.FindAsync(client, orderId, ct);
    }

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
