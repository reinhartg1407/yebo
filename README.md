# YEBO

**YOUR words, YOUR language.** Press a key, talk in any language (or mix them), and YEBO writes it in that language's own script.

© 2026 REINdev Africa (PTY) LTD. All rights reserved.

## What is in here

| Folder | What it is |
| --- | --- |
| `public/index.html` | The website: home, pricing, download, sign up and sign in, checkout, account, contact, feedback |
| `public/app/` | The YEBO web app: Dictate, translate, My languages, shortcut, account |
| `public/js/` | The code for both. `yebo.js` is the shared login and settings, used by the website and the app |
| `api/` | Small server functions that run on Vercel: payments (Paystack), dictation, translation, account delete |
| `supabase/schema.sql` | The database: accounts, settings, minutes used, payments, messages, feedback |
| `speech-server/` | Starting point for the speech engine (Meta Omnilingual ASR on a GPU). Not running yet |

## How the pieces fit

```
 Website (/)  ─┐                ┌─ Supabase: logins + database
               ├─ one account ──┤
 Web app (/app)┘                └─ /api on Vercel ─┬─ Paystack (payments)
                                                   └─ Speech server (GPU, later)
```

- **One account everywhere.** The website and the app both sign in with Supabase, so plan, minutes, My languages and shortcut are the same on every device. The desktop and phone apps will use the same login later.
- **Payments.** The website asks `/api/pay/start` for a Paystack payment page. Paystack sends the person back, `/api/pay/verify` checks the payment, and `/api/pay/webhook` hears about renewals and cancellations. Prices are kept on the server (`api/_lib/server.js`).
- **Dictation.** The app records the microphone and sends it to `/api/transcribe`, which checks the free minutes and passes the sound to the speech server. Until the speech server exists, the app says it is not switched on yet.
- **Secrets** live only in Vercel's settings (see `.env.example`). Nothing secret is in this code.

## Getting it live

Follow **[SETUP.md](SETUP.md)**. It is written step by step, no coding needed.

## Trying it on your own computer

```
npm install
cp .env.example .env    # then fill in your test keys
npm run local           # open http://localhost:3000
```

## Still to do

- Speech server on a GPU (cost to be agreed first), with language identification and translation.
- Final prices (the R79 / R790 / R59 prices are placeholders).
- Real contact email, terms of use and privacy policy pages.
- Desktop app (Windows, Mac, Linux) with a system-wide hotkey, then the Android and iPhone keyboards.
