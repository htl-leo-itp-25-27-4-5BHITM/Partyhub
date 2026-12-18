package at.htl.validation;

import jakarta.validation.Constraint;
import jakarta.validation.Payload;
import java.lang.annotation.*;

/** A language code of a complete registry language (e.g. "de", "zh-Hans"). Null means "Automatic". */
@Target({ElementType.FIELD, ElementType.PARAMETER, ElementType.TYPE_USE, ElementType.RECORD_COMPONENT})
@Retention(RetentionPolicy.RUNTIME)
@Documented
@Constraint(validatedBy = SupportedLocaleValidator.class)
public @interface SupportedLocale {
    /** ISO 639 special values mul and und are only meaningful for user-written content. */
    boolean contentLanguage() default false;
    String message() default "Language is not supported";
    Class<?>[] groups() default {};
    Class<? extends Payload>[] payload() default {};
}
