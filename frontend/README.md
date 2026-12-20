# Secret Santa

A React, TypeScript, and Vite app for organizing private Secret Santa exchanges. Authentication uses Amazon Cognito through AWS Amplify Auth. Exchange data and draw assignments are stored by the AWS backend.

## Frontend development

```sh
npm install
cp .env.example .env
npm run dev
```

Deploy the AWS backend in the separate `Santa backend` project first. Copy its `ApiUrl`, `UserPoolId`, `UserPoolClientId`, and `HostedUiDomain` stack outputs into `frontend/.env` using the variable names shown in `.env.example`.

The user pool verifies email with a code. The signup and password reset pages collect and submit those codes. Google sign-in needs a Google identity provider configured in the Cognito user pool and app client; email and password sign-in work without that provider.

## Backend

The backend project provisions Cognito, an API Gateway HTTP API with a Cognito JWT authorizer, Lambda, and an encrypted DynamoDB table with point-in-time recovery. Run these commands in the backend folder:

```sh
npm install
npm run build
npx cdk synth
npx cdk bootstrap
npx cdk deploy
```

AWS credentials and a selected AWS region are required for bootstrap and deploy. Deploying creates cloud resources and may incur AWS charges.

## Exchange privacy and draws

The API returns only the current member’s private participant data. Other participants’ wishlists, notes, preferences, and exclusions are not included in the roster response. The complete assignment map is never returned. A participant can request only their own assignment, and the recipient’s wishlist appears after that participant reveals the match.

Draws use randomized bipartite matching, so self-assignments and each participant’s exclusions are avoided when a complete matching exists. The organizer can remove a late dropout and request a rematch. Any participant who already revealed their match keeps it. The removal is rejected without changes when the revealed recipient is the person being removed or no valid rematch preserves those revealed assignments.

The API caps exchanges at 30 people so event deletion and late-rematch updates fit within DynamoDB transaction limits.
