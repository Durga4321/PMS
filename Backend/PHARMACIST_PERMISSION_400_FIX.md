# Pharmacist sidebar permission 400 fix

## Root cause
`PUT /api/pharmacy-admin/pharmacists/{id}/permissions` validates module names using `PermissionModules.Pharmacist`. The list lacked `Notifications`. The UI label `Bills & Payments` differed from the stored canonical module `Bills`.

## Changed code
- `RolesandPermissions/PermissionModules.cs`: Add `Notifications` to the aggregate, Pharmacy Admin and Pharmacist lists without removing existing modules.
- `Helpers/PharmacyPermissionChecker.cs`: Normalize `Bills & Payments` to `Bills`, and `notification(s)` to `Notifications`.
- `Controllers/PharmacistAdminController.cs`: Normalize submitted module names before validation and saving and safely reject null entries.
- `Models/PharmacyPermissionSeeder.cs`: Keep canonical module normalization aligned.

## Data safety
No existing table, migration, user, notification or permission row was removed or rewritten by this ZIP edit. The package only changes C# source and adds this note. Existing permission values are not deliberately reset. Saving new permissions through the normal API will persist the requested changes.

## Test
1. Back up your database and build/restart the backend.
2. Authorize Swagger with a Pharmacy Admin token that has `Users` -> `Edit`.
3. GET `/api/pharmacy-admin/pharmacists/{id}/permissions` and verify `Notifications` is listed.
4. PUT `/api/pharmacy-admin/pharmacists/{id}/permissions` using your current JSON array, with a `Notifications` item. `Bills & Payments` may be sent and will be stored as `Bills`.
5. GET again to verify flags were retained.

### If the response is now 403
The existing controller intentionally prevents Pharmacy Admin from granting a pharmacist a permission the Admin does not hold. A Pharmacy Super Admin must explicitly grant that Admin the `Notifications` module permission through `PUT /api/pharmacy-super-admin/admins/{id}/permissions` first. Do not bypass this check.

### Deployment
This source change does not require a new EF migration or SQL script. Rebuild and restart the backend you actually call through Swagger/ngrok; the old running process will still reject `Notifications`.
