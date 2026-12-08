using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Security.Cryptography;
using System.Text;
using AuthDemo.Models;

namespace AuthDemo.Services;

public sealed class PmsCashfreeSupport
{
    private readonly IConfiguration _config;
    private readonly IHttpClientFactory _factory;
    public PmsCashfreeSupport(IConfiguration config, IHttpClientFactory factory)
    { _config = config; _factory = factory; }

    private byte[] EncryptionKey()
    {
        var key = _config["PaymentGateway:CredentialEncryptionKey"];
        if (string.IsNullOrWhiteSpace(key)) throw new InvalidOperationException("PaymentGateway credential encryption key is not configured.");
        byte[] bytes;
        try { bytes = Convert.FromBase64String(key); }
        catch (FormatException) { throw new InvalidOperationException("Credential encryption key must be base64-encoded."); }
        if (bytes.Length != 32) throw new InvalidOperationException("Credential encryption key must decode to 32 bytes.");
        return bytes;
    }
    public string Encrypt(string secret)
    {
        var nonce = RandomNumberGenerator.GetBytes(12);
        var plaintext = Encoding.UTF8.GetBytes(secret);
        var ciphertext = new byte[plaintext.Length];
        var tag = new byte[16];
        using var aes = new AesGcm(EncryptionKey(), 16);
        aes.Encrypt(nonce, plaintext, ciphertext, tag);
        return Convert.ToBase64String(nonce.Concat(tag).Concat(ciphertext).ToArray());
    }
    public string Decrypt(string encrypted)
    {
        var bytes = Convert.FromBase64String(encrypted);
        if (bytes.Length < 28) throw new InvalidOperationException("Invalid encrypted gateway credentials.");
        var plaintext = new byte[bytes.Length - 28];
        using var aes = new AesGcm(EncryptionKey(), 16);
        aes.Decrypt(bytes.AsSpan(0,12), bytes.AsSpan(28), bytes.AsSpan(12,16), plaintext);
        return Encoding.UTF8.GetString(plaintext);
    }
    public const int SharedMerchantBranchId = 0;

    public HttpClient Client(BranchGatewaySettings merchant) =>
        Client(merchant.Environment, merchant.KeyId, Decrypt(merchant.EncryptedKeySecret));

    public HttpClient Client(string environment, string appId, string secret)
    {
        var client = _factory.CreateClient("PmsCashfree");
        client.BaseAddress = new Uri(environment == "Live"
            ? "https://api.cashfree.com/pg/" : "https://sandbox.cashfree.com/pg/");
        client.DefaultRequestHeaders.Add("x-api-version", "2025-01-01");
        client.DefaultRequestHeaders.Add("x-client-id", appId);
        client.DefaultRequestHeaders.Add("x-client-secret", secret);
        return client;
    }

    public static bool VerifyWebhook(byte[] body, string timestamp, string signature, string secret)
    {
        if (!long.TryParse(timestamp, out _) || signature.Length != 44)
            return false;
        Span<byte> actual = stackalloc byte[32];
        if (!Convert.TryFromBase64String(signature, actual, out var length) || length != actual.Length)
            return false;
        var payload = Encoding.UTF8.GetBytes(timestamp).Concat(body).ToArray();
        var expected = HMACSHA256.HashData(Encoding.UTF8.GetBytes(secret), payload);
        return CryptographicOperations.FixedTimeEquals(expected, actual);
    }

    public static string? ReadPaidLinkEvent(byte[] body)
    {
        using var json = JsonDocument.Parse(body);
        var root = json.RootElement;
        if (root.GetProperty("type").GetString() != "PAYMENT_LINK_EVENT")
            return null;
        var data = root.GetProperty("data");
        return data.GetProperty("link_status").GetString() == "PAID"
            ? data.GetProperty("link_id").GetString() : null;
    }

    public static async Task<CashfreeLink?> FindLinkAsync(HttpClient client, string reference, CancellationToken ct)
    {
        using var response = await client.GetAsync($"links/{Uri.EscapeDataString(reference)}", ct);
        if (response.StatusCode == HttpStatusCode.NotFound)
            return null;
        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync<CashfreeLink>(ct)
            ?? throw new JsonException("Cashfree returned an empty link.");
    }

    public static async Task<CashfreeLink> GetOrCreateLinkAsync(HttpClient client, string reference,
        decimal amount, string purpose, object customer, string webhookUrl, CancellationToken ct, string? paymentMethods = null)
    {
        var existing = await FindLinkAsync(client, reference, ct);
        if (existing != null)
            return existing;
        using var response = await client.PostAsJsonAsync("links", new
        {
            link_id = reference,
            link_amount = amount,
            link_currency = "INR",
            link_purpose = purpose,
            link_partial_payments = false,
            customer_details = customer,
            link_meta = new { notify_url = webhookUrl, payment_methods = paymentMethods ?? "" },
            link_notify = new { send_email = false, send_sms = false },
            link_auto_reminders = false
        }, ct);
        if (!response.IsSuccessStatusCode)
        {
            existing = await FindLinkAsync(client, reference, ct);
            if (existing != null)
                return existing;
            response.EnsureSuccessStatusCode();
        }
        return await response.Content.ReadFromJsonAsync<CashfreeLink>(ct)
            ?? throw new JsonException("Cashfree returned an empty link.");
    }

    public string? WebhookUrl(string path) =>
        Uri.TryCreate(_config["PaymentGateway:PublicApiBaseUrl"], UriKind.Absolute, out var uri) &&
        uri.Scheme == Uri.UriSchemeHttps && string.IsNullOrEmpty(uri.Query) && string.IsNullOrEmpty(uri.Fragment)
            ? uri.AbsoluteUri.TrimEnd('/') + path : null;
}

public sealed record CashfreeLink(
    [property: JsonPropertyName("link_id")] string Id,
    [property: JsonPropertyName("link_currency")] string Currency,
    [property: JsonPropertyName("link_status")] string Status,
    [property: JsonPropertyName("link_amount")] decimal Amount,
    [property: JsonPropertyName("link_amount_paid")] decimal AmountPaid,
    [property: JsonPropertyName("link_url")] string Url,
    [property: JsonPropertyName("link_qrcode")] string? QrCode,
    [property: JsonPropertyName("link_expiry_time")] DateTimeOffset? ExpiresAt)
{
    public bool Matches(string reference, decimal amount) =>
        Id == reference && Currency == "INR" && Amount == amount;

    public bool IsPaid => Status == "PAID" && AmountPaid == Amount;
}
