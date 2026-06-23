# CLAUDE.md — HRR Apartment Management App

This file gives Claude Code everything it needs to handle change requests on this project without re-explaining the context each time.

---

## Project Identity

**Name:** HRR Apartment Management App  
**Purpose:** Multi-role web app for managing a 60-flat residential apartment — maintenance collection, expenses, events, and resident directory.  
**Stack:** React 19 + Vite + Supabase (auth + PostgreSQL + storage)  
**Hosting:** Vercel (free Hobby tier) for the app; Supabase (free tier) for all data and image storage  

---

## Apartment Structure

- **60 flats** across 5 floors, 12 flats per floor
- **Flat numbering:** 101–112, 201–212, 301–312, 401–412, 501–512
- **Login format:** `HRR` + flat number → `HRR101` to `HRR512`
- **Auth email format (Supabase):** `HRR101@hrrapartment.local`

---

## Roles & Permissions

| Role | Access |
|---|---|
| `owner` | Submit maintenance/event payments, view balance & monthly expenses only |
| `president` | Full access — approve/reject payments, manage expenses, create events, manage flats, admin panel |
| `treasurer` | Same as president — full access |

- President and Treasurer are **separate flat owners** assigned admin role via the `user_roles` table
- Role is determined at login by querying `user_roles` table joined on `flat_no`
- `isAdmin` = `userRole === 'president' || userRole === 'treasurer'`
- No registration screen — President/Treasurer manage all accounts
- Forgot password → contact President (no self-service reset)

---

## File Structure

```
hrr-apartment/
├── src/
│   ├── App.jsx                          # Router + AuthProvider wrapper
│   ├── main.jsx                         # React entry point
│   ├── index.css                        # All global styles (single CSS file)
│   ├── lib/
│   │   └── supabase.js                  # Supabase client (reads .env.local)
│   ├── contexts/
│   │   └── AuthContext.jsx              # Auth state, login/logout, role detection
│   ├── components/
│   │   ├── Dashboard.jsx                # Home screen — differs for owner vs admin
│   │   ├── layout/
│   │   │   └── Layout.jsx               # Sidebar nav + topbar + mobile menu
│   │   ├── auth/
│   │   │   └── Login.jsx                # Single login screen
│   │   ├── maintenance/
│   │   │   └── Maintenance.jsx          # All months shown at once, grouped by flat, tile+modal pattern
│   │   ├── expenses/
│   │   │   └── Expenses.jsx             # Add expenses + balance summary
│   │   ├── events/
│   │   │   └── Events.jsx               # Events with tile+modal, Dashboard popup, multi-month support
│   │   ├── flats/
│   │   │   └── Flats.jsx                # Resident directory, filter-tab bar, compact flat cards
│   │   └── admin/
│   │       └── Admin.jsx                # Months | Passwords | Excel Format | Trash
├── supabase_schema.sql                  # Full DB schema — run once in Supabase SQL Editor
├── .env.local                           # VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY
├── package.json
└── README.md                            # Step-by-step setup guide
```

---

## UI Architecture — Key Patterns

### Tile + Modal Pattern (Maintenance & Events)
Both Maintenance and Events use a **one tile per flat** approach regardless of how many months exist:

- **Tile** (`event-flat-tile` CSS class): compact clickable card showing flat number, resident name, and overall status badge. Clicking opens a detail modal.
- **Modal**: shows a `month-tiles-grid` of individual `MaintMonthTile` / `MonthTile` components — one per month — color-coded by status.
- **Overall status** is derived at render time from the flat's month items:
  - `approved` — all months paid
  - `partial_paid` — some months approved, at least one not (frontend-only, no DB value)
  - `pending` — at least one pending, none approved
  - `not_submitted` — no payments submitted
  - `rejected` — all rejected
- **`partial_paid` is purely frontend-derived** — the DB `status` column only holds `pending | approved | rejected`. Never write `partial_paid` to the DB.

### Grouping Functions
- `getGroupedData()` — present in both Maintenance.jsx and Events.jsx. Groups `getMergedList()` / `getMergedEventList()` items by `flat_no`, applies floor/search/status filters, returns `{ flat_no, resident_name, items[] }` per flat.
- `getMaintOverallStatus(items)` — Maintenance-specific, returns the overall status string for a flat's month items.
- `getOverallStatus(items)` — Events-specific, same purpose.

