# White-Label QR Table Ordering + Kitchen Display System (KDS)

A realtime cafe ordering & KDS demo built with **Next.js (App Router, TypeScript)**, **Tailwind CSS**, and **Supabase (Postgres + RLS + Realtime Broadcast + Auth)**, configured for **Vercel Mumbai (`bom1`)** and **Supabase Mumbai (`ap-south-1`)**.

## Routes
- `/demo` — Split-screen Customer Phone + Kitchen Display + Manager Admin + **Place random order** rush simulator.
- `/order?table=XX&sig=YY` — Mobile-first customer menu with HMAC-SHA256 QR verification, modifier sheets, sticky cart, and live order status (`Received → Preparing → Ready`) with 5s polling fallback.
- `/pay/[orderId]` — Mock UPI checkout simulator (`Simulate success` / `Simulate failure`, 2s processing state, calls `POST /api/mock-webhook`).
- `/kitchen` — Staff-authenticated realtime 3-column KDS (`New / Preparing / Ready`), audio chime, age timers, and reconnect refetch.
- `/admin` — Manager dashboard: instant in-stock toggles, SQL sales views (revenue, AOV, top items, hourly chart), printable QR sheet, and live white-label branding.

---

## Local Setup

1. **Create a Supabase project** in **`ap-south-1` (Mumbai)**.
2. **Run the migration SQL**:
   - Open the Supabase SQL Editor and run [`supabase/migrations/001_initial_schema.sql`](supabase/migrations/001_initial_schema.sql).
3. **Configure environment variables**:
   ```bash
   cp .env.example .env.local
   ```
   Fill in `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` from **Project Settings → API**.
4. **Install dependencies & seed the demo cafe**:
   ```bash
   npm install
   npm run seed
   ```
   This creates **Roast & Co.** with 14 items, 4 modifier groups, 6 tables (`T1`–`T6`), and 2 staff logins:
   - Manager: `manager@roastandco.demo` / `DemoCafe#2026`
   - Barista: `barista@roastandco.demo` / `DemoCafe#2026`
5. **Start the dev server**:
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000/demo](http://localhost:3000/demo).

---

## Deploy to Vercel (Mumbai `bom1`)

`vercel.json` is pre-configured with `"regions": ["bom1"]`.

1. Push this repo to GitHub and import it into Vercel (or run `vercel --prod`).
2. Add the environment variables from `.env.example` in Vercel Project Settings:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `NEXT_PUBLIC_APP_URL` (your production `https://...vercel.app` URL)
   - `PAYMENT_PROVIDER=mock`
3. Deploy!

---

## Swapping `MockProvider` for Real Razorpay

Payments are abstracted behind `PaymentProvider` (`src/lib/payments/types.ts`). To switch from the mock simulator to live Razorpay:

1. **Install the Razorpay SDK**: `npm install razorpay`
2. **Implement the two methods** in `src/lib/payments/razorpay-provider.ts` (`createPayment` and `handleWebhook` — TODOs mark every step, including HMAC-SHA256 `x-razorpay-signature` verification and calling `capture_payment_and_advance_order` RPC).
3. **Switch the provider** in **`src/lib/payments/index.ts`** (or set `PAYMENT_PROVIDER=razorpay` + `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`).
4. **Point your Razorpay Dashboard webhook** to `POST /api/mock-webhook` (or rename/alias to `/api/razorpay-webhook`) and mount the Razorpay Checkout modal on `/pay/[orderId]`.
