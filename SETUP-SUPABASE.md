# 🎀 Switch to Supabase: setup

This is a NEW Supabase-based account approval and messaging module. The old `index.html` wish lists, name draw, and emergency page are still local-only prototypes, NOT migrated. Do not publish those as secure shared features yet.

1. Visit https://supabase.com/dashboard and create an account/project if eligible under Supabase's terms. You can sign up without using Google if other sign-in options are offered.
2. Open **SQL Editor** and run `supabase-schema.sql` once on a NEW project. Review the SQL first. It creates profiles, owner approval, chats, messages, and Row Level Security (RLS).
3. From **Connect** or **Project Settings > API Keys**, copy the Project URL and **publishable** key into `supabase-config.js`. Never put a secret or service-role key in browser code.
4. Under **Authentication > URL Configuration**, set your eventual site URL and allowed redirect URLs. Supabase normally requires email confirmation for email/password signup. Check your email after requesting an account.
5. Serve `supabase-app.html` using VS Code Live Server or a web host, not a `file://` URL.
6. **Bootstrap the owner manually:** Sign up YOUR account, verify email, then find your UUID in **Authentication > Users**. In **SQL Editor**, while signed into the Supabase dashboard as the project owner, run:

   update public.profiles set is_owner=true, status='approved' where id='PASTE-YOUR-EXACT-USER-UUID-HERE';

   Do not run this for anyone else. Refresh the website and sign in again. This is a trusted dashboard action, never a website button.
7. Have another person request an account. Your owner inbox can approve/reject them. Approved users can create chats and message each other.
8. For realtime chat alerts, enable the `messages` table in **Database > Publications > supabase_realtime**. Otherwise, the app polls for inbox changes every 15 seconds while open. Browser notifications require permission and the page to stay open.
9. Test using an approved member and a pending member. Pending users must NOT be able to read chats, messages, or the approved directory. Verify RLS before launch.

## Limitations
- No automatic migration of Firebase data or localStorage data. Existing files are kept for reference only.
- The chat year is an organization label, not a separate yearly membership permission.
- A new account is a separate login, even if someone used the website in previous years. Owner approval is required.
- Real Secret Santa assignments, shared wish lists, and secure emergency dashboard still need migration and security review.
- The owner inbox and messages work in the web page. No background phone push notifications.
- This code has not been connected to a real Supabase project or integration-tested against a live database.
