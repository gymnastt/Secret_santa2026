# 🎀 Firebase Account Approval Setup

This is an account-approval module alongside the existing local Secret Santa prototype. It does not yet connect the old wish lists, name draws, or emergency page to Firebase. Do NOT use the old prototype for real shared secrets.

1. Create a Firebase project at https://console.firebase.google.com/ . Add a Web app and copy its config into `firebase-config.js`.
2. Under Authentication > Sign-in method, enable Email/Password.
3. Create a Cloud Firestore database. Paste `firestore.rules` into Firestore > Rules and **Publish**. (You may also deploy with Firebase CLI.)
4. Host the files together on a web server, such as Firebase Hosting or VS Code Live Server. Do not open account-portal.html with a `file://` URL.
5. **Organizer bootstrap:** Sign up YOUR organizer account through `account-portal.html` first. In Authentication > Users, copy your exact UID. In Firestore > Data, create document `organizers/YOUR_UID` with field `active` (boolean) `true`. This step must be performed in the trusted Firebase Console, not in client JavaScript. You will then see the organizer inbox after signing in again/reloading.
6. Have a different person sign up. Their Firebase Auth identity exists immediately, but their `members/{uid}` document starts with `status: pending`. The organizer inbox should show the request in real time. Approve or reject it there. The member's account-status message updates on their next sign-in/reload.
7. To make your organizer account fully approved, in Firestore Data edit your own `members/YOUR_UID` document's `status` to `approved` using the Firebase Console.

## Important security boundaries
- Approval is enforced by Firestore rules; a pending user still has a Firebase Authentication identity but must not be allowed to read protected app data.
- The organizer role is stored in `/organizers/{uid}` and cannot be created or changed by client rules.
- Existing accounts are retained. New identities request approval separately. Membership in each future year's exchange needs its own implementation later.
- The old local `index.html` allows anyone with the browser to add people; it is NOT connected to these rules. Before public launch, migrate all shared features to Firestore with approved-member checks and a trusted assignment generator.
- Firebase Authentication password protection is handled by Firebase, not by storing passwords in Firestore.
- The organizer inbox is an in-website live notification feed, not an email or phone push notification.
- Firestore may require a billing plan for some deployment configurations. Check the Firebase Console.
- Test permission denial for a pending account before inviting your group.

## Chats and everyone's inbox
- `chats.html` provides a personal chat inbox for approved users. Create a chat with one, several, or all other approved users. Chats and messages synchronize via Firestore listeners.
- The organizer approval inbox remains in `account-portal.html`.
- Publish the UPDATED `firestore.rules` before using chats. Only approved chat members can read or send messages.
- Approved members can read other approved members' profiles, including emails. Separate public display names from private emails before public launch.
- No push notifications, unread-message tracking, member changes, moderation, or per-year chat isolation yet.
- Test with two approved accounts and one pending account before inviting your group.

## Messaging Center update
Open `chats.html` for the Messaging Center. It now includes a searchable conversation list, selected-chat highlighting, participant count, and a dedicated message panel. Search filters conversation titles locally. This is a browser inbox, not email or SMS.

## Year filters, unread counts, notifications
- New chats include a Christmas year. The inbox filters by year, while existing accounts persist. Chats created before this update have no `year` and will not appear until migrated (set `year` to their correct year in Firestore Console).
- Unread counts use each user's `chats/{chatId}/reads/{uid}.lastReadAt` and up to 500 most recent messages per chat. This is a bounded count, not an exact all-time unread count for very large chats. Opening a conversation marks it read.
- Browser notifications require user permission and the messaging page to remain open; they are not background push notifications. In-app alerts work while the page is open.
- Publish the updated Firestore rules. Test with two approved accounts.
- Year-based access controls and per-year membership are not implemented yet; year is a chat label/filter.
