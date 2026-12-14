package at.htl.validation;

import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;

import java.util.Currency;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

public class ValidCurrencyValidator implements ConstraintValidator<ValidCurrency, String> {

    private static final Pattern CODE = Pattern.compile("[A-Z]{3}");

    /**
     * Java also knows replaced, fund, precious-metal and test codes. These are not legal tender
     * for a party fee, so they are refused.
     */
    private static final Set<String> NOT_TENDER = Set.of(
            // funds, metals, special drawing rights, testing and "no currency"
            "BOV", "CHE", "CHW", "CLF", "COU", "MXV", "USN", "USS", "UYI", "UYW",
            "XAG", "XAU", "XBA", "XBB", "XBC", "XBD", "XDR", "XPD", "XPT", "XSU", "XTS", "XUA", "XXX",
            // replaced currencies still listed by Java
            "ADP", "AFA", "ATS", "AYM", "AZM", "BEF", "BGL", "CSD", "CUC", "CYP", "DEM", "EEK", "ESP",
            "FIM", "FRF", "GHC", "GRD", "GWP", "HRK", "IEP", "ITL", "LTL", "LUF", "LVL", "MGF", "MRO",
            "MTL", "MZM", "NLG", "PTE", "ROL", "RUR", "SDD", "SIT", "SKK", "SLL", "SRG", "STD", "TMM",
            "TPE", "TRL", "VEB", "VEF", "XEU", "XFO", "XFU", "YUM", "ZMK", "ZWD", "ZWL", "ZWN", "ZWR");

    private static final Set<String> ACCEPTED = Currency.getAvailableCurrencies().stream()
            .map(Currency::getCurrencyCode)
            .filter(code -> !NOT_TENDER.contains(code))
            .filter(code -> Currency.getInstance(code).getDefaultFractionDigits() >= 0)
            .collect(Collectors.toUnmodifiableSet());

    public static boolean accepts(String code) {
        return code != null && CODE.matcher(code).matches() && ACCEPTED.contains(code);
    }

    @Override
    public boolean isValid(String value, ConstraintValidatorContext context) {
        return value == null || accepts(value);
    }
}
