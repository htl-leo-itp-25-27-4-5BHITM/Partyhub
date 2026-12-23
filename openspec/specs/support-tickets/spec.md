# support-tickets Specification

## Purpose
Lets party users ask the PartyHub team for help inside the app and lets suspended users appeal their suspension: users open tickets, write with the team in one conversation per ticket and follow its progress, and admins work through the waiting tickets, answer them and change their status, which notifies the user.

## Requirements

### Requirement: Users open support tickets
A signed-in party user who is not suspended SHALL be able to open a support ticket with a category, a subject and a first message. The categories SHALL be question, problem, account and other. The subject SHALL NOT be blank and SHALL be at most 120 characters, every message SHALL NOT be blank and SHALL be at most 2000 characters, and both SHALL be stored without surrounding whitespace; neither SHALL contain HTML or control characters other than line breaks and tabs in messages. A new ticket SHALL have the status "open". Admin accounts SHALL NOT open tickets. The category "appeal" SHALL only be created through the suspension page.

#### Scenario: User asks a question
- **WHEN** a user opens a ticket with category question, subject "How do I invite friends?" and a message
- **THEN** the system SHALL store it with status open and show it in the user's ticket list

#### Scenario: Invalid ticket
- **WHEN** a user sends a ticket with an empty subject, a message over 2000 characters, HTML or the category appeal
- **THEN** the system SHALL reject it as invalid input and store nothing

### Requirement: Users see and continue only their own tickets
A user SHALL see a list of their own tickets, newest activity first, with category, subject, status and the time of the last activity, and the detail of each with every message in order. Messages from admins SHALL be shown as from the PartyHub team, never with an admin's name. The detail and the appeal on the suspension page SHALL show the ticket's progress as the steps sent, in progress, answered and closed, with the current step marked. A user SHALL be able to add a message to their own ticket unless it is closed, and SHALL be able to close it. A ticket of another user SHALL be answered as not found, for reading and for writing.

#### Scenario: User answers the team
- **WHEN** a user writes a message on their ticket with status answered
- **THEN** the message SHALL be stored and the ticket SHALL become open again

#### Scenario: Someone else's ticket
- **WHEN** a user requests or writes to a ticket of another user
- **THEN** the system SHALL answer not found and change nothing

#### Scenario: Closed ticket
- **WHEN** a user writes a message on a closed ticket
- **THEN** the system SHALL refuse it and suggest opening a new ticket

### Requirement: Ticket status follows the conversation
A ticket SHALL have one of the statuses open (waiting for the team), in progress (an admin is working on it), answered (waiting for the user) and closed. A message from the user SHALL set an answered ticket to open and leave an open or in-progress ticket unchanged. A reply from an admin SHALL set the ticket to answered. Admins SHALL be able to set an open or answered ticket to in progress, close any ticket that is not closed and reopen a closed ticket as open. A user SHALL be able to close their own ticket. A change to the status the ticket already has, and any other change, SHALL be refused as a conflict.

#### Scenario: Admin takes a ticket
- **WHEN** an admin marks an open ticket as in progress
- **THEN** the ticket SHALL have the status in progress and still count as waiting for the team

#### Scenario: Admin reopens a ticket
- **WHEN** an admin reopens a closed ticket
- **THEN** the ticket SHALL be open and the user SHALL be able to write again

### Requirement: Suspended users appeal their suspension
A suspended user SHALL be able to send one appeal per suspension from the suspension page, with a message that is not blank and at most 2000 characters. The appeal SHALL be a ticket with the category appeal, linked to the suspension. On the suspension page the user SHALL see the appeal's conversation and status and SHALL be able to write further messages while it is not closed. A second appeal for the same suspension SHALL be refused. A user who is not suspended SHALL NOT be able to send an appeal. While suspended, the user SHALL NOT be able to read or write any ticket other than their appeals. After the suspension ends, the appeal SHALL remain in the user's ticket list.

#### Scenario: Suspended user appeals
- **WHEN** a user suspended for 7 days sends an appeal from the suspension page
- **THEN** the admins SHALL see a ticket with category appeal, linked to that suspension, and the user SHALL see it on the suspension page

#### Scenario: Second appeal
- **WHEN** a suspended user who already appealed this suspension sends another appeal
- **THEN** the system SHALL refuse it and keep the existing appeal

#### Scenario: Suspended user opens another ticket
- **WHEN** a suspended user tries to open a question ticket or read a ticket that is not an appeal
- **THEN** the system SHALL refuse with the suspension response

### Requirement: Limits against misuse of tickets
A user SHALL have at most 5 tickets that are not closed and SHALL open at most 10 tickets in 24 hours; a ticket SHALL hold at most 100 messages. Requests over a limit SHALL be refused with a specific error and SHALL store nothing. Concurrent requests SHALL NOT exceed the limits.

#### Scenario: Sixth open ticket
- **WHEN** a user with 5 tickets that are not closed opens another one
- **THEN** the system SHALL refuse it and tell the user to close a ticket first

