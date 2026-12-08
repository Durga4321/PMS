using System.ComponentModel.DataAnnotations;
using Microsoft.EntityFrameworkCore;

namespace AuthDemo.Models;

[Index(nameof(PharmacyId), nameof(Name), IsUnique = true)]
public sealed class PharmacistPermissionTemplate
{
    public int Id { get; set; }
    public int PharmacyId { get; set; }
    [MaxLength(100)]
    public string Name { get; set; } = "";
    [MaxLength(500)]
    public string? Description { get; set; }
    public string PermissionsJson { get; set; } = "[]";
    public int CreatedByUserId { get; set; }
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}
