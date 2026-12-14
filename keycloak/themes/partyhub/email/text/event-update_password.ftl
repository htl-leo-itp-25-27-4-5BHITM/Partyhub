<#ftl output_format="plainText">
<#-- Dates in the recipient's language (the HTML part otherwise renders them in English). -->
<#setting locale=locale.toLanguageTag()>
${msg("partyHubEmailPasswordChangedTitle")}

${msg("partyHubEmailPasswordChangedGreeting", (user.firstName)!user.username)}

${msg("partyHubEmailPasswordChangedIntro")}

${msg("partyHubEmailPasswordChangedWhenLine", event.date?datetime)}
${msg("partyHubEmailPasswordChangedFromLine", event.ipAddress)}

${msg("partyHubEmailPasswordChangedOk")}

${msg("partyHubEmailPasswordChangedWarningLink")}
${properties.partyhubResetUrl}

${msg("partyHubEmailHelp", properties.partyhubSupportEmail)}

---
${msg("partyHubEmailSecurityNotice")}
${msg("partyHubEmailNoPassword")}
