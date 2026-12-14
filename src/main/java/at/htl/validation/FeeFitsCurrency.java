package at.htl.validation;

import jakarta.validation.Constraint;
import jakarta.validation.Payload;
import java.lang.annotation.*;

/**
 * Class-level check of a party fee against its currency: the fee may not have more fraction
 * digits than the currency allows (none for JPY, two for EUR). Reported on the `fee` field.
 */
@Target(ElementType.TYPE)
@Retention(RetentionPolicy.RUNTIME)
@Documented
@Constraint(validatedBy = FeeFitsCurrencyValidator.class)
public @interface FeeFitsCurrency {
    String message() default "Fee has more decimals than the currency allows";
    Class<?>[] groups() default {};
    Class<? extends Payload>[] payload() default {};
}
