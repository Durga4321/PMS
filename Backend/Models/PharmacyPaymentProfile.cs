using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace AuthDemo.Models;

// PharmacyId zero identifies the separate platform profile.
public sealed class PharmacyPaymentProfile
{
    [Key, DatabaseGenerated(DatabaseGeneratedOption.None)]
    public int PharmacyId { get; set; }
    [MaxLength(160)] public string? AccountHolder { get; set; }
    [MaxLength(120)] public string? BankName { get; set; }
    [MaxLength(11)] public string? Ifsc { get; set; }
    [MaxLength(120)] public string? BranchCity { get; set; }
    [MaxLength(100)] public string? UpiVpa { get; set; }
    [MaxLength(256)] public string? EncryptedAccountNumber { get; set; }
    [MaxLength(4)] public string? AccountLastFour { get; set; }
    [MaxLength(120)] public string? PlatformAppId { get; set; }
    [MaxLength(20)] public string? PlatformEnvironment { get; set; }
    public string? EncryptedPlatformSecret { get; set; }
    public DateTime UpdatedAt { get; set; }
}
