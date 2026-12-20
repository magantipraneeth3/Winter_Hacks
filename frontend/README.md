# Secret Santa frontend

React, TypeScript, and Vite frontend for the Secret Santa exchange app. It is hosted on Vercel and calls the Express API hosted on Render.

## Local development

Copy .env.example to .env, set VITE_API_BASE_URL to your running backend, then run:

    npm ci
    npm run dev

VITE_API_BASE_URL is public configuration and is included in the built frontend. Do not put database URLs, SMTP credentials, JWT secrets, or other private values in Vercel frontend variables.

## Deploy on Vercel

1. Import the repository in Vercel and set the project root to the frontend folder.
2. Use the Vite preset, build command npm run build, and output directory dist.
3. Add VITE_API_BASE_URL using the deployed Render API origin, without a trailing slash.
4. Optionally add VITE_GOOGLE_CLIENT_ID if Google sign-in is enabled. Set the same Google OAuth web client ID as GOOGLE_CLIENT_ID on Render.
5. Deploy. vercel.json rewrites direct route visits to index.html for React Router.
6. Add the resulting Vercel origin to CORS_ORIGINS on Render and redeploy the backend if it was not included earlier.

## Backend

The backend folder is Santa backend. It contains a Render Blueprint that provisions the Express service and PostgreSQL database. Set SMTP_URL and MAIL_FROM on Render to enable password recovery email. Signup creates and signs in the account immediately. The exchange data, constrained draws, assignment privacy, and late-dropout rematching are handled by the API.
