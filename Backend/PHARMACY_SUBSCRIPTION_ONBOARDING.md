# PMS subscription requests and invitations

For the approval and payment steps, see [Subscription payments](PHARMACY_SUBSCRIPTION_PAYMENTS.md).

## After extracting the ZIP

1. Open the extracted `Pharmacy.sln` in Visual Studio. Set **PharmacyOnly.Api**
   as the startup project and use **Build → Rebuild Solution**.
2. Verify that `ConnectionStrings:DefaultConnection` points to your intended
   local SQL Server database. In **Tools → NuGet Package Manager → Package
   Manager Console**, select **PharmacyOnly.Api** as the default project and run:

   ```powershell
   Get-Migration | Where-Object { $_.Id -eq '20261124100000_AddPharmacySubscriptionRequests' } | Format-List Id, Applied
   ```

   If pending, run `Update-Database`. The previous plan migration can remain
   applied. The new migration adds the request table and aligns untouched default
   plans to Starter Pharmacy (₹1,499, one branch), Professional Chain (₹3,999,
   five branches), and Hospital Network (₹8,999, no advertised numeric limit).
   Plans that already have customized catalog values keep those values.
3. In the backend's development configuration, set
   `PharmacyFrontend:SubscriptionInviteUrl` to the **frontend** invitation page.
   Example for local development:

   ```json
   {
     "PharmacyFrontend": {
       "SubscriptionInviteUrl": "http://localhost:5000/subscription-invite"
     }
   }
   ```

   Merge this setting into the existing configuration. Use HTTPS outside
   localhost. Configure the existing SMTP `EmailSettings` on the backend.
4. Run the API and open Swagger. For a local end-to-end test, submit a public
   request using a new email address you control. Sign in as Pharmacy Super Admin,
   open the notification, and approve the request. Confirm `AwaitingPayment` and `emailSent: true`. Pay the
   Razorpay Test payment link and confirm capture before testing the invitation.
5. Open the email, accept the invitation, sign in using the password you chose,
   and complete pharmacy setup. Check that the request details now show
   `Active`, a pharmacy ID, and the subscription dates. For a Swagger-only test,
   copy the token from the email link fragment and call the accept endpoint
   directly. This works while the frontend invitation page is being built.

## Frontend endpoints

Use the same API base URL as the rest of PMS. For public requests send no
Authorization header. For Super Admin actions send the Pharmacy Super Admin
Bearer token.

| Method and path | Access | Frontend use |
| --- | --- | --- |
| GET /api/public/pharmacy-subscription-plans | Public | Load published plan cards and the request form dropdown |
| POST /api/public/pharmacy-subscription-requests | Public | Submit the form and show the request ID and Pending confirmation |
| GET /api/pharmacy-super-admin/notifications | Pharmacy Super Admin | Show new subscription requests in the existing dashboard notifications |
| GET /api/pharmacy-super-admin/subscription-requests?page=1&pageSize=20 | Pharmacy Super Admin | Show the request inbox |
| GET /api/pharmacy-super-admin/subscription-requests/{id} | Pharmacy Super Admin | Show contact details, quoted price and status |
| POST /api/pharmacy-super-admin/subscription-requests/{id}/approve | Pharmacy Super Admin | Review a pending request and email its Razorpay payment link |
| POST /api/pharmacy-super-admin/subscription-requests/{id}/resend-invitation | Pharmacy Super Admin | Replace the invitation for an approved request whose link has not been used |
| POST /api/pharmacy-super-admin/subscription-requests/{id}/reject | Pharmacy Super Admin | Reject a pending request |
| POST /api/public/pharmacy-subscription-invitations/accept | Public | Verify the email invitation and set the new Admin password |
| POST /api/auth/login | Existing sign-in | Authenticate the new Pharmacy Admin |
| POST /api/pharmacy-admin/pharmacy | Pharmacy Admin | Complete setup, create the main branch, and activate this subscription |

The existing Super Admin plan CRUD remains under
`/api/pharmacy-subscriptions/plans`.

### Public pricing and the request form

The plan list returns an array with `id`, `code`, `name`, `branchLimit`,
`currency`, `monthlyAmountPaise`, and `annualAmountPaise`. Divide the amount
by 100 to display rupees. Annual amount is the **full-year total**. For plans
priced monthly, the backend calculates the annual total from 12 months with a
20% discount. For a plan configured with a 12-month interval, the saved price
is the annual total. A null amount means that billing option is unavailable.
Keep any marketing copy or feature descriptions on the frontend keyed by plan
code. Use the backend values for prices and branch limits.

Submit JSON like this, replacing the example plan ID with the ID from the list:

```json
{
  "planId": 2,
  "billingFrequency": "annual",
  "fullName": "Test Pharmacy Owner",
  "pharmacyName": "PMS Onboarding Test Pharmacy",
  "email": "test-owner@example.com",
  "phone": "+919876543210",
  "city": "Hyderabad",
  "branchCount": 3,
  "message": "Please contact me about stock migration."
}
```

Use `monthly` or `annual`. `city`, `branchCount`, and `message` are optional.
A successful submission returns **201** with `{ "id": 42, "status": "Pending" }`.
The backend saves the quoted price from the catalog. The request form sends
the plan ID and billing frequency. A 400 means the form values or billing option
are invalid, a 404 means the published plan is unavailable, and a 429 means
to wait and retry.

### Super Admin inbox

List returns `items`, `total`, `page`, and `pageSize`. Use the ID from each
item to populate the detail view. Approval, rejection and resend take no body.
Initial approval returns **200** with `status: "AwaitingPayment"`, `paymentUrl`
and `emailSent`. Retry approval if payment-link email delivery fails. After
verified payment, **Resend invitation** can retry the separate setup email. Reject returns **204**. A stale or invalid request state returns
**409**. The invite is for a new account. An existing email returns **409**
on approval or invitation acceptance.

### Invitation page and pharmacy setup

1. On the configured frontend page, read the token using
   `new URLSearchParams(window.location.hash.slice(1)).get("token")`. Keep it in
   component memory, remove the fragment with `history.replaceState` and have
   the user choose and confirm a password.
2. Send `{ "token": "<token>", "password": "<chosen-password>" }` to the accept
   endpoint. The password must have at least 12 characters and fit in 72 UTF-8
   bytes. Success is **200** with `status: "PendingPharmacySetup"`, `email`,
   `pharmacyName`, `phone` and `city`. An expired or used invitation returns
   **400**. An invitation is valid for 24 hours. Resending replaces the previous link.
3. Send the user to the existing login page, then to pharmacy setup when
   the login user has `requiresPharmacyRegistration: true`. Prefill the setup
   form with the returned pharmacy name, phone, and city when available.
4. Submit the existing setup payload, for example
   `{ "name": "PMS Onboarding Test Pharmacy", "phone": "+919876543210", "city": "Hyderabad" }`.
   On **201**, replace the login token with the response `accessToken`.
   The response includes a `subscription` object for invited users, with status
   and dates. The Super Admin request shows **Active** at this point.

Activation starts the selected monthly or annual term. New approvals require a verified Razorpay payment. Automatic renewal, trial
handling, refunds and runtime limits for branches or staff are separate features.
