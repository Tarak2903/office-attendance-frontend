# Office Attendance — frontend

Angular (standalone components, signals) + Amplify v6 (Auth only). Sign in with a password and an
authenticator-app code, then Sign In / Sign Out for the day. Admins also get a daily report and a
**Users** page to invite employees and reset a lost authenticator (no scripts needed).

The backend (Cognito, Lambda API, DynamoDB and the S3 website bucket) lives in the separate
**office-attendance-backend** repository. This repo only builds the site and uploads it to that bucket.

## Develop

```bash
npm ci
bash scripts/write-config.sh   # writes public/config.json from the deployed backend stack (needs AWS login)
npm start                      # http://localhost:4200
```

Quality gates (also run by CI): `npx ng lint`, `npx ng test --no-watch`, `npx ng build --configuration production`.

## Deploy

Merging to `main` runs `.github/workflows/deploy.yml`: build, assume the frontend deploy role via
GitHub OIDC (no stored AWS keys), then `scripts/deploy.sh` publishes to the S3 website.

Repository variables (Settings → Secrets and variables → Actions → Variables):
`AWS_REGION`, `AWS_DEPLOY_ROLE_ARN` (the `FrontendDeployRoleArn` output of the backend repo's bootstrap
stack), `PROJECT_NAME`, `OFFICE_TZ`, `SITE_URL`.

Manual deploy: copy `project.env.example` to `project.env`, run `aws sso login` (or `aws configure`), then
`bash scripts/deploy.sh`. The backend must be deployed first, since the config comes from its stack outputs.

## Runtime config

`/config.json` is generated at deploy time (`region`, `userPoolId`, `userPoolClientId`, `apiUrl`,
`appName`, `officeTz`). Never hard-code IDs in source.
