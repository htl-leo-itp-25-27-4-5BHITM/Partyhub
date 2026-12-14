package at.htl.moderation;

import at.htl.report.ReportCategory;
import at.htl.validation.StrictIntDeserializer;
import at.htl.validation.StrictTextDeserializer;
import at.htl.validation.TextInput;
import com.fasterxml.jackson.databind.annotation.JsonDeserialize;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** Request bodies of the moderation endpoints. Categories are checked against the target type by the service. */
public final class ModerationRequests {

    private ModerationRequests() {
    }

    public record Suspend(
            @NotNull(message = "duration is required") SuspensionDuration duration,
            @JsonDeserialize(using = StrictIntDeserializer.class) Integer customAmount,
            SuspensionLength.Unit customUnit,
            @NotNull(message = "category is required") ReportCategory category,
            @Size(max = 500, message = "userMessage must be at most 500 characters")
            @TextInput(multiline = true, message = "userMessage contains unsupported control characters")
            @JsonDeserialize(using = StrictTextDeserializer.class) String userMessage,
            @Size(max = 1000, message = "internalNote must be at most 1000 characters")
            @TextInput(multiline = true, message = "internalNote contains unsupported control characters")
            @JsonDeserialize(using = StrictTextDeserializer.class) String internalNote) {

        /** Rejects a custom amount or unit that does not fit the duration. */
        SuspensionLength length() {
            return new SuspensionLength(duration, customAmount, customUnit);
        }
    }

    public record ChangeSuspension(
            @NotNull(message = "duration is required") SuspensionDuration duration,
            @JsonDeserialize(using = StrictIntDeserializer.class) Integer customAmount,
            SuspensionLength.Unit customUnit,
            @Size(max = 1000, message = "internalNote must be at most 1000 characters")
            @TextInput(multiline = true, message = "internalNote contains unsupported control characters")
            @JsonDeserialize(using = StrictTextDeserializer.class) String internalNote) {

        SuspensionLength length() {
            return new SuspensionLength(duration, customAmount, customUnit);
        }
    }

    public record Lift(
            @Size(max = 1000, message = "internalNote must be at most 1000 characters")
            @TextInput(multiline = true, message = "internalNote contains unsupported control characters")
            @JsonDeserialize(using = StrictTextDeserializer.class) String internalNote) {}

    public record CancelParty(
            @NotNull(message = "category is required") ReportCategory category,
            @Size(max = 500, message = "userMessage must be at most 500 characters")
            @TextInput(multiline = true, message = "userMessage contains unsupported control characters")
            @JsonDeserialize(using = StrictTextDeserializer.class) String userMessage,
            @Size(max = 1000, message = "internalNote must be at most 1000 characters")
            @TextInput(multiline = true, message = "internalNote contains unsupported control characters")
            @JsonDeserialize(using = StrictTextDeserializer.class) String internalNote) {}

    public record RemoveMedia(
            @NotNull(message = "category is required") ReportCategory category,
            @Size(max = 1000, message = "internalNote must be at most 1000 characters")
            @TextInput(multiline = true, message = "internalNote contains unsupported control characters")
            @JsonDeserialize(using = StrictTextDeserializer.class) String internalNote) {}

    /** Blank optional text counts as absent. */
    static String clean(String value) {
        return value == null || value.isBlank() ? null : value.strip();
    }
}
