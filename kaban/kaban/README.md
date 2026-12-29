# Kaban

A simple money tracker in Philippine pesos that installs on your iPhone Home Screen.

## Try it first (no accounts needed for the data)
Once it is online (Part 3), tap **Explore with sample data**. The figures are made up and stay on your phone.
You can do Parts 1 and 3 and skip Part 2 if you only want to try it.

## Setup (all free, done on a computer)

Unzip the download first. You now have a folder called `kaban`.

### Part 1. Put the code on GitHub
1. Create an account at https://github.com.
2. Install **GitHub Desktop** from https://desktop.github.com and sign in.
3. Choose **File > New repository**. Name: `kaban`. Note the "Local path". Click **Create repository**.
4. Choose **Repository > Show in Finder** (Windows: **Show in Explorer**).
5. Copy everything *inside* the unzipped `kaban` folder into that window. To also see the files starting
   with a dot, press **Cmd + Shift + .** on a Mac (Windows: **View > Show > Hidden items**).
6. Back in GitHub Desktop, type `First version` in the Summary box, click **Commit to main**,
   then **Publish repository**. Keep **"Keep this code private"** ticked.

### Part 2. Create the database (Supabase)
1. Create an account at https://supabase.com and click **New project**. Name it `kaban`, pick the
   **Singapore** region, and save the database password in a password manager.
2. Open **SQL Editor > New query**. Open `supabase/migrations/0001_init.sql` in Notepad or TextEdit,
   copy all of it, paste, and click **Run**. You should see "Success". Run it only once.
3. Find two values and keep the tab open:
   - **Project URL** (the **Connect** button at the top, or **Project Settings > Data API**)
   - **Publishable** key, or **anon public** key (**Project Settings > API Keys**)

> Never copy the **secret** or **service_role** key into this app or Vercel.

### Part 3. Put it online (Vercel)
1. Create an account at https://vercel.com using **Continue with GitHub**.
2. Click **Add New > Project** and **Import** `kaban`. Leave the build settings as they are.
3. Open **Environment Variables** and add (skip if you skipped Part 2):

   | Name | Value |
   |---|---|
   | `VITE_SUPABASE_URL` | your Project URL |
   | `VITE_SUPABASE_ANON_KEY` | your publishable or anon key |

4. Click **Deploy**. Copy your web address (like `https://kaban-xxxx.vercel.app`).
   If you add or change the variables later, go to **Deployments > ... > Redeploy**.

### Part 4. Connect sign-in
1. In Supabase: **Authentication > URL Configuration**. Set **Site URL** to your Vercel address,
   and add the same address under **Redirect URLs**.
2. Open your address, tap **Create account**, then tap the link in the email Supabase sends.
3. Then, in Supabase **Authentication > Sign In / Providers**, turn **off**
   "Allow new users to sign up", so nobody else can register.

### Part 5. Install on your iPhone
1. Open your address in **Safari**.
2. Tap **Share**, then **Add to Home Screen**, then **Add**.
3. Open Kaban from the icon and sign in (the Home Screen app signs in separately from Safari).

## First-time use
1. **Accounts > Add account** for each bank, e-wallet and your cash. The opening balance is what it holds today.
2. Tap **+** to record spending, income or a transfer.
3. If a balance drifts from your bank, edit the account and use **Reconcile**.

## How figures are calculated
- Balance = opening + income - expenses - transfers out + transfers in +/- adjustments.
- Transfers and adjustments are never counted as income or expense.
- Savings rate = (income - expenses) / income.
- Money is stored as whole centavos.

## What is in this version (Phase 1)
Sign-in and password reset, dashboard, accounts, reconcile, expense / income / transfer, calculator,
parent and child categories, search and filters, list and calendar history, hide balances, dark mode,
installable app that opens without internet.

**Not built yet**
- Phase 2: budgets, savings goals, sinking funds, Available to Spend, recurring transactions
- Phase 3: credit cards, installments, loans. Until then net worth does **not** subtract what you owe.
- Phase 4: reports and charts, CSV / Excel import and export, backup and restore, PDF
- Phase 5: household sharing, offline entry and sync, more insights
- Also later: split transactions, receipt photos, weekly view, account deletion

**Good to know**
- Saving needs an internet connection for now.
- There is **no in-app backup yet**. Don't make Kaban your only record until Phase 4.
- Free Supabase projects pause after about a week without use; press **Restore** in Supabase.

## For a developer
`npm install`, `npm run dev`, `npm test`, `npm run build`. `scripts/test-db.sh` checks the database
security rules on a throwaway local PostgreSQL. Add database changes as new files in `supabase/migrations`.
