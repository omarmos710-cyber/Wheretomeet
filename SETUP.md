# Netqabel Fein — setup from your phone

Everything here works in a phone browser. You never need a terminal.
Do the steps in order. Each one is short.

---

## Stage 1 — Database and the places import

### Step 1. Create a free Supabase account and project

1. Open **https://supabase.com/dashboard** and sign up with your GitHub account
   (the "Continue with GitHub" button). You won't be asked for a card.
2. Tap **New project**.
   - **Name:** `netqabel-fein`
   - **Database password:** tap **Generate a password**, then **copy it and
     save it in your notes app**. You need it in step 2.
   - **Region:** *Central EU (Frankfurt)*, the closest free region to Cairo.
   - Plan: **Free**.
3. Tap **Create new project** and wait about 2 minutes until it's ready.

### Step 2. Copy the database address

1. In your project, tap the **Connect** button at the top of the page.
2. Choose the **Connection string** tab, type **URI**, method **Session pooler**.
   (Not "Direct connection": GitHub can't reach that one.)
3. Copy the line. It looks like:
   `postgresql://postgres.abcdefgh:[YOUR-PASSWORD]@aws-0-eu-central-1.pooler.supabase.com:5432/postgres`
4. In your notes app, replace `[YOUR-PASSWORD]` (including the square brackets)
   with the password from step 1. That full line is your **DATABASE_URL**.

### Step 3. Give the address to GitHub as a secret

1. Open this link in your phone browser:
   **https://github.com/omarmos710-cyber/Wheretomeet/settings/secrets/actions/new**
2. **Name:** `DATABASE_URL`
3. **Secret:** paste the full line from step 2.
4. Tap **Add secret**.

The secret is stored by GitHub, encrypted. It never appears in the code.

### Step 4. Run the import

**With the GitHub app:** open the *Wheretomeet* repository, then
**Actions**, **Import places**, then the **Run workflow** button, then
**Run workflow** again.

**With the browser:** open
**https://github.com/omarmos710-cyber/Wheretomeet/actions/workflows/import-places.yml**
and tap **Run workflow**, then the green **Run workflow** button.

The import takes about 5–15 minutes. It creates the tables, downloads every
matching place in Greater Cairo from OpenStreetMap in 49 small map tiles, removes
duplicates and saves everything to Supabase.

### Step 5. Check the result

Tap the run when it shows a green tick, then scroll to the **Summary**. You'll see:

- **Places in the database:** a table with how many places are in each category
  (Eat, Coffee, Wander, Explore) and the total.
- **Top areas:** which neighbourhoods have the most places.

You can also see the data itself: in Supabase, open **Table Editor**, then **places**.

The import also runs automatically on the 1st of every month.

> If the run shows a red cross, tap it and then the failed step. "DATABASE_URL
> secret is not set" means you should redo step 3. "password authentication failed"
> means the password in the line is wrong. Redo step 2.

---

## Notes

- **Ratings:** there is no free rating source that works without a credit card
  (Google, Foursquare and Yelp all need a billing account or have restrictive
  terms). The app doesn't show fake ratings. It ranks by fairness only and hides
  the rating filter. The database has an empty `rating` column in case a free
  source shows up later.
- **Free tier pause:** Supabase pauses free projects after a week without use.
  Once the app is live, normal use keeps it awake. If it ever pauses, open the
  Supabase dashboard and tap **Restore**. It's free.
