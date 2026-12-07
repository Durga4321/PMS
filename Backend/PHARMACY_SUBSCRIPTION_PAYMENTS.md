# Cashfree payments

Apply the additive EF migration with `dotnet ef database update` after confirming the app connection string.
The Razorpay test-data cleanup is a separate SSMS script. A SQL script only changes local records. Cancel any still-active test links in the Razorpay test dashboard.

## Configuration

Supply these values through .NET user secrets or deployment configuration.

| Setting | Value |
|---|---|
| SubscriptionCashfree:AppId | PMS platform Cashfree App ID |
| SubscriptionCashfree:SecretKey | PMS platform Cashfree Secret Key |
| SubscriptionCashfree:Environment | Test or Live |
| PaymentGateway:PublicApiBaseUrl | Public HTTPS API base URL reachable by Cashfree |
| PaymentGateway:CredentialEncryptionKey | Existing base64-encoded 32-byte encryption key for pharmacy merchant secrets |
| PharmacyFrontend:SubscriptionInviteUrl | Frontend setup invitation page |

The backend uses the platform Cashfree account for subscription links. Each pharmacy admin configures a separate Cashfree account for bill collection. All branches resolve that pharmacy's shared merchant record. Bills, collection attempts and ledger rows keep the original pharmacy and branch IDs.

## Subscription APIs

| Method | Route |
|---|---|
| POST | /api/public/pharmacy-subscription-requests |
| POST | /api/pharmacy-super-admin/subscription-requests/{id}/approve |
| POST | /api/pharmacy-super-admin/subscription-requests/{id}/reconcile-payment |
| POST | /api/pharmacy-super-admin/subscription-requests/{id}/resend-invitation |
| POST | /api/webhooks/pharmacy-subscriptions/cashfree |

Approve returns `paymentUrl` and sends the link by PMS email. A full verified payment triggers the setup invitation. Cashfree amounts are sent in rupees. The subscription quote remains in paise in PMS.

## Billing APIs

| Method | Route | Use |
|---|---|---|
| GET, PUT | /api/payment-settings/pharmacy | View or configure the shared merchant |
| POST | /api/payments/gateway/create-link | Create or retrieve the hosted link |
| POST | /api/payments/gateway/create-qr | Return the hosted link and Cashfree link QR when available |
| GET | /api/payments/gateway/attempts/{id}/status | Read the local attempt |
| POST | /api/payments/gateway/attempts/{id}/reconcile | Confirm directly with Cashfree |
| POST | /api/payments/gateway/webhook/{merchantKey} | Receive signed events |

The admin PUT body uses `merchantName`, `environment`, `cashfreeAppId`, and `cashfreeSecretKey`. Keep the secret in the backend. The existing branch settings routes resolve the same shared merchant.

The billing create body uses `billId`, `amount` in rupees, `method` (`upi` or `card`), and `idempotencyKey`. Open `data.paymentUrl` in the frontend, then refresh the attempt after confirmation. The QR route uses the same amount and idempotency fields. The QR encodes the hosted payment link. Available checkout methods are controlled by the Cashfree merchant account. A partial bill collection uses one link for the requested portion of the balance, paid in full. Use the same idempotency key to retry a failed request.

The backend ZIP contains no React frontend. Cashfree disbursement of refunds and accounting profit/loss are outside this backend change. Existing branch collections continue using the pharmacy payment ledger.
