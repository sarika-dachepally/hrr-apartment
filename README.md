# HRR Apartment Management App — Setup Guide

## What's in this project
A complete React app for managing 60 flats (HRR101–HRR512) with:
- Maintenance collection & approval
- Expenses & balance tracking  
- Events management
- Flat & resident directory
- Admin panel (months, passwords, Excel format, trash)

## 10-Minute Setup

### 1. Create Free Supabase Project
- Go to https://supabase.com → Sign up → New Project
- Name: hrr-apartment, choose any region, set a DB password

### 2. Run the Database Schema
- In Supabase: SQL Editor → New Query
- Paste entire contents of `supabase_schema.sql` → Run

### 3. Add Your Keys to .env.local
- Supabase → Settings → API → copy Project URL & anon key
- Edit `.env.local`:
  ```
  VITE_SUPABASE_URL=https://YOUR_ID.supabase.co
  VITE_SUPABASE_ANON_KEY=eyJhbGci...
  ```

### 4. Create Auth Users in Supabase
- Authentication → Users → Add User
- Format: Email = HRR101@hrrapartment.local, Password = any
- Start with President and Treasurer flat numbers

### 5. Set Admin Roles (SQL Editor)
```sql
INSERT INTO user_roles (flat_no, role) VALUES ('101', 'president');
INSERT INTO user_roles (flat_no, role) VALUES ('201', 'treasurer');
```
(Replace 101/201 with actual President/Treasurer flat numbers)

### 6. Run Locally
```bash
npm install
npm run dev
```
Open http://localhost:5173

### 7. Deploy Free on Vercel
1. Push to GitHub
2. vercel.com → Import repo
3. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY as environment variables
4. Deploy — done!

## Login Format
- Username: HRR + flat number (HRR101 to HRR512)
- Forgot password → Contact President/Treasurer → Admin → Passwords

## Flat Numbering
Floor 1: 101-112 | Floor 2: 201-212 | Floor 3: 301-312 | Floor 4: 401-412 | Floor 5: 501-512
