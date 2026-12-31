# Auxora Restaurant OS — Phase 1

Core restaurant platform on the Auxora base (PHP 8.1+ PDO + React).

## What's in Phase 1
- Smart POS / billing (dine-in / takeaway / delivery), KOT, discounts/packaging/delivery charges, GST, payments (cash/UPI/card/wallet)
- Floor & tables (areas, table status, tap table -> open order)
- Kitchen Display (KDS) with live tickets
- Menu (categories, items, veg/non-veg, availability, price)
- Orders list + bill view
- Reports (sales, by type, by payment mode, top items, tax, discounts)
- Customers + loyalty points
- Settings (profile, theme, own service keys: WhatsApp / Maps / Razorpay / mail)
- Auxora Control connector (public/auxora-connect.php) — connects + reports plans/customers
- Roles + auth, demo read-only mode

## Deploy (per Auxora playbook)
1. hPanel DNS: A record `restro` -> YOUR.SERVER.IP
2. CloudPanel: Add PHP site `restro.auxorasystems.com`, PHP 8.3, Root Directory = `<site>/restro/public`
3. Upload + extract this zip into `htdocs/restro.auxorasystems.com/restro/`
4. MySQL: create DB `auxorarestrodb` + user (host 127.0.0.1); set them in storage/config.php
   (or leave config as-is to use the SQLite fallback)
5. SSL: Let's Encrypt
6. Open the site -> Setup screen -> create owner account
7. Control: Add product -> key -> it auto-pairs on first "Test and update"

## Demo data
`php bin/demo.php`        -> seeds "Auxora Spice Kitchen" (owner@spice.test / owner123)
`php bin/demo.php --demo` -> also turns on demo (read-only) mode

## Added in 1.1
Day close and Z-report, cashier shift, GST report (CSV), split and join bills, table booking and waitlist, loyalty points, coupons,
Razorpay on the online ordering page, offline billing with sync, installable app, Windows print helper with auto-cut.

## Phases next
2: inventory/recipe, purchase/vendor, variations/add-ons, QR menu
3: online ordering + delivery, CRM/WhatsApp, finance, AI layer
4: subscription trial flow, native apps
