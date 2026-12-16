# 🎀 Switch to Supabase: setup

The site uses Supabase for account approval, messaging, shared wish lists, private draws, and organizer tools.

1. Visit https://supabase.com/dashboard and create an account/project if eligible under Supabase's terms. You can sign up without using Google if other sign-in options are offered.
2. On a NEW project, review and run `supabase-schema.sql` once in **SQL Editor**. It creates profiles, chats, messages, item-card wish lists with notes, private draw assignments and pre-draw submissions, exchange dates/budgets, and Row Level Security (RLS). For an existing project, run any missing migrations in this order: `supabase-features-migration.sql`, `supabase-pre-drawn-migration.sql`, `supabase-wishlist-fields-migration.sql`, then `supabase-account-deletion-migration.sql`. The wish-list migration preserves existing wish-list links and prepares them as item cards.
3. From **Connect** or **Project Settings > API Keys**, copy the Project URL and **publishable** key into `supabase-config.js`. Never put a secret or service-role key in browser code.
4. Under **Authentication > URL Configuration**, set your eventual site URL and allowed redirect URLs. Supabase normally requires email confirmation for email/password signup. Check your email after requesting an account.
5. Serve the project using VS Code Live Server or a web host, not a `file://` URL. `supabase-app.html` is the combined account/sign-in page; all pages share its saved sign-in session. The old `account-portal.html` URL redirects there.
6. **Bootstrap the owner manually:** Sign up YOUR account, verify email, then find your UUID in **Authentication > Users**. In **SQL Editor**, while signed into the Supabase dashboard as the project owner, run:

   update public.profiles set is_owner=true, status='approved' where id='PASTE-YOUR-EXACT-USER-UUID-HERE';

   Do not run this for anyone else. Refresh the website and sign in again. This is a trusted dashboard action, never a website button.
7. Have another person request an account. Approve requests from **Inbox**. Approved users can chat and view every approved member's wish list. Each member can save only their own list.
8. For realtime chat alerts, enable the `messages` table in **Database > Publications > supabase_realtime**. Otherwise, the app polls for inbox changes every 15 seconds while open. Browser notifications require permission and the page to stay open.
9. From **Home**, the organizer can set the exchange date and USD price range; approved members can view them. Participants who already drew enter their exact match on **Draw**. The organizer checks the submitted list in **Emergency** and finalizes when everyone who pre-drew has submitted; the remaining participants can then reveal their assignments. Test with an organizer, an approved participant, and a pending account. Approved members should see all wish lists but only their own draw assignment or pre-draw entry. Only the organizer should be able to inspect everyone’s entries and finalize/reset draws. Pending users must not access these features.
10. **Deploy account management:** From a Supabase CLI session linked to this project, run `supabase functions deploy delete-account` and `supabase functions deploy update-account`. The **Accounts** page is organizer-only. It protects organizer accounts; members’ display names, email addresses, Christmas years, and approval statuses can be edited. Email changes are applied to the sign-in account immediately. Deleting a member removes their profile, wish list, draw data, chat memberships, and messages while retaining chats they created. Keep the service-role key in the Edge Function environment only—never in website files.

## Limitations
- Wish lists are shared with all approved members.
- The chat year is an organization label, not a separate yearly membership permission.
- Draw participation uses the Christmas year selected when an account was requested.
- A new account is a separate login, even if someone used the website in previous years. Organizer approval is required.
- Browser notifications require permission and the page to stay open; there are no background phone push notifications.
- This code has not been connected to a real Supabase project or integration-tested against a live database.
