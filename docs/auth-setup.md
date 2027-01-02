# Simple login and Supabase setup

CodeRecall uses **PostgreSQL + Supabase Auth** with simple login only:

- **Email + password** — that is all.

There is no phone/mobile login, no OTP and no Google sign-in. After sign up, the same methods work on the Log in page. The session stays in the browser, so a returning learner stays signed in until they log out.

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

Add your real domain later the same way. Redirects are used for the forgot-password email link.

### Production (Vercel)

On the deployed site, `js/config.js` is generated at build time from the
`SUPABASE_URL` and `SUPABASE_ANON_KEY` environment variables (see README
"Deploy on Vercel") — never commit real keys. After deploying, update this
same URL Configuration page: **Site URL** =
`https://<your-vercel-domain>` and add redirect URL
`https://<your-vercel-domain>/**`, keeping the localhost entries. Without
this, forgot-password emails will link back to localhost instead of the
live site.

## 5. Turn on simple email + password login

1. In Supabase: **Authentication → Sign In / Providers → Email**
2. Keep **Email enabled**.
3. Turn **Confirm email OFF**, then save.

With Confirm email off, `signUp({ email, password })` returns a session
immediately, so a new learner is signed in right after creating the account —
no confirmation link, no OTP code, no waiting.

Keep **Phone disabled** and **Google disabled**; CodeRecall does not use them,
so no SMS provider is needed.

### Why not Gmail OTP?

Supabase decides link vs code from the email template: a template containing
`{{ .ConfirmationURL }}` sends a magic link, and `{{ .Token }}` sends a
6-digit code. On the free plan, email templates cannot be edited without
custom SMTP (or a Pro upgrade), so the default link template stays in effect
and only a link is sent. Email + password avoids this completely and is free.
If OTP login is wanted later, set up custom SMTP first, then put
`{{ .Token }}` in both the **Magic link or OTP** and **Confirm sign up**
templates and remove the link variable.

## 6. Try the flow

1. Run `python -m http.server 8000`
2. Open `http://localhost:8000/#/signup`
3. Sign up with name, email and password — you are logged in immediately
4. Open a question, press **Run** or **Submit**
5. Log out, then log in again with the same email and password
6. Forgot password sends a reset link to the email

## Code layout

```text
js/config.js                 Supabase URL and anon key
js/config.example.js         Template for config.js
js/lib/supabase-client.js    Shared browser client
js/auth/auth-service.js      Email + password sign up, log in, reset, session
js/auth/auth-ui.js           Sign up, log in, account screens
js/db/profile-store.js       profiles table
js/db/progress-store.js      user_progress and submissions tables
supabase/schema.sql          PostgreSQL tables and security rules
```
