using System;
using AuthDemo.Data;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace AuthDemo.Migrations;

[DbContext(typeof(AppDbContext))]
[Migration("20261210153000_AddSubscriptionOutboxAndGatewayVersion")]
public sealed class AddSubscriptionOutboxAndGatewayVersion : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<int>(
            name: "GatewaySettingsId",
            table: "PharmacySubscriptionRequests",
            type: "int",
            nullable: true);

        migrationBuilder.CreateTable(
            name: "PharmacySubscriptionEmailOutboxes",
            columns: table => new
            {
                Id = table.Column<int>(type: "int", nullable: false)
                    .Annotation("SqlServer:Identity", "1, 1"),
                SubscriptionRequestId = table.Column<int>(type: "int", nullable: false),
                RecipientEmail = table.Column<string>(type: "nvarchar(256)", maxLength: 256, nullable: false),
                RecipientName = table.Column<string>(type: "nvarchar(150)", maxLength: 150, nullable: false),
                PharmacyName = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                EncryptedTemporaryPassword = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: false),
                LoginUrl = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: false),
                Status = table.Column<string>(type: "nvarchar(16)", maxLength: 16, nullable: false),
                AttemptCount = table.Column<int>(type: "int", nullable: false),
                LastError = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                NextAttemptAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                SentAt = table.Column<DateTime>(type: "datetime2", nullable: true)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_PharmacySubscriptionEmailOutboxes", x => x.Id);
            });

        migrationBuilder.CreateIndex(
            name: "IX_PharmacySubscriptionEmailOutboxes_Status_NextAttemptAt",
            table: "PharmacySubscriptionEmailOutboxes",
            columns: new[] { "Status", "NextAttemptAt" });

        migrationBuilder.CreateIndex(
            name: "IX_PharmacySubscriptionEmailOutboxes_SubscriptionRequestId",
            table: "PharmacySubscriptionEmailOutboxes",
            column: "SubscriptionRequestId");
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(name: "PharmacySubscriptionEmailOutboxes");
        migrationBuilder.DropColumn(name: "GatewaySettingsId", table: "PharmacySubscriptionRequests");
    }
}
