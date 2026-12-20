# Santa backend

AWS CDK backend for the Secret Santa React app. It provisions Amazon Cognito for email/password accounts, an API Gateway HTTP API, one Node.js Lambda API handler, and DynamoDB for exchange data. The frontend uses AWS Amplify Auth to manage Cognito sign-in and tokens.

## Deploy

Requirements: Node.js 22 or newer, an AWS account, AWS CLI credentials, and an AWS region.

```sh
npm install
npm run build
npx cdk synth
npx cdk bootstrap
npx cdk deploy
```

`cdk deploy` creates billable AWS resources. Copy the stack outputs to the frontend `frontend/.env`:

| Stack output | Frontend variable |
| --- | --- |
| `ApiUrl` | `VITE_API_BASE_URL` |
| `UserPoolId` | `VITE_COGNITO_USER_POOL_ID` |
| `UserPoolClientId` | `VITE_COGNITO_USER_POOL_CLIENT_ID` |
| `HostedUiDomain` | `VITE_COGNITO_DOMAIN` |

The default allowed origins include Vite on ports 5173 and 5174. Set `CORS_ORIGINS` to comma-separated production origins before synth/deploy to replace those defaults. Set `COGNITO_DOMAIN_PREFIX` to an unused lowercase domain prefix before deployment if the generated default is already taken in your AWS region.

Email/password authentication and verification are ready after deployment. The stack creates a Cognito hosted UI domain and configures its OAuth callback URLs. To enable the Google button, configure Google as an identity provider in the deployed Cognito user pool, add the provider to the app client, and set the frontend `VITE_COGNITO_DOMAIN` to the `HostedUiDomain` output. Use the Cognito `/oauth2/idpresponse` URL as the Google OAuth callback.

## API

All routes except `GET /health` require a Cognito JWT in `Authorization: Bearer <token>`.

| Method and path | Purpose |
| --- | --- |
| `GET /health` | Health check |
| `GET /exchanges` | List exchanges the signed-in user belongs to |
| `POST /exchanges` | Create an exchange and organizer membership |
| `GET /exchanges/{id}` | Read an exchange roster and the caller’s own private details |
| `PATCH /exchanges/{id}` | Organizer edits or opens/closes registration before the draw |
| `DELETE /exchanges/{id}` | Organizer deletes the exchange and its records |
| `GET /join?code=...` | Read an invitation preview |
| `POST /join` | Join by invitation code |
| `PUT /exchanges/{id}/me` | Update own location, preferences, note, and pre-draw exclusions |
| `PUT /exchanges/{id}/me/wishlist` | Update own private wishlist |
| `POST /exchanges/{id}/draw` | Organizer starts a constrained draw after closing registration |
| `GET /exchanges/{id}/assignment` | Check draw/reveal state; returns recipient details only after reveal |
| `POST /exchanges/{id}/assignment/reveal` | Reveal only the signed-in participant’s recipient and wishlist |
| `POST /exchanges/{id}/leave` | Leave before the draw |
| `DELETE /exchanges/{id}/participants/{participantId}` | Organizer removes a participant, including a secrecy-safe late rematch |
| `PATCH /profile` | Update the signed-in user’s name in exchange records |

The DynamoDB table stores event metadata, participant profiles, and giver-specific assignment records under separate sort-key prefixes. It does not provide an endpoint that reads or returns the whole assignment map. The Lambda role is scoped to the one table.

## Draw and dropout behavior

A complete assignment is found with randomized bipartite matching. Every participant gives to one other participant, every participant receives once, and that participant’s own exclusions are enforced. An impossible constraint set returns a conflict without writing assignments.

After a draw, the organizer can remove a participant. All assignments already revealed to their givers are fixed. Unrevealed assignments are rematched around the dropout. If an already revealed assignment points to the dropout, or if the remaining exclusions have no complete rematch, the operation returns a conflict and makes no changes. The assignment map remains server-side throughout.

Exchanges are limited to 30 participants so the bounded delete and rematch transactions remain within DynamoDB’s 100-item transaction limit. The table uses AWS-managed encryption, point-in-time recovery, and a retain policy on stack removal.
