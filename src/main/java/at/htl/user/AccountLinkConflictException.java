package at.htl.user;

/**
 * The PartyHub account was linked to another Keycloak subject, or its e-mail changed, while
 * this login waited for the lock. The caller maps it to 409 Conflict.
 */
public class AccountLinkConflictException extends RuntimeException {
    public AccountLinkConflictException() {
        super("Account was linked or changed concurrently");
    }
}
