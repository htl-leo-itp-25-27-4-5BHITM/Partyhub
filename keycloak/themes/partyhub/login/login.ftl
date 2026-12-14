<#ftl output_format="HTML" auto_esc=true>
<#import "template.ftl" as layout>
<@layout.registrationLayout displayMessage=true; section>
    <#if section = "header">
        <link rel="preconnect" href="https://fonts.googleapis.com">
        <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
        <link href="https://fonts.googleapis.com/css2?family=Luckiest+Guy&family=Montserrat:wght@400;500;600;700&display=swap" rel="stylesheet">
    <#elseif section = "form">
        <div class="brand-header">
            <h1>PartyHub</h1>
            <p class="brand-tagline">${msg("partyHubTagline")}</p>
            <p class="brand-subtitle">${msg("loginTitle",(realm.displayName!""))}</p>
        </div>

        <div id="kc-form">
            <div id="kc-form-wrapper">
                <form id="kc-form-login" action="${url.loginAction}" method="post">
                    <#-- On re-authentication (e.g. changing the password or e-mail) Keycloak already
                         knows the user and only asks for the current password. -->
                    <#if !usernameHidden??>
                    <input type="text" id="username" name="username"
                           value="${(login.username!'')}"
                           placeholder="${msg("usernameOrEmail")}"
                           autofocus autocomplete="username"
                           minlength="1" maxlength="255" required />
                    </#if>

                    <div class="password-wrapper">
                        <input type="password" id="password" name="password"
                               placeholder="${msg("password")}"
                               autocomplete="current-password"
                               <#if usernameHidden??>autofocus</#if>
                               minlength="1" maxlength="255" required />
                    </div>

                    <input type="submit" name="login" id="kc-login" value="${msg("doLogIn")}" />

                    <#if realm.resetPasswordAllowed>
                    <div id="kc-form-options">
                        <a href="${url.loginResetCredentialsUrl}">${msg("doForgotPassword")}</a>
                    </div>
                    </#if>
                </form>
                <#if (client.clientId!'') == "frontend" && !usernameHidden?? && !registrationDisabled?? && !isAppInitiatedAction?? && social.providers??>
                    <#list social.providers as provider>
                        <#if provider.alias == "google">
                            <div class="ph-social-login ph-social-login--with-divider">
                                <div class="ph-sign-in-divider"><span>${msg("partyHubSignInOr")}</span></div>
                                <a id="social-google" href="${provider.loginUrl}">
                                    <img src="${url.resourcesPath}/images/google-mark.png" width="20" height="20" alt="" />
                                    <span>${msg("partyHubGoogleSignIn")}</span>
                                </a>
                            </div>
                        </#if>
                    </#list>
                </#if>
            </div>
        </div>

        <#if realm.password && realm.registrationAllowed && !registrationDisabled??>
        <div id="kc-registration">
            <span>${msg("noAccount")}</span>
            <a href="${url.registrationUrl}">${msg("doRegister")}</a>
        </div>
        </#if>
    </#if>
</@layout.registrationLayout>
