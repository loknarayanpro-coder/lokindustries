# LOK INDUSTRIES — Client Lead & Outreach Hub

Private single-user AI lead discovery, outreach automation, and assistant hub built with React, Vite, Tailwind CSS, Express.js, Prisma, and **Supabase PostgreSQL**.

## Deploy to Vercel + Supabase (Recommended Free Tier)

### 1. Create Supabase Database
1. Go to [supabase.com](https://supabase.com) and create a free project.
2. Open **SQL Editor → New query**, paste the contents of [backend/supabase/schema.sql](backend/supabase/schema.sql), and click **Run** (creates all 16 tables, indexes, foreign keys, and enables RLS lockdown).
3. Click **Connect** (top bar) and copy your **PostgreSQL URI**:
   - **Transaction Pooler** (recommended for Vercel serverless): `postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:6543/postgres?pgbouncer=true&connection_limit=1`
   - **Session Pooler** (IPv4-compatible for local + Render): `postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres`

### 2. Deploy on Vercel
1. Import this GitHub repository as a standard root project on Vercel (`vercel.json` builds `frontend/dist` and deploys `api/index.js` automatically).
2. In **Settings → Environments → Production**, add:
   - `DATABASE_URL` = your Supabase PostgreSQL URI from step 1
   - `ENCRYPTION_KEY` = any random string (32+ chars; keep it secret and never change it after saving API keys)
   *(Do not set `NODE_ENV=production` manually — Vercel sets it automatically at runtime and keeping it unset during install avoids skipping `vite`.)*
3. Redeploy. Open your live URL, create your owner account, and add your Gemini API key in **Settings**.

> **Important:** The Vercel app uses `api/index.js` + `vercel.json`. Do **not** import the `render.yaml` Container preset on Vercel.

## Local Development

```powershell
# 1. Copy backend/.env.example -> backend/.env and set DATABASE_URL (Supabase) + ENCRYPTION_KEY
npm --prefix backend install
npm --prefix backend run prisma:generate
npm --prefix backend run prisma:push
npm --prefix backend run dev

# 2. In a second terminal
npm --prefix frontend install
npm --prefix frontend run dev
```

Runs API on `http://localhost:4000` and frontend on `http://localhost:5173`.

## Build & Status
```powershell
npm run build
```

See [PROJECT_STATUS.md](PROJECT_STATUS.md) for architecture details and roadmap.
