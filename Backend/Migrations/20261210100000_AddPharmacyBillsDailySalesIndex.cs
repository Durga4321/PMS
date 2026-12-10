using AuthDemo.Data;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace AuthDemo.Migrations;

[DbContext(typeof(AppDbContext))]
[Migration("20261210100000_AddPharmacyBillsDailySalesIndex")]
public sealed class AddPharmacyBillsDailySalesIndex : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AlterColumn<string>(
            name: "PaymentStatus",
            table: "PharmacyBills",
            type: "nvarchar(32)",
            maxLength: 32,
            nullable: false,
            oldClrType: typeof(string),
            oldType: "nvarchar(max)");

        migrationBuilder.CreateIndex(
            name: "IX_PharmacyBills_PharmacyId_BranchId_PaymentStatus_BillDate",
            table: "PharmacyBills",
            columns: new[] { "PharmacyId", "BranchId", "PaymentStatus", "BillDate" });
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropIndex(
            name: "IX_PharmacyBills_PharmacyId_BranchId_PaymentStatus_BillDate",
            table: "PharmacyBills");

        migrationBuilder.AlterColumn<string>(
            name: "PaymentStatus",
            table: "PharmacyBills",
            type: "nvarchar(max)",
            nullable: false,
            oldClrType: typeof(string),
            oldType: "nvarchar(32)",
            oldMaxLength: 32);
    }
}
