Pair **Vercel** (React frontend) with **Railway** for the Python backend and **Supabase** for PostgreSQL and video file storage. Because heavy ML inference runs on Featherless.ai (25$ credit), my backend stays tiny and lightweight, making this combination the fastest to wire up and the smoothest for Biel and Razvan to test before the call.

* **Frontend (React) → Vercel:** Connect GitHub repo for instant, zero-config deploys on Vercel's free Hobby tier (100 GB/month bandwidth, no credit card required). Point `VITE_API_URL` (or `REACT_APP_API_URL`) at Railway backend URL.

* **Backend API (Python FastAPI) → Railway:** New accounts receive a free 30-day trial with 5 dollars in credits (no credit card required), and a lightweight Python API uses roughly 0.30–0.50 $/month—meaning the server stays **warm with zero cold-start delays** throughout the interview week.

* **SQL & Video Storage → Supabase:** One free Supabase project gives me both a **500 MB PostgreSQL database** (connect from FastAPI via standard SQLAlchemy/`psycopg` using Supabase's session pooler URI) and **1 GB of object storage** (up to 50 MB per video upload). Storing both the video clip and the Featherless JSON results in Supabase guarantees everything persists across page reloads, and the project stays active for 7 days of inactivity.

**Quick Architecture Tip for 2–3 Hour Budget**
Have React upload the video directly to a public Supabase Storage bucket (or pass the uploaded file through FastAPI to Supabase Storage), save the resulting `video_url` and frame analysis rows in Postgres, and return that state on `GET /videos/{id}` so reloading the browser restores both the video player and your interactive ML annotations immediately.