package at.htl.report;

import at.htl.validation.StrictLongDeserializer;
import at.htl.validation.StrictTextDeserializer;
import at.htl.validation.TextInput;
import com.fasterxml.jackson.databind.annotation.JsonDeserialize;
import jakarta.validation.Constraint;
import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;
import jakarta.validation.Payload;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/** A user's report. The category must fit the target type; "Other" needs an explanation. */
@ReportRequest.Consistent
public record ReportRequest(
        @NotNull(message = "targetType is required")
        ReportTargetType targetType,

        @NotNull(message = "targetId is required")
        @Positive(message = "targetId must be positive")
        @JsonDeserialize(using = StrictLongDeserializer.class)
        Long targetId,

        @NotNull(message = "category is required")
        ReportCategory category,

        @Size(max = 500, message = "text must be at most 500 characters")
        @TextInput(multiline = true, message = "text contains unsupported control characters")
        @JsonDeserialize(using = StrictTextDeserializer.class)
        String text) {

    /** The explanation without surrounding whitespace; null when blank. */
    public String trimmedText() {
        return text == null || text.isBlank() ? null : text.strip();
    }

    @Target(ElementType.TYPE)
    @Retention(RetentionPolicy.RUNTIME)
    @Constraint(validatedBy = ConsistentValidator.class)
    public @interface Consistent {
        String message() default "category must fit the target type, and \"Other\" needs a text";
        Class<?>[] groups() default {};
        Class<? extends Payload>[] payload() default {};
    }

    public static class ConsistentValidator implements ConstraintValidator<Consistent, ReportRequest> {
        @Override
        public boolean isValid(ReportRequest request, ConstraintValidatorContext context) {
            if (request == null || request.category() == null || request.targetType() == null) {
                return true; // reported by @NotNull
            }
            return request.category().fits(request.targetType())
                    && (!request.category().requiresText() || request.trimmedText() != null);
        }
    }
}
