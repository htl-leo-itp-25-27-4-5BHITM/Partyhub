# Design

## Decisions

- **Polling now, push later.** A WebSocket would need the bearer token in the URL (browsers cannot set the `Authorization` header there) and an ingress that keeps long connections open. The app already has a fetch-based server-sent-events stream (`/api/live/events`, `nav.js`) that only says *what* changed; it is not loaded on the suspension page and does not serve admins, so this change polls the existing detail endpoints every 5 seconds. A later change can send a `tickets` signal on that stream and call the same refresh functions, keeping polling as the fallback.
- **Only while it matters.** A request is sent only while a ticket is shown, the page is visible and nothing is being sent; never two at once. A refresh that started before the ticket was shown again (after a reply, a status change or opening another ticket) is dropped.
- **Append, do not rebuild.** Messages already shown stay in the DOM; new ones are appended (`partyhubConversation`). A language change renders everything again. The admin detail is rebuilt around the kept list and puts a typed reply, focus and selection back.
- **Announcements.** A visually hidden `role="status"` element after the list receives the text of new messages, so screen readers read only what is new.