### Filter Bar Pattern
All pages (Maintenance, Events, Flats) use a unified `event-filters-bar` div:
```
Search input | SEP | [Status filter tabs] | SEP | [Floor filter tabs]
```
- Status filter tabs are admin-only on Maintenance and Events (`{isAdmin && ...}`)
- Floor tabs are visible to all users
- Filter tabs use `filter-tab` + `active` CSS classes
- Separator is `.event-filters-sep` — a 2px tall vertical divider

### Status Color Coding
| Status | Tile border | Badge class |
|---|---|---|
| `approved` | green | `status-approved` |
| `partial_paid` | amber (`#f59e0b`) | `status-partial` |
| `pending` | warning yellow | `status-pending` |
| `not_submitted` | gray | `status-not-submitted` |
| `rejected` | red | `status-rejected` |

Month tiles inside the modal use `.month-tile-paid`, `.month-tile-pending`, `.month-tile-unpaid`, `.month-tile-rejected`, `.month-tile-partial` CSS classes.

### Add Payment from Modal
Non-paid month tiles inside the flat detail modal have action buttons:
- **Admin**: "**+ Add Payment**" button → closes flat modal, opens admin add-payment form pre-filled with `flat_no`, `month_id`/`month_number`, and maintenance/fixed amount.
- **Owner**: "**Submit**" button → closes flat modal, opens owner submit form pre-filled for that specific month (via `submitForMonth` state in Maintenance, `payForm.month_number` in Events).
- The owner submit in Maintenance uses `submitForMonth || currentMonth` so submitting from the modal works for any month, not just the current one.

---

## Database Schema (Supabase / PostgreSQL)

### Tables

| Table | Purpose |
|---|---|
| `flats` | All 60 flats with resident details. Pre-seeded by schema. |
| `user_roles` | Maps `flat_no` → `role` (owner/president/treasurer) |
| `months` | Each maintenance cycle — label, date, maintenance amount, opening balance, is_current flag |
| `maintenance_payments` | Payment submissions per flat per month — status: pending/approved/rejected |
| `excel_column_configs` | Customizable Excel upload template stored as JSONB columns array |
| `expenses` | Monthly expenses linked to a month |
| `events` | Apartment events (festivals, painting, etc.) with contribution type |
| `event_payments` | Payment submissions for events per flat |
| `event_expenses` | Expenses specific to an event |
| `trashed_screenshots` | Screenshot metadata after approval — 20-day restore window |

### Key Columns to Know

**`maintenance_payments`**
- `status`: `'pending'` | `'approved'` | `'rejected'` — **only these 3 values exist in DB**
- `payment_mode`: `'cash'` | `'online'`
- `screenshot_url`: public URL (optional — upload is not mandatory)
- `screenshot_path`: storage path for deletion
- `trash_scheduled_at`: set on approval (now + 20 days)
- `partial_paid` and `not_submitted` are **frontend-only** derived states — never stored in DB

**`events`**
- `contribution_type`: `'fixed'` | `'individual'`
- `fixed_amount`: only set when contribution_type = 'fixed'
- `num_months`: how many months contributions are collected
- Event balance is **completely independent** of apartment balance — never link them

**`months`**
- Only one month should have `is_current = true` at a time
- When setting a new current month, first set all others to `is_current = false`

**`excel_column_configs`**
- Single row with `name = 'default'`
- `columns` is JSONB array: `[{ key, label, required, editable, custom }]`
- Required columns: `flat_no`, `resident_name`, `amount`, `payment_mode`, `status`
- Custom columns can be added/renamed; required columns cannot be removed

### Storage Buckets
- `screenshots` — active payment screenshots (private)
- `screenshots-trash` — trashed screenshots awaiting deletion (private)

---

## Balance Formula

```
Available Balance = Opening Balance + Total Collected This Month - Total Spent This Month
```

- **Opening Balance** is stored on the `months` table, editable by admin
- **Total Collected** = sum of `maintenance_payments.amount` where `status = 'approved'` for the month
- **Total Spent** = sum of `expenses.amount` for the month
- This formula appears in both `Dashboard.jsx` and `Expenses.jsx`
- Event balance uses the same formula but pulls from `event_payments` + `event_expenses` — **never mixed with apartment balance**

---

## Screenshot Lifecycle

1. Owner submits payment → optional screenshot uploaded to `screenshots` bucket
2. Admin approves → `maintenance_payments.status = 'approved'`, `trash_scheduled_at = now + 20 days`
3. On approval, a row is inserted into `trashed_screenshots` with `delete_at = now + 20 days`
4. Admin can view trash in Admin → Trash tab, restore (marks `restored = true`) or permanently delete
5. After 20 days: permanently deleted from storage + `trashed_screenshots` row deleted
6. **Automatic cleanup is not implemented** — it must be triggered manually or via a Supabase scheduled function (pg_cron). Currently manual deletion only.

