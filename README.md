# PayKaduna Webhook Dashboard (`kadtaxonrent.com.ng`)

Full-stack Next.js payment dashboard and webhook receiver listening at **`/api/webhooks/paykaduna`**, with **Supabase PostgreSQL** support for 24/7 cloud access across devices (and automatic local SQLite fallback for local development).

## Features

- **Webhook Receiver (`POST /api/webhooks/paykaduna`)**: Accepts PayKaduna, Remita, Interswitch, or custom JSON/form-urlencoded payment notifications with flexible field normalization.
- **Cloud Database (Supabase) + Local SQLite Fallback**: Uses Supabase PostgreSQL when `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are configured so webhooks persist 24/7 across deployments and devices.
- **Excel / CSV Import**: Upload `.xlsx`, `.xls`, or `.csv` files of older records directly from the dashboard with smart column mapping and deduplication.
- **Optional Signature Verification**: Set `WEBHOOK_SECRET` in `.env.local` (or Vercel Env Vars) to validate HMAC-SHA256, HMAC-SHA512, or Bearer/shared-secret headers.
- **Real-time Dashboard**: Live 5s auto-polling, KPI summary cards, 14-day revenue trend chart, tax/channel breakdowns, search & status filtering, slide-over raw JSON payload inspector, CSV export, and built-in test webhook simulator.

## 24/7 Cloud Setup (Supabase + Vercel)

1. **Create a free Supabase project** at [supabase.com](https://supabase.com).
2. Open **SQL Editor → New Query** in Supabase, paste the contents of [`supabase/schema.sql`](supabase/schema.sql), and click **Run**.
3. Copy your credentials from **Project Settings → API**:
   - `SUPABASE_URL` (Project URL)
   - `SUPABASE_SERVICE_ROLE_KEY` (`service_role` secret key)
4. Add them to `.env.local` (for local testing) or to your hosting provider's environment variables (e.g., **Vercel → Settings → Environment Variables**):
   ```env
   SUPABASE_URL=https://your-project-ref.supabase.co
   SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
   # Optional:
   WEBHOOK_SECRET=your-paykaduna-secret
   ```
5. Deploy to Vercel (or any Node.js host) and point your PayKaduna webhook (or `kadtaxonrent.com.ng` forwarder) to `https://your-domain/api/webhooks/paykaduna`.

## Local Development

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. Without Supabase env vars, it uses `./data/payments.db` automatically.
