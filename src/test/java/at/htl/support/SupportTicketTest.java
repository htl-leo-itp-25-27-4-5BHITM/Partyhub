package at.htl.support;

import at.htl.TestBase;
import at.htl.TestCleanup;
import at.htl.admin.AdminIdentity;
import at.htl.moderation.ModerationRequests;
import at.htl.moderation.ModerationService;
import at.htl.moderation.SuspensionDuration;
import at.htl.notification.Notification;
import at.htl.notification.SystemNotificationType;
import at.htl.report.ReportCategory;
import at.htl.security.KeycloakAccountService;
import at.htl.user.User;
import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusMock;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.restassured.response.ValidatableResponse;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.*;
import org.mockito.Mockito;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.*;

/** Support tickets and appeals over HTTP: ownership, status rules, limits, suspension rules and the admin queue. */
@QuarkusTest
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class SupportTicketTest extends TestBase {

    @Inject EntityManager em;
    @Inject SupportService support;
    @Inject ModerationService moderation;

    final String tag = UUID.randomUUID().toString().replace("-", "").substring(0, 8);
    final List<Long> userIds = new ArrayList<>();
    Long alice, bob;

    @BeforeAll
    void users() {
        QuarkusTransaction.requiringNew().run(() -> {
            User a = user("alice"), b = user("bob");
            em.flush();
            alice = a.getId();
            bob = b.getId();
            userIds.addAll(List.of(alice, bob));
        });
    }

    @AfterEach
    void reset() {
        QuarkusTransaction.requiringNew().run(() -> {
            em.createQuery("DELETE FROM SupportMessage m WHERE m.ticket.id IN (SELECT t.id FROM SupportTicket t WHERE t.user.id IN :ids)")
                    .setParameter("ids", userIds).executeUpdate();
            em.createQuery("DELETE FROM SupportTicket t WHERE t.user.id IN :ids").setParameter("ids", userIds).executeUpdate();
            em.createQuery("DELETE FROM UserSuspension s WHERE s.user.id IN :ids").setParameter("ids", userIds).executeUpdate();
            em.createQuery("DELETE FROM Notification n WHERE n.recipient.id IN :ids").setParameter("ids", userIds).executeUpdate();
            em.createQuery("DELETE FROM AdminAction a").executeUpdate();
        });
    }

    @AfterAll
    void cleanUp() {
        QuarkusTransaction.requiringNew().run(() -> TestCleanup.removeUsers(em, userIds));
    }

    User user(String name) {
        User u = new User();
        u.setUsername(name + "_" + tag);
        u.setDistinctName(name + "_" + tag);
        u.setDisplayName("Person " + name);
        u.setEmail(name + "_" + tag + "@example.test");
        em.persist(u);
        return u;
    }

    // ---------- helpers ----------

    ValidatableResponse open(long userId, String category, String subject, String message) {
        return given().header("X-User-Id", userId).contentType("application/json")
                .body(Map.of("category", category, "subject", subject, "message", message))
                .post("/api/support/tickets").then();
    }

    long openTicket(long userId, String subject) {
        return ((Number) open(userId, "QUESTION", subject, "How does this work?").statusCode(201)
                .extract().path("id")).longValue();
    }

    ValidatableResponse write(long userId, long ticketId, String message) {
        return given().header("X-User-Id", userId).contentType("application/json").body(Map.of("message", message))
                .post("/api/support/tickets/" + ticketId + "/messages").then();
    }

    void teamReplies(long ticketId, String message) {
        QuarkusTransaction.requiringNew().run(() ->
                support.teamReplies(support.find(ticketId, true), "admin-sub", "helper", message, LocalDateTime.now()));
    }

    TicketStatus status(long ticketId) {
        return QuarkusTransaction.requiringNew().call(() -> em.find(SupportTicket.class, ticketId).getStatus());
    }

    List<Notification> notifications(long userId, SystemNotificationType type) {
        return QuarkusTransaction.requiringNew().call(() -> em.createQuery(
                        "SELECT n FROM Notification n WHERE n.recipient.id = :id AND n.type = :type", Notification.class)
                .setParameter("id", userId).setParameter("type", type).getResultList());
    }

    void suspend(long userId) {
        AdminIdentity admin = Mockito.mock(AdminIdentity.class);
        Mockito.when(admin.subject()).thenReturn("admin-sub");
        Mockito.when(admin.username()).thenReturn("moderator");
        QuarkusMock.installMockForType(admin, AdminIdentity.class);
        QuarkusMock.installMockForType(Mockito.mock(KeycloakAccountService.class), KeycloakAccountService.class);
        QuarkusTransaction.requiringNew().run(() -> moderation.suspend(userId, new ModerationRequests.Suspend(
                SuspensionDuration.DAYS_7, null, null, ReportCategory.SPAM, "Stop it.", null), LocalDateTime.now()));
    }

    // ---------- users ----------

    @Test
    void userOpensReadsAndContinuesATicket() {
        long id = ((Number) open(alice, "PROBLEM", "  Login problem  ", "  I cannot sign in.\nPlease help.  ")
                .statusCode(201).header("Cache-Control", containsString("no-store"))
                .body("status", is("OPEN")).body("subject", is("Login problem")).body("canWrite", is(true))
                .body("conversation", hasSize(1)).body("conversation[0].body", is("I cannot sign in.\nPlease help."))
                .body("conversation[0].fromTeam", is(false))
                .extract().path("id")).longValue();

        given().header("X-User-Id", alice).get("/api/support/tickets").then().statusCode(200)
                .body("id", contains((int) id)).body("[0].category", is("PROBLEM")).body("[0].messages", is(1));

        teamReplies(id, "Try resetting your password & sign in again.");
        given().header("X-User-Id", alice).get("/api/support/tickets/" + id).then().statusCode(200)
                .body("status", is("ANSWERED"))
                .body("conversation[1].fromTeam", is(true))
                .body("conversation[1].admin", nullValue())
                .body("conversation[1].body", is("Try resetting your password &amp; sign in again."));
        List<Notification> answered = notifications(alice, SystemNotificationType.SUPPORT_TICKET_ANSWERED);
        assertEquals(1, answered.size());
        assertEquals("notifications.system.support.answered", answered.get(0).getMessageKey());
        assertEquals(Map.of("subject", "Login problem", "ticket", String.valueOf(id)), answered.get(0).getMessageParams());
        assertFalse(answered.get(0).getMessage().contains("password"), "the reply text stays in the ticket");

        write(alice, id, "Thanks, that worked.").statusCode(200).body("status", is("OPEN"));
        given().header("X-User-Id", alice).post("/api/support/tickets/" + id + "/close").then().statusCode(200)
                .body("status", is("CLOSED")).body("canWrite", is(false));
        assertTrue(notifications(alice, SystemNotificationType.SUPPORT_TICKET_CLOSED).isEmpty(),
                "closing their own ticket does not notify the user");
        write(alice, id, "One more thing").statusCode(409).body("code", is("ticket_closed"));
        given().header("X-User-Id", alice).post("/api/support/tickets/" + id + "/close").then().statusCode(409)
                .body("code", is("ticket_status_conflict"));
    }

    @Test
    void invalidTicketsAreRejectedAndNothingIsStored() {
        open(alice, "QUESTION", " ", "Hello").statusCode(400);
        open(alice, "QUESTION", "x".repeat(121), "Hello").statusCode(400);
        open(alice, "QUESTION", "Hello", "x".repeat(2001)).statusCode(400);
        open(alice, "QUESTION", "Hello", "<b>bold</b>").statusCode(400);
        open(alice, "QUESTION", "<script>", "Hello").statusCode(400);
        open(alice, "QUESTION", "Hello", "line\u0007bell").statusCode(400);
        open(alice, "APPEAL", "Hello", "Hello").statusCode(400).body("code", is("invalid_input"));
        open(alice, "COMPLAINT", "Hello", "Hello").statusCode(400);
        given().header("X-User-Id", alice).contentType("application/json").body(Map.of("category", "QUESTION", "subject", 5, "message", "x"))
                .post("/api/support/tickets").then().statusCode(400);
        given().header("X-User-Id", alice).get("/api/support/tickets").then().statusCode(200).body("$", empty());
        given().contentType("application/json").body(Map.of("category", "QUESTION", "subject", "a", "message", "b"))
                .post("/api/support/tickets").then().statusCode(401);
    }

    @Test
    void someoneElsesTicketIsNotFound() {
        long id = openTicket(alice, "Private question");
        given().header("X-User-Id", bob).get("/api/support/tickets/" + id).then().statusCode(404).body("code", is("not_found"));
        write(bob, id, "Let me in").statusCode(404);
        given().header("X-User-Id", bob).post("/api/support/tickets/" + id + "/close").then().statusCode(404);
        given().header("X-User-Id", bob).get("/api/support/tickets").then().statusCode(200).body("$", empty());
        given().header("X-User-Id", alice).get("/api/support/tickets/999999999").then().statusCode(404);
        assertEquals(TicketStatus.OPEN, status(id));
        assertEquals(1, QuarkusTransaction.requiringNew().call(() -> em.find(SupportTicket.class, id).getMessageCount()));
    }

    @Test
    void limitsHold() {
        List<Long> ids = new ArrayList<>();
        for (int i = 0; i < SupportService.MAX_NOT_CLOSED; i++) ids.add(openTicket(alice, "Question " + i));
        open(alice, "QUESTION", "One too many", "Hello").statusCode(409).body("code", is("too_many_open_tickets"));
        ids.forEach(id -> given().header("X-User-Id", alice).post("/api/support/tickets/" + id + "/close").then().statusCode(200));
        for (int i = SupportService.MAX_NOT_CLOSED; i < SupportService.DAILY_LIMIT; i++) {
            long id = openTicket(alice, "Question " + i);
            given().header("X-User-Id", alice).post("/api/support/tickets/" + id + "/close").then().statusCode(200);
        }
        open(alice, "QUESTION", "Eleventh", "Hello").statusCode(429).body("code", is("too_many_tickets"));

        long full = openTicket(bob, "Long talk");
        QuarkusTransaction.requiringNew().run(() -> em.find(SupportTicket.class, full).messageCount = SupportTicket.MAX_MESSAGES - 1);
        write(bob, full, "Last one").statusCode(200).body("canWrite", is(false));
        write(bob, full, "Too many").statusCode(409).body("code", is("ticket_full"));
    }

    @Test
    void suspendedUsersAppealAndCanDoNothingElse() {
        long question = openTicket(bob, "Before the suspension");
        given().header("X-User-Id", bob).contentType("application/json").body(Map.of("message", "Why?"))
                .post("/api/support/appeal").then().statusCode(409).body("code", is("not_suspended"));
        given().header("X-User-Id", bob).get("/api/support/appeal").then().statusCode(200)
                .body("suspended", is(false)).body("appeal", nullValue());

        suspend(bob);
        given().header("X-User-Id", bob).get("/api/support/appeal").then().statusCode(200)
                .body("suspended", is(true)).body("appeal", nullValue());
        long appeal = ((Number) given().header("X-User-Id", bob).contentType("application/json")
                .body(Map.of("message", "I did not send spam."))
                .post("/api/support/appeal").then().statusCode(201)
                .body("category", is("APPEAL")).body("subject", nullValue()).body("status", is("OPEN"))
                .extract().path("id")).longValue();
        given().header("X-User-Id", bob).contentType("application/json").body(Map.of("message", "Again"))
                .post("/api/support/appeal").then().statusCode(409).body("code", is("appeal_exists"));
        given().header("X-User-Id", bob).get("/api/support/appeal").then().statusCode(200)
                .body("appeal.id", is((int) appeal)).body("appeal.conversation", hasSize(1));
        write(bob, appeal, "Here is more context.").statusCode(200).body("conversation", hasSize(2));
        given().header("X-User-Id", bob).get("/api/support/tickets/" + appeal).then().statusCode(200);

        // Everything else gets the suspension response.
        given().header("X-User-Id", bob).get("/api/support/tickets").then().statusCode(403).body("error", is("ACCOUNT_SUSPENDED"));
        given().header("X-User-Id", bob).get("/api/support/tickets/" + question).then().statusCode(403).body("error", is("ACCOUNT_SUSPENDED"));
        write(bob, question, "Hello?").statusCode(403);
        open(bob, "QUESTION", "New", "Hello").statusCode(403);
        assertEquals(1, QuarkusTransaction.requiringNew().call(() -> em.find(SupportTicket.class, question).getMessageCount()));

        teamReplies(appeal, "We checked it again.");
        List<Notification> answered = notifications(bob, SystemNotificationType.SUPPORT_TICKET_ANSWERED);
        assertEquals("notifications.system.support.answeredAppeal", answered.get(0).getMessageKey());
        assertEquals(Map.of("ticket", String.valueOf(appeal)), answered.get(0).getMessageParams());
        assertEquals(SupportCategory.APPEAL, QuarkusTransaction.requiringNew().call(() -> {
            SupportTicket ticket = em.find(SupportTicket.class, appeal);
            assertNotNull(ticket.getSuspension());
            return ticket.getCategory();
        }));
    }

    @Test
    @TestSecurity(user = "support-admin", roles = "admin")
    void adminsCannotOpenUserTickets() {
        given().contentType("application/json").body(Map.of("category", "QUESTION", "subject", "a", "message", "b"))
                .post("/api/support/tickets").then().statusCode(403);
        given().get("/api/support/appeal").then().statusCode(403);
    }

    // ---------- admins ----------

    @Test
    void adminEndpointsAreRefusedToOthers() {
        for (String path : List.of("/api/admin/tickets", "/api/admin/tickets/1", "/api/admin/tickets/attention")) {
            given().get(path).then().statusCode(401);
            given().header("X-User-Id", alice).get(path).then().statusCode(403);
        }
        for (String path : List.of("/api/admin/tickets/1/messages", "/api/admin/tickets/1/status")) {
            given().contentType("application/json").body(Map.of("message", "x", "status", "CLOSED")).post(path).then().statusCode(401);
            given().header("X-User-Id", alice).contentType("application/json").body(Map.of("message", "x", "status", "CLOSED"))
                    .post(path).then().statusCode(403);
        }
    }

    @Test
    @TestSecurity(user = "support-admin", roles = "admin")
    void adminQueueOrdersAndFilters() {
        LocalDateTime now = LocalDateTime.now();
        long older = ticketAt(alice, SupportCategory.QUESTION, "Older waiting", now.minusHours(5), TicketStatus.OPEN);
        long answered = ticketAt(alice, SupportCategory.PROBLEM, "Answered", now.minusHours(9), TicketStatus.ANSWERED);
        long newer = ticketAt(bob, SupportCategory.ACCOUNT, "Newer in progress", now.minusHours(1), TicketStatus.IN_PROGRESS);
        long closed = ticketAt(bob, SupportCategory.OTHER, "Closed one", now.minusHours(2), TicketStatus.CLOSED);

        List<Integer> queue = given().get("/api/admin/tickets?size=50").then().statusCode(200)
                .header("Cache-Control", containsString("no-store")).extract().path("items.id");
        List<Integer> ours = queue.stream().filter(id -> List.of(older, answered, newer, closed).contains(id.longValue())).toList();
        assertEquals(List.of((int) older, (int) newer, (int) answered), ours, "waiting first, longest waiting first");

        given().get("/api/admin/tickets?status=CLOSED&size=50").then().statusCode(200)
                .body("items.id", hasItem((int) closed)).body("items.id", not(hasItem((int) older)));
        given().get("/api/admin/tickets?category=account&size=50").then().statusCode(200)
                .body("items.id", hasItem((int) newer)).body("items.id", not(hasItem((int) older)))
                .body("items.find { it.id == " + newer + " }.userHandle", is("bob_" + tag));
        given().get("/api/admin/tickets?status=WAITING").then().statusCode(400);
        given().get("/api/admin/tickets?category=SPAM").then().statusCode(400);
        given().get("/api/admin/tickets?size=51").then().statusCode(400);
        given().get("/api/admin/tickets/999999999").then().statusCode(404);
    }

    @Test
    @TestSecurity(user = "support-admin", roles = "admin")
    void attentionCountsOpenTicketsAndWhatIsNew() {
        LocalDateTime now = LocalDateTime.now();
        String since = now.minusHours(3).toString();
        ValidatableResponse before = given().get("/api/admin/tickets/attention?since=" + since).then().statusCode(200)
                .header("Cache-Control", containsString("no-store"));
        int open = before.extract().path("open"), fresh = before.extract().path("newSince");

        ticketAt(alice, SupportCategory.QUESTION, "Waiting long", now.minusHours(5), TicketStatus.OPEN);
        ticketAt(alice, SupportCategory.PROBLEM, "Waiting a bit", now.minusHours(1), TicketStatus.OPEN);
        ticketAt(bob, SupportCategory.ACCOUNT, "Someone works on it", now.minusMinutes(30), TicketStatus.IN_PROGRESS);
        ticketAt(bob, SupportCategory.OTHER, "Answered", now.minusMinutes(20), TicketStatus.ANSWERED);
        long newest = ticketAt(bob, SupportCategory.OTHER, "Newest <b>help</b>", now.plusMinutes(1), TicketStatus.OPEN);

        String checkedAt = given().get("/api/admin/tickets/attention?since=" + since).then().statusCode(200)
                .body("open", is(open + 3)).body("newSince", is(fresh + 2))
                .body("latest.id", is((int) newest)).body("latest.subject", is("Newest &lt;b&gt;help&lt;/b&gt;"))
                .body("latest.userHandle", is("bob_" + tag)).body("latest.status", is("OPEN"))
                .body("checkedAt", notNullValue()).extract().path("checkedAt");
        given().get("/api/admin/tickets/attention?since=" + checkedAt).then().statusCode(200).body("newSince", is(1));
        given().get("/api/admin/tickets/attention").then().statusCode(200).body("open", is(open + 3)).body("newSince", is(0));
        given().get("/api/admin/tickets/attention?since=yesterday").then().statusCode(400).body("code", is("invalid_input"));
    }

    long ticketAt(long userId, SupportCategory category, String subject, LocalDateTime at, TicketStatus status) {
        return QuarkusTransaction.requiringNew().call(() -> {
            SupportTicket ticket = new SupportTicket(em.find(User.class, userId), category, subject, null, at);
            em.persist(ticket);
            em.persist(ticket.userWrote("Message", at));
            if (status == TicketStatus.ANSWERED) em.persist(ticket.teamReplied("s", "helper", "Reply", at));
            if (status == TicketStatus.IN_PROGRESS || status == TicketStatus.CLOSED) ticket.changeStatus(status, at);
            em.flush();
            return ticket.getId();
        });
    }

    @Test
    @TestSecurity(user = "support-admin", roles = "admin")
    void adminsReplyChangeStatusAndEverythingIsAudited() {
        long id = QuarkusTransaction.requiringNew().call(() -> {
            SupportTicket ticket = support.open(em.find(User.class, alice), SupportCategory.QUESTION, "Where is my party?",
                    "I cannot find it.", LocalDateTime.now());
            em.flush();
            return ticket.getId();
        });
        String base = "/api/admin/tickets/" + id;
        given().get(base).then().statusCode(200)
                .body("ticket.status", is("OPEN")).body("user.handle", is("alice_" + tag))
                .body("user.suspended", is(false)).body("suspension", nullValue());

        given().contentType("application/json").body(Map.of("status", "IN_PROGRESS")).post(base + "/status").then()
                .statusCode(200).body("ticket.status", is("IN_PROGRESS"));
        given().contentType("application/json").body(Map.of("status", "IN_PROGRESS")).post(base + "/status").then()
                .statusCode(409).body("code", is("ticket_status_conflict"));
        given().contentType("application/json").body(Map.of("status", "ANSWERED")).post(base + "/status").then().statusCode(400);
        given().contentType("application/json").body(Map.of("message", " ")).post(base + "/messages").then().statusCode(400);
        given().contentType("application/json").body(Map.of("message", "It is in your calendar."))
                .post(base + "/messages").then().statusCode(200)
                .body("ticket.status", is("ANSWERED"))
                .body("ticket.conversation[1].admin", is("support-admin"))
                .body("ticket.conversation[1].fromTeam", is(true));
        given().contentType("application/json").body(Map.of("status", "CLOSED")).post(base + "/status").then()
                .statusCode(200).body("ticket.status", is("CLOSED"));
        given().contentType("application/json").body(Map.of("message", "Late reply")).post(base + "/messages").then()
                .statusCode(409).body("code", is("ticket_closed"));
        given().contentType("application/json").body(Map.of("status", "OPEN")).post(base + "/status").then()
                .statusCode(200).body("ticket.status", is("OPEN")).body("ticket.canWrite", is(true));

        List<Notification> working = notifications(alice, SystemNotificationType.SUPPORT_TICKET_IN_PROGRESS);
        assertEquals(1, working.size(), "only the change to in progress notifies, not the refused repeat");
        assertEquals("notifications.system.support.inProgress", working.get(0).getMessageKey());
        assertEquals(1, notifications(alice, SystemNotificationType.SUPPORT_TICKET_ANSWERED).size());
        List<Notification> closedNotes = notifications(alice, SystemNotificationType.SUPPORT_TICKET_CLOSED);
        assertEquals(1, closedNotes.size());
        assertEquals("notifications.system.support.closed", closedNotes.get(0).getMessageKey());

        given().get("/api/admin/audit?targetType=TICKET&targetId=" + id).then().statusCode(200)
                .body("items.action", contains("CHANGE_TICKET_STATUS", "CHANGE_TICKET_STATUS", "REPLY_TICKET", "CHANGE_TICKET_STATUS"))
                .body("items[0].affected.previousStatus", is("CLOSED")).body("items[0].affected.status", is("OPEN"))
                .body("items[0].snapshot.title", is("Where is my party?"))
                .body("items[0].snapshot.handle", is("alice_" + tag))
                .body("items[0].admin", is("support-admin"));
        given().get("/api/admin/audit?action=REPLY_TICKET&targetType=TICKET").then().statusCode(200).body("total", is(1));
    }

    @Test
    @TestSecurity(user = "support-admin", roles = "admin")
    void appealDetailShowsTheSuspensionAndTheDashboardCountsWaitingTickets() {
        long waitingBefore = given().get("/api/admin/stats/dashboard").then().statusCode(200)
                .extract().<Number>path("overview.totals.waitingTickets").longValue();
        suspend(bob);
        long appeal = QuarkusTransaction.requiringNew().call(() -> {
            SupportTicket ticket = support.appeal(em.find(User.class, bob), "Please check again.", LocalDateTime.now());
            em.flush();
            return ticket.getId();
        });
        long question = ticketAt(alice, SupportCategory.QUESTION, "A question", LocalDateTime.now(), TicketStatus.OPEN);
        long answered = ticketAt(alice, SupportCategory.QUESTION, "Answered question", LocalDateTime.now(), TicketStatus.OPEN);
        teamReplies(answered, "Done");
        ticketAt(alice, SupportCategory.PROBLEM, "Someone works on it", LocalDateTime.now(), TicketStatus.IN_PROGRESS);

        given().get("/api/admin/tickets/" + appeal).then().statusCode(200)
                .body("ticket.category", is("APPEAL")).body("user.suspended", is(true))
                .body("suspension.active", is(true)).body("suspension.category", is("SPAM"))
                .body("suspension.durationLabel", is("7 days"));
        given().get("/api/admin/stats/dashboard").then().statusCode(200)
                // The appeal and the open question; answered and in-progress tickets are not waiting for the team.
                .body("overview.totals.waitingTickets", is((int) waitingBefore + 2));
        assertNotEquals(question, appeal);
    }
}
