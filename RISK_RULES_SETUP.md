# Checkout risk rules, COD token and call-check list

## 1. Do these in order
1. Supabase > SQL editor: run `supabase/migration_12.sql` (safe to run twice). Until you run it the site keeps working; risk data is just not saved.
2. Vercel > Settings > Environment Variables, add:
   - `RISK_IP_SALT` = any long random text (20+ characters). Without it, no IP information is stored at all.
   - `GOOGLE_MAPS_API_KEY` is already used by the address search (needed for the location button and the "typed address" rule).
3. Upload the files in this zip to GitHub, wait for Vercel Deployments to show **Ready**.
4. Admin > Settings > "Order risk rules": check the rules and the mode, Save. Press "Test now" under Address search status.

## 2. What it does
- **Risky order** = any rule with *Mark risky* ticked fired. It shows a red "Call to check" badge in Orders, a risk block at the top of the order, the dashboard tile "Risky orders to call", and the filter Orders > Risk > To call. Press **Call done** (with a note) after you phone the customer. Who and when are saved.
- **COD token** = for cash-on-delivery customers only, when mode is **On** and a rule with *Ask token* ticked fired (default: Duplicate order and High value). The customer sees only: "An advance of Rs 99 is needed for cash on delivery on this order. Pay Rs 99 now and Rs Z on delivery." They pay it through the normal Razorpay window and it is deducted from the cash due. If the usual COD advance % is larger, the larger one is used.
- **Mode**: On = mark risky and ask tokens. Record only = mark risky, never ask a token. Off = nothing.
- Customers never see the words risky, rule or reason. Risk data is stored in its own staff-only tables (`order_risk`, `phone_marks`, `risk_audit`, `checkout_risk`, `risk_settings`), not on the order row a customer can read.
- The server re-checks everything when the order is created: wrong COD amount gives a "the amount changed" message with the new figures (409), COD at a PIN with COD off is refused (422) with the saving, a double click returns the same order.
- Trusted / Always flag buttons per phone number, a delivery outcome (RTO / Refused) on shipped orders, and "Token refund due (manual)" when an order with a paid token is cancelled before it ships.

## 3. Defaults
| # | Rule | Mark risky | Ask token | Limit |
|---|------|-----------|-----------|-------|
| 1 | Last order not delivered (RTO / refused / cancelled after shipping) | on | off | |
| 2 | Same IP, new identity (14 days) | on | off | |
| 3 | Reached checkout too fast | on | off | 30 s |
| 4 | GPS far from the PIN | on | off | 20 km |
| 5 | Address typed, not from Google (skipped if Google is down or no key) | on | off | |
| 6 | House number has no digit | on | off | |
| 7 | Landmark junk | on | off | |
| 8 | Area junk | on | off | |
| 9 | Duplicate order (30 days) | on | **on** | |
| 10 | High value | on | **on** | Rs 5,000 |
| 11 | Several units of one product | on | off | 2 |
| 12 | No COD answer for the PIN | on | off | |
| 13 | Added to bag too fast | off | off | 5 s |
| 14 | Checkout form too fast | off | off | 20 s |
| 15 | PIN and state mismatch (PIN list vs Google) | on | off | |
| 16 | Area not in the PIN list | off | off | |
Token Rs 99. Mode On.

## 4. Checkout form (customer side)
Order: full name, email, phone, house/flat no. (with the compact "Use current location" button on its right), landmark, area (Google suggestions after 2 letters and a 250 ms pause, 5 max, "Powered by Google", arrow keys, only while typing), PIN. City and state are hidden and filled from the PIN list. One error message under the field, focus goes to the first error, typed text is kept. Location uses watchPosition (high accuracy, stops at 40 m or 9 s); house and landmark stay empty. Pay online is first and default. The checkout button is red for COD and off-white for online; the token line has reserved space so nothing jumps.

## 5. Text to paste into your policy pages (I did not touch your saved policy text)
**Terms, under Payments:** "For cash-on-delivery orders we may ask for a small advance payment online (shown at checkout before you confirm). The advance is part of your order total and is deducted from the amount you pay on delivery. If we cancel the order before it ships, the advance is refunded to the original payment method."
**Privacy, under Information we collect:** "To prevent fraud we keep a one-way encoded (hashed) form of your network address, not the address itself, along with your order details and how you moved through the checkout. We use this only to check orders and protect customers and the store."

## 6. NOT done / not tested (please read)
- **Courier COD-by-PIN check: not built.** You have not told me the courier, and I will not invent endpoints. The order of checks is built (COD-off list, then the new "COD confirmed" list in Settings, then a cache table, then "no answer"). Rule 12 stays quiet until you fill the "COD confirmed" list or a courier is connected. Tell me the courier and I will add it (token only from a Vercel variable).
- **Statuses**: the database now allows Out for delivery / RTO / Refused, but the order screens I could not see (`lib/orderMeta.js`, `components/admin/Bits.js`) were missing from my copy, so I did not wire those into the status dropdown. RTO and Refused are recorded as a "delivery outcome" on shipped orders instead; rule 1 reads it.
- Not built: the "Did you mean..." spelling suggestion, the Risky checkouts outcome report, verdicts on the Abandoned page, optional COD phone verification changes, T1 to T4 beyond the three timings shown (to checkout, to add, on form) plus re-open count.
- The same-address-under-another-phone quality check is not built; duplicate orders (rule 9) and the PIN/state/area rules are.
- Tested: all 16 rules and boundaries, token maths, COD-by-PIN order, fact gathering with a fake database, and the create/risk-quote routes with mocked data (token 99 asked, amount-changed 409, COD-off 422). **Not tested:** a full production build and the browser at 360/390/1280 px. My copy of your project was missing files, so I could only syntax-check the pages and components. After deploying, check Vercel says Ready and place one test COD order.
- Files in this zip that replace existing ones (if you changed any of them by hand since the last update, merge instead): `components/CheckoutForm.js`, `components/AddressFields.js`, `app/api/checkout/create/route.js`, `app/api/address/pin/route.js`, `lib/pricing.js`, `lib/adminSchema.js`, `lib/actions/admin.js`, `components/admin/SettingsForm.js`, the admin Settings, Orders, Order page, Orders export and Dashboard pages, `supabase/schema.sql`.

## 7. Decisions for you
- Your message said risky orders are for a call and the others get a COD token. The spec's defaults ask a token only for Duplicate and High value, so most orders get neither. If you want every non-risky COD order to pay a token, tick *Ask token* on more rules.
- Several customers behind one shared connection (office, college wifi) can trigger rule 2. Turn it off or use "Trusted" on regulars.
- The PIN list stays in `data/pins.json` on the server (not a database table).
- The per-minute limiter resets when Vercel starts a new instance; it is a courtesy guard.

## 0. Why this zip is bigger (read first)
Your first deploy of the risk update failed with "Module not found" because the earlier big update (address check, Clarity, WhatsApp messages: 73 files) had not been uploaded to GitHub. This zip contains that earlier update AND the risk update together, so upload ALL of it (keep the folder structure, replace when asked). Also run `supabase/migration_9.sql`, `migration_10.sql`, `migration_11.sql` and `migration_12.sql` if you have not yet. `package.json` is not included. `next.config.js` is included (it ships the PIN list with the checkout routes).

(Update: this zip no longer contains lib/format.js. An earlier copy overwrote your newer one and broke the build. The extra statuses were never needed, RTO and Refused are recorded as a delivery outcome.)
