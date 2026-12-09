# Settings guide: Google address lookup, Microsoft Clarity, Vercel, Supabase

Do these in order. Nothing breaks if you skip one: each feature switches itself off when its key is missing.

## A. Supabase (once)
SQL Editor → paste and run, **in this order**: `supabase/migration_9.sql`, `migration_10.sql`, `migration_11.sql`. Each is safe to run twice.

## B. Google Cloud (address suggestions + "Use current location")
You need one Google account and a billing method (Google requires one even for the free usage).

1. Open https://console.cloud.google.com and sign in.
2. Top bar → project picker → **New project** → name `taeken-address` → **Create** → make sure it is selected.
3. **Billing**: menu ☰ → **Billing** → link or create a billing account (card/UPI as offered).
4. **Enable the two APIs**: ☰ → **APIs & Services** → **Library**. Search **Places API (New)** → open → **Enable**. Search **Geocoding API** → open → **Enable**. (Choose "Places API (New)", not the old "Places API".)
5. **Create the key**: ☰ → **APIs & Services** → **Credentials** → **Create credentials** → **API key**. Copy it. Click **Edit API key** (or the key name) and set:
   - **Name**: `taeken-server-key`
   - **API restrictions** → **Restrict key** → tick only **Places API (New)** and **Geocoding API** → Save.
   - **Application restrictions**: this key is used **only from our server (Vercel)**, never from the browser. A "website (HTTP referrer)" restriction does not work for server calls, and Vercel's server addresses are not fixed, so leave this on **None** and rely on the API restriction + the quota cap below. (If you later move to a server with a fixed IP, choose **IP addresses** and add it.)
6. **Daily quota cap** (the real protection against a surprise bill): ☰ → **APIs & Services** → **Enabled APIs & services** → click **Places API (New)** → **Quotas & system limits** → find the per-day request limit → **Edit** → set a number you are happy to pay for (for example 1,000 per day) → Save. Do the same for **Geocoding API**. (Menu wording changes in Google's console; if you can't find "per day", search "quotas" in the top search bar.)
7. **Budget alert**: ☰ → **Billing** → **Budgets & alerts** → **Create budget** → amount (for example ₹500/month) → alerts at 50%, 90%, 100% → email to you.
8. Check current prices and free monthly usage on Google's Maps Platform pricing page before you go live; they change.
9. **Add to Vercel** (section D): `GOOGLE_MAPS_API_KEY` = the key.
10. Test: open checkout → type 3 letters in **Area** → suggestions with "Powered by Google" appear; tap **Use current location** on your phone.
Without the key the form still works: customers type the area and the PIN fills city and state from our own PIN list.

