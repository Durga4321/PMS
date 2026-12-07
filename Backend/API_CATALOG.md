# Pharmacy API catalog

## Pharmacy role flow

- `PharmacySuperAdmin` is global and creates one `PharmacyAdmin` per hospital branch.
- `PharmacyAdmin` is branch-scoped and manages pharmacists, inventory, suppliers, purchases and reports.
- `Pharmacist` is branch-scoped and dispenses completed prescriptions to patients.
- The CMS backend uses `X-Integration-Key` to read branch medicine availability and submit doctor prescriptions.

### Pharmacy Super Admin

- `POST /api/pharmacy-super-admin-auth/login`
- `POST /api/pharmacy-super-admin-auth/change-password`
- `POST /api/pharmacy-super-admin-auth/logout`
- `GET /api/pharmacy-super-admin/hospitals`
- `GET /api/pharmacy-super-admin/hospitals/{hospitalId}/branches`
- `POST /api/pharmacy-super-admin/admins`
- `GET /api/pharmacy-super-admin/admins`
- `GET /api/pharmacy-super-admin/admins/{id}`
- `PUT /api/pharmacy-super-admin/admins/{id}`
- `PATCH /api/pharmacy-super-admin/admins/{id}/status`
- `POST /api/pharmacy-super-admin/admins/{id}/reset-password`

### CMS doctor integration

- `GET /api/integration/medicines?hospitalId={hospitalId}&branchId={branchId}&search={text}`
- `POST /api/integration/prescriptions`

Branch-protected routes require a Pharmacy JWT containing `HospitalId`, `BranchId`, user id and role claims. The global Pharmacy Super Admin JWT intentionally has no hospital or branch claim. CMS JWTs are not accepted; the CMS backend uses the integration endpoints and a separate integration key.

## Authentication and pharmacist administration

- `POST /api/pharmacy-auth/login`
- `POST /api/pharmacy-auth/forgot-password`
- `POST /api/pharmacy-auth/verify-reset-otp`
- `POST /api/pharmacy-auth/reset-password`
- `POST /api/pharmacy-auth/change-password`
- `POST /api/pharmacy-auth/logout`
- `POST /api/admin/pharmacists`
- `GET /api/admin/pharmacists`
- `GET /api/admin/pharmacists/{id}`
- `PUT /api/admin/pharmacists/{id}`
- `PATCH /api/admin/pharmacists/{id}/status`
- `PUT /api/admin/pharmacists/{id}/permissions`
- `POST /api/admin/pharmacists/{id}/reset-password`

## Medicine master and doctor access

- `POST /api/medicine`
- `GET /api/medicine`
- `GET /api/medicine/{id}`
- `PUT /api/medicine/{id}`
- `DELETE /api/medicine/{id}`
- `GET /api/medicine/search?keyword=`
- `GET /api/medicine/available`
- `GET /api/medicine/categories`
- `GET /api/medicine/dosage-forms`
- `GET /api/medicine/strengths`

## Doctor prescriptions

- `POST /api/doctor/prescriptions`
- `GET /api/doctor/prescriptions/{id}`
- `PUT /api/doctor/prescriptions/{id}`
- `POST /api/doctor/prescriptions/{id}/complete`
- `POST /api/doctor/prescriptions/{id}/cancel`

## Suppliers and purchasing

- `POST /api/suppliers`
- `GET /api/suppliers`
- `GET /api/suppliers/{id}`
- `PUT /api/suppliers/{id}`
- `PATCH /api/suppliers/{id}/status`
- `GET /api/suppliers/{id}/purchase-history`
- `POST /api/purchase-orders`
- `GET /api/purchase-orders`
- `GET /api/purchase-orders/pending`
- `GET /api/purchase-orders/{id}`
- `PATCH /api/purchase-orders/{id}/status`
- `POST /api/purchase-orders/{id}/receive`

## Inventory, batches and stock ledger

