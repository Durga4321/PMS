using AuthDemo.Data;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AuthDemo.Migrations;

[DbContext(typeof(AppDbContext))]
[Migration("20261123120000_AddPharmacySubscriptionPlans")]
public sealed class AddPharmacySubscriptionPlans : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "PharmacySubscriptionPlans",
            columns: table => new
            {
                Id = table.Column<int>(type: "int", nullable: false)
                    .Annotation("SqlServer:Identity", "1, 1"),
                Code = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false),
                Name = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                AmountPaise = table.Column<int>(type: "int", nullable: true),
                BillingIntervalMonths = table.Column<int>(type: "int", nullable: false),
                BranchLimit = table.Column<int>(type: "int", nullable: true),
                IsPublished = table.Column<bool>(type: "bit", nullable: false)
            },
            constraints: table => table.PrimaryKey("PK_PharmacySubscriptionPlans", plan => plan.Id));

        migrationBuilder.CreateIndex(
            name: "IX_PharmacySubscriptionPlans_Code",
            table: "PharmacySubscriptionPlans",
            column: "Code",
            unique: true);

        migrationBuilder.InsertData(
            table: "PharmacySubscriptionPlans",
            columns: new[] { "Id", "Code", "Name", "BillingIntervalMonths", "BranchLimit", "IsPublished" },
            columnTypes: new[] { "int", "nvarchar(32)", "nvarchar(100)", "int", "int", "bit" },
            values: new object[,]
            {
                { 1, "basic", "Basic", 1, 1, true },
                { 2, "professional", "Professional", 1, 3, true },
                { 3, "enterprise", "Enterprise", 1, null, true }
            });
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable("PharmacySubscriptionPlans");
    }
}
