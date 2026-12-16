# Payment options (online offer + cash on delivery options)

1. Supabase > SQL editor: run `supabase/migration_13.sql` (adds orders.pay_plan). Also run migration_12 if not done yet.
2. Admin > Settings:
   - **Online payment offer**: discount type (none / percentage / fixed rupees), value, a maximum for percentages, and the delivery charge on online orders (free above the minimum / always free / always paid).
   - **Cash on delivery options**: Option 1 and Option 2 (pay X% now, customer saves Rs, free delivery tick). These open Razorpay for X%. "Pay everything on delivery" with its COD charge (and an optional normal-shipping tick), confirmed on WhatsApp when the WhatsApp code tick is on.
3. Click Save. Prices come from these settings on the server, so the customer cannot change them.

Defaults until you save: online no discount, free above the minimum; COD option 1 = 10% now, no saving, no free delivery, no COD charge; option 2 off; pay-everything-on-delivery on with the COD charge you had (Rs 99), no extra shipping.

Notes
- The WhatsApp "remind me if I leave my bag" is now on by default and no longer shown at checkout.
- The risk token (Rs 99) applies only to "pay everything on delivery". The pay-now options are already an advance.
- The discount shown on the order and in the admin is the total of coupon + online discount / pay-now saving.
- This update also restores the delivery-days, return-days and "WhatsApp code" settings in `lib/pricing.js` that the checkout reads.