- `POST /api/inventory/add-stock`
- `GET /api/inventory`
- `GET /api/inventory/{medicineId}`
- `GET /api/inventory/low-stock`
- `GET /api/inventory/out-of-stock`
- `GET /api/inventory/near-expiry`
- `GET /api/inventory/near-expiry-details?days=30`
- `GET /api/inventory/stock-details?search=&stockStatus=&expiryStatus=&pageNumber=1&pageSize=25` (combined medicine, inventory, batch and supplier view)
- `GET /api/inventory/expired`
- `GET /api/inventory/{medicineId}/batches`
- `GET /api/inventory/batches/{batchId}`
- `PUT /api/inventory/{medicineId}/levels`
- `GET /api/inventory/transactions`
- `POST /api/inventory/adjustments`
- `POST /api/inventory/batches/{batchId}/dispose`
- `PATCH /api/inventory/batches/{batchId}/quarantine`
- `GET /api/inventory/summary`
- `GET /api/inventory/valuation`

## Branch transfers

- `POST /api/inventory/transfers`
- `GET /api/inventory/transfers`
- `GET /api/inventory/transfers/{id}`
- `POST /api/inventory/transfers/{id}/status`
- `POST /api/inventory/transfers/{id}/dispatch`
- `POST /api/inventory/transfers/{id}/receive`

## Prescriptions, dispensing, bills and returns

- `GET /api/pharmacy/pending`
- `GET /api/pharmacy/prescriptions/{id}`
- `POST /api/pharmacy/dispense` (FEFO batch deduction)
- `POST /api/pharmacy/generate-bill`
- `POST /api/pharmacy/payment`
- `GET /api/pharmacy/invoice/{billId}`
- `GET /api/pharmacy/bills`
- `GET /api/pharmacy/bills/{id}`
- `POST /api/pharmacy/bills/{id}/cancel`
- `GET /api/pharmacy/payments`
- `POST /api/pharmacy/payments/{id}/refund`
- `POST /api/pharmacy/returns`
- `GET /api/pharmacy/returns`
- `GET /api/pharmacy/returns/{id}`
- `POST /api/pharmacy/returns/{id}/approve`
- `POST /api/pharmacy/returns/{id}/cancel`

## Dashboard, reports and audit

- `GET /api/pharmacy/dashboard`
- `GET /api/pharmacy/alerts`
- `GET /api/pharmacy/reports/daily-sales?date=`
- `GET /api/pharmacy/reports/sales?from=&to=`
- `GET /api/pharmacy/reports/stock-summary`
- `GET /api/pharmacy/reports/stock-movement?from=&to=`
- `GET /api/pharmacy/reports/expiry?days=30`
- `GET /api/pharmacy/reports/purchases?from=&to=`
- `GET /api/pharmacy/reports/top-selling?from=&to=`
- `GET /api/pharmacy/audit-logs`

## Installation

1. Back up the shared database.
2. Run `Database/20260804_required_pharmacy_modules.sql` once.
3. Configure `ConnectionStrings:DefaultConnection` and `Jwt:Key`.
4. Run `dotnet restore`, `dotnet build`, and `dotnet run`.
5. Open Swagger and authorize with a suitable JWT.

## Pharmacist permission templates, evidence, and Cashfree refunds

Apply EF migration `20261127120000_AddPermissionTemplatesAndRefunds` before deploying to an existing database. Run `dotnet ef database update --project PharmacyOnly.Api.csproj` against the intended PMS database. The migration adds two tables and indexes.

| Method and route | Request and behavior |
| --- | --- |
| `GET /api/roles` | Lists the current pharmacy's templates and allowed pharmacist modules. |
| `GET /api/roles/{id}` | Gets a single template. |
| `POST /api/roles`, `PUT /api/roles/{id}` | Save `name`, optional `description`, and a `permissions` array. Each entry has `module`, `canView`, `canCreate`, `canEdit`, and `canDelete`. Omitted modules are denied. |
| `DELETE /api/roles/{id}` | Deletes the template. Existing per-user permissions persist. |
| `POST /api/roles/{id}/assign` | Send `{"pharmacistId": 1}` using the pharmacy-scoped ID from the pharmacist management API. Assignment replaces that pharmacist's permissions with a copy of the template. Reassign to apply later template changes. |
| `POST /api/pharmacy/evidence` | Send multipart fields `file` plus exactly one of `draftId`, `prescriptionId`, or `billId`. Returns `201` with the evidence ID and image URL. Existing upload permissions and validation apply. |
| `POST /api/pharmacy/payments/{id}/refund` | Send `amount` in INR and `reason`. Cashfree requires an `Idempotency-Key` header. Reuse the same key and payload for every retry of the same refund. A queued refund returns `202` with a status URL in the `Location` header. |
| `GET /api/pharmacy/payments/{id}/refunds/{refundId}` | Reads the refund status. Poll the returned URL until the state is `Succeeded` or `Failed`. |

