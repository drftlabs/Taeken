# Update note: address check, visitors & Clarity, WhatsApp order messages

Builds on the earlier Vercel CPU/caching + image update (deploy that first if you haven't). **Deploy order:** upload files → Vercel shows **Ready** → run migrations 9, 10, 11 in Supabase → add variables → redeploy. Details: `SETTINGS_GUIDE.md` and `WHATSAPP_MESSAGES_SETUP.md`.

## What changed
**Part A: address entry and check (India)**
- Checkout address order: *Use current location* → House/flat no. → Area (Google suggestions after 3 letters, "Powered by Google") → PIN / City / State (auto-filled from a server-side India Post PIN list; area dropdown when a PIN has several areas) → Landmark. House and landmark are always typed.
- GPS is asked only when the button is tapped; denied/failed → no error, cursor goes to House no. Works with no Google key or Google down (typing + PIN list).
- Server-side check at order creation: hard blocks (unknown PIN, junk/missing house/area/landmark, PIN on your "not serviceable" list, COD at a COD-off PIN); soft flags (pinned location far from the PIN, PIN differs from Google's, COD without a confirmed phone); city/state corrected from the PIN list. Result + reasons saved on the order.
- Admin: "⚑ Check address" badge, reasons + Google Maps link on the order, address columns in the order export, WhatsApp "send address confirmation" button, settings for the two PIN lists, distance, "require prepaid when flagged" (off).
**Part B: Clarity + Visitors**
- Clarity loads only when a Project ID is set, after the page is idle, never for staff/bots, only visitor id + short tags are sent. Password/code fields are masked.
- Admin → **Visitors** (own permission): one row per visitor, filters, search, 50/page, CSV, Watch recording; visitor timeline on the order page and the abandoned-cart page.
**Part C: WhatsApp messages (new)**
- Order placed, shipped (with tracking), delivered, and a 4-hour abandoned-cart reminder with a one-time discount code. Templates carry the store name in their own text.
- Customer link `/o/<private code>`: change size/colour/quantity/products/address until shipped; after shipping it shows tracking and locks. Owner sees a sidebar count, a list badge, and the change list with manual-refund / extra-COD notes.
- Reminder job `/api/cron/recovery` every 30 min (`vercel.json`), opt-in checkbox at checkout (unticked).

## Migrations (in order)
`migration_9.sql` (order address columns), `migration_10.sql` (visitors table + functions), `migration_11.sql` (edit links, edit log, reminder columns). All safe to re-run. `schema.sql` contains all of them.

## New variables / settings
`GOOGLE_MAPS_API_KEY`, `WHATSAPP_T_PLACED/SHIPPED/DELIVERED/CART`, `CRON_SECRET`, optional `WHATSAPP_ADDRESS_TEMPLATE`; Settings groups *Address check*, *WhatsApp order messages*, *Microsoft Clarity*.

## Verified (automated + headless browser against stand-in Google, WhatsApp and Clarity)
- 38 unit/static tests pass (`npm run test`); production build passes.
- Address form: typed, GPS (phone and laptop note), denied location, Google down, no Google key, multi-area dropdown, unknown PIN, PIN edit refills; one Google session token per entry; details asks only address fields; key never in page/browser files; PIN data not in browser files.
- Order API: blocks and flags, COD-off PIN, blocked PIN, reasons saved, visitor linked.
- Visitors/orders/abandoned/settings pages at 320, 390 and 1280 px; staff without the permission cannot open or export Visitors; bots, `/admin` paths and staff browsers create no visitor rows; Clarity absent when ID empty, loaded after idle when set, only `identify`/`set visitor` calls, no personal data.
- WhatsApp flow: placed message (template, variables, button token), a failing send does not block the order, ship sends tracking once, delivered, edit page (size, qty, added product, address, stock moved correctly, totals re-priced on the server), prepaid can't go up / goes down with a refund note, edit refused after shipping, admin badge/count/panel/mark-seen, reminder job (opt-in only, 4 h, not if ordered, once, one-time code), reminder link rebuilds bag and applies the code.
- Checked against official docs earlier: Google Places (New) Autocomplete/Details field mask and session tokens, Geocoding; Clarity API/identify/consent notes. Not documented, so **not built**: reading Clarity ids from our side, a direct recording link.

## NOT tested (please check on the live site)
Real Google calls and quotas · real GPS on phones and Safari · real recordings appearing in Clarity · a real Razorpay order · **real WhatsApp delivery and Meta template approval** (the templates must be approved before messages flow) · SMS · ad blockers · running the migrations on the live database · the 30-minute cron on Vercel · page weight with the real Clarity script (it loads after idle from Microsoft; our own code adds one small component).

## Things to know
- **PIN list source:** built from the MIT-licensed npm package `india-pincode` (India Post directory data), because data.gov.in could not be reached from my workspace. Check it against the official file, and add the data.gov.in attribution if its licence requires it. Rebuild with `scripts/build-pins.mjs`.
- Rate limiting of the address/edit APIs is per server instance (best effort); the Google daily quota cap is the real guard.
- A visitor row is written when an order is *created*, before payment.
- Only fully ordinary COD orders get the "phone not confirmed" flag.
- Edited orders keep the price already agreed for items already on the order; added items use today's price; a discount code is dropped (and noted) if it no longer applies.
- Recordings URL setting now accepts `clarity.microsoft.com` links.

## Decisions for the owner
1. Reminder opt-in box is **unticked** by default (safest for Meta rules; ticking by default would send more reminders). Change in `components/CheckoutForm.js` (`useState(false)` for `wa`).
2. Reminder discount % is **blank = reminders off** until you set it.
3. Prepaid orders can't be topped up from the link (they place a new order); refunds are manual, as you decided.
4. Edits allowed while status is Paid or Packing; Shipped locks.
5. Distance limit 35 km, "require prepaid when flagged" off, single-digit house numbers allowed.
6. Delivered message is sent when you mark Delivered; automatic courier-driven delivery comes later.
