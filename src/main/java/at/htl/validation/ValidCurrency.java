package at.htl.validation;

import jakarta.validation.Constraint;
import jakarta.validation.Payload;
import java.lang.annotation.*;

/** An active ISO 4217 currency code in upper case (e.g. EUR, CHF, JPY). Null is allowed. */
@Target({ElementType.FIELD, ElementType.PARAMETER, ElementType.TYPE_USE, ElementType.RECORD_COMPONENT})
@Retention(RetentionPolicy.RUNTIME)
@Documented
@Constraint(validatedBy = ValidCurrencyValidator.class)
public @interface ValidCurrency {
    String message() default "Currency is not supported";
    Class<?>[] groups() default {};
    Class<? extends Payload>[] payload() default {};
}
