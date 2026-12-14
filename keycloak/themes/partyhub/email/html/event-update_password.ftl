<#ftl output_format="HTML" auto_esc=true>
<#-- Dates in the recipient's language (the HTML part otherwise renders them in English). -->
<#setting locale=locale.toLanguageTag()>
<#-- Sent by Keycloak's "email" event listener after every password change, including resets. -->
<html lang="${locale.toLanguageTag()}" dir="${((properties.partyhubRtl!'')?split(',')?seq_contains(locale.language))?then('rtl','ltr')}">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <style>
        body { font-family: Montserrat, 'Segoe UI', sans-serif; margin: 0; padding: 0; background: #f4f2fa; }
        .container { max-width: 560px; margin: 32px auto; background: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 8px 30px rgba(26, 16, 64, 0.12); }
        .header { background: #1a1040; padding: 28px 32px; }
        .brand { color: #ffffff; font-size: 22px; font-weight: 700; margin: 0; }
        .brand span { color: #ff2e63; }
        .header h1 { color: #ffffff; font-size: 20px; margin: 12px 0 0; font-weight: 600; }
        .body-content { padding: 28px 32px; color: #241c3d; font-size: 15px; line-height: 1.6; }
        .details { background: #f4f2fa; border-radius: 10px; padding: 12px 16px; margin: 16px 0; font-size: 14px; }
        .details td { padding-block: 2px; padding-inline: 0 12px; }
        .warning { border-inline-start: 4px solid #ff2e63; padding-inline-start: 12px; }
        .actions { text-align: center; margin: 24px 0; }
        .btn { display: inline-block; padding: 13px 28px; background: #ff2e63; color: #ffffff !important; text-decoration: none; border-radius: 10px; font-weight: 600; }
        .muted { color: #6b6385; font-size: 13px; }
        .footer { padding: 18px 32px; background: #f9f8fc; text-align: center; font-size: 12px; color: #8a83a3; }
    </style>
</head>
<body>
<div class="container">
    <div class="header">
        <p class="brand">Party<span>Hub</span></p>
        <h1>${msg("partyHubEmailPasswordChangedTitle")}</h1>
    </div>
    <div class="body-content">
        <p><strong>${msg("partyHubEmailPasswordChangedGreeting", (user.firstName)!user.username)}</strong></p>
        <p>${msg("partyHubEmailPasswordChangedIntro")}</p>
        <table class="details">
            <tr><td>${msg("partyHubEmailPasswordChangedWhen")}</td><td>${event.date?datetime}</td></tr>
            <tr><td>${msg("partyHubEmailPasswordChangedFrom")}</td><td><bdi>${msg("partyHubEmailPasswordChangedIp", event.ipAddress)}</bdi></td></tr>
        </table>
        <p>${msg("partyHubEmailPasswordChangedOk")}</p>
        <p class="warning">${msg("partyHubEmailPasswordChangedWarning")}</p>
        <div class="actions">
            <a href="${properties.partyhubResetUrl}" class="btn">${msg("partyHubEmailPasswordChangedButton")}</a>
        </div>
        <p class="muted">${msg("partyHubEmailHelp", properties.partyhubSupportEmail)}</p>
    </div>
    <div class="footer">
        <p>${msg("partyHubEmailSecurityNotice")}</p>
        <p>${msg("partyHubEmailNoPassword")}</p>
    </div>
</div>
</body>
</html>
