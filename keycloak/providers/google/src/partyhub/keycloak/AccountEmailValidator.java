package partyhub.keycloak;

import org.keycloak.models.UserModel;
import org.keycloak.provider.ConfiguredProvider;
import org.keycloak.provider.ProviderConfigProperty;
import org.keycloak.userprofile.UserProfileAttributeValidationContext;
import org.keycloak.userprofile.UserProfileContext;
import org.keycloak.validate.SimpleValidator;
import org.keycloak.validate.ValidationContext;
import org.keycloak.validate.ValidationError;
import org.keycloak.validate.ValidatorConfig;

import java.util.List;

/** Existing addresses change through PartyHub's confirmation flow or an administrator. */
public final class AccountEmailValidator implements SimpleValidator, ConfiguredProvider {
    @Override
    public String getId() {
        return "partyhub-confirmed-email";
    }

    @Override
    public ValidationContext validate(Object input, String inputHint, ValidationContext context, ValidatorConfig config) {
        var attribute = UserProfileAttributeValidationContext.from(context).getAttributeContext();
        UserModel user = attribute.getUser();
        // Registration (including first broker login) supplies the initial address.
        if (user == null || user.getEmail() == null || attribute.getContext() == UserProfileContext.USER_API) {
            return context;
        }
        if (!List.of(user.getEmail()).equals(input)) {
            context.addError(new ValidationError(getId(), inputHint, "error-user-attribute-read-only"));
        }
        return context;
    }

    @Override
    public String getHelpText() {
        return "Keep existing email addresses read-only outside the PartyHub confirmation flow.";
    }

    @Override
    public List<ProviderConfigProperty> getConfigProperties() {
        return List.of();
    }
}
