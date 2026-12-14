package at.htl.validation;

import at.htl.party.PartyCreateDto;
import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;

import java.math.BigDecimal;
import java.util.Currency;

public class FeeFitsCurrencyValidator implements ConstraintValidator<FeeFitsCurrency, PartyCreateDto> {

    @Override
    public boolean isValid(PartyCreateDto dto, ConstraintValidatorContext context) {
        if (dto == null || dto.fee() == null || !Double.isFinite(dto.fee())) {
            return true;
        }
        // Without a currency the stored one applies (update) or EUR (create); both allow two digits.
        String code = dto.feeCurrency() == null ? "EUR" : dto.feeCurrency();
        if (!ValidCurrencyValidator.accepts(code)) {
            return true; // @ValidCurrency reports the code itself
        }
        int allowed = Currency.getInstance(code).getDefaultFractionDigits();
        if (BigDecimal.valueOf(dto.fee()).stripTrailingZeros().scale() <= allowed) {
            return true;
        }
        context.disableDefaultConstraintViolation();
        context.buildConstraintViolationWithTemplate(context.getDefaultConstraintMessageTemplate())
                .addPropertyNode("fee").addConstraintViolation();
        return false;
    }
}