---

## Excel Import/Export

- **Export:** SheetJS `XLSX.utils.json_to_sheet()` → generates `.xlsx` with current month's payment data
- **Import (bulk):** Reads uploaded `.xlsx` / `.xls` / `.csv`, maps columns, upserts to `maintenance_payments`
  - Conflict key: `month_id + flat_no`
  - Default status on import: `'approved'`
  - Valid payment modes: `'cash'` | `'online'` — anything else defaults to `'cash'`
- **Custom template:** Column labels are stored in `excel_column_configs`. The dashboard table should reflect custom column names when displaying imported data.

---

## Routing

```
/login          → Login.jsx (public)
/dashboard      → Dashboard.jsx (all authenticated)
/maintenance    → Maintenance.jsx (all authenticated)
/expenses       → Expenses.jsx (all authenticated — owner gets read-only view)
/balance        → Expenses.jsx (alias, same component — for owner nav)
/events         → Events.jsx (all authenticated)
/flats          → Flats.jsx (admin only)
/admin          → Admin.jsx (admin only)
```

- `ProtectedRoute` checks `user` (redirect to /login if not) and optionally `isAdmin` (redirect to /dashboard if not)
- Owner nav items: Dashboard, My Payments, Events, Balance & Expenses
- Admin nav items: Dashboard, Maintenance, Expenses, Events, Flats & Residents, Admin

---

## Maintenance Page — Key Implementation Notes

- **All months loaded at once** — no month selector. `loadData()` uses `Promise.all` to fetch months, flats, and all payments simultaneously.
- **`currentMonth`** is a computed value: `months.find(m => m.is_current) || months[months.length - 1]`. It is NOT stored in state.
- **`getMergedList()`** iterates all months × all flats and produces one item per flat×month combo, including synthetic `not_submitted` entries for flats with no DB payment row for that month. Each item carries `month_label`, `month_date`, `month_maintenance_amount`.
- **`loadAllPayments()`** reloads only the payments array after approve/reject/submit without re-fetching months or flats.
- **`submitForMonth` state**: when owner submits from a month tile in the flat modal, this is set to the specific month object. `handleSubmit` uses `submitForMonth || currentMonth`. Reset to `null` after submit or modal close.
- **Screenshot path** in `handleAdminAdd` uses `adminForm.month_id` (not a `selectedMonth` variable — that was removed).

## Events Page — Key Implementation Notes

- **`getMergedEventList()`** produces one item per flat×month for the selected event, including synthetic `not_submitted` rows.
- **`numMonths`** = `selectedEvent?.num_months || 1`. Single-month events show payment details inline in the modal; multi-month events show a `month-tiles-grid`.
- **Event Dashboard** popup shows opening balance, collected, spent, available balance, paid/pending slot counts, and expense breakdown. It is opened from the page header button (`📊 Dashboard`) — only visible when an event is selected.
- **Event balance is completely isolated** from the apartment maintenance balance. Never mix them.
- **`getMonthLabel(start_month, month_number)`** computes the calendar month label for a given event month slot (e.g. Month 2 of an event starting March = "April 2025").

---

## Auth Implementation Notes

- Supabase Auth email format: `HRR101@hrrapartment.local` (username + domain suffix)
- `login(username, password)` constructs the email: `` `${username.toUpperCase()}@hrrapartment.local` ``
- After login, `loadUserData()` queries `flats` by `login_username` (= username, e.g. `HRR101`) to get flat details
- Then queries `user_roles` by `flat_no` to get role
- Password reset by admin: currently shows instruction — full implementation requires Supabase Admin API (Edge Function) since Supabase client SDK can only update the **currently logged-in** user's password

---

## Styling Rules

- **Single CSS file:** `src/index.css` — all styles live here, no CSS modules, no Tailwind
- **CSS variables** defined in `:root` — always use variables for colors, never hardcode hex in components
- **Key variables:** `--primary`, `--success`, `--warning`, `--danger`, `--gray-*`, `--radius`, `--radius-lg`
- **No external UI library** — all components are hand-written HTML + CSS classes
- **Responsive:** sidebar collapses to off-canvas on mobile (< 768px), topbar shown, hamburger menu
- **Modals:** use `.modal-overlay` + `.modal` pattern — click outside to close
- **Toasts:** `react-hot-toast` — `toast.success()` / `toast.error()` / `toast.loading()`

---

## Dependencies

