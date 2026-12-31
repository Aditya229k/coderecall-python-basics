# Simple login and Supabase setup

CodeRecall uses **PostgreSQL + Supabase Auth** with simple login only:

- **Continue with Google**, or
- **Gmail + 6-digit OTP code**

There is no phone/mobile login and no password. After sign up, the same methods work on the Log in page. The session stays in the browser, so a returning learner stays signed in until they log out.

Without an account, anyone can still read the roadmap, topic docs, and questions. **Run** and **Submit** need a signed-in account. Progress, drafts, and submissions are stored in PostgreSQL for that user.

## 1. Create a Supabase project

1. Open [https://supabase.com](https://supabase.com) and create a free project.
2. Wait until the database is ready.
3. Go to **Project Settings → API Keys** and copy:
   - Project URL
   - Publishable key (`sb_publishable_...`)

## 2. Create the tables

1. Open **SQL Editor → New query**.
2. Paste the contents of [`supabase/schema.sql`](../supabase/schema.sql).
3. Click **Run**.

This creates `profiles`, `user_progress`, and `submissions`, plus Row Level Security so each learner can only read and write their own rows.

## 3. Add the keys to the app

Open [`js/config.js`](../js/config.js) and paste:

```js
export const SUPABASE_CONFIG = {
  url: "https://YOUR_PROJECT.supabase.co",
  anonKey: "YOUR_SUPABASE_PUBLISHABLE_KEY",
};
```

Reload `http://localhost:8000`. The Sign up page should stop showing the setup notice.

## 4. Allow local redirects

In Supabase: **Authentication → URL Configuration**

- Site URL: `http://localhost:8000`
- Redirect URLs: `http://localhost:8000`, `http://localhost:8000/`

Add your real domain later the same way. Redirects are needed for Google sign-in.

## 5. Turn on Google sign-in

1. In Google Cloud, create an OAuth client of type **Web application**.
2. Authorized JavaScript origins: `http://localhost:8000`
3. Authorized redirect URI: `https://YOUR_PROJECT.supabase.co/auth/v1/callback`
4. In Supabase: **Authentication → Providers → Google**
5. Enable Google and paste the Client ID and Client Secret.

## 6. Send a Gmail OTP code, not a magic link

This is the step most people miss. The code in this app already calls
`signInWithOtp({ email })` and verifies with `verifyOtp({ email, token, type: "email" })`.
**The email template decides whether Supabase sends a link or a code:**

- Template contains `{{ .ConfirmationURL }}` → Supabase sends a **magic link**
- Template contains `{{ .Token }}` → Supabase sends a **6-digit OTP code**

So if learners only receive a link, the templates still contain the link variable.
Fix both templates in **Authentication → Email Templates**:

1. **Magic link or OTP** — replace the whole body with:

   ```html
   <h2>Your CodeRecall code</h2>
   <p>Enter this 6-digit code to continue:</p>
   <p style="font-size: 28px; font-weight: bold; letter-spacing: 4px;">{{ .Token }}</p>
   <p>This code expires soon. If you did not request it, ignore this email.</p>
   ```

2. **Confirm sign up** — use the exact same body. New or unconfirmed users get
   this template instead, so fixing only the first one is not enough.
3. Make sure **neither** template contains `{{ .ConfirmationURL }}` or any login link.
4. Save both templates.

Now sign up and log in both send only the 6-digit code. A code can be requested
once every 60 seconds by default and expires after 1 hour.

## 7. Keep phone login off

In **Authentication → Providers → Phone**, keep Phone **disabled**. CodeRecall
does not use mobile numbers, so no SMS provider (Twilio etc.) is needed.

## 8. Try the flow

1. Run `python -m http.server 8000`
2. Open `http://localhost:8000/#/signup`
3. Sign up with Google, or enter Gmail and the 6-digit code from the email
4. Open a question, press **Run** or **Submit**
5. Log out, then log in again with the same method

## Code layout

```text
js/config.js                 Supabase URL and anon key
js/config.example.js         Template for config.js
js/lib/supabase-client.js    Shared browser client
js/auth/auth-service.js      Google, Gmail OTP, session
js/auth/auth-ui.js           Sign up, log in, account screens
js/db/profile-store.js       profiles table
js/db/progress-store.js      user_progress and submissions tables
supabase/schema.sql          PostgreSQL tables and security rules
```
