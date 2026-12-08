# TripSplit — Collaborative Group Trip Planner & Smart Expense Settlement

TripSplit is a full-stack, multi-user collaborative trip planner built for organizing multi-stop journeys, tracking shared expenses with late-joiner/early-leaver awareness, and generating fair, minimized end-of-trip settlements.

## Overview

Group trips rarely follow a simple A-to-B itinerary with the same people for every day. TripSplit models real trips cleanly:
- **Multi-stop itineraries** with per-leg travel modes (`car`, `bus`, `train`, `flight`, `bike`, `walking`)
- **Collaborative mid-trip joins & exits** with timestamped membership history
- **Deterministic expense splitting** in integer minor units (paise/cents) — zero floating-point drift
- **Real-time multi-user sync** via Server-Sent Events (SSE) + atomic SQLite transactions with optimistic version conflict protection
- **End-of-trip analytics & minimized settlement** using debt simplification

---

## Core Features

1. **Trip & Group Management**
   - Create trips with name, origin, destination, dates, and base currency (`INR`, `USD`, `EUR`, `GBP`, `JPY`, `AUD`, `CAD`, `SGD`).
   - Invite members via shareable URL (`/?trip=JOIN_CODE`) or join code.
   - Records join date/time automatically when someone joins mid-trip.
   - Mark members as left/inactive from a given date/time so they aren't billed for subsequent expenses.
   - Role-based controls (`Trip Admin` and `Member`).

2. **Multi-Stop Route Planning**
   - Origin, destination, and unlimited intermediate stops.
   - Insert stops anywhere between two existing stops (`+ Insert stop here`), edit schedules/notes, reorder, or remove stops.
   - Select and update travel modes independently for every leg between consecutive stops.

3. **Expense Tracking & Live Balances**
   - Categories: `stay`, `food`, `transport`, `activities`, `shopping`, `other`.
   - Split types: **Equal split** (with deterministic exact minor-unit rounding) and **Exact amounts**.
   - Upfront / fixed-cost support (hotels, rentals, train tickets).
   - Live running net balance strip showing who is owed and who owes at any moment.

4. **End-of-Trip Analysis & Minimised Settlement**
   - Total trip cost and per-person average.
   - Interactive **Category-wise Breakdown** (donut chart), **Day-wise Spending Trend** (bar chart), and **Paid vs. Consumed** comparison chart & ledger table.
   - Debt simplification minimizing total settlement transactions.

---

## How Late-Joiner & Settlement Logic Works

### 1. Late-Joiner & Early-Leaver Rule (`src/shared/finance.ts`)
- Every member stores `joinedAt` and optional `leftAt`.
- When adding or editing an expense for `expenseDate`, `isMemberEligibleForExpense(member, expenseDate)` checks whether `joinedAt <= expenseDate <= leftAt`.
- Members who joined after `expenseDate` (late joiners) or left before `expenseDate` (early leavers) are excluded by default and badged in the UI.
- A **Trip Admin** can explicitly toggle **Admin Override** to include an inactive/pre-join member in a specific expense (marked with an `Admin Override` badge), while regular Members cannot bypass active date checks.

### 2. Exact Rounding & Zero-Sum Splits
- All monetary values are stored and calculated as **integer minor units** (e.g., paise or cents).
- For an equal split of `amountMinor` across `N` members:
  - `baseShare = Math.floor(amountMinor / N)`
  - `remainder = amountMinor % N`
  - The remainder 1-unit pieces are distributed deterministically to the first `remainder` participants sorted by `memberId`, guaranteeing `sum(splits) === amountMinor` always.
- If the payer is also part of the split, their own share adds to their `totalConsumedMinor`, so `netBalance = totalPaid - totalConsumed` never counts their own share as owed to themselves.

### 3. Debt Simplification (`simplifyDebts`)
- Net balances (`paid - consumed`) are computed per member. Circular debts (`A → B → C → A`) cancel out naturally to `0` net transfers.
- Pass 1 matches exact equal-and-opposite creditor/debtor pairs to eliminate unnecessary split payments.
- Pass 2 greedily matches remaining largest creditors and largest debtors, guaranteeing at most `M - 1` transactions across `M` participants.

