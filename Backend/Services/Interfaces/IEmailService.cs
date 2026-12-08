namespace AuthDemo.Services.Interfaces;

public interface IEmailService
{
    Task SendPharmacySubscriptionPaymentLinkAsync(
        string recipientEmail, string recipientName, string paymentUrl);

    Task SendPharmacySubscriptionInvitationAsync(
        string recipientEmail, string recipientName, string inviteUrl);

    Task SendPasswordResetOtpAsync(
        string recipientEmail,
        string recipientName,
        string otp);

    Task SendPharmacyAdminWelcomeEmailAsync(
        string recipientEmail,
        string recipientName,
        string temporaryPassword,
        string loginUrl);
    Task SendPharmacistWelcomeEmailAsync(
        string recipientEmail,
        string recipientName,
        string temporaryPassword,
        string loginUrl);

    Task SendDemoVideoEmailAsync(
        string recipientEmail,
        string recipientName,
        string pharmacyName,
        string videoUrl);
}