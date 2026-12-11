# Deploy to Netlify

The app uses [Netlify Database](https://docs.netlify.com/build/data-and-storage/netlify-database/), Netlify's managed PostgreSQL. Netlify provisions the database when the site is deployed and automatically applies the migration in `netlify/database/migrations/`. No external database account, manual SQL step, or `DATABASE_URL` setting is needed.

## One-time deployment

1. Put this project in a Git repository and connect that repository to Netlify, or deploy it with the Netlify CLI. A drag-and-drop static upload does not deploy the serverless function or provision the database.
2. Deploy the site. Netlify builds only the browser assets into `dist/`, bundles the function separately, installs `@netlify/database`, provisions PostgreSQL, and runs the migration as part of deployment.
3. Open the deployed site over HTTPS and add a test plan. Reload the page to confirm it persists.

Netlify Database is available on Netlify's credit-based plans, and database compute and bandwidth use credits. See [Netlify Database billing](https://docs.netlify.com/build/data-and-storage/netlify-database/billing-and-usage/).

Each browser gets a random, HTTP-only session cookie and its own planner data. This version has no user accounts, so data is not shared across browsers or devices. Existing plans in that browser's local storage are copied into PostgreSQL the first time the deployed site connects successfully. Clearing the browser's site cookies creates a new anonymous planner workspace; there is no account recovery.
