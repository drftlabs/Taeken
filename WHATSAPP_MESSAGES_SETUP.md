# WhatsApp order messages: placed, shipped, delivered, abandoned cart (setup)

Your WhatsApp number is shared by 3 brands, so **the store name is written inside every template** (below). The code only fills in the variables.
You already have the WhatsApp token and phone-number ID from `WHATSAPP_SETUP.md` (the COD code). These messages use the same two values.

## 1. What is sent, and when

| Message | Template env var | Sent when | Category |
|---|---|---|---|
| Order placed | `WHATSAPP_T_PLACED` | COD: the moment the order is placed. Online: after Razorpay confirms payment (never for an unpaid order). | Utility |
| Order shipped | `WHATSAPP_T_SHIPPED` | You mark an order **Shipped** with a tracking number (or import tracking numbers). Not re-sent if you save again with the same number. | Utility |
| Order delivered | `WHATSAPP_T_DELIVERED` | You mark an order **Delivered** in admin (later this can be driven by the courier). | Utility |
| Abandoned cart | `WHATSAPP_T_CART` | A scheduled job (every 30 min) finds carts left for 4+ hours (Settings), whose owner ticked "remind me on WhatsApp" and has not ordered since. One reminder per cart. | Marketing |

A message that fails (number not on WhatsApp, template not approved, Meta down) is logged and **never blocks the order**. If a template env var is empty, that message is simply off.

## 2. Create the 4 templates (Meta WhatsApp Manager)
business.facebook.com → **WhatsApp Manager** → **Account tools** → **Message templates** → **Create template**.
For each: pick the **Category**, a **Name** (lowercase, numbers, underscores), **Language: English**, then the body below. Add **sample values** for every `{{n}}` when asked (Meta rejects templates without them). Add the button under **Buttons → Call to action → Visit website → Dynamic**, and paste the URL with `{{1}}` at the end.

**1) Name `taeken_order_placed`** (Utility)
```
Hi {{1}}, your TAEKEN order {{2}} is confirmed. Item: {{3}}. Amount: ₹{{4}}. Tap below to view your order or change it until it ships.
```
Button text `View or edit order`, URL `https://www.taeken.in/o/{{1}}`
Samples: Asha · TK-1001 · Kuro Racer (UK 8) · 2,098 · (button) 3f9a1c0b7d2e4a68b5c1d9e0f2a47b13

**2) Name `taeken_order_shipped`** (Utility)
```
Hi {{1}}, your TAEKEN order {{2}} ({{3}}) has shipped via {{4}}. Tracking number: {{5}}. Tap below to track it.
```
Button `Track order`, URL `https://www.taeken.in/o/{{1}}`
Samples: Asha · TK-1001 · Kuro Racer (UK 8) · Delhivery · DLV123456789

**3) Name `taeken_order_delivered`** (Utility)
```
Hi {{1}}, your TAEKEN order {{2}} has been delivered. Thank you for shopping with TAEKEN.
```
Button `View order`, URL `https://www.taeken.in/o/{{1}}`  (the button is required: the code always sends it)
Samples: Asha · TK-1001

**4) Name `taeken_cart_recovery`** (Marketing)
```
Hi {{1}}, you left {{2}} in your TAEKEN bag. Order within {{3}} hours and get {{4}}% off. Tap below to complete your order.
```
Button `Complete order`, URL `https://www.taeken.in/r/{{1}}`
Samples: Ravi · Kuro Racer (UK 8) · 48 · 5 · (button) BACK1A2B3C4D

Rules Meta enforces (so a template isn't rejected): a body can't start or end with a variable, two variables can't sit side by side, and variables can't hold line breaks. The code already keeps values on one line. If you change the wording, **keep the same number and order of variables** or the message will fail. Approval is usually minutes to a day. Promotional wording (discounts) can be reclassified as Marketing by Meta; Marketing messages are billed at a different rate: check Meta's current WhatsApp pricing page.

## 3. Vercel environment variables
Project → **Settings → Environment Variables** (tick Production), then **redeploy**:

| Name | Value |
|---|---|
| `WHATSAPP_T_PLACED` | `taeken_order_placed` |
| `WHATSAPP_T_SHIPPED` | `taeken_order_shipped` |
| `WHATSAPP_T_DELIVERED` | `taeken_order_delivered` |
| `WHATSAPP_T_CART` | `taeken_cart_recovery` |
| `CRON_SECRET` | a long random string (e.g. 40 letters/numbers). Vercel sends it to the reminder job automatically. |
| `NEXT_PUBLIC_SITE_URL` | `https://www.taeken.in` (probably already set) |

Optional `WHATSAPP_T_PLACED_LANG` etc. (default `en`). `WHATSAPP_TOKEN` and `WHATSAPP_PHONE_ID` already exist.

## 4. Supabase
SQL Editor → run `supabase/migration_11.sql` (after 9 and 10). It adds a private link for every order (existing orders get one too), the edit log, and the reminder columns. Safe to run twice.

## 5. Admin → Settings → "WhatsApp order messages"
Switches for each message, **reminder after (hours)** = 4, **reminder discount (%)** (you choose; **0 means no reminders are sent**), and how long the reminder code stays valid (default 48 h).

## 6. The abandoned-cart reminder
- Checkout has an **unticked** box: "Also remind me on WhatsApp if I leave something in my bag". No tick = no reminder.
- `vercel.json` runs `/api/cron/recovery` every 30 minutes (Vercel **Pro**: confirm under Project → Settings → Cron Jobs). It sends at most 25 per run, only for carts 4 h to 72 h old.
- Each reminder creates a **one-time** discount code (`BACK…`), visible in Admin → Discount codes. The link rebuilds the customer's bag at today's prices (sold-out items are dropped) and applies the code at checkout.
- Reminded carts show in Admin → Abandoned carts → "Reminder sent".

## 7. What the customer sees
- Link in the WhatsApp message: `taeken.in/o/<long private code>`. The code is the login for that one order.
- **Before shipping** the customer can change size, colour, quantity, add or remove products and change the address. Prices and stock are re-checked on the server.
  - Cash on delivery: the total can go up (extra is collected on delivery) or down.
  - Paid online: the total can go **down** (a refund note is created for you) but **not up** (they are asked to place a new order).
- **After shipping** the same link shows the courier, tracking number and tracking link, and editing is locked (also enforced on the server, so an old open page can't change a shipped order).
- **You** see: a red count next to *Orders* in the sidebar, a "✎ Customer edited" badge in the orders list, and on the order page what changed (old → new total, "REFUND TO PAY BACK MANUALLY: ₹…" or "Extra to collect on delivery: ₹…"). Click **Mark changes as seen** to clear it. If `ADMIN_NOTIFY_EMAIL` is set you also get an email.

## 8. Testing without real customers
1. Place a test COD order with your own number → the "placed" message arrives; open its button.
2. Admin → order → add courier + tracking number → **Mark as shipped** → "Saved · WhatsApp sent" appears; check the link now shows tracking.
3. Reminder: tick the box at checkout with your number, leave, set Settings → reminder hours to 1, wait for the next run (or open `/api/cron/recovery` with header `Authorization: Bearer <CRON_SECRET>`).
If a message does not arrive, Vercel → Logs → search `whatsapp` shows Meta's error code.

## 9. Delivered, tracking and later
- "Delivered" is sent when you mark it. To make it automatic, a courier webhook (Shiprocket/Delhivery etc.) can call the same function later; the template and the code path are already in place.
- Live courier status on the tracking page also needs a courier API; today the page shows courier + tracking number + link to the courier's tracking site.
