# vigilAnt — Technical Specification (v3 Final)
> Last updated: HackOMania 2026 — post deconflict session
> Source of truth. Read before writing any code.

---

## 0. Locked Architecture Decisions

### Payout Model
- ALL funds go to **NGO wallets** — vigilAnt never pays individuals directly
- Payouts are **fully automatic** on verified trigger — no pre-payout voting of any kind
- Contributors **cannot block** a payout after a trigger is confirmed

### Post-Payout Review (replaces voting)
- After every disaster payout completes, all contributing members receive an alert
- Alert contains: what triggered, how much was paid out, which NGOs received funds, split used
- Members can submit a review vote to change: split formula, payout %, NGO priority order
- Review results update governance rules for the **next disaster cycle only**
- Current payout is never affected retroactively

### Pod Structure
- **Country pods only** — one pool per country (Thailand, Japan, Philippines, Indonesia, Malaysia)
- Disaster type is handled at the **NGO registration level**, not the pod level
- One wallet per country pool

### NGO Allocation — Priority Queue Model
Payout algorithm on trigger:
```
1. Get all NGOs registered for this country + this disaster type
2. Sort by priority_order (lowest number = highest priority)
3. Calculate available payout: pool_balance * payout_percentage
4. For each NGO in priority order:
   - If available_funds >= ngo.minimum_amount → fund this NGO (up to target_amount)
   - Subtract disbursed amount from available_funds
   - If available_funds < ngo.minimum_amount → skip, mark as CARRIED_FORWARD
5. If any NGO was skipped → check global reserve top-up (admin manual)
6. Carried-forward NGOs are first priority in next payout cycle
```
This ensures at least one organisation receives a useful amount rather than all organisations receiving useless fractions.

### Voting — REMOVED ENTIRELY
- No `voting_windows` table
- No `votes` table
- No voter eligibility checks
- No block quorum config
- No voting UI anywhere
- Replaced by: post-payout review notifications