#### Scenario: Full ticket
- **WHEN** a ticket already holds 100 messages and someone writes another one
- **THEN** the system SHALL refuse the message

### Requirement: Admins work through a ticket queue
The admin area SHALL have a tickets section. Its queue SHALL list tickets that are not closed by default, waiting tickets (open, in progress) before answered ones, each group with the longest waiting first; it SHALL be filterable by status (including closed, newest first) and category, paged with at most 50 entries. Each entry SHALL show category, subject, status, the user's handle, the number of messages and the time of the last activity. The detail SHALL show the user (handle, display name, whether currently suspended), the linked suspension for appeals and every message with its author, admins by username. Admins SHALL be able to reply, mark as in progress, close and reopen from the detail. Ticket admin endpoints SHALL follow the admin API access rules.

#### Scenario: Admin replies
- **WHEN** an admin replies to an open ticket
- **THEN** the reply SHALL be stored with the admin's username, the ticket SHALL be answered and the user SHALL be notified

#### Scenario: Ordinary user opens the queue
- **WHEN** a party user without the admin role requests the ticket queue
- **THEN** the system SHALL refuse it as forbidden

### Requirement: Users are notified about answers and closing
When an admin starts working on a ticket (in progress), replies to it or closes it, the ticket's user SHALL receive an in-app notification from PartyHub that names the ticket's subject (or "your appeal") and links to the ticket. The notification SHALL NOT contain the reply text or an admin's name. A user closing their own ticket SHALL NOT be notified.

#### Scenario: Notification when the work starts
- **WHEN** an admin marks a user's open ticket as in progress
- **THEN** the user SHALL receive a notification from PartyHub that the team is working on the ticket

#### Scenario: Notification after a reply
- **WHEN** an admin replies to a user's ticket "Login problem"
- **THEN** the user SHALL receive a notification from PartyHub that the team answered "Login problem", with a link to the ticket

### Requirement: Deleting an account deletes its tickets
Deleting a user account SHALL delete all of its tickets and their messages.

#### Scenario: Account with tickets deleted
- **WHEN** a user with two tickets deletes their account
- **THEN** both tickets and their messages SHALL be gone and the admin queue SHALL no longer list them

### Requirement: Admins are alerted about open tickets
The admin area SHALL check at least every 30 seconds while it is open how many tickets have the status "open" (waiting for the team) and SHALL show that number on the tickets section and at the start of the page title; with none, no number SHALL be shown. When a ticket became open after the previous check, including the last check in the same browser before the page was closed, the admin area SHALL show a notice naming the subject and the user's handle of the most recent one, or the number of new ones when there are several, with a way to open that ticket or the queue. The first check in a browser SHALL NOT show a notice. Tickets an admin reopened in the admin area SHALL NOT cause a notice for that admin. Admins SHALL be able to turn on desktop alerts per browser; with desktop alerts on and the page in the background, a new open ticket SHALL also produce a browser notification without message text. The check SHALL use an admin-only endpoint that returns the number of open tickets, how many became open after a given time, the most recent open ticket and the server time to use for the next check; an invalid time SHALL be refused as invalid input.

#### Scenario: A user opens a ticket while an admin works
- **WHEN** the admin area is open and a user opens a ticket
- **THEN** within 30 seconds the tickets section SHALL show the new number of open tickets and the admin area SHALL show a notice with the ticket's subject and the user's handle

#### Scenario: Several tickets arrive during a break
- **WHEN** two tickets became open after the last check in this browser and the admin opens the admin area again
- **THEN** the notice SHALL say that two tickets are new and SHALL open the queue

#### Scenario: Admin reopens a ticket
- **WHEN** an admin reopens a closed ticket in the admin area
- **THEN** the number of open tickets SHALL include it but no notice SHALL be shown for it

#### Scenario: Ordinary user asks for the ticket check
- **WHEN** a party user without the admin role requests the ticket check
- **THEN** the system SHALL refuse it as forbidden

### Requirement: Open ticket conversations update themselves
While a user's ticket, a suspended user's appeal or a ticket in the admin area is shown and the page is visible, the page SHALL show new messages and status changes within 10 seconds without a reload, and again as soon as the page becomes visible. Messages already shown SHALL stay in place, a reply being typed SHALL be kept, and new messages SHALL be announced to screen readers. The page SHALL NOT ask for updates while it is hidden or no ticket is shown.

#### Scenario: The team answers while the user reads the ticket
- **WHEN** a user has a ticket open and an admin replies to it
- **THEN** within 10 seconds the user's page SHALL show the reply and the status "answered" without a reload, and text the user is typing SHALL stay

#### Scenario: The user writes while an admin has the ticket open
- **WHEN** an admin has a ticket open in the admin area and the user writes to it
- **THEN** within 10 seconds the admin area SHALL show the message without a reload, and a reply the admin is typing SHALL stay

#### Scenario: Appeal answered on the suspension page
- **WHEN** a suspended user has the suspension page open with an appeal and an admin replies
- **THEN** within 10 seconds the suspension page SHALL show the reply
