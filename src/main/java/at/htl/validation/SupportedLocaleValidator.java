package at.htl.validation;

import at.htl.i18n.LocaleRegistry;
import jakarta.inject.Inject;
import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;

public class SupportedLocaleValidator implements ConstraintValidator<SupportedLocale, String> {

    @Inject
    LocaleRegistry registry;

    @Override
    public boolean isValid(String value, ConstraintValidatorContext context) {
        return value == null || registry.isComplete(value);
    }
}
