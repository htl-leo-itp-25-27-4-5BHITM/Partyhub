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
        resource.userRepository = mock(UserRepository.class);
        when(resource.currentUserResolver.requireCurrentUser()).thenReturn(user);
        assertEquals(200, resource.confirmName(new UserResource.ConfirmName("  Chosen  ", null, "chosen.name")).getStatus());
        assertEquals("Chosen", user.getDisplayName());
        assertFalse(user.isProfileConfirmationPending());
        assertEquals("chosen.name", user.getDistinctName());
        assertEquals(409, resource.confirmName(new UserResource.ConfirmName("Overwrite", "Attempt", "overwrite")).getStatus());
        assertEquals("Chosen", user.getDisplayName());
    }

    @Test void rejectsEmailWithoutPartialChanges() {
        User user = new User();
        user.setDisplayName("PartyHub member");
        user.setProfileConfirmationPending(true);
        UserResource resource = new UserResource();
        resource.currentUserResolver = mock(CurrentUserResolver.class);
        resource.userRepository = mock(UserRepository.class);
        when(resource.currentUserResolver.requireCurrentUser()).thenReturn(user);
        assertEquals(400, resource.confirmName(new UserResource.ConfirmName("private@example.com", "", "chosen.name")).getStatus());
        assertEquals("PartyHub member", user.getDisplayName());
        assertTrue(user.isProfileConfirmationPending());
    }

    @Test void rejectsTakenOrInvalidHandleWithoutPartialChanges() {
        User user = new User(); user.setId(1L);
        user.setDisplayName("PartyHub member"); user.setDistinctName("member_123");
        user.setProfileConfirmationPending(true);
        UserResource resource = new UserResource();
        resource.currentUserResolver = mock(CurrentUserResolver.class);
        resource.userRepository = mock(UserRepository.class);
        when(resource.currentUserResolver.requireCurrentUser()).thenReturn(user);
        User other = new User(); other.setId(2L);
        when(resource.userRepository.findByDistinctName("Taken.Name")).thenReturn(other);
        assertEquals(409, resource.confirmName(new UserResource.ConfirmName("Chosen", "", "Taken.Name")).getStatus());
        assertEquals(400, resource.confirmName(new UserResource.ConfirmName("Chosen", "", "a@b")).getStatus());
        assertEquals("member_123", user.getDistinctName());
        assertEquals("PartyHub member", user.getDisplayName());
        assertTrue(user.isProfileConfirmationPending());
    }
}