## C. Microsoft Clarity (recordings + admin → Visitors → Watch recording)
1. Go to https://clarity.microsoft.com → sign in (Microsoft/Google/Facebook account) → **Add new project**.
2. Name `Taeken`, website `https://www.taeken.in`, category `Shopping` → **Add new project**.
3. **Settings → Setup** (or the "Install manually" page). You'll see a short script. The **Project ID** is the last value in it: the text after `"clarity","script",` (about 10 letters/numbers, e.g. `abcd1234ef`). **Do not paste the script anywhere**: our site already contains it.
4. Admin → **Settings → Microsoft Clarity** → paste the Project ID → Save. (Empty = Clarity off.) Allow about a minute for the page cache.
5. Optional: open your Clarity project's **Recordings** page, copy the address from the browser bar, and paste it in **Recordings page URL** (it must start with `https://clarity.microsoft.com/` or `https://clarity.ms/`). **Watch recording** buttons will open it.
6. In Clarity → **Settings → Masking**, keep masking on (Balanced or Strict). We also mark password, code and payment fields as masked ourselves. Razorpay's payment window is a separate frame and is not recorded.
7. Confirm it works: visit the site on your phone (not logged in as admin), browse a few pages, wait ~2 minutes, then check Clarity → Dashboard/Recordings. Recordings take a few minutes to show.
8. In admin, **Visitors → Watch recording** copies the visitor ID and opens Clarity; in Clarity use **Filters → Custom user ID** and paste it. (Clarity doesn't provide a direct link from our side, so this is the reliable route.) Clarity keeps recordings for about 30 days; the button then says "Recording expired".
9. Visitors in the EU/UK/Switzerland: Microsoft requires consent before Clarity records them. The site has one switch for this (`window.__tkClarityConsent`); if you sell there, add a consent banner later. Not for audiences under 18.
10. Staff: opening the admin once in a browser marks it as staff, so your own visits are not tracked or recorded.

## D. Vercel (all the variables)
Vercel → your project → **Settings → Environment Variables** → **Add**: Name, Value, tick **Production** (and Preview if you test there) → **Save**. **Changes apply only to a NEW deployment**: after adding, go to **Deployments** → ⋯ on the latest → **Redeploy**, and wait for **Ready**.

| Name | Value | Needed for |
|---|---|---|
| `GOOGLE_MAPS_API_KEY` | the key from B | Address suggestions, GPS → address. Server only: never put it in a `NEXT_PUBLIC_` variable. |
| `WHATSAPP_ADDRESS_TEMPLATE` | template name (optional) | Admin button "Send address confirmation (WhatsApp)" |
| `WHATSAPP_T_PLACED`, `WHATSAPP_T_SHIPPED`, `WHATSAPP_T_DELIVERED`, `WHATSAPP_T_CART` | template names | See `WHATSAPP_MESSAGES_SETUP.md` |
| `CRON_SECRET` | long random text | Abandoned-cart reminder job |
| `NEXT_PUBLIC_CLARITY_ID` | optional fallback | Normally leave empty: use Admin → Settings |

Address-confirmation template (optional, Utility, English), name it e.g. `taeken_address_confirm`:
`Hi {{1}}, thanks for your order {{2}} from TAEKEN. Please confirm your delivery address: {{3}}. Reply YES if it is correct, or send the correct address.`
Set `WHATSAPP_ADDRESS_TEMPLATE=taeken_address_confirm`.

Existing variables (Supabase, Razorpay, Resend, WhatsApp token/phone ID) stay as they are.

## E. Admin → Settings (new groups)
- **Address check (India)**: PINs you don't deliver to; PINs where COD is off; distance limit (default 35 km); "require prepaid when flagged" (off by default).
- **WhatsApp order messages**: switches, reminder hours (4), discount %, code validity.
- **Microsoft Clarity**: Project ID, recordings URL.
- **Team permission** "Visitors & recordings": give it to staff who may see visitors (Admin → Settings → Team & roles).

## F. Privacy policy text
Policies you've already saved in Admin → Legal pages are **not** overwritten. Open **Privacy Policy** there and add under "Information we collect":

> **Location (only if you choose):** if you tap "Use current location" at checkout, your device location is used once to fill in your delivery address. It is sent to Google (Geocoding/Places) to turn it into an address and is kept with the order only to help us check the address is deliverable.
> **Site activity and recordings:** we use Microsoft Clarity to see how visitors use the site (clicks, scrolling, pages). Recordings are held by Microsoft for about 30 days. Password, code and payment fields are masked, and your name, phone, email and address are not sent to Clarity.
> **WhatsApp messages:** we send your order confirmation, tracking and delivery updates on WhatsApp (Meta). If you tick the box at checkout we also send one reminder about a bag you left behind.

## G. Checks after deploying
1. Vercel Deployments shows **Ready**. 2. Run the three migrations. 3. Add the variables + redeploy. 4. Place a test COD order: WhatsApp "placed" arrives; open its link. 5. Admin → Orders → open it: address check, visitor block. 6. Admin → Visitors loads.
Developers: `npm run test` runs the automated tests.
