using AuthDemo.Data;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AuthDemo.Migrations;

[DbContext(typeof(AppDbContext))]
[Migration("20261127120000_AddPermissionTemplatesAndRefunds")]
public sealed class AddPermissionTemplatesAndRefunds : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "PharmacistPermissionTemplates",
            columns: table => new
            {
                Id = table.Column<int>(type: "int", nullable: false).Annotation("SqlServer:Identity", "1, 1"),
                PharmacyId = table.Column<int>(type: "int", nullable: false),
                Name = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                Description = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                PermissionsJson = table.Column<string>(type: "nvarchar(max)", nullable: false),
                CreatedByUserId = table.Column<int>(type: "int", nullable: false),
                UpdatedAt = table.Column<DateTime>(type: "datetime2", nullable: false)
            },
            constraints: table => table.PrimaryKey("PK_PharmacistPermissionTemplates", x => x.Id));

        migrationBuilder.CreateTable(
            name: "PharmacyPaymentRefunds",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                PaymentId = table.Column<int>(type: "int", nullable: false),
                PharmacyId = table.Column<int>(type: "int", nullable: false),
                BranchId = table.Column<int>(type: "int", nullable: false),
                BillId = table.Column<int>(type: "int", nullable: false),
                RequestedByUserId = table.Column<int>(type: "int", nullable: false),
                RequestKey = table.Column<string>(type: "nvarchar(128)", maxLength: 128, nullable: false),
                Amount = table.Column<decimal>(type: "decimal(18,2)", precision: 18, scale: 2, nullable: false),
                Reason = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: false),
                Status = table.Column<string>(type: "nvarchar(16)", maxLength: 16, nullable: false),
                GatewaySettingsId = table.Column<int>(type: "int", nullable: true),
                CashfreeLinkId = table.Column<string>(type: "nvarchar(128)", maxLength: 128, nullable: true),
                MerchantIdentityHash = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: true),
                CashfreeOrderId = table.Column<string>(type: "nvarchar(128)", maxLength: 128, nullable: true),
                ProviderStatus = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: true),
                LastIssue = table.Column<string>(type: "nvarchar(160)", maxLength: 160, nullable: true),
                CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                CompletedAt = table.Column<DateTime>(type: "datetime2", nullable: true),
                NextCheckAt = table.Column<DateTime>(type: "datetime2", nullable: true)
            },
            constraints: table => table.PrimaryKey("PK_PharmacyPaymentRefunds", x => x.Id));

        migrationBuilder.CreateIndex(
            name: "IX_PharmacistPermissionTemplates_PharmacyId_Name",
            table: "PharmacistPermissionTemplates",
            columns: new[] { "PharmacyId", "Name" },
            unique: true);

        migrationBuilder.CreateIndex(
            name: "IX_PharmacyPaymentRefunds_PaymentId_RequestKey",
            table: "PharmacyPaymentRefunds",
            columns: new[] { "PaymentId", "RequestKey" },
            unique: true);

        migrationBuilder.CreateIndex(
            name: "IX_PharmacyPaymentRefunds_NextCheckAt",
            table: "PharmacyPaymentRefunds",
            column: "NextCheckAt");
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        throw new NotSupportedException("Rolling back this migration would erase permission templates and refund history.");
    }
}