| Package | Used For |
|---|---|
| `@supabase/supabase-js` | Database, auth, storage |
| `react-router-dom` | Client-side routing |
| `react-hot-toast` | Toast notifications |
| `xlsx` (SheetJS) | Excel import and export |
| `date-fns` | Date formatting (available, use as needed) |
| `lucide-react` | Icons (available, use as needed) |

---

## Critical Rules — Never Break These

1. **Event balance ≠ Apartment balance.** They are completely separate. Never add event payment amounts to the main apartment balance calculation.

2. **Screenshot upload is optional.** Never make it required. The `screenshot_url` and `screenshot_path` can be null.

3. **Payment modes are only `cash` or `online`.** No other values allowed — DB has a CHECK constraint.

4. **Only one `is_current = true` month at a time.** When setting a new current month, always UPDATE all months to `is_current = false` first.

5. **Owner can only see their own flat's data.** In any list query involving payments, an owner should always see filtered results. Admins see all.

6. **No self-service password reset.** The forgot password flow shows a message to contact President. Do not add a reset email flow.

7. **`login_username` is always uppercase** (e.g., `HRR101`, never `hrr101`). Auth email is `HRR101@hrrapartment.local`.

8. **Flat numbers are strings**, not integers. `flat_no` is `text` in the DB. Always use string comparison.

9. **Trash is soft-delete only.** When a screenshot is approved, move metadata to `trashed_screenshots` — do not immediately delete from storage. Actual deletion is manual or after 20 days.

10. **Excel format config is a single row** (`name = 'default'`). Always UPDATE, never INSERT a duplicate.

---

## Common Change Request Patterns

### Add a new field to flat profiles
1. Add column to `flats` table in Supabase (SQL: `ALTER TABLE flats ADD COLUMN ...`)
2. Add the field to the edit form in `Flats.jsx` (inside the modal form)
3. Add it to the flat card display if it should be visible

### Add a new filter to Maintenance or Events
1. Add the new filter value to the status filter array in the `event-filters-bar` JSX (inside `{isAdmin && ...}`)
2. Add a branch to `getGroupedData()` — filter on `g.items` (the flat's month array), not on individual items
3. If the filter is a new derived status (like `partial_paid`), also update `getMaintOverallStatus` / `getOverallStatus` to return it, and add the CSS class `.event-flat-tile.newstatus` and `.status-newstatus` badge class
4. **Never** add a frontend-only status value to the DB `status` column — derived statuses are computed at render time only

### Add a new admin tab to Admin panel
1. Add tab button to `.admin-tabs` in `Admin.jsx`
2. Add `{tab === 'newtab' && (...)}` section in the render
3. Load data in `loadAll()` with an `if (tab === 'newtab')` branch

### Add a new page/route
1. Create component in appropriate folder under `src/components/`
2. Import in `App.jsx`
3. Add `<Route>` in `AppRoutes()`
4. Add nav item in `Layout.jsx` (in `ownerNav` or `adminNav` arrays as appropriate)

### Add a new Supabase table
1. Write `CREATE TABLE` SQL with RLS policies (follow the pattern in `supabase_schema.sql`)
2. Run in Supabase SQL Editor
3. Use `supabase.from('table_name')` in the component

### Change the balance formula
- Formula lives in both `Dashboard.jsx` (stats section) and `Expenses.jsx` (balance card)
- Update both places

---

## Environment Variables

```
VITE_SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGci...
```

Both must be set in `.env.local` for local dev, and in Vercel environment variables for production.

---

## Dev Commands

```bash
npm install        # Install dependencies
npm run dev        # Start local dev server at http://localhost:5173
npm run build      # Production build to /dist
npm run preview    # Preview the production build locally
```

---

## Deployment

- **Platform:** Vercel (free Hobby plan)
- **Deploy method:** Connect GitHub repo → auto-deploy on push to main
- **Environment variables:** Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in Vercel project settings
- **No backend server** — this is a pure frontend app; all backend logic runs through Supabase

---

## Known Limitations / Future Work

- **Password reset** is currently manual (admin-only, no email flow). Full implementation needs a Supabase Edge Function using the admin `auth.admin.updateUserById()` API.
- **Auto-delete screenshots after 20 days** is not automated. Needs a Supabase `pg_cron` job or Edge Function scheduled task.
- **Bulk user creation** (all 60 flats) has no in-app UI. Users must be created one-by-one in Supabase Auth dashboard or via a one-time script.
- **Excel custom columns** are stored but the dashboard table does not yet dynamically render custom columns — only default columns are shown. This is a planned enhancement.
- **No email notifications** for payment approval/rejection — future feature.
