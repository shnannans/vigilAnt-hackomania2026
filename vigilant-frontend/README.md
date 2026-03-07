# vigilAnt

**Swarm for Good**

vigilAnt is a programmable, community-governed emergency fund platform for Southeast Asia, built on the Interledger Open Payments Protocol. It digitises the ROSCA (Rotating Savings and Credit Associations) mutual-aid model to solve a critical gap in disaster response: the 72-hour window between a disaster striking and formal aid arriving.

Built at HackOMania 2026.

---

## The Problem

When disaster strikes Southeast Asia, formal aid takes 3 to 7 days to mobilise. Communities are on their own during the most critical window. Existing mutual-aid systems like ROSCAs work, but they are cash-based, local, and have no automated trigger mechanism.

vigilAnt addresses three compounding failures:

- **Speed** — funds release automatically on verified trigger, not when a committee convenes
- **Trust** — every contribution, payout, and NGO disbursement is logged on a public audit trail
- **Waste** — if no disaster strikes during a contributor's commitment window, funds return automatically via Open Payments

---

## How It Works

1. **Form a Pod** — contributors join a country pool and pre-commit a recurring amount for 3, 6, or 12 months
2. **Trigger Engine Watches** — the platform polls GDACS every 15 minutes for Orange and Red disaster alerts across Thailand, Japan, Philippines, Indonesia, and Malaysia
3. **Automatic Payout** — on admin confirmation of a verified trigger, a priority queue algorithm disburses funds to registered NGOs in order of priority, subject to minimum operational thresholds
4. **Post-Payout Review** — a 7-day community review window opens after each payout; contributors submit feedback that updates governance rules for the next cycle only
5. **Funds Return** — if a commitment window expires with no disaster, Open Payments executes an automatic return transfer to the contributor's wallet

---

## Tech Stack

**Frontend**
- React 18 + Vite
- Tailwind CSS
- Supabase Realtime (live audit log, disaster alerts, disbursement updates)
- React Router v6

**Backend**
- Node.js + Express
- Supabase (PostgreSQL + Auth + Realtime)
- node-cron (GDACS polling, commitment expiry)

**Payments**
- Interledger Open Payments Protocol
- GNAP interactive grant flow for donor contributions
- Multi-wallet split disbursements to NGO partners
- Cross-currency support (SGD to THB, SGD to PHP)

**Infrastructure**
- Supabase (database, auth, realtime)
- Vercel (frontend)
- Railway (backend)

---

## Project Structure

```
vigilAnt/
├── src/
│   ├── components/
│   │   ├── Navbar.jsx
│   │   ├── Footer.jsx
│   │   └── ProtectedRoute.jsx
│   ├── pages/
│   │   ├── Home.jsx
│   │   ├── PoolDetail.jsx
│   │   ├── Transparency.jsx
│   │   ├── Signup.jsx
│   │   ├── Login.jsx
│   │   ├── Verify.jsx
│   │   ├── Onboarding.jsx
│   │   ├── NgoRegister.jsx
│   │   ├── NgoDashboard.jsx
│   │   └── AdminConfig.jsx
│   ├── lib/
│   │   └── supabase.js
│   └── assets/
├── server/
│   ├── server.js
│   └── crons/
│       ├── triggerEngine.js
│       └── expiredCommitments.js
└── supabase-helpers.sql
```

---

## Roles

| Role | Access |
|------|--------|
| Donor | Browse pools, contribute, post-payout review |
| NGO Admin | Register organisation, view disbursements, disaster status |
| Platform Admin | Confirm triggers, verify NGOs, configure payout rules, manage global reserve |

---

## Getting Started

**Prerequisites**
- Node.js 18+
- A Supabase project
- An Interledger test wallet at `wallet.interledger-test.dev`

**Frontend**

```bash
npm install
cp .env.example .env
# Fill in VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
npm run dev
```

**Backend**

```bash
cd server
npm install
cp .env.example .env
# Fill in SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, OP_PLATFORM_WALLET, OP_PRIVATE_KEY_PATH, OP_KEY_ID
node server.js
```

**Database**

Run `supabase-helpers.sql` in the Supabase SQL Editor to create required functions, triggers, and enable Realtime on all tables.

---

## Environment Variables

**Frontend (`.env`)**

```
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
VITE_API_URL=http://localhost:3000
```

**Backend (`.env`)**

```
SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=
OP_PLATFORM_WALLET=
OP_PRIVATE_KEY_PATH=./private.key
OP_KEY_ID=
PORT=3000
FRONTEND_URL=http://localhost:5173
APP_BASE_URL=http://localhost:3000
OP_CALLBACK_URL=http://localhost:3000/api/grants/callback
GDACS_API_URL=https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH
```

---

## Country Coverage

Thailand, Japan, Philippines, Indonesia, Malaysia.

Disaster types monitored: Flood, Typhoon, Earthquake, Wildfire.

---

## Team

Built at HackOMania 2026 by a 3-person team over 24 hours.

---

## Interledger Open Payments

vigilAnt would not be possible without Open Payments. The protocol enables:

- Programmable, cross-border fund transfers without traditional banking integrations
- GNAP interactive grants for donor authorisation
- Fixed-send quotes for precise NGO disbursements
- Automatic return transfers when commitment windows expire
- Multi-recipient split payments from a single payout event

For more on Open Payments: [openpayments.dev](https://openpayments.dev)
