using System;
using AuthDemo.Data;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AuthDemo.Migrations;

[DbContext(typeof(AppDbContext))]
[Migration("20261124100000_AddPharmacySubscriptionRequests")]
public sealed class AddPharmacySubscriptionRequests : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "PharmacySubscriptionRequests",
            columns: table => new
            {
                Id = table.Column<int>(type: "int", nullable: false)
                    .Annotation("SqlServer:Identity", "1, 1"),
                PlanId = table.Column<int>(type: "int", nullable: false),
                PlanName = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                QuotedAmountPaise = table.Column<long>(type: "bigint", nullable: false),
                BillingIntervalMonths = table.Column<int>(type: "int", nullable: false),
                BranchLimit = table.Column<int>(type: "int", nullable: true),
                FullName = table.Column<string>(type: "nvarchar(150)", maxLength: 150, nullable: false),
                PharmacyName = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                Email = table.Column<string>(type: "nvarchar(256)", maxLength: 256, nullable: false),
                Phone = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                City = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                BranchCount = table.Column<int>(type: "int", nullable: true),
                Message = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: true),
                Status = table.Column<string>(type: "nvarchar(16)", maxLength: 16, nullable: false),
                CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                ReviewedByUserId = table.Column<int>(type: "int", nullable: true),
                ReviewedAt = table.Column<DateTime>(type: "datetime2", nullable: true),
                InvitationHash = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: true),
                InvitationExpiresAt = table.Column<DateTime>(type: "datetime2", nullable: true),
                AdminId = table.Column<int>(type: "int", nullable: true),
                PharmacyId = table.Column<int>(type: "int", nullable: true),
                ActivatedAt = table.Column<DateTime>(type: "datetime2", nullable: true),
                ExpiresAt = table.Column<DateTime>(type: "datetime2", nullable: true)
            },
            constraints: table => table.PrimaryKey("PK_PharmacySubscriptionRequests", request => request.Id));

        migrationBuilder.CreateIndex(
            name: "IX_PharmacySubscriptionRequests_AdminId",
            table: "PharmacySubscriptionRequests",
            column: "AdminId", unique: true, filter: "[AdminId] IS NOT NULL");

        migrationBuilder.CreateIndex(
            name: "IX_PharmacySubscriptionRequests_InvitationHash",
            table: "PharmacySubscriptionRequests",
            column: "InvitationHash", unique: true, filter: "[InvitationHash] IS NOT NULL");

        // Align untouched default plans with the public pricing screen.
        migrationBuilder.Sql("""
            UPDATE [PharmacySubscriptionPlans]
            SET [Name] = N'Starter Pharmacy', [AmountPaise] = 149900, [BranchLimit] = 1
            WHERE [Code] = N'basic' AND [Name] = N'Basic' AND [AmountPaise] IS NULL
                AND [BillingIntervalMonths] = 1 AND [IsPublished] = 1 AND [BranchLimit] = 1;

            UPDATE [PharmacySubscriptionPlans]
            SET [Name] = N'Professional Chain', [AmountPaise] = 399900, [BranchLimit] = 5
            WHERE [Code] = N'professional' AND [Name] = N'Professional' AND [AmountPaise] IS NULL
                AND [BillingIntervalMonths] = 1 AND [IsPublished] = 1 AND [BranchLimit] = 3;

            UPDATE [PharmacySubscriptionPlans]
            SET [Name] = N'Hospital Network', [AmountPaise] = 899900, [BranchLimit] = NULL
            WHERE [Code] = N'enterprise' AND [Name] = N'Enterprise' AND [AmountPaise] IS NULL
                AND [BillingIntervalMonths] = 1 AND [IsPublished] = 1 AND [BranchLimit] IS NULL;
            """);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable("PharmacySubscriptionRequests");

        migrationBuilder.Sql("""
            UPDATE [PharmacySubscriptionPlans]
            SET [Name] = N'Basic', [AmountPaise] = NULL, [BranchLimit] = 1
            WHERE [Code] = N'basic' AND [Name] = N'Starter Pharmacy' AND [AmountPaise] = 149900
                AND [BillingIntervalMonths] = 1 AND [IsPublished] = 1 AND [BranchLimit] = 1;

            UPDATE [PharmacySubscriptionPlans]
            SET [Name] = N'Professional', [AmountPaise] = NULL, [BranchLimit] = 3
            WHERE [Code] = N'professional' AND [Name] = N'Professional Chain' AND [AmountPaise] = 399900
                AND [BillingIntervalMonths] = 1 AND [IsPublished] = 1 AND [BranchLimit] = 5;

            UPDATE [PharmacySubscriptionPlans]
            SET [Name] = N'Enterprise', [AmountPaise] = NULL, [BranchLimit] = NULL
            WHERE [Code] = N'enterprise' AND [Name] = N'Hospital Network' AND [AmountPaise] = 899900
                AND [BillingIntervalMonths] = 1 AND [IsPublished] = 1 AND [BranchLimit] IS NULL;
            """);
    }
}