### ROSCA Implementation
- Pre-commitment window (3 / 6 / 12 months, contributor's choice)
- Automatic payout on verified disaster trigger
- If commitment window expires with no disaster → funds return automatically to contributor wallet via Open Payments
- Post-payout rule review between cycles
- No credit, no loans

### Trigger Engine (Hackathon)
- 1 primary API (GDACS) detects event
- Admin "Confirm Trigger" button = second source
- Production design: 2-of-3 (GDACS + USGS + ReliefWeb) — pitch this to judges

### Recurring Payments (Hackathon)
- One-time payments only via Open Payments
- "Set as monthly" toggle in UI — mocked
- GNAP interval grants = production design — pitch this to judges

### Global Reserve
- Configurable % of every contribution splits to vigilAnt's global reserve
- Manual deployment by admin when a country pool is underfunded for an active disaster
- Production design: auto-deploy when pool < minimum AND active disaster

### Rule Hierarchy
- Global defaults (admin_config) → Country pool overrides (null = fall back to global)

---

## 1. Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React + Tailwind CSS |
| Backend | Node.js + Express |
| Database | Supabase (PostgreSQL + Realtime) |
| Auth | Supabase Auth (email OTP = "2FA") |
| Payments | `@interledger/open-payments` TypeScript SDK |
| Deployment | Vercel (frontend + backend) |
| Local tunnelling | Ngrok (GNAP callback) |
| Charts | Recharts |

---

## 2. Supabase Schema

```sql
-- ─────────────────────────────────────────
-- PROFILES
-- ─────────────────────────────────────────
create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  display_name text,
  role text not null default 'DONOR',
  -- DONOR / NGO_ADMIN / PLATFORM_ADMIN
  wallet_address text,
  country text,
  created_at timestamptz default now()
);

-- ─────────────────────────────────────────
-- ADMIN CONFIG (single row)
-- ─────────────────────────────────────────
create table admin_config (
  id int primary key default 1,
  platform_cut_percentage numeric default 5.0,
  global_wallet_address text,
  default_payout_percentage numeric default 40.0,
  -- % of pool released per trigger
  default_reserve_minimum bigint default 50000,
  -- $500 in base units
  max_global_deploy_percentage numeric default 20.0,
  default_ngo_split text default 'PRIORITY',
  -- PRIORITY is the only mode now (priority queue algorithm)
  updated_at timestamptz default now()
);
insert into admin_config (id) values (1);

-- ─────────────────────────────────────────
-- NGO PARTNERS
-- ─────────────────────────────────────────
create table ngos (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  wallet_address text not null,
  country text not null,
  verified boolean default false,
  contact_email text,
  created_at timestamptz default now()
);

-- NGO per-disaster-type targets and minimums
-- One row per NGO per disaster type they cover
create table ngo_disaster_configs (
  id uuid primary key default gen_random_uuid(),
  ngo_id uuid references ngos(id) on delete cascade,
  disaster_type text not null,
  -- FLOOD / EARTHQUAKE / TYPHOON / WILDFIRE
  minimum_amount bigint not null default 0,
  -- below this, don't send — useless for operations
  target_amount bigint,
  -- ideal amount for full operation (null = no cap)
  priority_order int not null default 99,
  -- lower number = higher priority in queue
  notes text,
  -- e.g. "Red Cross Thailand needs $2000 min for flood response logistics"
  unique(ngo_id, disaster_type)
);

-- ─────────────────────────────────────────
-- COUNTRY POOLS
-- ─────────────────────────────────────────
create table country_pools (
  id uuid primary key default gen_random_uuid(),
  country text not null unique,
  country_name text not null,
  wallet_address text not null,
  reserve_amount bigint default 0,
  asset_code text default 'USD',
  asset_scale int default 2,
  member_count int default 0,
  status text default 'ACTIVE',

  -- Country overrides (null = fall back to admin_config)
  payout_percentage numeric,
  reserve_minimum bigint,

  -- Commitment window + rollover
  default_commitment_window text default '12M',
  rollover_policy text default 'KEEP',
  rollover_after_months int default 12,

  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- ─────────────────────────────────────────
-- POOL → NGO RELATIONSHIPS
-- ─────────────────────────────────────────
create table pool_ngos (
  id uuid primary key default gen_random_uuid(),
  pool_id uuid references country_pools(id),
  ngo_id uuid references ngos(id),
  disaster_type text not null,
  -- FLOOD / EARTHQUAKE / TYPHOON / WILDFIRE / ALL
  active boolean default true,
  unique(pool_id, ngo_id, disaster_type)
);

-- ─────────────────────────────────────────
-- POOL MEMBERS (contributors)
-- ─────────────────────────────────────────
create table pool_members (
  id uuid primary key default gen_random_uuid(),
  pool_id uuid references country_pools(id),
  user_id uuid references profiles(id),
  joined_at timestamptz default now(),
  total_contributed bigint default 0,
  commitment_window text default '12M',
  -- 3M / 6M / 12M
  commitment_ends_at timestamptz,
  -- calculated at join time
  status text default 'ACTIVE',
  -- ACTIVE / WITHDRAWN / EXPIRED
  unique(pool_id, user_id)
);

-- ─────────────────────────────────────────
-- CONTRIBUTIONS
-- ─────────────────────────────────────────
create table contributions (
  id uuid primary key default gen_random_uuid(),
  pool_id uuid references country_pools(id),
  user_id uuid references profiles(id),
  donor_wallet_address text not null,
  amount bigint not null,
  asset_code text default 'USD',
  asset_scale int default 2,
  frequency text default 'ONE_TIME',
  -- ONE_TIME / MONTHLY (MONTHLY mocked for hackathon)
  platform_cut bigint,
  net_to_pool bigint,
  op_incoming_payment_id text,
  op_quote_id text,
  op_outgoing_payment_id text,
  status text default 'COMPLETED',
  -- PENDING / COMPLETED / FAILED / RETURNED
  created_at timestamptz default now()
);

-- ─────────────────────────────────────────
-- GLOBAL RESERVE
-- ─────────────────────────────────────────
create table global_reserve (
  id int primary key default 1,
  balance bigint default 0,
  asset_code text default 'USD',
  wallet_address text,
  last_updated timestamptz default now()
);
insert into global_reserve (id) values (1);

create table global_reserve_transactions (
  id uuid primary key default gen_random_uuid(),
  transaction_type text not null,
  -- INFLOW_FROM_CONTRIBUTION / MANUAL_DEPLOYMENT
  amount bigint not null,
  from_entity text,
  to_entity text,
  pool_id uuid references country_pools(id),
  notes text,
  created_at timestamptz default now()
);

-- ─────────────────────────────────────────
-- DISASTER EVENTS
-- ─────────────────────────────────────────
create table disaster_events (
  id uuid primary key default gen_random_uuid(),
  pool_id uuid references country_pools(id),
  event_type text not null,
  -- FLOOD / EARTHQUAKE / TYPHOON / WILDFIRE
  name text not null,
  severity text,
  location text,
  country text,
  source_api text,
  source_event_id text,
  admin_confirmed boolean default false,
  status text default 'PENDING_CONFIRMATION',
  -- PENDING_CONFIRMATION / EXECUTING / COMPLETED / FAILED
  -- NOTE: No VOTING / BLOCKED states — voting is removed
  payout_amount bigint,
  created_at timestamptz default now(),
  confirmed_at timestamptz,
  executed_at timestamptz
);

-- ─────────────────────────────────────────
-- NGO DISBURSEMENTS
-- ─────────────────────────────────────────
create table disbursements (
  id uuid primary key default gen_random_uuid(),
  disaster_event_id uuid references disaster_events(id),
  pool_id uuid references country_pools(id),
  ngo_id uuid references ngos(id),
  ngo_wallet_address text not null,
  amount bigint not null,
  minimum_required bigint,
  -- ngo_disaster_configs.minimum_amount at time of payout
  target_amount bigint,
  -- ngo_disaster_configs.target_amount at time of payout
  priority_order int,
  payout_status text default 'PENDING',
  -- PENDING / COMPLETED / FAILED / CARRIED_FORWARD
  -- CARRIED_FORWARD = pool had insufficient funds, will be first priority next payout
  op_incoming_payment_id text,
  op_quote_id text,
  op_outgoing_payment_id text,
  carry_forward_to_event_id uuid references disaster_events(id),
  -- if CARRIED_FORWARD, link to next event when it executes
  created_at timestamptz default now(),
  completed_at timestamptz
);

-- ─────────────────────────────────────────
-- POST-PAYOUT REVIEWS (replaces voting)
-- ─────────────────────────────────────────
create table post_payout_reviews (
  id uuid primary key default gen_random_uuid(),
  disaster_event_id uuid references disaster_events(id),
  pool_id uuid references country_pools(id),
  status text default 'OPEN',
  -- OPEN / CLOSED
  opens_at timestamptz default now(),
  closes_at timestamptz not null,
  -- typically 7 days after payout
  created_at timestamptz default now()
);

create table review_submissions (
  id uuid primary key default gen_random_uuid(),
  review_id uuid references post_payout_reviews(id),
  pool_id uuid references country_pools(id),
  user_id uuid references profiles(id),
  -- Suggested changes (null = happy with current)
  suggested_payout_percentage numeric,
  suggested_ngo_split text,
  -- PRIORITY / EQUAL / SEVERITY
  suggested_ngo_priorities jsonb,
  -- array of { ngo_id, priority_order, minimum_amount }
  feedback_text text,
  -- free text comment
  submitted_at timestamptz default now(),
  unique(review_id, user_id)
);

-- ─────────────────────────────────────────
-- AUDIT LOG (Realtime-enabled, append-only)
-- ─────────────────────────────────────────
create table audit_log (
  id uuid primary key default gen_random_uuid(),
  event_type text not null,
  -- CONTRIBUTION / TRIGGER_DETECTED / TRIGGER_CONFIRMED /
  -- PAYOUT_EXECUTED / PAYOUT_CARRIED_FORWARD /
  -- GLOBAL_RESERVE_DEPLOY / REVIEW_OPENED / RULE_UPDATED /
  -- NGO_REGISTERED / FUNDS_RETURNED
  pool_id uuid references country_pools(id),
  disaster_event_id uuid references disaster_events(id),
  user_id uuid references profiles(id),
  amount bigint,
  asset_code text,
  from_wallet text,
  to_wallet text,
  op_payment_id text,
  description text,
  metadata jsonb,
  created_at timestamptz default now()
);

-- Enable Realtime
-- alter publication supabase_realtime add table audit_log;
-- alter publication supabase_realtime add table disaster_events;
-- alter publication supabase_realtime add table country_pools;
-- alter publication supabase_realtime add table disbursements;
-- alter publication supabase_realtime add table post_payout_reviews;
```

---

## 3. API Endpoints

### Auth
```
POST /api/auth/signup         { email, password, role }
POST /api/auth/verify-otp     { email, token, type }
POST /api/auth/login          { email, password }
POST /api/auth/logout
GET  /api/auth/me
```

### Pools (public)
```
GET  /api/pools
GET  /api/pools/:country
POST /api/pools/:id/join      { commitmentWindow } — DONOR auth
```

### Contributions
```
POST /api/contributions/initiate
  { poolId, donorWalletAddress, amount, assetCode, frequency }
  → { grantRedirectUrl, quoteDetails, platformCut, netToPool }

GET  /api/grants/callback?interact_ref=...&hash=...
  → completes outgoing payment, updates balances, logs audit
  → redirects to /contribution-confirmed
```

### Disasters
```
GET  /api/disasters
GET  /api/disasters/:id         → event + disbursements
POST /api/disasters/confirm/:id PLATFORM_ADMIN only
  → sets admin_confirmed = true
  → immediately executes payout (no voting window)
  → calls payout algorithm
```

### Payouts (called internally by confirm endpoint)
```
POST /api/payouts/execute/:disasterEventId
  → runs priority queue algorithm (Section 5)
  → executes OP payment per funded NGO
  → marks underfunded NGOs as CARRIED_FORWARD
  → opens post_payout_review
  → notifies all pool members
  → logs to audit_log
```

### Post-Payout Reviews
```
GET  /api/reviews/:poolId/latest    → most recent open review
POST /api/reviews/:reviewId/submit  { suggestedPayoutPercentage,
                                      suggestedNgoPriorities,
                                      feedbackText } — DONOR auth
GET  /api/reviews/:reviewId/results → aggregate of all submissions (PLATFORM_ADMIN)
```

### Admin
```
GET  /api/admin/config
PUT  /api/admin/config
GET  /api/admin/global-reserve
POST /api/admin/global-reserve/deploy { poolId, amount }
GET  /api/admin/ngos
POST /api/admin/ngos/verify/:id
PUT  /api/admin/ngo-config/:ngoId/:disasterType
  { minimumAmount, targetAmount, priorityOrder }
```

### NGO
```
POST /api/ngo/register         { name, walletAddress, country, contactEmail }
PUT  /api/ngo/disaster-config  { disasterType, minimumAmount, targetAmount, notes }
GET  /api/ngo/dashboard
GET  /api/ngo/disbursements
```

### Utility
```
GET  /api/wallet/verify?url=   → { valid, publicName, assetCode }
```

---

## 4. Open Payments Flows

**Install:** `npm install @interledger/open-payments`
**Docs:** `https://openpayments.dev/`
**Example repo:** `https://github.com/interledger/open-payments-node` → `examples/peer-to-peer`

### 4.1 Client Setup
```typescript
import { createAuthenticatedClient } from "@interledger/open-payments"

const client = await createAuthenticatedClient({
  walletAddressUrl: PLATFORM_WALLET_ADDRESS,
  privateKey: PRIVATE_KEY_PATH,
  keyId: KEY_ID,
})
```

### 4.2 Contribution Flow (Donor → Pool Wallet)
```typescript
// 1. Get wallet info
const poolWallet = await client.walletAddress.get({ url: POOL_WALLET_URL })
const donorWallet = await client.walletAddress.get({ url: DONOR_WALLET_URL })

// 2. Non-interactive grant — incoming payment on pool wallet
const incomingGrant = await client.grant.request(
  { url: poolWallet.authServer },
  { access_token: { access: [{ type: "incoming-payment", actions: ["create", "read"] }] } }
)

// 3. Create incoming payment on pool wallet
const incomingPayment = await client.incomingPayment.create(
  { url: poolWallet.resourceServer, accessToken: incomingGrant.access_token.value },
  {
    walletAddress: POOL_WALLET_URL,
    incomingAmount: { value: "1000", assetCode: "USD", assetScale: 2 },
    // $10.00 = "1000" base units. Ref: https://openpayments.dev/concepts/amounts
    expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
  }
)

// 4. Non-interactive grant — quote on donor wallet
const quoteGrant = await client.grant.request(
  { url: donorWallet.authServer },
  { access_token: { access: [{ type: "quote", actions: ["create", "read"] }] } }
)

// 5. Create quote (shows exact cost including FX)
const quote = await client.quote.create(
  { url: donorWallet.resourceServer, accessToken: quoteGrant.access_token.value },
  { walletAddress: DONOR_WALLET_URL, receiver: incomingPayment.id, method: "ilp" }
)
// Show quote.debitAmount to donor before redirecting

// 6. Interactive grant — donor approves
const outgoingGrant = await client.grant.request(
  { url: donorWallet.authServer },
  {
    access_token: {
      access: [{
        type: "outgoing-payment",
        actions: ["create", "read"],
        identifier: DONOR_WALLET_URL,
        limits: { debitAmount: { value: quote.debitAmount.value, assetCode: "USD", assetScale: 2 } }
      }]
    },
    interact: {
      start: ["redirect"],
      finish: { method: "redirect", uri: `${APP_BASE_URL}/api/grants/callback`, nonce: crypto.randomUUID() }
    }
  }
)
// Redirect donor to: outgoingGrant.interact.redirect

// 7. Continue grant after donor approves (in callback handler)
const continuedGrant = await client.grant.continue(
  { url: outgoingGrant.continue.uri, accessToken: outgoingGrant.continue.access_token.value },
  { interact_ref: INTERACT_REF_FROM_CALLBACK }
)

// 8. Create outgoing payment — funds move
const outgoingPayment = await client.outgoingPayment.create(
  { url: donorWallet.resourceServer, accessToken: continuedGrant.access_token.value },
  { walletAddress: DONOR_WALLET_URL, quoteId: quote.id }
)

// After completion:
const platformCut = Math.floor(Number(outgoingPayment.receiveAmount.value) * (platformCutPct / 100))
const netToPool = Number(outgoingPayment.receiveAmount.value) - platformCut
// Update country_pools.reserve_amount += netToPool
// Update global_reserve.balance += platformCut
// Update pool_members.total_contributed
// Insert contributions row + audit_log row
```

### 4.3 Trigger Payout Flow (Pool Wallet → NGO Wallets)

```typescript
// One outgoing payment per funded NGO — see priority queue algorithm (Section 5)
// Fixed-send quote: pool sends exact amount, NGO receives whatever arrives

async function disburseSingleNGO(pool, ngo, amount, disasterEventId) {
  const ngoWallet = await client.walletAddress.get({ url: ngo.wallet_address })
  const poolWallet = await client.walletAddress.get({ url: pool.wallet_address })

  // Create incoming payment on NGO wallet (no incomingAmount = open-ended receive)
  const ngoIncomingPayment = await client.incomingPayment.create(
    { url: ngoWallet.resourceServer, accessToken: ngoIncomingGrant.access_token.value },
    { walletAddress: ngo.wallet_address, metadata: { disasterEventId, poolId: pool.id } }
  )

  // Fixed-send quote on pool wallet
  const quote = await client.quote.create(
    { url: poolWallet.resourceServer, accessToken: poolQuoteGrant.access_token.value },
    {
      walletAddress: pool.wallet_address,
      receiver: ngoIncomingPayment.id,
      method: "ilp",
      debitAmount: { value: String(amount), assetCode: pool.asset_code, assetScale: 2 }
      // Fixed-send: ref https://openpayments.dev/concepts/op-flow/
    }
  )

  // Interactive grant — pool admin/executor approves
  // (trigger confirmation in admin panel pre-authorises this)
  const poolOutgoingGrant = await client.grant.request(
    { url: poolWallet.authServer },
    { /* interactive grant with limits */ }
  )

  const payment = await client.outgoingPayment.create(
    { url: poolWallet.resourceServer, accessToken: continuedPoolGrant.access_token.value },
    { walletAddress: pool.wallet_address, quoteId: quote.id }
  )

  return payment
}
```

### 4.4 Return Flow (Pool Wallet → Contributor Wallets, on window expiry)

```typescript
// For each pool_member where commitment_ends_at < now() AND status = 'ACTIVE'
// AND no disaster triggered during their window:

for (const member of expiredMembers) {
  const returnAmount = member.total_contributed
  // Same OP flow as disburseSingleNGO but recipient = member.wallet_address
  // Update pool_members.status = 'EXPIRED'
  // Log to audit_log: event_type = 'FUNDS_RETURNED'
}
```

### 4.5 Wallet Verification
```typescript
async function verifyWalletAddress(url: string) {
  try {
    const info = await client.walletAddress.get({ url })
    return { valid: true, publicName: info.publicName, assetCode: info.assetCode }
  } catch {
    return { valid: false, error: "Not a valid Open Payments wallet address" }
  }
}
```

---

## 5. Priority Queue Payout Algorithm

This is the core logic. Called from `POST /api/payouts/execute/:disasterEventId`.

```typescript
async function executePriorityPayout(disasterEventId: string) {
  const event = await getDisasterEvent(disasterEventId)
  const pool = await getCountryPool(event.pool_id)

  // 1. Calculate total available for this payout
  const payoutPct = pool.payout_percentage ?? adminConfig.default_payout_percentage
  let availableFunds = Math.floor(pool.reserve_amount * (payoutPct / 100))
  const reserveMinimum = pool.reserve_minimum ?? adminConfig.default_reserve_minimum

  // Never drop pool below reserve minimum
  const maxPayout = pool.reserve_amount - reserveMinimum
  availableFunds = Math.min(availableFunds, maxPayout)

  if (availableFunds <= 0) {
    await updateDisasterEvent(disasterEventId, { status: 'FAILED' })
    await logAuditEvent('PAYOUT_FAILED', pool.id, { reason: 'Pool below reserve minimum' })
    return
  }

  // 2. Get NGOs for this pool + disaster type, sorted by priority
  const ngoConfigs = await supabase
    .from('pool_ngos')
    .select('*, ngos(*), ngo_disaster_configs!inner(*)')
    .eq('pool_id', pool.id)
    .eq('disaster_type', event.event_type)
    .eq('active', true)
    .order('ngo_disaster_configs.priority_order', { ascending: true })

  // Also check for CARRIED_FORWARD NGOs from previous events — they go first
  const carriedForward = await getCarriedForwardNGOs(pool.id, event.event_type)

  // Merge: carried forward first, then normal priority order
  const orderedNGOs = [...carriedForward, ...ngoConfigs.data]

  // 3. Priority queue allocation
  const funded = []
  const skipped = []

  for (const entry of orderedNGOs) {
    const config = entry.ngo_disaster_configs
    const minimum = config.minimum_amount ?? 0
    const target = config.target_amount ?? availableFunds
    // If no target set, can take all remaining funds

    if (availableFunds >= minimum) {
      const disbursementAmount = Math.min(availableFunds, target)
      funded.push({ ngo: entry.ngos, amount: disbursementAmount, config })
      availableFunds -= disbursementAmount
    } else {
      // Cannot meet minimum — skip and carry forward
      skipped.push({ ngo: entry.ngos, config, reason: 'Insufficient funds' })
    }

    if (availableFunds <= 0) break
  }

  // 4. Execute OP payments for funded NGOs
  for (const { ngo, amount } of funded) {
    const payment = await disburseSingleNGO(pool, ngo, amount, disasterEventId)
    await insertDisbursement({
      disaster_event_id: disasterEventId,
      ngo_id: ngo.id,
      amount,
      payout_status: 'PENDING', // → 'COMPLETED' when OP confirms
      op_outgoing_payment_id: payment.id
    })
    await logAuditEvent('PAYOUT_EXECUTED', pool.id, { ngoName: ngo.name, amount })
  }

  // 5. Mark skipped NGOs as CARRIED_FORWARD
  for (const { ngo, config } of skipped) {
    await insertDisbursement({
      disaster_event_id: disasterEventId,
      ngo_id: ngo.id,
      amount: 0,
      payout_status: 'CARRIED_FORWARD',
      minimum_required: config.minimum_amount
    })
    await logAuditEvent('PAYOUT_CARRIED_FORWARD', pool.id, {
      ngoName: ngo.name,
      minimumNeeded: config.minimum_amount,
      available: availableFunds
    })
  }

  // 6. Update pool balance
  const totalDisbursed = funded.reduce((sum, f) => sum + f.amount, 0)
  await updatePoolBalance(pool.id, -totalDisbursed)
  await updateDisasterEvent(disasterEventId, { status: 'COMPLETED', payout_amount: totalDisbursed })

  // 7. Open post-payout review (7 days)
  await openPostPayoutReview(disasterEventId, pool.id)

  // 8. Notify all pool members
  await notifyPoolMembers(pool.id, 'PAYOUT_COMPLETE', {
    eventName: event.name,
    totalDisbursed,
    fundedNGOs: funded.map(f => f.ngo.name),
    skippedNGOs: skipped.map(s => s.ngo.name)
  })
}

async function getCarriedForwardNGOs(poolId: string, disasterType: string) {
  // Get NGOs that were CARRIED_FORWARD in previous events for this pool + disaster type
  // These get highest priority (priority_order = 0 effectively)
  const { data } = await supabase
    .from('disbursements')
    .select('*, ngos(*), ngo_disaster_configs(*)')
    .eq('pool_id', poolId)
    .eq('payout_status', 'CARRIED_FORWARD')
    .is('carry_forward_to_event_id', null) // not yet resolved
    .order('created_at', { ascending: true })

  return data || []
}
```

---

## 6. Post-Payout Review Flow

```typescript
// Opens automatically after every completed payout
async function openPostPayoutReview(disasterEventId: string, poolId: string) {
  const review = await supabase.from('post_payout_reviews').insert({
    disaster_event_id: disasterEventId,
    pool_id: poolId,
    opens_at: new Date(),
    closes_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days
    status: 'OPEN'
  })
  await logAuditEvent('REVIEW_OPENED', poolId, { disasterEventId })
  return review
}

// When admin closes a review and applies results:
async function applyReviewResults(reviewId: string) {
  const submissions = await getReviewSubmissions(reviewId)
  const review = await getReview(reviewId)

  // Aggregate: majority preference wins
  // For numeric fields: take median of suggestions
  // For categorical: take mode (most common choice)

  const payoutPercentages = submissions
    .map(s => s.suggested_payout_percentage)
    .filter(Boolean)

  if (payoutPercentages.length > 0) {
    const median = payoutPercentages.sort()[Math.floor(payoutPercentages.length / 2)]
    await supabase.from('country_pools')
      .update({ payout_percentage: median })
      .eq('id', review.pool_id)
    await logAuditEvent('RULE_UPDATED', review.pool_id, {
      field: 'payout_percentage',
      newValue: median,
      basedOnSubmissions: payoutPercentages.length
    })
  }

  // Apply NGO priority changes if submitted
  const prioritySubmissions = submissions
    .map(s => s.suggested_ngo_priorities)
    .filter(Boolean)

  if (prioritySubmissions.length > submissions.length / 2) {
    // Majority submitted priority changes — apply median priorities
    // (simplified for hackathon: apply most recent submission with changes)
    // Production: proper aggregation across all submissions
  }

  await supabase.from('post_payout_reviews')
    .update({ status: 'CLOSED' })
    .eq('id', reviewId)
}
```

---

## 7. Trigger Engine (Person 4)

```typescript
// CRON 1: Poll GDACS every 15 minutes
async function runTriggerEngine() {
  const events = await fetchGDACS()
  // GET https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH
  //   ?eventlist=FL,TC,EQ&alertlevel=Orange,Red

  for (const event of events) {
    const pool = await getPoolByCountry(mapCountry(event.country))
    if (!pool) continue
    if (await isDuplicate(event.source_event_id)) continue

    await supabase.from('disaster_events').insert({
      pool_id: pool.id,
      event_type: mapEventType(event.eventtype),
      name: generateName(event),
      severity: event.alertlevel,
      source_api: 'GDACS',
      source_event_id: event.eventid,
      status: 'PENDING_CONFIRMATION'
    })

    await logAuditEvent('TRIGGER_DETECTED', pool.id)
    // Admin must click "Confirm Trigger" in admin panel
  }
}

// When admin confirms → immediate payout (no voting)
async function onAdminConfirm(disasterEventId: string) {
  await supabase.from('disaster_events')
    .update({ admin_confirmed: true, status: 'EXECUTING', confirmed_at: new Date() })
    .eq('id', disasterEventId)

  await logAuditEvent('TRIGGER_CONFIRMED', null, { disasterEventId })

  // Immediately execute payout
  await executePriorityPayout(disasterEventId)
}

// CRON 2: Return expired commitment windows (runs daily)
async function processExpiredCommitments() {
  const expired = await supabase
    .from('pool_members')
    .select('*, country_pools(*), profiles(*)')
    .eq('status', 'ACTIVE')
    .lt('commitment_ends_at', new Date().toISOString())

  for (const member of expired.data || []) {
    if (member.total_contributed > 0) {
      // Return funds via Open Payments
      await returnFundsToMember(member)
    }
    await supabase.from('pool_members')
      .update({ status: 'EXPIRED' })
      .eq('id', member.id)
    await logAuditEvent('FUNDS_RETURNED', member.pool_id, {
      userId: member.user_id,
      amount: member.total_contributed
    })
  }
}
```

---

## 8. Platform Cut Logic

```typescript
function calculateCuts(receivedAmount: number, platformCutPct: number) {
  const platformCut = Math.floor(receivedAmount * (platformCutPct / 100))
  const netToPool = receivedAmount - platformCut
  return { platformCut, netToPool }
}
// $10 donation, 5% cut:
// platformCut = 50 base units ($0.50) → global_reserve
// netToPool = 950 base units ($9.50) → country_pool
```

---

## 9. Role Middleware

```typescript
const requireAuth = async (req, res, next) => {
  const token = req.headers.authorization?.replace('Bearer ', '')
  const { data: { user } } = await supabase.auth.getUser(token)
  if (!user) return res.status(401).json({ error: 'Unauthorized' })
  req.user = user
  next()
}

const requireRole = (role: string) => async (req, res, next) => {
  const { data: profile } = await supabase.from('profiles')
    .select('role').eq('id', req.user.id).single()
  if (profile?.role !== role) return res.status(403).json({ error: 'Forbidden' })
  next()
}

app.post('/api/disasters/confirm/:id', requireAuth, requireRole('PLATFORM_ADMIN'), confirmDisaster)
app.post('/api/reviews/:id/submit',    requireAuth, requireRole('DONOR'),           submitReview)
app.get ('/api/ngo/dashboard',         requireAuth, requireRole('NGO_ADMIN'),        getNGODashboard)
app.put ('/api/admin/config',          requireAuth, requireRole('PLATFORM_ADMIN'),  updateConfig)
```

---

## 10. Supabase Realtime

```typescript
// Public transparency feed
supabase.channel('audit-log')
  .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'audit_log' },
    payload => addToFeed(payload.new))
  .subscribe()

// Pool balance (homepage live display)
supabase.channel('pool-balances')
  .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'country_pools' },
    payload => updatePoolCard(payload.new))
  .subscribe()

// New disaster events
supabase.channel('disasters')
  .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'disaster_events' },
    payload => addDisasterCard(payload.new))
  .subscribe()

// Disbursement status (NGO dashboard)
supabase.channel('disbursements')
  .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'disbursements' },
    payload => updateDisbursementCard(payload.new))
  .subscribe()

// Post-payout reviews (contributor dashboard)
supabase.channel('reviews')
  .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'post_payout_reviews' },
    payload => showReviewNotification(payload.new))
  .subscribe()
```

---

## 11. Environment Variables

```env
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key

OP_WALLET_ADDRESS=https://wallet.interledger-test.dev/vigilant
OP_PRIVATE_KEY_PATH=./private.key
OP_KEY_ID=your-key-id

OP_POOL_WALLET_TH=https://wallet.interledger-test.dev/pool-thailand
OP_POOL_WALLET_JP=https://wallet.interledger-test.dev/pool-japan
OP_POOL_WALLET_PH=https://wallet.interledger-test.dev/pool-philippines

OP_NGO_THAI_RED_CROSS=https://wallet.interledger-test.dev/thai-red-cross
OP_NGO_RED_CROSS_JAPAN=https://wallet.interledger-test.dev/red-cross-japan

APP_BASE_URL=http://localhost:3000
OP_CALLBACK_URL=http://localhost:3000/api/grants/callback
# Replace with Ngrok URL for local dev

GDACS_API_URL=https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH
USGS_API_URL=https://earthquake.usgs.gov/fdsnws/event/1/query
RELIEFWEB_API_URL=https://api.reliefweb.int/v1/disasters
```

---

## 12. Build Order

```
HOUR 0-2   Person 3 (blocks everyone)
  → Schema deployed (all tables above — note: no voting_windows, no votes)
  → admin_config seeded
  → Express running
  → GET /api/pools working

HOUR 2-6
  Person 3 → OP contribution flow + callback
  Person 4 → GDACS polling + disaster_events insert
  Person 1 → Static UI with mock data
  Person 2 → Auth flow + NGO registration

HOUR 6-12
  Person 3 → Priority payout algorithm + OP payout flow
  Person 3 → POST /api/payouts/execute + post-payout review opener
  Person 4 → Trigger cron + expired commitment returns
  Person 1 → Wire contribution flow + live balances
  Person 2 → NGO dashboard + admin panel with confirm trigger button

HOUR 12-20
  ALL → Integration
  Person 4 → Deploy + Ngrok

HOUR 20-24
  ALL → Seed demo data + rehearsal
```

---

## 13. Demo Script (7 steps)

1. **Homepage** — Japan pool balance. Global reserve widget. "Flood in Nagoya" pending confirmation card.
2. **Donate** — Contribute to Japan pool. GNAP redirect. Approve in test wallet. Balance updates live.
3. **Admin confirms trigger** — Admin panel. "Confirm Trigger →" button. No voting — payout executes immediately.
4. **Payout executes** — Priority queue runs: Red Cross Japan (priority 1, minimum $500, has funds) → funded. Second NGO → carried forward if insufficient. Audit log updates live.
5. **NGO dashboard** — Red Cross Japan sees pending disbursement. OP payment ID visible once completed.
6. **Post-payout review notification** — Contributing members see "Review this payout" alert. Open review form.
7. **Transparency dashboard** — Full audit trail: contribution → trigger confirmed → payout executed → review opened.

---

## 14. Demo Seed SQL

```sql
-- Japan pool
INSERT INTO country_pools (country, country_name, wallet_address, reserve_amount, member_count)
VALUES ('JP', 'Japan', 'https://wallet.interledger-test.dev/pool-japan', 485000, 47);

-- Red Cross Japan (priority 1)
INSERT INTO ngos (name, wallet_address, country, verified)
VALUES ('Red Cross Japan', 'https://wallet.interledger-test.dev/red-cross-japan', 'JP', true);

-- Peace Winds Japan (priority 2)
INSERT INTO ngos (name, wallet_address, country, verified)
VALUES ('Peace Winds Japan', 'https://wallet.interledger-test.dev/peace-winds', 'JP', true);

-- NGO disaster configs
INSERT INTO ngo_disaster_configs (ngo_id, disaster_type, minimum_amount, target_amount, priority_order, notes)
VALUES
  ([red-cross-id], 'FLOOD', 50000, 200000, 1, 'Red Cross Japan needs min $500 for flood logistics'),
  ([peace-winds-id], 'FLOOD', 150000, 300000, 2, 'Peace Winds needs min $1500 for relief kits');
-- With $485 pool and 40% payout = $194 available
-- Red Cross minimum $500 → NOT met → carried forward
-- Seed with higher balance or lower minimum for demo to succeed

-- Pool → NGO links
INSERT INTO pool_ngos (pool_id, ngo_id, disaster_type)
VALUES ([japan-pool-id], [red-cross-id], 'FLOOD'),
       ([japan-pool-id], [peace-winds-id], 'FLOOD');

-- Disaster event ready to confirm
INSERT INTO disaster_events (pool_id, event_type, name, severity, location, country, source_api, status)
VALUES ([japan-pool-id], 'FLOOD', 'Flood in Nagoya', 'ORANGE', 'Nagoya, Aichi', 'JP', 'GDACS', 'PENDING_CONFIRMATION');

-- Global reserve
UPDATE global_reserve SET balance = 125000 WHERE id = 1;
```

---

## 15. Open Questions for Interledger IC

1. Can a platform admin's trigger confirmation pre-authorise the interactive GNAP outgoing payment, or does each payout require a separate interactive approval per recipient?
2. For the priority queue (multiple NGO payouts per trigger), is looping N outgoing payments correct, or is there a batch primitive?
3. Does `wallet.interledger-test.dev` support multi-currency demo (SGD donor → USD pool)?
4. Can one test wallet receive from many senders and send to many recipients?
5. For the return flow (unused contributions back to donor wallets), is this the same outgoing payment flow reversed, or is there a dedicated refund primitive?
