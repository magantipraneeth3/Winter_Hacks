# Secret Santa API

Express API deployed as a Render web service. It uses Render PostgreSQL for accounts, exchanges, participant details, wishlists, and private assignment records. The Vercel frontend calls this API with a signed bearer token.

pgAdmin 4 is a database administration client. It connects to PostgreSQL; it does not host the database. The included Render Blueprint provisions both the API and PostgreSQL.

## Deploy on Render

<<<<<<< HEAD
1. Push the repository containing the frontend and backend folders.
2. In Render, create or sync a Blueprint from the repository root. The root render.yaml points the Node service to the backend folder.
3. Set CORS_ORIGINS to the exact Vercel origin, for example https://secret-santa.vercel.app. If you do not know the final URL yet, set localhost for the first deploy, then replace it with the Vercel origin and redeploy.
=======
1. Push this backend folder to a Git repository.
2. In Render, create a Blueprint from that repository and select render.yaml.
3. Set CORS_ORIGINS to the exact Vercel origin, for example https://secret-santa.vercel.app. If you do not know the final URL yet, set it after the first Vercel deployment and redeploy the backend.
>>>>>>> 091faa7b914e6a30230e6117b2370cdff92f8e27
4. Set SMTP_URL and MAIL_FROM to a transactional email provider. These send account verification and password reset codes. Google sign-in is optional.
5. Deploy the Blueprint. Render sets DATABASE_URL from the private Postgres connection string and generates JWT_SECRET.
6. Copy the API service URL, such as https://secret-santa-api.onrender.com, into Vercel as VITE_API_BASE_URL.

<<<<<<< HEAD
The root Blueprint uses a paid Postgres plan to avoid the 30-day expiry of Render Free Postgres. Review the plan and cost in Render before creating it.
=======
The Blueprint uses a paid Postgres plan to avoid the 30-day expiry of Render Free Postgres. Review the plan and cost in Render before creating it.
>>>>>>> 091faa7b914e6a30230e6117b2370cdff92f8e27

## Local development

Use Node.js 22.12 or newer and a local PostgreSQL database. Copy .env.example to .env, set DATABASE_URL and a random JWT_SECRET of at least 32 characters, then run:

    npm ci
    npm run dev

The server creates the schema on startup. In development, if SMTP is not configured, verification codes are printed to the backend terminal. In production, SMTP settings are required for signup and password reset.

## pgAdmin 4 connection

In Render, open the Postgres instance and use its Apps page to deploy the pgAdmin app, which connects through Render's private network. Alternatively, for pgAdmin installed on your computer, copy the External Database URL and create a server connection using its host, port, database, username, and password. Require SSL for the external connection. Keep the API DATABASE_URL set to Render's internal connection URL. Never put either database URL in the frontend or commit it to Git.

## API routes

All exchange and profile routes require Authorization: Bearer JWT.

| Route | Purpose |
| --- | --- |
| GET /health | Render health check |
| POST /auth/signup | Create account and send verification code |
| POST /auth/confirm | Verify email code |
| POST /auth/resend | Resend verification code |
| POST /auth/login | Sign in and receive API JWT |
| POST /auth/forgot | Send password reset code |
| POST /auth/reset | Set a new password |
| POST /auth/google | Verify Google ID credential when Google OAuth is configured |
| GET /auth/me | Read the signed-in profile |
| GET /exchanges | List exchanges for the signed-in user |
| POST /exchanges | Create exchange and organizer membership |
| GET /exchanges/{id} | Read roster and caller's private participant data |
| PATCH /exchanges/{id} | Organizer edits exchange before the draw |
| DELETE /exchanges/{id} | Delete an exchange as its organizer |
| GET /join?code=... | Preview an invitation |
| POST /join | Join an exchange |
| PUT /exchanges/{id}/me | Update own details, preferences, note, and exclusions |
| PUT /exchanges/{id}/me/wishlist | Update own private wishlist |
| POST /exchanges/{id}/draw | Generate a constrained draw |
| GET /exchanges/{id}/assignment | Read draw state and recipient after reveal |
| POST /exchanges/{id}/assignment/reveal | Reveal only the caller's recipient |
| POST /exchanges/{id}/leave | Leave before the draw |
| DELETE /exchanges/{id}/participants/{participantId} | Organizer removes a participant |
| PATCH /profile | Update account display name |

## Privacy and matching

Passwords and one-time codes are hashed. The API never returns the full assignment map. Other participants' wishlists, preferences, notes, and exclusions are omitted from roster responses. Draws use randomized bipartite matching and honor each giver's exclusions.

After a draw, a late dropout triggers a rematch around assignments already revealed to their givers. The operation is rejected without changes if the dropout has already been revealed as someone's recipient or a complete safe rematch is impossible. Exchanges are limited to 30 participants.