Role operations require Pharmacy Admin and the matching Users permission. The assigning admin can grant only permissions they can delegate under the existing parent-module rules. Refund submission and status require Pharmacy Admin with Bills Edit and Bills View respectively.

PMS reserves the amount while a Cashfree refund is queued or uncertain. It polls Cashfree and updates the payment ledger and original branch totals after a verified success. A confirmed cancellation or rejection releases the reservation. If `lastIssue` persists, check the refund reference in the original Cashfree merchant account. Older recorded refund amounts continue to count toward the available balance.

## Cashfree checkout and bank profile additions

Apply EF migration `20261127130000_AddCashfreeCheckoutAndBankProfiles` after the existing permission and refund migration.

| Method and route | Frontend contract |
| --- | --- |
| `POST /api/payments/gateway/create-qr` | Send `billId`, INR `amount`, and `idempotencyKey`. Set `directUpi: true` to get Cashfree's PNG QR data URI in `data.qrImageUrl`, an `orderId`, `qrId`, `paymentAttemptId`, and provider `expiresAt`. The desktop direct QR uses Cashfree Order Pay and requires merchant S2S enablement. Omit `directUpi` for the previous hosted-link QR. |
| `POST /api/payments/gateway/process-card` | Send `billId`, INR `amount`, `method` (`credit_card`, `debit_card`, or `card`), and `idempotencyKey`. Open `data.paymentUrl` for Cashfree-hosted checkout. The returned attempt starts pending. Collect card details only on the hosted page. |
| `POST /api/payments/gateway/create-link` | Use `method: "net_banking"` for hosted net banking when enabled by the pharmacy. The existing UPI and card methods remain available. |
| `GET /api/payments/gateway/attempts/{id}/status` | Read the stored attempt status. After checkout, use `POST /api/payments/gateway/attempts/{id}/reconcile` if payment is still pending to refresh it from Cashfree. |
| `POST /api/payments/gateway/webhook/{merchantKey}` | The existing signed callback handles both Payment Link events and direct QR order-success events. PMS verifies the provider reference, currency and amount before recording a payment. |
| `GET/PUT /api/payment-settings/pharmacy` or `/api/payment-settings/branches/{branchId}` | Manage one merchant per pharmacy. Optional settings include `creditCard`, `debitCard`, `netBanking`, and write-only `cashfreeWebhookSecret`. Verify via `POST /api/payment-settings/branches/{branchId}/verify`. |
| `GET/PUT /api/payment-settings/pharmacy/bank-details` or `/api/payment-settings/branches/{branchId}/bank-details` | Pharmacy Admin saves `accountHolder`, `bankName`, `accountNumber`, `ifsc`, optional `branchCity` and `upiVpa`. Settings responses mask the account number. Omit it on edits to retain the current number. All branches share this profile. |
| `GET /api/payments/bills/{billId}/bank-transfer-details` | Staff with Bills Create access to that bill can retrieve transfer instructions when bank transfer is enabled. |
| `GET /api/payments/bank-transfers?branchId=1&page=1&pageSize=25` | Pharmacy Admin sees pending transfers for the given public branch ID. Submit using the existing POST route and review via `POST /api/payments/bank-transfers/{id}/confirm`. |
| `GET/PUT /api/payment-settings/platform` and `POST /api/payment-settings/platform/verify` | Super Admin can store and verify a separate platform merchant profile. PUT accepts `environment` (`Test` or `Live`), `cashfreeAppId`, write-only `cashfreeSecretKey`, and optional `bankDetails` using the bank fields above. This is administrative configuration. Updating the receiving account for Cashfree settlements is done in Cashfree. Subscription processing continues to use its existing `SubscriptionCashfree` configuration. |

Keep the same payment idempotency key when retrying an uncertain request. After starting a new payment, wait for verified capture before displaying success or updating the UI balance. Direct QR and hosted checkout both record the payment and any subsequent refund under the original bill branch.
