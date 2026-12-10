using System;
using AuthDemo.Data;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace AuthDemo.Migrations;

[DbContext(typeof(AppDbContext))]
[Migration("20261210110000_AddSystemBrandingLogo")]
public sealed class AddSystemBrandingLogo : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<string>(
            name: "LogoContentType",
            table: "PharmacySystemSettings",
            type: "nvarchar(64)",
            maxLength: 64,
            nullable: true);

        migrationBuilder.AddColumn<byte[]>(
            name: "LogoData",
            table: "PharmacySystemSettings",
            type: "varbinary(max)",
            nullable: true);

        migrationBuilder.AddColumn<string>(
            name: "LogoFileName",
            table: "PharmacySystemSettings",
            type: "nvarchar(255)",
            maxLength: 255,
            nullable: true);

        migrationBuilder.AddColumn<DateTime>(
            name: "LogoUpdatedAt",
            table: "PharmacySystemSettings",
            type: "datetime2",
            nullable: true);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(name: "LogoContentType", table: "PharmacySystemSettings");
        migrationBuilder.DropColumn(name: "LogoData", table: "PharmacySystemSettings");
        migrationBuilder.DropColumn(name: "LogoFileName", table: "PharmacySystemSettings");
        migrationBuilder.DropColumn(name: "LogoUpdatedAt", table: "PharmacySystemSettings");
    }
}
