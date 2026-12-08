using AuthDemo.Data;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace AuthDemo.Migrations;

[DbContext(typeof(AppDbContext))]
[Migration("20261126110000_AddCashfreePaymentLinks")]
public sealed class AddCashfreePaymentLinks : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<string>("CashfreePaymentLinkId", "PharmacySubscriptionRequests",
            type: "nvarchar(100)", maxLength: 100, nullable: true);
        migrationBuilder.AddColumn<string>("CashfreeLinkId", "PharmacyGatewayAttempts",
            type: "nvarchar(100)", maxLength: 100, nullable: true);
        migrationBuilder.CreateIndex("IX_PharmacyGatewayAttempts_CashfreeLinkId",
            "PharmacyGatewayAttempts", "CashfreeLinkId", unique: true, filter: "[CashfreeLinkId] IS NOT NULL");
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropIndex("IX_PharmacyGatewayAttempts_CashfreeLinkId", "PharmacyGatewayAttempts");
        migrationBuilder.DropColumn("CashfreeLinkId", "PharmacyGatewayAttempts");
        migrationBuilder.DropColumn("CashfreePaymentLinkId", "PharmacySubscriptionRequests");
    }
}
