# SECRET SANTA

A React, TypeScript, and Vite frontend for organizing thoughtful gift exchanges.

The visual system pairs midnight aurora lighting with a shared Christmas-wonderland scene: layered snowfall, an original decorated forest, moonlit snowbanks, lanterns, and Santa's sleigh.

The background stays mounted across route changes, uses lightweight CSS motion, and falls back to a still scene for reduced-motion preferences.

## Development

```sh
npm install
npm run dev
```

`npm run build` runs the TypeScript project checks and creates a production build. `npm run lint` runs Oxlint.

Authentication uses Supabase Auth with email/password and optional Google OAuth (PKCE flow). Copy `.env.example` to `.env` and set:

```env
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
```

In Supabase **Authentication → Providers**, enable Email for password sign-in and password recovery. Set the confirmation and recovery email templates as needed for your project. In **Authentication → URL Configuration**, allow the app origin and the `/login` and `/reset-password` routes as redirect URLs.

Google sign-in is optional. To enable it, configure **Google** under **Authentication → Providers**. Store your Google OAuth Client ID and Client Secret in Supabase, and in **Google Cloud Console → Credentials → OAuth 2.0 Client ID**:
- Add `http://localhost:5173` (and your production HTTPS origin) to **Authorized JavaScript origins**
- Add `https://<project-ref>.supabase.co/auth/v1/callback` to **Authorized redirect URIs**

In Supabase **Authentication → URL Configuration**, set the Site URL to `http://localhost:5173` (or your deployed origin) and add `http://localhost:5173/**` and `http://127.0.0.1:5173/**` (plus your deployed `https://.../dashboard` route) to **Redirect URLs**. Never put a Supabase `service_role` key in this frontend; only the project URL and publishable/anon key belong here.

Users can create an account with a full name, email, and strong password, sign in with email/password without re-entering their name, and request a password reset email. Supabase stores the account and handles verification, reset links, and session tokens. The app keeps profile names in Supabase user metadata. Optional Google sign-in reads the display name from the Google account metadata.

The production host must serve `index.html` as the SPA fallback for these routes so direct visits and OAuth callbacks load the React app.

## Current routes

- `/login`, `/signup`, `/forgot-password`, and `/reset-password` — Standalone Christmas authentication layout (`AuthLayout`, no dashboard sidebar)
- `/dashboard` — Protected dashboard overview (`DashboardLayout`) showing exchanges created and joined by the signed-in user
- `/events` — Protected list of created and joined exchanges
- `/events/new` — Protected exchange creation form
- `/events/:eventId` — Protected participant list, host settings, private wishlist, Secret Santa draw, and individual recipient reveal
- `/join?code=...` — Protected invitation join page
- `/profile` — Protected profile settings for the registered display name
- `/preview/dashboard` — Protected read-only visual preview

## Local frontend data

Authentication and user sessions are handled by Supabase. Exchange data is still stored in this browser's `localStorage`; only the authenticated Supabase user ID is used to scope the local dashboard. A Supabase database with row-level security is still required for cross-device exchange synchronization and production-grade event privacy. Existing local exchanges created under the old Google subject ID are not automatically migrated to Supabase user IDs.

Supabase authenticates users and manages sessions, but exchange data remains browser-local. The local identity filter and UI checks are not production-grade event access control: browser storage can be inspected or changed, and exchanges cannot synchronize to other devices. Production-grade exchange privacy, invitation joins across devices, and private assignments require storing exchange data in a backend protected by authorization policies such as Supabase Row Level Security.
