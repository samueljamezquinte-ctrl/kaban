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
   copy all of it, paste, and click **Run**. You should see "Success". Then do the same with
   `0002_planning.sql` and `0003_cards.sql`, in that order. Run each only once.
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

## Updating an existing install
Existing records are not changed.
1. Database: **Phase 4 needs no new script.** (If you never ran `0003_cards.sql`, run it once in Supabase
   **SQL Editor > New query** before uploading.)
2. GitHub: open the folder that contains `package.json`, choose **Add file > Upload files**, drag in everything
   *inside* the unzipped `kaban` folder, then click **Commit changes**.
3. Vercel redeploys by itself. When it shows **Ready**, close Kaban on your iPhone and open it again (twice if needed).

(New install: run `0001`, `0002`, then `0003`.)

## Reports, import, export and backup
All are under **More**.
- **Reports**: compare any two months, yearly summary, and charts. Past months' net worth is rebuilt from your records.
- **Import**: CSV or XLSX bank or card exports (not old `.xls`, not PDF). Choose the account, match the columns,
  check the preview, then confirm. Rows already imported are skipped. Money arriving on a card or loan is set to
  Skip because it is usually your own payment; choose **Transfer from** to record it. Templates stay on that device.
- **Export**: CSV, Excel, PDF or JSON. PDF shows "PHP" instead of the peso sign.
- **Backup**: save the backup file to Files or iCloud about once a month. Restore adds what is missing, never
  deletes, and replaces changed records only if you tick the box. Restore into the same sign-in the backup came
  from; moving a backup to a second account in the same database is not supported.
- Backup and export files are not password protected.

## Credit cards and loans
- Add cards under **More > Credit cards**. Never enter a card number or CVV.
- The amount you owe when adding a card should match your latest balance. If you list an installment you are
  already paying, its unpaid months must be included in that amount.
- A purchase is an expense the day you buy. A payment is a transfer to the card, not a second expense.
- Statement amount = owed on the statement day, minus installment months not billed yet.
  It is due on the next due day. Banks move dates around weekends and add fees or interest, so check your real
  statement and use **Reconcile** (edit the card) or record the fee as an expense on the card.
- **Refunds:** delete or edit the original purchase. Recording a refund as income would inflate your income.
- Loans are accounts of type **Loan**. Pay them with a transfer; record interest as an expense.

## Planning figures
- **Goals and sinking funds** earmark money you already have. They never add to your assets.
- **Available to Spend** = cash and bank − money set aside − bills still due this month (including overdue)
  − investment transfers still due − planned contributions not yet made this month
  − card balances (except installment months not billed yet). Loan payments due this month count as bills.
  Budgets are limits and are not subtracted.
- A fund's **needed per month** = amount left / whole months to the target month (at least 1).
- **Rollover** carries unused budget forward, not overspending. Weeks start on Monday.
- **Recurring** items wait under **Upcoming** until you tap Record or Mark paid. There are no push notifications.

## What is in this version (Phases 1 to 4)
Sign-in, accounts, transactions, categories, budgets, goals, sinking funds, recurring bills,
Available to Spend, credit cards, statements and due dates, installments, loans, reports and charts,
CSV / Excel import, CSV / Excel / PDF / JSON export, backup and restore, dark mode, installable app.

**Not built yet**
- Phase 5: household sharing, offline entry and sync, more insights
- Also later: split transactions, receipt photos, weekly history view, account deletion, push notifications

**Good to know**
- Saving needs an internet connection for now.
- Free Supabase projects pause after about a week without use; press **Restore** in Supabase.

## For a developer
`npm install`, `npm run dev`, `npm test`, `npm run build`. `scripts/test-db.sh` checks the database
security rules on a throwaway local PostgreSQL. Add database changes as new files in `supabase/migrations`.
