package at.htl.validation;

import com.fasterxml.jackson.core.JsonProcessingException;
import io.quarkus.hibernate.validator.runtime.jaxrs.ResteasyReactiveViolationException;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.ElementKind;
import jakarta.validation.Path;
import jakarta.ws.rs.BadRequestException;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import org.jboss.resteasy.reactive.server.ServerExceptionMapper;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Do not include rejected values, nested property paths, SQL, or parser exception details.
 * Field errors name only the request-body property and the violated constraint as a stable code
 * (e.g. {"field":"locale","code":"supported_locale"}), which the app translates.
 */
@jakarta.annotation.Priority(1)
public class InputExceptionMappers {
    public static final String INVALID_INPUT = "invalid_input";

    public static Response invalid() {
        return invalid(List.of());
    }

    private static Response invalid(List<Map<String, String>> fields) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("error", INVALID_INPUT);
        body.put("code", INVALID_INPUT);
        body.put("message", "Request fields are missing or invalid");
        if (!fields.isEmpty()) {
            body.put("fields", fields);
        }
        return Response.status(400).type(MediaType.APPLICATION_JSON_TYPE).entity(body).build();
    }

    @ServerExceptionMapper(ResteasyReactiveViolationException.class)
    public Response invalidFields(ResteasyReactiveViolationException exception) {
        List<Map<String, String>> fields = new ArrayList<>();
        for (ConstraintViolation<?> violation : exception.getConstraintViolations()) {
            String field = propertyName(violation.getPropertyPath());
            String code = constraintCode(violation);
            Map<String, String> entry = new LinkedHashMap<>();
            if (field != null) {
                entry.put("field", field);
            }
            entry.put("code", code);
            if (!fields.contains(entry)) {
                fields.add(entry);
            }
        }
        return invalid(fields);
    }

    @ServerExceptionMapper({
        com.fasterxml.jackson.databind.exc.MismatchedInputException.class,
        com.fasterxml.jackson.core.JsonParseException.class,
        JsonProcessingException.class,
        BadRequestException.class
    })
    public Response invalidRequest() { return invalid(); }

    /**
     * Body-less 400s raised by the framework (e.g. truncated JSON) get the generic code; every
     * other WebApplicationException keeps its own response, including those that carry an ApiError.
     */
    @ServerExceptionMapper(jakarta.ws.rs.WebApplicationException.class)
    public Response bareBadRequest(jakarta.ws.rs.WebApplicationException exception) {
        Response response = exception.getResponse();
        if (response != null && response.getStatus() == 400 && !response.hasEntity()) {
            return invalid();
        }
        return response;
    }

    /** The request-body property that failed, or null for the body or a method parameter itself. */
    static String propertyName(Path path) {
        String name = null;
        for (Path.Node node : path) {
            name = node.getKind() == ElementKind.PROPERTY ? node.getName() : null;
        }
        return name;
    }

    /** Stable code of the violated constraint: the annotation name in snake case (NotNull -> not_null). */
    static String constraintCode(ConstraintViolation<?> violation) {
        String name = violation.getConstraintDescriptor().getAnnotation().annotationType().getSimpleName();
        return name.replaceAll("([a-z0-9])([A-Z])", "$1_$2").toLowerCase(java.util.Locale.ROOT);
    }
}
