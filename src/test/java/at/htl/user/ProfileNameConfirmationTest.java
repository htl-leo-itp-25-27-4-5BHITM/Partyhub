package at.htl.user;

import at.htl.auth.CurrentUserResolver;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class ProfileNameConfirmationTest {
    @Test void confirmsEditedNameWithoutRequiringLastNameAndRejectsRepeat() {
        User user = new User();
        user.setProfileConfirmationPending(true);
        user.setDistinctName("member_123");
        UserResource resource = new UserResource();
        resource.currentUserResolver = mock(CurrentUserResolver.class);
        when(resource.currentUserResolver.requireCurrentUser()).thenReturn(user);
        assertEquals(200, resource.confirmName(new UserResource.ConfirmName("  Chosen  ", null)).getStatus());
        assertEquals("Chosen", user.getDisplayName());
        assertFalse(user.isProfileConfirmationPending());
        assertEquals("member_123", user.getDistinctName());
        assertEquals(409, resource.confirmName(new UserResource.ConfirmName("Overwrite", "Attempt")).getStatus());
        assertEquals("Chosen", user.getDisplayName());
    }

    @Test void rejectsEmailWithoutPartialChanges() {
        User user = new User();
        user.setDisplayName("PartyHub member");
        user.setProfileConfirmationPending(true);
        UserResource resource = new UserResource();
        resource.currentUserResolver = mock(CurrentUserResolver.class);
        when(resource.currentUserResolver.requireCurrentUser()).thenReturn(user);
        assertEquals(400, resource.confirmName(new UserResource.ConfirmName("private@example.com", "")).getStatus());
        assertEquals("PartyHub member", user.getDisplayName());
        assertTrue(user.isProfileConfirmationPending());
    }
}
