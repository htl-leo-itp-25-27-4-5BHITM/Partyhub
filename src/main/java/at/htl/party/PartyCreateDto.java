package at.htl.party;

import at.htl.validation.TextInput;
import at.htl.validation.Website;
import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.databind.annotation.JsonDeserialize;
import at.htl.validation.StrictIntDeserializer;
import at.htl.validation.ValidPartyName;
import com.fasterxml.jackson.annotation.JsonFormat;
import jakarta.validation.constraints.*;
import java.time.LocalDateTime;
import java.util.List;

@at.htl.validation.FeeFitsCurrency(message = "Fee has more decimals than the currency allows")
public record PartyCreateDto(
        @NotBlank(message = "Title is required")
        @Size(min = 2, max = 100, message = "Title must be 2-100 characters")
        @ValidPartyName
        @TextInput
        @com.fasterxml.jackson.databind.annotation.JsonDeserialize(using=at.htl.validation.StrictTextDeserializer.class)
        String title,

        @Size(max = 2000, message = "Description must be under 2000 characters")
        @TextInput(multiline=true)
        @com.fasterxml.jackson.databind.annotation.JsonDeserialize(using=at.htl.validation.StrictTextDeserializer.class)
        String description,

        /** Omission preserves an existing value. Use und to explicitly remove the label. */
        @at.htl.validation.SupportedLocale(contentLanguage = true)
        @JsonDeserialize(using = at.htl.validation.StrictTextDeserializer.class)
        String contentLanguage,

        @DecimalMin(value = "0.0", message = "Fee must be positive")
        @DecimalMax(value = "99999.99", message = "Fee is too high")
        @JsonDeserialize(using=at.htl.validation.StrictDoubleDeserializer.class)
        Double fee,

        /** ISO 4217 code of the fee. Optional: create stores EUR, update keeps the stored currency. */
        @at.htl.validation.ValidCurrency(message = "Currency is not supported")
        @com.fasterxml.jackson.databind.annotation.JsonDeserialize(using=at.htl.validation.StrictTextDeserializer.class)
        String feeCurrency,

        // Required on create and update: an update without a start time would clear it.
        @NotNull(message = "Start time is required")
        @JsonFormat(pattern = "yyyy-MM-dd'T'HH:mm:ss")
        LocalDateTime time_start,

        @JsonFormat(pattern = "yyyy-MM-dd'T'HH:mm:ss")
        LocalDateTime time_end,

        @Min(value = 1, message = "At least 1 person required")
        @Max(value = 10000, message = "Maximum 10000 people allowed")
        @JsonDeserialize(using=StrictIntDeserializer.class)
        Integer max_people,

        @Min(value = 0, message = "Minimum age is 0")
        @Max(value = 150, message = "Maximum age is 150")
        @JsonDeserialize(using=StrictIntDeserializer.class)
        Integer min_age,

        @Min(value = 0, message = "Minimum age is 0")
        @Max(value = 150, message = "Maximum age is 150")
        @JsonDeserialize(using=StrictIntDeserializer.class)
        Integer max_age,

        @Size(max = 500, message = "Website URL too long")
        @Website
        @com.fasterxml.jackson.databind.annotation.JsonDeserialize(using=at.htl.validation.StrictTextDeserializer.class)
        String website,

        @NotNull(message = "Location coordinates are required")
        @DecimalMin("-90") @DecimalMax("90")
        @JsonDeserialize(using=at.htl.validation.StrictDoubleDeserializer.class)
        Double latitude,

        @NotNull(message = "Location coordinates are required")
        @DecimalMin("-180") @DecimalMax("180")
        @JsonDeserialize(using=at.htl.validation.StrictDoubleDeserializer.class)
        Double longitude,

        @Size(max = 500, message = "Address too long")
        @TextInput
        @com.fasterxml.jackson.databind.annotation.JsonDeserialize(using=at.htl.validation.StrictTextDeserializer.class)
        String location_address,

        @Size(max = 50, message = "Theme too long")
        @TextInput
        @com.fasterxml.jackson.databind.annotation.JsonDeserialize(using=at.htl.validation.StrictTextDeserializer.class)
        String theme,

        @Size(max = 20, message = "Visibility too long")
        @Pattern(regexp="(?i)PUBLIC|PRIVATE")
        @com.fasterxml.jackson.databind.annotation.JsonDeserialize(using=at.htl.validation.StrictTextDeserializer.class)
        String visibility,

        @com.fasterxml.jackson.databind.annotation.JsonDeserialize(contentUsing=at.htl.validation.StrictTextDeserializer.class)
        @Size(max=1000) List<@NotBlank @Size(max=255) @Pattern(regexp="(?U)[^\\s\\p{Cc}]+") @TextInput String> selectedUsers
) {
    public PartyCreateDto {
        website = at.htl.validation.InputPolicy.optional(website);
    }

    @AssertTrue(message="Party coordinates or numeric values are invalid")
    @JsonIgnore
    public boolean isConsistent() {
        return ((latitude == null) == (longitude == null))
            && (latitude == null || Double.isFinite(latitude))
            && (longitude == null || Double.isFinite(longitude))
            && (fee == null || Double.isFinite(fee));
    }

    @AssertTrue(message = "End time must be after the start time")
    @JsonIgnore
    public boolean isTimeRangeValid() {
        return time_start == null || time_end == null || time_end.isAfter(time_start);
    }

    @AssertTrue(message = "Minimum age must not exceed maximum age")
    @JsonIgnore
    public boolean isAgeRangeValid() {
        return min_age == null || max_age == null || min_age <= max_age;
    }
}