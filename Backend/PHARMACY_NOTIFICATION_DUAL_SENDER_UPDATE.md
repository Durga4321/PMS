# Pharmacy notifications — Super Admin + Pharmacy Admin

This is an additive update to `PMS_Cashfree(1).zip`. No existing application data or payment logic has been deleted, cleared or updated by the migration.

## Backend changes

- Existing `POST /api/pharmacy-super-admin/notifications` stays available. `recipientType=All` and no `pharmacyId` means an intentional global announcement; with `pharmacyId` it means only that pharmacy. For `Branch`/`User`, the backend derives and verifies the target's pharmacy.
- New `POST /api/pharmacy-admin/notifications` lets an authenticated Pharmacy Admin send to **pharmacists** only. Their pharmacy ID is read from their account (not trusted from the request). `All` means all pharmacists in their pharmacy. `Branch` only reaches pharmacists of a branch in their pharmacy. `User` must be an active pharmacist in their pharmacy.
- `GET /api/pharmacy-admin/notifications?status=sent` now returns notifications **sent by that Admin**, separately from the Admin's recipient inbox (`status=all/read/unread`).
- Existing `GET /api/pharmacist/notifications`, `GET /api/pharmacy-admin/notifications`, `GET /api/notifications/unread-count`, `PATCH /api/pharmacist/notifications/{id}/read`, `PATCH /api/pharmacy-admin/notifications/{id}/read`, and `PATCH /api/notifications/mark-all-read` are kept. The recipient inbox and unread count share the same recipient-specific query.
- Existing `PharmacyNotificationUserStates` table is **reused** for individual read states. A pharmacist marking a notification read does not update its global `PharmacyNotifications.IsRead` field or other pharmacists' state.
- Old notifications retain their original global read flags as fallback until a recipient explicitly reads them. Existing unscoped `All` records retain their **original global visibility** rather than being silently reassigned to a particular pharmacy.
- Added fields `PharmacyNotifications.PharmacyId` (nullable), `RecipientRole` (nullable) and an index. All existing values are preserved. Existing payment/Cashfree code is untouched.

## Swagger tests

Authorize using **Pharmacy Super Admin** JWT:

`POST /api/pharmacy-super-admin/notifications`

```json
{ "title": "Global test", "message": "Sent to all pharmacies", "recipientType": "All" }
```

To target one pharmacy, include `"pharmacyId": 1` (replace 1 with actual tenant ID). Branch/User targets support `branchId`/`userId`; the backend verifies their pharmacy.

Authorize using **Pharmacy Admin** JWT:

`POST /api/pharmacy-admin/notifications`

```json
{ "title": "Stock check", "message": "Please verify today's stock", "recipientType": "All" }
```

To target one pharmacist, use `"recipientType":"User","userId":5` with a real pharmacist ID from **that admin's pharmacy**. To target a branch, use `"recipientType":"Branch","branchId":2` with a real branch ID from that pharmacy. Attempt another pharmacy's ID: the request must be rejected with HTTP 400. Check sent messages with `GET /api/pharmacy-admin/notifications?status=sent`.

Authorize using a **Pharmacist** JWT from the target pharmacy and call:

1. `GET /api/pharmacist/notifications?status=all&page=1&pageSize=20`
2. `GET /api/notifications/unread-count`
3. `PATCH /api/pharmacist/notifications/{id}/read` with an ID visible in step 1
4. Re-run step 1/2. The notification should become read for that pharmacist only.
5. Log in as a **different pharmacist in the same audience** and confirm that their notification is still unread. Also confirm a pharmacist in an unrelated pharmacy **cannot see** an Admin-sent notification.
6. `PATCH /api/notifications/mark-all-read` changes only that logged-in recipient's states.

## Database safety and deployment

- Migration: `20261127100000_ScopePharmacyNotifications` is **add-only on upgrade**: adds two nullable columns and one index. No `UPDATE`, `DELETE`, `TRUNCATE`, table replacement, or old-value backfill. Its `Down` deliberately refuses to drop columns to avoid losing newly created scope information.
- The project already runs `Database.MigrateAsync()` when ASP.NET's environment is `Development`. Back up the database **before starting the updated API** and verify which connection string it uses. In other environments apply migrations through your regular controlled migration process.
- The user-state table is created by the **existing** `20261112120000_AddPharmacyNotificationRecipientState` migration. Verify it was applied before testing notifications. The new migration does not recreate or clear it.
- The ZIP includes backend source only: a React frontend integration change may still be necessary if the screen does not consume the JSON `notifications` list or uses an incorrect route.
- No database was connected or modified while preparing this ZIP. Automated `dotnet build` and real Swagger/integration tests could **not** run here because the .NET SDK/runtime are unavailable. Do these tests in your .NET 8 environment before deployment.
- Pre-existing Super Admin inbox "mark as read" endpoints still maintain their legacy global flag for compatibility. Use the Pharmacy Admin/Pharmacist recipient endpoints for individual read state. Legacy global messages are not automatically reassigned to a single tenant.
