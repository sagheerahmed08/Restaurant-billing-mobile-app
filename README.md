# Digitize (digidine) — Restaurant Billing & POS

[![React](https://img.shields.io/badge/React-18.2.0-61DAFB?logo=react)](https://reactjs.org/)
[![Vite](https://img.shields.io/badge/Vite-6.3.5-646CFF?logo=vite)](https://vitejs.dev/)
[![TailwindCSS](https://img.shields.io/badge/TailwindCSS-3.3.3-38B2AC?logo=tailwind-css)](https://tailwindcss.com/)
[![Supabase](https://img.shields.io/badge/Supabase-2.39.0-3ECF8E?logo=supabase)](https://supabase.com/)
[![Capacitor](https://img.shields.io/badge/Capacitor-8.5.1-119EFF?logo=capacitor)](https://capacitorjs.com/)

A mobile-first restaurant point-of-sale and billing app: table management, takeaway orders, a kitchen-stage order queue, a menu editor, customer records, staff accounts with role-based permissions, sales reports, and printable/WhatsApp-able invoices — backed by Supabase (Postgres + Auth + Realtime) and shippable both as a web app (GitHub Pages) and a native Android app (Capacitor).

> **Naming note:** this codebase has gone through three names and shows all of them. The in-app title/branding is **Digitize**, `package.json`'s internal name is still `dress-shop-billing` (left over from the app's original dress-shop-billing incarnation — see [restaurant_schema.sql](restaurant_schema.sql), which migrates *away* from that domain), and the Android app display name is **digidine** (`com.digibill.app` package ID). They're all the same app.

---

## Table of contents

- [Feature overview](#feature-overview)
- [Tech stack](#tech-stack)
- [Architecture](#architecture)
- [Project structure](#project-structure)
- [Pages & routes](#pages--routes)
- [Modals & popups](#modals--popups)
- [Reusable / composition components](#reusable--composition-components)
- [Layout & design system](#layout--design-system)
- [Roles & permissions](#roles--permissions)
- [Database schema](#database-schema)
- [Supabase Edge Function](#supabase-edge-function)
- [Mobile app (Capacitor / Android)](#mobile-app-capacitor--android)
- [Deployment](#deployment)
- [Getting started](#getting-started)
- [NPM scripts](#npm-scripts)
- [Known quirks](#known-quirks)
- [License](#license)

---

## Feature overview

- **Table management** — live floor-plan grid, per-table running totals, occupied/free/bill-requested status, request-bill / cancel-bill-request flow.
- **Dine-in ordering** — build an order against a table, adjust quantities, apply discounts, settle with cash/UPI/card.
- **Takeaway counter** — a kitchen-stage queue (`pending → preparing → ready → completed`), "send to kitchen, pay later" or settle immediately.
- **Order & invoice history** — searchable, paginated, filterable by type/status/date range; full invoice detail view.
- **Invoice editing & voiding** — owners can edit a settled invoice's items/discount/customer and recompute totals, or hard-delete an order.
- **Menu management** — categories, items, per-item variants (e.g. half/full), availability toggle, image URL, soft-delete protection when an item is referenced by past orders.
- **Customer directory** — auto-captured from checkout (by phone), purchase history, lifetime spend, manual add/edit/delete.
- **Staff & roles** — 4-tier RBAC (owner/manager/cashier/server) enforced in both the UI and the database; add staff, change roles, reset passwords, self-service password change.
- **Reports & analytics** — date-ranged sales totals, dine-in vs takeaway split, payment-method breakdown, top-selling items, hourly/daily trend chart.
- **Printable invoices** — 58mm / 80mm / A4 receipt layouts, auto-print on settle, native Android print bridge with a browser fallback.
- **WhatsApp billing** — send a settled bill to the customer's phone via the WhatsApp Cloud API (server-side Edge Function; access token never touches the client).
- **Live notifications** — in-app bell for "table requesting bill" and "takeaway kitchen stage changed" alerts, with mute/dismiss and a chime.
- **Dark mode & theming** — 4 accent themes, full light/dark palette, "Liquid Glass" translucent surfaces.
- **Realtime sync** — tables, orders, menu, and notifications all update live across devices via Supabase Realtime, with optimistic-concurrency guards to prevent two cashiers double-settling the same order.
- **Fail-closed authentication** — every route and database table requires an authenticated, active `staff` row (never falls back to open access), with TOTP MFA (`AAL2`) enforced in RLS for owner-only actions.
- **Native Android shell** — Capacitor-wrapped WebView app with a hardware back-button handler (closes dialogs → blurs inputs → navigates back → confirms exit) and an app-exit confirmation dialog.

## Authentication

### Architecture

```
Client (React / Capacitor)
  ├─ Password / Google OAuth (PKCE) / Email 6-digit OTP / TOTP MFA
  ▼
Supabase Auth (JWT, AAL1 / AAL2, sign-ups disabled)
  ├─ Postgres RLS (is_active_staff(), app_can(), is_aal2())
  │   └─ Tables: orders, order_items, menu_*, customers, staff, audit_log
  └─ Deno Edge Functions (service_role kept in Supabase secrets only)
      ├─ admin-create-staff   (verifies owner JWT → creates user + staff row)
      ├─ admin-update-owner   (verifies owner JWT → updates primary owner email)
      ├─ send-security-email  (verifies JWT → sends Brevo transactional email)
      └─ verify-pin           (verifies active session → pgcrypto POS PIN check)
```

### Dashboard & Secret Checklist

1. **Supabase → Authentication → Sign In / Providers**:
   - Disable **Allow new users to sign up**.
   - **Email**: set OTP length to `6` and OTP expiry to `600` seconds (10 minutes).
   - **Google**: enable provider, set Web Client ID + Secret, and add the Android Client ID (`com.digibill.app` + debug/release SHA-1) under **Authorized Client IDs**.
   - **Security**: set minimum password length `>= 8`, enable **Leaked Password Protection**, enable **CAPTCHA** (Cloudflare Turnstile or hCaptcha), keep JWT expiry at `3600s` with refresh-token rotation and reuse detection enabled.
   - **URL Configuration**: set Site URL and Redirect URLs to your GitHub Pages URL (`/auth/callback`) and Android scheme only.
2. **Brevo SMTP & Edge Function Secrets**:
   - Configure custom SMTP (`smtp-relay.brevo.com:587`) in Supabase → Authentication → Emails → SMTP Settings, with click/open tracking disabled on auth emails.
   - Paste the HTML templates from `email-templates/` into Supabase → Authentication → Emails → Templates (`otp-login.html`, `forgot-password-code.html`, `invite-user.html`, `confirm-signup.html`).
   - Set Edge Function secrets: `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, `BREVO_SENDER_NAME`, `SUPPORT_EMAIL`.
3. **Environment Variables**:
   - Copy `.env.example` to `.env.local` for local builds and set `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` as GitHub Actions repository secrets.

### First Owner, Adding Staff & Password Reset

- **First owner**: create the owner user in Supabase → Authentication → Users, run `supabase_auth_hardening_migration.sql` (after the earlier auth/RBAC migrations), edit the email in `bootstrap_owner.sql`, and run it once.
- **Adding staff**: owners enable TOTP MFA in **Settings → My Account** (`AAL2`), then add staff in **Settings → Users & Staff**. `admin-create-staff` creates the user with `must_change_password = true`, forcing them to set their own password on first sign-in.
- **Password reset (Web & Android)**: tapping **Forgot password?** emails a 6-digit recovery code (`resetPasswordForEmail` → `verifyOtp({ type: 'recovery' })`), so the flow works identically on web and Android with no deep links. Saving the new password signs out other devices and triggers `send-security-email` via Brevo.

## Tech stack

| Layer | Technology |
|---|---|
| UI framework | React 18.2, React Router DOM 6.16 |
| Build tool | Vite 6.3 (+ `@vitejs/plugin-react`, Terser minification) |
| Styling | TailwindCSS 3.3, `tailwindcss-animate`, CSS variables (HSL) for theming, `class-variance-authority`, `tailwind-merge`/`clsx` |
| Component primitives | Radix UI (Alert Dialog, Dialog, Dropdown Menu, Label, Radio Group, Avatar, Checkbox, Slider, Tabs, Toast, Slot) |
| Animation | Framer Motion 10 |
| Icons | Lucide React |
| Backend / DB | Supabase (PostgreSQL, Row Level Security, Auth, Realtime, Edge Functions) |
| Mobile shell | Capacitor 8 (`@capacitor/core`, `@capacitor/android`, `@capacitor/app`) |
| Printing | `react-to-print` (web) + a custom native `AndroidPrintBridge` hook (Android) |
| Messaging | Meta WhatsApp Cloud API, called from a Supabase Edge Function (Deno) |
| Testing | Vitest |
| Linting | ESLint 8 (`eslint-config-react-app`) |
| CI/CD | GitHub Actions → GitHub Pages (web build only) |

## Architecture

```
┌─────────────────────────────── React SPA (src/) ───────────────────────────────┐
│                                                                                  │
│  App.jsx                                                                        │
│   ├─ Router: HashRouter (Android/native) or BrowserRouter (web, basename set)   │
│   ├─ AuthProvider          ─┐  contexts/AuthContext.jsx                         │
│   ├─ ShopSettingsProvider   │  contexts/ShopSettingsContext.jsx                 │
│   ├─ ThemeWrapper           │  toggles <html class="dark">                      │
│   ├─ RequireStaff           │  shows Login.jsx if auth is configured & no       │
│   │                         │  session; otherwise passes through (open mode)    │
│   ├─ AndroidBackHandler     │  native back-button + exit-confirm dialog         │
│   ├─ Layout                 │  bottom tab bar + page container                  │
│   │   └─ RequireCapability  │  per-route RBAC guard → AccessRestricted.jsx      │
│   │        └─ <Routes>      │  page components (see "Pages & routes")           │
│   └─ Toaster                   global toast notifications                       │
│                                                                                  │
│  Data layer: src/hooks/*.js — one hook per domain (orders, tables, menu,        │
│  reports, notifications, printer settings), each wrapping Supabase queries +    │
│  `supabase.channel(...).on('postgres_changes', ...)` realtime subscriptions.    │
│                                                                                  │
│  src/lib/*.js — supabase client, print bridge, WhatsApp sender, chart math,     │
│  table-status derivation, className helper.                                     │
└──────────────────────────────────────────────────────────────────────────────────┘
                                    │  supabase-js (HTTPS + WebSocket)
                                    ▼
┌───────────────────────────── Supabase project ─────────────────────────────────┐
│  Postgres: menu_categories, menu_items, menu_item_variants, restaurant_tables,  │
│  orders, order_items, customers, shop_settings, staff                          │
│  Row Level Security: open (`using(true)`) until supabase_auth_migration.sql     │
│  runs, then role-gated via app_role()/app_can() (supabase_rbac_migration.sql)   │
│  DB triggers: guard_order_state() (blocks illegal status transitions),          │
│  guard_last_owner() (can't demote the only owner), handle_new_staff()          │
│  (auto-provisions a staff row — first user becomes owner)                      │
│  Realtime: publication on restaurant_tables / orders / order_items / menu_items│
│  Auth: email/password, staff-managed (no public sign-up)                       │
│  Edge Function: send-whatsapp-bill (Deno) → Meta WhatsApp Cloud API            │
└──────────────────────────────────────────────────────────────────────────────────┘
```

**State management** is deliberately not a single global store: two React Contexts hold cross-cutting state (`AuthContext` for session/role/capabilities, `ShopSettingsContext` for shop config/currency/theme), and every domain (orders, tables, menu, reports, notifications) gets its own custom hook that owns its Supabase query + realtime subscription + mutation functions. Pages compose these hooks directly rather than reading from a central store.

**Capability checks live in two places on purpose**: `src/lib/permissions.js` gates the UI (hide a button, redirect a route) for responsiveness and UX; `supabase_rbac_migration.sql`'s `app_can()` function + RLS policies enforce the same matrix in the database, since the client-side check is "a convenience, not a security boundary."

## Project structure

```
bill.v4-main/
├── android/                        # Capacitor-generated native Android project
├── public/                         # Static assets served as-is (favicon, .htaccess)
├── resources/                      # App icon & splash screen source images
├── supabase/
│   └── functions/send-whatsapp-bill/index.ts   # Deno Edge Function
├── src/
│   ├── components/
│   │   ├── ui/                     # Radix-based primitives (button, dialog, toast, …)
│   │   ├── shared/                 # Cross-page building blocks (PageHeader, SearchInput, …)
│   │   ├── dashboard/              # Dashboard sub-components
│   │   ├── order/                  # OrderWorkspace / PaymentWorkspace / SettledBill
│   │   ├── tableorder/             # MenuItemPicker, OrderItemsList
│   │   ├── orderdetail/            # EditOrderModal
│   │   ├── customer_detail/        # CustomerInfoCard, CustomerEditModal, PurchaseHistory
│   │   ├── reports/                # SalesChart
│   │   ├── settings/               # One file per Settings sub-page
│   │   ├── notifications/          # NotificationBell
│   │   └── *.jsx                   # Top-level pages (Dashboard, Tables, Menu, Orders, …)
│   ├── contexts/                   # AuthContext, ShopSettingsContext
│   ├── hooks/                      # useOrders, useTables, useMenu, useReports, …
│   ├── lib/                        # supabase client, print, whatsapp, chart math, table status
│   ├── utils/                      # dateUtils
│   ├── App.jsx                     # Router + route table + guards
│   ├── main.jsx                    # Entry point
│   └── index.css                   # Tailwind layers + CSS-variable theme tokens
├── *.sql                           # Database schema + migrations (run in order, see below)
├── capacitor.config.json           # Native app config (appId, webDir, …)
├── vite.config.js                  # Build config (web vs. `--mode capacitor`)
└── .github/workflows/deploy.yml    # GitHub Pages CI/CD
```

## Pages & routes

All routes except `/settings/*` and `/reports` and `/menu` are open to every signed-in staff member; the gated ones are marked below. See [Roles & permissions](#roles--permissions) for what each capability means.

| Route | Component | Capability |
|---|---|---|
| `/` | [Dashboard.jsx](src/components/Dashboard.jsx) | — |
| `/tables` | [Tables.jsx](src/components/Tables.jsx) | — |
| `/tables/:tableId` | [TableOrder.jsx](src/components/TableOrder.jsx) | — |
| `/takeaway` | [Takeaway.jsx](src/components/Takeaway.jsx) | — |
| `/takeaway/new` | [TakeawayOrder.jsx](src/components/TakeawayOrder.jsx) | — |
| `/menu` | [Menu.jsx](src/components/Menu.jsx) | `menu.manage` |
| `/orders` | [Orders.jsx](src/components/Orders.jsx) | — |
| `/orders/invoice/:invoiceNumber` | [OrderDetail.jsx](src/components/OrderDetail.jsx) | — |
| `/customers` | [Customers.jsx](src/components/Customers.jsx) | — |
| `/customers/:customerId` | [CustomerDetail.jsx](src/components/CustomerDetail.jsx) | — |
| `/reports` | [Reports.jsx](src/components/Reports.jsx) | `reports.view` |
| `/settings` | [Settings.jsx](src/components/Settings.jsx) | `settings.access` |
| `/settings/restaurant` | [RestaurantSettings.jsx](src/components/settings/RestaurantSettings.jsx) | `settings.shop` |
| `/settings/appearance` | [AppearanceSettings.jsx](src/components/settings/AppearanceSettings.jsx) | `settings.access` |
| `/settings/payments` | [PaymentMethodSettings.jsx](src/components/settings/PaymentMethodSettings.jsx) | `settings.shop` |
| `/settings/staff` | [StaffSettings.jsx](src/components/settings/StaffSettings.jsx) | `staff.view` |
| `/settings/printer` | [PrinterSettings.jsx](src/components/settings/PrinterSettings.jsx) | `settings.shop` |
| *(no route — shown by `RequireStaff`)* | [Login.jsx](src/components/Login.jsx) | — |

### Dashboard — `/`
Home screen. A header with greeting + notification bell, a 2×2 KPI grid (today's revenue with vs-yesterday delta, menu items with available count, tables occupied with occupancy %, total orders with open count), an hourly revenue trend chart, the day's last 5 settled orders, and a 4-icon quick-actions row (add menu item, orders, customers, reports).

### Tables — `/tables`
Floor-plan grid of dine-in tables. Status filter pills (All / Free / Occupied / Bill Requested). Each card shows capacity and, while occupied, a live running total and item count. "Add Table" opens a dialog; free tables can be removed (with confirmation). Tapping a card opens that table's order.

### Table order — `/tables/:tableId`
Two-step dine-in flow for one table: **order step** (menu picker + current items + totals bar) then **payment step** (customer details, discount, payment method, settle). Supports *Request Bill* / *Cancel Bill Request*, *Close without charging*, and shows a settlement receipt after payment. Subscribes to realtime table-status changes so two devices looking at the same table stay in sync.

### Takeaway queue — `/takeaway`
Counter/pickup order board with **Active** and **Completed today** tabs. Each order can be advanced through kitchen stages (`pending → preparing → ready`), closed without charging, or settled. "New" opens the takeaway builder.

### New takeaway order — `/takeaway/new`
Same order-then-payment flow as a table order, but for a takeaway ticket with no table attached. Two ways to finish: **Send to Kitchen (pay later)** creates an unpaid order, or **Settle Order** collects payment immediately.

### Menu — `/menu`
Full CRUD for the menu: search, category tabs (built from existing categories plus an "Other" bucket), and an availability filter. Items show price (or a "from" price when they have variants), an availability badge, and a per-item menu (Edit / Activate-Deactivate / Delete). Deleting an item that's been ordered before is blocked server-side — the UI suggests deactivating instead. "Add Item" opens the menu item form.

### Orders — `/orders`
Searchable order/invoice history across dine-in and takeaway. Filter pills for type (All/Dine In/Take Away/Paid/Open/Cancelled) and date range (Any/Today/Yesterday/7 Days/30 Days/Custom), a debounced search box (invoice #, customer, phone, table), and "Load more" pagination. Rows with an invoice number link to the invoice detail page.

### Order detail / invoice — `/orders/invoice/:invoiceNumber`
A single invoice: customer, line items, subtotal/discount/tax/grand total, and an "Edited" timestamp if it was ever changed after settlement. Actions: **Edit** (owner-only in practice — opens the invoice editor), **Delete** (hard-deletes the order and its items, frees the table if it was still open), **Print**.

### Customers — `/customers`
Customer directory with search (name/phone/email), each row showing computed order count and lifetime spend (paid orders only). Add/Edit/Delete, plus a "jump to invoice number" shortcut. Read-only for the `server` role.

### Customer detail — `/customers/:customerId`
One customer's profile card (avatar initials, contact info, stats, "customer since" date, Edit) plus their full paid-order purchase history with per-order Print/View actions.

### Reports — `/reports`
Date-ranged analytics: summary cards (total sales, total orders, average order value, new customers), a trend chart, a dine-in-vs-takeaway breakdown, a payment-method breakdown, and a top-10 selling items list. All figures are computed from settled (`paid`) orders only.

### Settings — `/settings`
A hub listing **Manage** (Orders & Invoices, Customers, Reports) and **Configure** (Restaurant Details, Payment Methods, App Preferences, Users & Staff, Printer Settings) links, each shown or hidden based on the signed-in role's capabilities, plus a support mailto link and Logout.

#### Restaurant Details — `/settings/restaurant`
Shop name, GST/tax number, address, phone, email, currency, tax rate, return policy, WhatsApp sender config (phone number ID + template name — the access token itself lives server-side as an Edge Function secret), and an editable list of custom key/value fields printed on every invoice.

#### App Preferences — `/settings/appearance`
Dark mode toggle and a 4-color accent theme picker (Default blue, Forest Green, Royal Purple, Sunset Orange).

#### Payment Methods — `/settings/payments`
Toggle which payment methods (Cash / UPI / Card) are offered at checkout; refuses to disable the last remaining one.

#### Users & Staff — `/settings/staff`
Staff directory and role management: add a staff member (creates both a Supabase Auth account and a `staff` row, without disturbing the owner's own session), change a member's role, activate/deactivate, rename, trigger a password-reset email, and a self-service "change my password" card. Shows a banner if the auth migration hasn't been run yet.

#### Printer Settings — `/settings/printer`
Per-device receipt configuration: paper size (58mm/80mm/A4), font scale, number of copies, and auto-print-on-settle. Includes a "Print Test Receipt" button and a reset-to-defaults action. Stored in `localStorage`, not the database (it's a per-device preference).

### Login
Shown in place of the app whenever the auth migration has been run and no one is signed in. Email/password form with friendly error messages; accounts are provisioned by an owner from Users & Staff, not self-registration.

## Modals & popups

| Modal | Opened from | Purpose |
|---|---|---|
| [PaymentModal.jsx](src/components/PaymentModal.jsx) | Table order / Takeaway / New takeaway | Pick payment method, enter cash tendered (with quick-fill rounding buttons), see change/shortfall, confirm settlement. |
| [MenuItemForm.jsx](src/components/MenuItemForm.jsx) | Menu page | Add/edit a menu item: name, price, category (with inline add/delete), description, image URL with preview, availability switch, and a repeatable variants list. Hand-rolled overlay (not Radix) so it can intercept the Android back button directly. |
| [EditOrderModal.jsx](src/components/orderdetail/EditOrderModal.jsx) | Order detail (Edit button) | Edit a *settled* invoice's customer info, table name, line items (via the embedded menu picker), and discount; recomputes totals live before saving. |
| [CustomerEditModal.jsx](src/components/customer_detail/CustomerEditModal.jsx) | Customer detail (Edit button) | Edit a customer's name/phone/email. |
| Add/remove table dialogs | Tables page | Add a table (name + capacity) or remove a free table, with a confirmation step. |
| Close-order-without-charging confirmation | Table order / Takeaway | Confirms cancelling an order with no payment taken. |
| Delete-invoice confirmation | Order detail | Confirms a hard delete of an order and its items. |
| Add/Edit/Delete customer dialogs | Customers page | Quick add/edit from the list view; delete is blocked if the customer has orders. |
| Add-user / Rename / Change-password dialogs | Staff settings | Provision a new staff account, rename a member, or change a password. |
| Variant picker | Menu item picker | When an item has size/portion variants (e.g. Half/Full), prompts for which one before adding it to the order. |
| Delete menu item / category confirmations | Menu page | Confirms destructive actions; blocked server-side if the item/category is still referenced. |
| Exit-app confirmation | Anywhere, Android hardware back button at the root route | "Press back again to exit" style confirmation before `CapacitorApp.exitApp()`. |

All of the above (except `MenuItemForm`, which is a custom portal) are built on the shared Radix wrappers in [dialog.jsx](src/components/ui/dialog.jsx) and [alert-dialog.jsx](src/components/ui/alert-dialog.jsx), which supply the app's consistent rounded, glass-tinted modal chrome.

## Reusable / composition components

- **dashboard/** — `DashboardHeader`, `MetricsGrid`, `QuickActions`, `RecentTransactions`, `RevenueChartCard` compose the Dashboard. (`InfoTabs.jsx`, `MainContentTabs.jsx`, `SoldItemsReport.jsx` exist but are no longer wired into `Dashboard.jsx` — see [Known quirks](#known-quirks).)
- **order/** — `OrderWorkspace` (menu picker + current items + totals, shared by dine-in and takeaway), `PaymentWorkspace` (customer info + discount + settle), `SettledBill` (post-payment receipt screen with print/WhatsApp/done actions).
- **tableorder/** — `MenuItemPicker` (search + category filter + variant-aware add-to-order grid), `OrderItemsList` (current order lines with qty controls).
- **reports/** — `SalesChart` (SVG trend chart, shares smoothing math with `RevenueChartCard` via `lib/chart.js`).
- **notifications/** — `NotificationBell` (unread badge, dropdown of live alerts, mute/dismiss).
- **customer_detail/** — `CustomerInfoCard`, `PurchaseHistory`.
- **shared/** — `PageHeader`, `SearchInput`, `FilterPills` (horizontal pill/tab row), `StatusBadge` (single source of truth for status colors/labels), `BackButton`, `AccessRestricted` (shown when a role hits a route it can't open), `AndroidBackHandler`.
- **Invoice.jsx** — the receipt renderer itself; `full` (printed — shop header, GST number, return policy, thank-you footer) vs `compact` (on-screen preview) variants, and a narrow 58mm stacked layout vs a tabular 80mm/A4 layout.
- **ui/** — Radix-based primitives: `button`, `dialog`, `alert-dialog`, `dropdown-menu`, `input`, `label`, `radio-group`, `switch`, `toast`/`toaster`.

## Layout & design system

- **App shell** ([Layout.jsx](src/components/Layout.jsx)) — a centered, max-width content column with a floating bottom tab bar (Dashboard / Tables / Take Away / Menu / Settings, filtered to what the signed-in role can open) that uses Framer Motion to slide an active-tab highlight between icons. Safe-area insets are respected for notched phones.
- **Visual language** — a "Liquid Glass" theme: translucent, blurred surfaces (`--glass-surface`, `--glass-blur` CSS variables) over a tinted background, rounded-2xl corners, soft layered shadows. All colors are HSL CSS variables in [index.css](src/index.css), so light/dark mode and the 4 accent themes (`data-theme="default|green|purple|orange"`) are just variable swaps — no component needs theme-aware logic.
- **Responsive** — mobile-first (this is primarily a phone/tablet counter app), but renders fine at desktop widths since the content column is capped and centered.
- **Accessibility note** — `StatusBadge` always pairs a status color with text, not color alone.

## Roles & permissions

Defined in [src/lib/permissions.js](src/lib/permissions.js) and mirrored in the database by `app_can()` in [supabase_rbac_migration.sql](supabase_rbac_migration.sql). Four roles:

| Role | Summary |
|---|---|
| **owner** | Full access, including staff, roles, and editing/voiding settled invoices. |
| **manager** | Everything operational, but can't change staff or roles. |
| **cashier** | Front counter: orders, payments, menu, and customers. |
| **server** | Floor service: take orders and request bills, no payments. |

| Capability | owner | manager | cashier | server |
|---|---|---|---|---|
| `orders.take` | ✅ | ✅ | ✅ | ✅ |
| `orders.settle` | ✅ | ✅ | ✅ | ❌ |
| `orders.close_free` | ✅ | ✅ | limited | ❌ |
| `menu.manage` | ✅ | ✅ | ✅ | ❌ |
| `tables.manage` | ✅ | ✅ | ❌ | ❌ |
| `settings.shop` | ✅ | ✅ | ❌ | ❌ |
| `customers.manage` | ✅ | ✅ | ✅ | read-only |
| `staff.view` | ✅ | ✅ | ❌ | ❌ |
| `staff.manage` | ✅ | ❌ | ❌ | ❌ |
| `staff.roles` | ✅ | ❌ | ❌ | ❌ |
| `invoice.edit` | ✅ | ❌ | ❌ | ❌ |
| `invoice.void` | ✅ | ✅ | limited | ❌ |
| `reports.view` | ✅ | ✅ | ✅ | ❌ |
| `reports.export` | ✅ | ✅ | ❌ | ❌ |
| `settings.access` | ✅ | ✅ | limited | own account only |

If the auth migration hasn't been run yet, `authRequired` is false and **every** route and nav item is shown unguarded — this is intentional, so a fresh database isn't locked before anyone exists to unlock it.

## Database schema

The app runs on Supabase/Postgres. Run the SQL files **in this order** against a fresh project; each is additive/idempotent and safe to re-run.

| # | File | Purpose | Required? |
|---|---|---|---|
| 1 | [restaurant_schema.sql](restaurant_schema.sql) | Base schema: drops the legacy dress-shop retail tables and creates the restaurant POS tables. Seeds Tables 1–8. RLS open (`using(true)`) on every table. | **Yes**, once |
| 2 | [supabase_pos_migration.sql](supabase_pos_migration.sql) | Adds `order_type`/`fulfillment_status`, table `capacity`, menu `image_url`, `amount_received`, `payment_methods`, and the `next_invoice_number()` sequence/function for sequential invoice numbers. Supersedes `supabase_takeaway_migration.sql`. | **Yes** |
| 3 | [supabase_auth_migration.sql](supabase_auth_migration.sql) | Creates `staff`, auto-provisions a staff row per new `auth.users` row (first user → `owner`, rest → `cashier`), and locks every table's RLS to signed-in active staff. | Optional — enables login |
| 4 | [supabase_rbac_migration.sql](supabase_rbac_migration.sql) | Adds the `server` role, `app_role()`/`app_can()` functions, and rewrites every write policy to the full capability matrix above. | Recommended once auth is on |
| 5 | [supabase_owner_safety.sql](supabase_owner_safety.sql) | Guarantees exactly one owner always exists; blocks demoting/deactivating the last owner. | Recommended with auth |
| 6 | [supabase_order_state_migration.sql](supabase_order_state_migration.sql) | DB trigger rejecting illegal order-status transitions (no reopening a paid/cancelled order, no skipping kitchen stages backwards). Superseded in effect by #7 but kept for reference. | Optional |
| 7 | [supabase_one_open_order_migration.sql](supabase_one_open_order_migration.sql) | Cleans up duplicate open orders per table and adds a partial unique index so a table can never have two open orders. | Recommended |
| 8 | [supabase_delete_policy_migration.sql](supabase_delete_policy_migration.sql) | Restricts hard-deleting an order to owners (except rolling back an empty failed takeaway insert). | Recommended with auth |
| 9 | [supabase_auth_policy_fix.sql](supabase_auth_policy_fix.sql) | Fixes a policy bug that blocked non-owners from ever settling a bill. | Required if #3 was run before this fix existed |
| 10 | [fix_customer_orders_link.sql](fix_customer_orders_link.sql) | Ensures `orders.customer_id → customers.id` and `orders.updated_at` exist on older databases. | Only if upgrading an old DB |

Without step 2, **Take Away, New Takeaway, and the Orders page all fail** — they query columns that migration creates.

### Tables & relationships

```
menu_categories ──┐
                   │ (name, referenced by text — not an FK)
menu_items ────────┼──< menu_item_variants (menu_item_id FK, CASCADE)
   │
   │ (menu_item_id FK)
   ▼
order_items ──> orders ──> restaurant_tables   (table_id FK, SET NULL)
                   │
                   └──> customers              (customer_id FK)

staff.id ──> auth.users.id   (1:1, CASCADE)
shop_settings                (single row, no FK — global config)
```

| Table | Key columns |
|---|---|
| `menu_categories` | `id`, `name` (unique), `sort_order` |
| `menu_items` | `id`, `name`, `category`, `price`, `description`, `is_available`, `image_url` |
| `menu_item_variants` | `id`, `menu_item_id → menu_items.id`, `name`, `price` |
| `restaurant_tables` | `id`, `name` (unique), `status` (`free`\|`occupied`\|`bill_requested`), `capacity` |
| `orders` | `id`, `table_id → restaurant_tables.id`, `table_name`, `order_type` (`dine_in`\|`takeaway`), `status` (`open`\|`paid`\|`cancelled`), `fulfillment_status` (`pending`\|`preparing`\|`ready`\|`completed`\|`cancelled`), `customer_id → customers.id`, `customer_name`, `customer_phone`, `subtotal`, `discount_type`, `discount_value`, `discount_amount`, `tax_amount`, `total_amount`, `amount_received`, `payment_method` (`CASH`\|`UPI`\|`CARD`), `invoice_number` (unique, sequential via `next_invoice_number()`), `whatsapp_status`, `created_at`, `closed_at`, `updated_at` |
| `order_items` | `id`, `order_id → orders.id` (CASCADE), `menu_item_id → menu_items.id`, `item_name`, `variant_name`, `unit_price`, `quantity`, `total_price` |
| `customers` | `id`, `name`, `phone` (unique), `email`, `created_at`, `updated_at` |
| `shop_settings` | single row: `shopname`, `address`, `phone`, `email`, `gstno`, `currency` (jsonb), `taxrate`, `returnpolicy`, `dark_mode`, `custom_fields` (jsonb), `theme`, `payment_methods` (jsonb), `whatsapp_phone_number_id`, `whatsapp_template_name` |
| `staff` | `id = auth.users.id` (PK, CASCADE), `email`, `full_name`, `role` (`owner`\|`manager`\|`cashier`\|`server`), `is_active` |

### Database-level safeguards

- `guard_order_state()` trigger — rejects reopening a settled/cancelled order, skipping kitchen stages out of order, or un-cancelling.
- `guard_last_owner()` trigger — refuses to demote or deactivate the only remaining owner.
- `handle_new_staff()` trigger — on `auth.users` insert, creates the matching `staff` row (first account becomes `owner`, every subsequent one `cashier` by default).
- Partial unique index `orders_one_open_per_table` — a table can have at most one `open` order at a time.
- `app_role()` / `app_can(capability)` — SECURITY DEFINER functions the RLS policies call to enforce the same role matrix as the client.

## Supabase Edge Function

[`send-whatsapp-bill`](supabase/functions/send-whatsapp-bill/index.ts) (Deno) — takes a settled order's details (phone, customer, invoice number, items, totals, payment method, shop name, WhatsApp phone-number ID, template name) from the client via `supabase.functions.invoke`, reads the `WHATSAPP_ACCESS_TOKEN` secret from its own environment (never shipped to the browser), formats the bill, and posts it to the Meta WhatsApp Cloud API as a template message.

## Mobile app (Capacitor / Android)

- **App identity** — `appId: com.digibill.app`, display name **digidine** ([capacitor.config.json](capacitor.config.json)).
- **WebView serving** — `webDir: dist`, `androidScheme: https`, mixed content disabled.
- **Routing** — the Android WebView has no server to fall back to `index.html`, so native builds use `HashRouter`; the web build uses `BrowserRouter` with the GitHub Pages sub-path as `basename`.
- **Asset paths** — `vite.config.js` builds with `base: './'` under `--mode capacitor` (relative paths, needed for the WebView) vs `base: '/bill.v4/'` for the web build.
- **Hardware back button** — [`AndroidBackHandler.jsx`](src/components/shared/AndroidBackHandler.jsx) + [`useAndroidBackButton.js`](src/hooks/useAndroidBackButton.js) implement, in priority order: dismiss the exit-confirm dialog → close any open overlay (synthetic Escape) → blur a focused text input → navigate back in history → show the exit-confirm dialog at the root route → `CapacitorApp.exitApp()`.
- **Printing** — on native Android with an injected `window.AndroidPrintBridge`, the DOM node (plus its stylesheets) is serialized and handed to the native bridge; elsewhere it falls back to the browser print dialog via `react-to-print`.
- **Plugins used** — only `@capacitor/core`, `@capacitor/android`, `@capacitor/app`. No camera/filesystem/push plugins are wired up yet, even though `android/app/build.gradle` conditionally applies the Google Services plugin if a `google-services.json` is present.

Build commands:

```bash
npm run build:mobile     # vite build --mode capacitor
npm run sync:android     # build:mobile, then `cap sync android`
```

Then open the `android/` project in Android Studio to build/sign the APK (a prebuilt [`Digibill-debug.apk`](Digibill-debug.apk) is checked in at the repo root).

## Deployment

**Web** — [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) builds on every push to `main` (Node 18, `npm ci && npm run build`) and publishes `dist/` to GitHub Pages via `actions/deploy-pages@v4`. This pipeline builds the **web** target only — the Android build is manual (see above).

**Android** — manual: `npm run sync:android`, then build/sign in Android Studio.

## Getting started

### Prerequisites
- Node.js 18+ and npm
- A Supabase project (or use the one already wired into [`src/lib/supabase.js`](src/lib/supabase.js) for local development)

### Install & run

```bash
npm install
npm run dev
```

The app will be available at `http://localhost:5173`. There's no `.env` step — the Supabase URL and anon/publishable key are set directly in `src/lib/supabase.js` (an anon/publishable key is meant to be public; Row Level Security, not key secrecy, is what actually protects the data — see [Database schema](#database-schema)). Point it at your own project by editing that file.

### Database setup

Run the SQL files from the [Database schema](#database-schema) table, in order, in your Supabase project's SQL Editor. At minimum, run #1 and #2 to get a working app; run #3–#9 if you want login and role enforcement.

## NPM scripts

| Script | What it does |
|---|---|
| `npm run dev` | Start the Vite dev server with HMR |
| `npm run build` | Production web build → `dist/` |
| `npm run build:mobile` | Production build for the Capacitor/Android shell |
| `npm run sync:android` | `build:mobile` + `cap sync android` |
| `npm run preview` | Preview the production build locally |
| `npm run lint` | Run ESLint |
| `npm test` | Run the Vitest suite once |
| `npm run test:watch` | Run Vitest in watch mode |

## Known quirks

- **Three names, one app** — `package.json` name `dress-shop-billing`, in-app branding `Digitize`, Android app `digidine` (`com.digibill.app`). Harmless, but easy to be confused by when searching the repo.
- **Dead dashboard components** — [`InfoTabs.jsx`](src/components/dashboard/InfoTabs.jsx), [`MainContentTabs.jsx`](src/components/dashboard/MainContentTabs.jsx), and [`SoldItemsReport.jsx`](src/components/dashboard/SoldItemsReport.jsx) are no longer imported by `Dashboard.jsx` and appear to be leftovers from an earlier dashboard layout.
- **No file uploads for menu images** — `MenuItemForm` takes an image *URL*; wiring up real uploads would need a Supabase Storage bucket.
- **Printer settings are client-only** — there is no server-side printer configuration; it's per-device `localStorage`, by design (every counter device may have a different printer).

## License

Private and proprietary. All rights reserved.
