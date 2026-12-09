# Supabase PostgreSQL Database Setup

## 1. Apply Schema & RLS Policies in Supabase
1. Create a free Supabase project at https://supabase.com.
2. Open **SQL Editor** in your Supabase Dashboard.
3. Run `database/schema.sql` completely first.
4. Run `database/policies.sql` completely second.
5. (Optional) Create a private Supabase Storage bucket named `watercare-reports` if you want PDF copies mirrored to Supabase Storage in addition to local disk storage.

## 2. Configure Backend Connection
Set the following in `backend/.env`:
```env
DATABASE_URL=postgresql+psycopg://postgres:<PASSWORD>@db.<PROJECT_REF>.supabase.co:5432/postgres?sslmode=require
AUTH_PROVIDER=supabase
SUPABASE_URL=https://<PROJECT_REF>.supabase.co
SUPABASE_ANON_KEY=<YOUR_SUPABASE_ANON_KEY>
SUPABASE_JWT_SECRET=<YOUR_SUPABASE_JWT_SECRET>
```

## 3. Local Development Without Supabase
If `DATABASE_URL` and `AUTH_PROVIDER=supabase` are not configured, the FastAPI backend automatically runs in local development mode using SQLite (`watercare_local.db`) and local PBKDF2-SHA256 + JWT auth so you can develop and test every endpoint and page offline.
