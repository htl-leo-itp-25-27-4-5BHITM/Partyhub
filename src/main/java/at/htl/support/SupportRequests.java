package at.htl.support;

import at.htl.validation.NoHtml;
import at.htl.validation.StrictTextDeserializer;
import at.htl.validation.TextInput;
import com.fasterxml.jackson.databind.annotation.JsonDeserialize;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** Request bodies of the support endpoints. Text is trimmed by the service before it is stored. */
public final class SupportRequests {

    private SupportRequests() {
    }

    public record NewTicket(
            @NotNull(message = "category is required")
            SupportCategory category,

            @NotBlank(message = "subject is required")
            @Size(max = 120, message = "subject must be at most 120 characters")
            @TextInput(message = "subject contains unsupported control characters")
            @NoHtml(message = "subject must not contain HTML")
            @JsonDeserialize(using = StrictTextDeserializer.class)
            String subject,

            @NotBlank(message = "message is required")
            @Size(max = 2000, message = "message must be at most 2000 characters")
            @TextInput(multiline = true, message = "message contains unsupported control characters")
            @NoHtml(message = "message must not contain HTML")
            @JsonDeserialize(using = StrictTextDeserializer.class)
            String message) {}

    public record NewMessage(
            @NotBlank(message = "message is required")
            @Size(max = 2000, message = "message must be at most 2000 characters")
            @TextInput(multiline = true, message = "message contains unsupported control characters")
            @NoHtml(message = "message must not contain HTML")
            @JsonDeserialize(using = StrictTextDeserializer.class)
            String message) {}

    /** What an admin may set directly; ANSWERED only follows from a reply. */
    public enum StatusChoice { IN_PROGRESS, CLOSED, OPEN }

    public record StatusChange(@NotNull(message = "status is required") StatusChoice status) {}
}
