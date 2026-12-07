using System;
using AuthDemo.Data;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace AuthDemo.Migrations;

[DbContext(typeof(AppDbContext))]
[Migration("20261124110000_AddPharmacySubscriptionPayments")]
public sealed class AddPharmacySubscriptionPayments : Migration
{
    private const string Table = "PharmacySubscriptionRequests";

    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<string>(
            name: "PaymentReference", table: Table, type: "nvarchar(40)", maxLength: 40, nullable: true);
        migrationBuilder.CreateIndex(
            name: "IX_PharmacySubscriptionRequests_PaymentReference", table: Table,
            column: "PaymentReference", unique: true, filter: "[PaymentReference] IS NOT NULL");

        migrationBuilder.AddColumn<string>(
            name: "RazorpayPaymentLinkId", table: Table, type: "nvarchar(100)", maxLength: 100, nullable: true);
        migrationBuilder.CreateIndex(
            name: "IX_PharmacySubscriptionRequests_RazorpayPaymentLinkId", table: Table,
            column: "RazorpayPaymentLinkId", unique: true, filter: "[RazorpayPaymentLinkId] IS NOT NULL");

        migrationBuilder.AddColumn<string>(
            name: "RazorpayPaymentId", table: Table, type: "nvarchar(100)", maxLength: 100, nullable: true);
        migrationBuilder.CreateIndex(
            name: "IX_PharmacySubscriptionRequests_RazorpayPaymentId", table: Table,
            column: "RazorpayPaymentId", unique: true, filter: "[RazorpayPaymentId] IS NOT NULL");

        migrationBuilder.AddColumn<DateTime>(
            name: "PaidAt", table: Table, type: "datetime2", nullable: true);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropIndex("IX_PharmacySubscriptionRequests_PaymentReference", Table);
        migrationBuilder.DropColumn("PaymentReference", Table);
        migrationBuilder.DropIndex("IX_PharmacySubscriptionRequests_RazorpayPaymentLinkId", Table);
        migrationBuilder.DropColumn("RazorpayPaymentLinkId", Table);
        migrationBuilder.DropIndex("IX_PharmacySubscriptionRequests_RazorpayPaymentId", Table);
        migrationBuilder.DropColumn("RazorpayPaymentId", Table);
        migrationBuilder.DropColumn("PaidAt", Table);
    }
}
