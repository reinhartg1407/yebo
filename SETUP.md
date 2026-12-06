# Getting YEBO live: step by step

You need four free accounts. Do them in this order. **Never paste a key or password into a chat.** Keys only go into Vercel's settings page (step 3).

Takes about an hour. Nothing here costs money except the domain name (step 5).

---

## 1. Supabase (logins and database) — free

1. Go to **supabase.com** and press **Start your project**. Sign up with your GitHub account.
2. Press **New project**. Name: `yebo`. Pick a strong database password and save it in your password manager. Region: **Africa (Cape Town)** if offered, otherwise the closest one. Press **Create**.
3. When it is ready, open **SQL Editor** (left side) → **New query**. Open the file [`supabase/schema.sql`](supabase/schema.sql) in GitHub, copy all of it, paste it in, and press **Run**. You should see "Success".
4. Open **Project Settings → API Keys** (or **Data API**). You will need three things later. Leave this tab open:
   - **Project URL** (looks like `https://abcd.supabase.co`)
   - **Publishable key** (or the older **anon public** key). This one is safe to be public.
   - **Secret key** (or the older **service_role** key). This one is SECRET.

## 2. Paystack (payments) — free to open

1. Go to **paystack.com** and press **Create a free account**. Choose South Africa. Use the company **REINdev Africa (PTY) LTD**.
2. You can start in **Test mode** straight away. Going live later needs your company registration documents and bank details. Paystack will ask for them.
3. In the dashboard, open **Settings → API Keys & Webhooks**. Leave this tab open. You will need the **Test Secret Key** (starts with `sk_test_`). It is SECRET.
4. Optional, so Pro renews by itself every month: open **Plans** (under Subscriptions/Products) and create two plans:
   - "YEBO Pro monthly", R79, interval Monthly
   - "YEBO Pro yearly", R790, interval Annually
   Each plan gets a code that starts with `PLN_`. Keep those two codes.

## 3. Vercel (puts the website on the internet) — free

1. Go to **vercel.com** and press **Sign Up**. Choose **Continue with GitHub**. The free Hobby plan is fine to start.
   *Note: Vercel's free plan is for non-commercial use. Once YEBO takes real payments, switch to the Pro plan (about US$20 a month), or tell me and I'll move it to Netlify or Cloudflare.*
2. Press **Add New → Project**, find **yebo** and press **Import**.
3. Framework Preset: **Other**. Leave the rest as it is.
4. Open **Environment Variables** and add these, one by one (name on the left, value on the right). Copy the values from your Supabase and Paystack tabs:

   | Name | Value |
   | --- | --- |
   | `SUPABASE_URL` | Supabase Project URL |
   | `SUPABASE_ANON_KEY` | Supabase Publishable (anon) key |
   | `SUPABASE_SERVICE_ROLE_KEY` | Supabase Secret (service_role) key |
   | `PAYSTACK_SECRET_KEY` | Paystack Test Secret Key (`sk_test_...`) |
   | `PAYSTACK_PLAN_PRO_MONTHLY` | Monthly plan code `PLN_...` (optional) |
   | `PAYSTACK_PLAN_PRO_YEARLY` | Yearly plan code `PLN_...` (optional) |

5. Press **Deploy**. After a minute you get an address like `yebo-abc.vercel.app`. Open it: the website is live. The app is at `/app`.

## 4. Connect the pieces

1. **Supabase email links.** In Supabase open **Authentication → URL Configuration**. Set **Site URL** to your Vercel address (for example `https://yebo-abc.vercel.app`). Under **Redirect URLs** add `https://yebo-abc.vercel.app/**`. Save.
2. **Paystack webhook.** In Paystack **Settings → API Keys & Webhooks**, set **Test Webhook URL** to `https://yebo-abc.vercel.app/api/pay/webhook`. Save.
3. **Try it.** Create an account on the website, confirm the email, choose Pro, and pay with Paystack's test card **4084 0840 8408 4081**, any future date, CVV **408**, PIN **0000**, OTP **123456**. Your account should show Pro and a payment.

## 5. Your own domain — about R100 to R200 a year

1. Buy a name such as `yebo.co.za` (if it is free) from a South African registrar like **domains.co.za**, **Afrihost** or **xneelo**.
2. In Vercel open your project → **Settings → Domains** → type your domain → **Add**. Vercel shows one or two records to add at your registrar. Copy them into the registrar's **DNS** page. It can take up to a day to start working.
3. Then update the addresses from step 4 to the new domain, and in Vercel add one more variable: `SITE_URL` = `https://yebo.co.za`, and press **Redeploy**.

## 6. Later: going live with payments

When Paystack approves your business, swap `PAYSTACK_SECRET_KEY` in Vercel for the **Live Secret Key** (`sk_live_...`), create the same two plans in live mode, update the plan codes and set the **Live Webhook URL**. The "Test mode" note on the site disappears by itself.

## 7. Later: the speech engine

This needs a rented GPU server and costs money each month (roughly R1,000 to R5,000 at the start). Nothing will be set up until you agree the cost. Then two more variables go into Vercel: `SPEECH_SERVER_URL` and `SPEECH_SERVER_TOKEN`. See [`speech-server/README.md`](speech-server/README.md).

---

### Where things are kept

- **Contact messages and feedback:** Supabase → **Table Editor** → `messages` and `feedback`.
- **Accounts and plans:** Supabase → Table Editor → `profiles`.
- **Payments:** Paystack dashboard, and Supabase table `payments`.
