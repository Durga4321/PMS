# Pharmacy subscription plans

Apply the existing `20261123120000_AddPharmacySubscriptionPlans` migration with
`Update-Database` if it is pending. This migration adds Basic, Professional,
and Enterprise. No additional migration is needed for the CRUD endpoints.

All routes require the Pharmacy Super Admin role. A Pharmacy Admin calling
any of these routes receives HTTP 403.

| Method | Route | Expected success |
| --- | --- | --- |
| GET | /api/pharmacy-subscriptions/plans | 200 with all plans, including unpublished plans |
| GET | /api/pharmacy-subscriptions/plans/{id} | 200 with one plan |
| POST | /api/pharmacy-subscriptions/plans | 201 with the new plan |
| PUT | /api/pharmacy-subscriptions/plans/{id} | 204 after updating |
| DELETE | /api/pharmacy-subscriptions/plans/{id} | 204 after permanently deleting |

Use this example in Swagger to create a temporary plan:

```json
{
  "code": "starter-test",
  "name": "Starter Test",
  "amountPaise": 99900,
  "billingIntervalMonths": 1,
  "branchLimit": 1,
  "isPublished": true
}
```

The example price is ₹999. A null amount indicates an unset price, and a null
branch limit indicates custom sizing. Plan codes are normalized to lowercase
at creation and stay fixed afterward. A duplicate code returns HTTP 409.

Use the ID from POST to read the temporary plan, then send a PUT with all
fields except the code. To hide a plan while keeping it in the catalog,
set `isPublished` to false. Use DELETE on the temporary plan and confirm that
GET by ID returns HTTP 404.

This API manages the Super Admin plan catalog. See
[Subscription onboarding](PHARMACY_SUBSCRIPTION_ONBOARDING.md) for the public
pricing, request, invitation, and activation APIs.