### 4. Concurrent Editing Safety
- All multi-step route and expense writes execute inside SQLite `BEGIN IMMEDIATE` transactions.
- Stop and expense edits support optimistic version checking (`expectedVersion`), returning HTTP `409 Conflict` rather than silently overwriting another user's simultaneous edit.
- Updates broadcast immediately over SSE (`/api/trips/:id/events`) to keep all connected collaborators in sync.

---

## Extra Features Implemented

- **Pre-filled Demo & Sample Journeys**: One-click **Rajasthan Heritage Trail (`RAJ-2026`)** matching the Day 1–6 multi-stop scenario (with Neha joining on Day 4), plus sample Upcoming (`HIM-2026`) and Completed (`GOA-2026`) journeys and a one-click reset button.
- **Google-Maps-Style Location Autocomplete & Auto Estimates**: Live place search dropdown (`GET /api/suggestions/places`) combining instant built-in cities and OpenStreetMap (Photon/Nominatim), automatically pinning coordinates and estimating route distances & travel times per travel mode.
- **Interactive Multi-Stop Route Map**: Powered by **Leaflet + OpenStreetMap** (zero API key required), displaying numbered stop labels, color-coded polylines per travel mode, leg distance/time badges, and a mobile hide/show map toggle.
- **Mobile-First Side Menu & Smooth Navigation**: Slide-out drawer on mobile / persistent sidebar on desktop (`Home`, `Upcoming Journeys`, `Completed Journeys`, `About`), quick-action hub (`Create`, `Join`, `Invite`, `Demo`), compact mobile header, fixed bottom navigation bar, floating quick-add expense button, and `prefers-reduced-motion` animations.
- **Real-Time Collaboration & Live Activity Feed**: Server-Sent Events (`EventSource`) syncs updates instantaneously across open browser tabs with a chronological audit log.
- **Smart Stop Guide (Places to Visit & Local Food)**: Built-in curated destination guides with optional **Gemini API** enhancement (`GEMINI_API_KEY`) that degrades gracefully if no key or quota is present (and is never used for money calculations).
- **Settlement Payment Tracking & UPI Links**: Mark individual settlement transfers as Paid/Pending, generate `upi://pay` deep links for INR trips, copy WhatsApp-ready settlement summaries, export expenses as CSV, or print/save as PDF.

---

## Tech Stack

- **Frontend**: React 18, TypeScript, Tailwind CSS v4, Lucide Icons, Recharts, Leaflet
- **Backend**: Node.js (v24+), Express, Server-Sent Events (SSE)
- **Database**: SQLite (`node:sqlite` with WAL mode)
- **Testing**: `node:test` (`tests/finance.test.ts`, `tests/store.test.ts`, `tests/api.test.ts`)

---

## Setup & Local Development

### Prerequisites
- Node.js `>= 22.13` (uses built-in `node:sqlite`)

### Installation & Running Locally
```bash
# 1. Install dependencies
npm install

# 2. Optional: configure environment variables
cp .env.example .env

# 3. Run dev server (API on :3001 + Vite client on :5173)
npm run dev
```

### Production Build & Start
```bash
npm run build
npm start
```
The production Express server serves both `/api/*` and the compiled React SPA from `dist/client` on a single port (`PORT`, default `3001`).

### Running Tests & Typechecking
```bash
npm run typecheck
npm test
```

---

## Environment Variables (`.env.example`)

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `PORT` | No | `3001` | Port for Express API & production static server |
| `DATABASE_PATH` | No | `./data/tripsplit.db` | SQLite database file path |
| `GEMINI_API_KEY` | No | *(empty)* | Optional Gemini API key for stop food/sightseeing suggestions only |

---

## Deployment Notes (Render / Railway / Fly.io)

1. Push this repository to GitHub (never commit `.env` or `*.db`).
2. Create a Web Service on **Render** or **Railway**:
   - **Build Command**: `npm install && npm run build`
   - **Start Command**: `npm start`
   - **Environment**: Node 24 (`NODE_ENV=production`)
   - *(Optional)* Attach a persistent disk mounted at `/data` and set `DATABASE_PATH=/data/tripsplit.db` so trip data persists across restarts.
