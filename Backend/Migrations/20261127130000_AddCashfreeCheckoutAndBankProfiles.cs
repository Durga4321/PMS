using AuthDemo.Data;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace AuthDemo.Migrations;

[DbContext(typeof(AppDbContext))]
[Migration("20261127130000_AddCashfreeCheckoutAndBankProfiles")]
public sealed class AddCashfreeCheckoutAndBankProfiles : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<string>("CashfreeOrderId", "PharmacyGatewayAttempts",
            type: "nvarchar(100)", maxLength: 100, nullable: true);
        migrationBuilder.CreateIndex("IX_PharmacyGatewayAttempts_CashfreeOrderId",
            "PharmacyGatewayAttempts", "CashfreeOrderId", unique: true, filter: "[CashfreeOrderId] IS NOT NULL");
        migrationBuilder.AddColumn<bool>("CreditCardEnabled", "BranchGatewaySettings", type: "bit", nullable: true);
        migrationBuilder.AddColumn<bool>("DebitCardEnabled", "BranchGatewaySettings", type: "bit", nullable: true);
        migrationBuilder.AddColumn<bool>("NetBankingEnabled", "BranchGatewaySettings", type: "bit", nullable: false, defaultValue: false);

        migrationBuilder.CreateTable(
            name: "PharmacyPaymentProfiles",
            columns: table => new
            {
                PharmacyId = table.Column<int>(type: "int", nullable: false),
                AccountHolder = table.Column<string>(type: "nvarchar(160)", maxLength: 160, nullable: true),
                BankName = table.Column<string>(type: "nvarchar(120)", maxLength: 120, nullable: true),
                Ifsc = table.Column<string>(type: "nvarchar(11)", maxLength: 11, nullable: true),
                BranchCity = table.Column<string>(type: "nvarchar(120)", maxLength: 120, nullable: true),
                UpiVpa = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                EncryptedAccountNumber = table.Column<string>(type: "nvarchar(256)", maxLength: 256, nullable: true),
                AccountLastFour = table.Column<string>(type: "nvarchar(4)", maxLength: 4, nullable: true),
                PlatformAppId = table.Column<string>(type: "nvarchar(120)", maxLength: 120, nullable: true),
                PlatformEnvironment = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: true),
                EncryptedPlatformSecret = table.Column<string>(type: "nvarchar(max)", nullable: true),
                UpdatedAt = table.Column<DateTime>(type: "datetime2", nullable: false)
            },
            constraints: table => table.PrimaryKey("PK_PharmacyPaymentProfiles", x => x.PharmacyId));
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        throw new NotSupportedException("Rolling back this migration would erase payment profile and Cashfree order references.");
    }
}
