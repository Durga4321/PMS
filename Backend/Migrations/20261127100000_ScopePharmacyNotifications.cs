using AuthDemo.Data;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AuthDemo.Migrations;

[DbContext(typeof(AppDbContext))]
[Migration("20261127100000_ScopePharmacyNotifications")]
public partial class ScopePharmacyNotifications : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        // Nullable fields preserve every existing notification and its original values.
        migrationBuilder.AddColumn<int>(name: "PharmacyId", table: "PharmacyNotifications",
            type: "int", nullable: true);
        migrationBuilder.AddColumn<string>(name: "RecipientRole", table: "PharmacyNotifications",
            type: "nvarchar(64)", maxLength: 64, nullable: true);
        migrationBuilder.CreateIndex(name: "IX_PharmacyNotifications_PharmacyId_RecipientType",
            table: "PharmacyNotifications", columns: new[] { "PharmacyId", "RecipientType" });
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        // Deliberately no destructive rollback: dropping these fields would erase
        // pharmacy scope metadata created after this migration.
        throw new NotSupportedException(
            "This data-preserving migration cannot be rolled back automatically.");
    }
}
