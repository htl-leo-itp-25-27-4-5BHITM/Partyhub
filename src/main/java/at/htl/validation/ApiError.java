package at.htl.validation;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * JSON error bodies with a stable machine-readable `code` that the browser app translates
 * (`error.<code>`). `error` and `message` stay for existing clients such as the iOS app.
 * Never put rejected input values into an error body.
 */
public final class ApiError {

    private ApiError() {
    }

    /** For endpoints whose `error` used to be an English sentence: `error` keeps that sentence. */
    public static Map<String, Object> legacy(String code, String message) {
        return body(message, code, message);
    }

    /** For endpoints whose `error` is already a code: {error: code, code, message}. */
    public static Map<String, Object> of(String code, String message) {
        return body(code, code, message);
    }

    private static Map<String, Object> body(String error, String code, String message) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("error", error);
        body.put("code", code);
        body.put("message", message);
        return body;
    }
}
