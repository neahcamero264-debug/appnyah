# Deploy to Netlify

The app uses [Netlify Database](https://docs.netlify.com/build/data-and-storage/netlify-database/), Netlify's managed PostgreSQL. Netlify provisions the database when the site is deployed and automatically applies the migration in `netlify/database/migrations/`. No external database account, manual SQL step, or `DATABASE_URL` setting is needed.

## One-time deployment

1. Put this project in a Git repository and connect that repository to Netlify, or deploy it with the Netlify CLI. A drag-and-drop static upload does not deploy the serverless function or provision the database.
2. Deploy the site. Netlify builds only the browser assets into `dist/`, bundles the function separately, installs `@netlify/database`, provisions PostgreSQL, and runs the migration as part of deployment.
3. Open the deployed site over HTTPS, create a username and password, and add a test plan. Log in from another browser to confirm account plans are shared.

Netlify Database is available on Netlify's credit-based plans, and database compute and bandwidth use credits. See [Netlify Database billing](https://docs.netlify.com/build/data-and-storage/netlify-database/billing-and-usage/).

Accounts and hashed passwords are stored in Netlify Database. The browser receives only an HTTP-only session cookie. New accounts inherit plans already saved in that browser's anonymous planner workspace. Existing plans in local storage are copied into PostgreSQL the first time the deployed site connects successfully. Logging out returns to an anonymous planner workspace; anonymous data is scoped to the browser cookie. Password reset and account recovery are not included.
