# vigilAnt — Page & Component Prompts (v3 Final)
> Last updated: HackOMania 2026 — post deconflict session
> One card per person. Cross-references TECHNICAL-SPEC.md for all payment + data flows.

---

## ⚠️ Global Decisions (read before building anything)

- **Payout: fully automatic** — no pre-payout voting of any kind. Trigger confirmed → payout executes immediately.
- **Contributors CANNOT block payouts.** The community governs rules, not individual transactions.
- **Post-payout review** — after every payout, contributors get a 7-day review window to suggest rule changes for the NEXT cycle. No current payout is affected.
- **NGO allocation: priority queue** — NGOs are sorted by priority order. System funds the highest-priority NGO whose minimum can be met. Underfunded NGOs are marked CARRIED_FORWARD and get top priority next cycle.
- **Pod structure: country only** — one pool per country. Disaster type routing is handled by NGO registration, not pool structure.
- **ROSCA model: pre-commitment + return** — contributor commits for a window (3/6/12 months). If no disaster triggers, funds return automatically at window end via Open Payments.
- **1-person-1-vote** on review submissions. Corporate sponsors: contribute but no review access.
- **No voting_windows table. No votes table.** These are removed entirely.
- **Scope: Asia** — Japan, Thailand, Philippines, Indonesia, Malaysia.

---

## Design System (paste before every prompt)

```
FONTS
Playfair Display 700 italic (headings — italic <em> in #4A7C59)
DM Sans 300–600 (body, UI)
DM Serif Display (logo: vigil + A + nt, A in meadow green)
Google Fonts:
https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,500;0,700;1,500&family=DM+Sans:wght@300;400;500;600&family=DM+Serif+Display:ital@0;1&display=swap

COLOURS
soil     #2C1810  primary text, dark sections
bark     #5C3D2E  secondary text
amber    #D4A017  primary CTA
harvest  #E8C547  hover, accents
meadow   #4A7C59  brand green, links, success states
sage     #7A9E7E  subtle green
frost    #EEF5EF  alternate section background
cream    #FAF6EF  main page background
clay     #C4956A  eyebrow labels
cricket  #8B9E8A  muted, underfunded states

LAYOUT
Main bg: cream #FAF6EF. Alternate sections: frost #EEF5EF. Dark sections: soil #2C1810.
Nav: fixed, frosted glass (backdrop-filter: blur(16px)), border-bottom 1px rgba(44,24,16,0.08)
Footer: soil background

COMPONENTS
Buttons: border-radius 100px (pill). Primary: amber. Brand: meadow. hover: translateY(-2px).
Cards: white bg, border-radius 1.5rem, box-shadow 0 2px 20px rgba(44,24,16,0.08).
Section eyebrows: DM Sans 500, uppercase, letter-spacing 0.1em, clay #C4956A.
Section headings: Playfair Display 700, italic <em> in meadow #4A7C59.
Progress bars: 8px height, meadow gradient, animate via IntersectionObserver.
Scroll reveal: .reveal class, opacity 0→1 + translateY(28px)→0.
Status badges: Ant Hill (funded, meadow bg) / Building (amber bg) / Needs Help (cricket bg).

VOCABULARY
"Pod" or "pool" = country fund. "Ant Hill" = funded. "Cricket / Needs Help" = underfunded.
"Contribute" not donate. "Pre-committed pledge" not donation. "Trigger" not activate.
"Pod reserve" not balance. "Impact receipt" not confirmation. "NGO partner" for relief orgs.
"Post-payout review" for the rule-change feedback window. "Commitment window" not term.
"Priority queue" for NGO allocation order. "Carried forward" for underfunded NGOs.
NEVER use "vote to block" or "voting window" — these concepts are removed.
```

---

## Person 1 — Frontend: Donor & Public Views

**Pages:** Homepage + Country Pool Page + Contribution Flow + Public Transparency Dashboard
**Auth required:** No (public) + Yes (contribution flow — DONOR role)
**Key data:** `country_pools`, `disaster_events`, `audit_log`, `global_reserve`, `post_payout_reviews`
**Realtime:** Pool balances, audit log, disaster event cards

---

### Page 1A — Homepage (`/`)

**Sections (in order):**

1. Fixed nav
2. Hero — two column, ant/cricket fable headline, two CTAs, SVG meadow illustration
3. **Global reserve widget** — pulls from `global_reserve.balance`. Shows: total balance, "Acts as emergency overflow for underfunded country pools", animated counter.
4. **Active disasters strip** — cards for `disaster_events` with `status = 'EXECUTING' OR 'COMPLETED'` (last 30 days). Each card: disaster name, country flag, severity badge, "Funds released to NGO partners ✓" indicator. No voting UI — payouts are automatic.
5. **Country causes grid** — one card per country pool. Reserve amount, member count, disaster type icons, status badge.
6. How it works preview — 3 steps: Pre-commit → Trigger fires → NGO receives automatically
7. Footer

**Technical notes:**
- `GET /api/pools` → country cards
- `GET /api/disasters` → active disaster strip
- `GET /api/admin/global-reserve` → global reserve widget
- Realtime on `country_pools` → live balance updates
- Realtime on `disaster_events` → new disaster cards appear without refresh
- **No voting countdown timers anywhere on this page** — payouts are automatic
- Disaster cards say "Payout executing…" or "Funds transferred ✓" — not "Voting in progress"

---

### Page 1B — Country Pool Page (`/pool/:country`)

**Sections:**

1. Nav
2. Country hero — pool stats left, sticky contribution card right
3. **Contribution card (sticky):**
   - Pool reserve progress bar
   - "On verified disaster trigger, funds transfer automatically to registered NGO partners"
   - Amount presets + custom input
   - Commitment window selector: 3 months / 6 months / 12 months
   - Frequency: One-time / Monthly (monthly = mocked)
   - Wallet address input + verify button
   - "Contribute →" amber CTA
   - Safety note: "🔒 Powered by Interledger Open Payments · GNAP authorisation"
   - Note: "If no disaster triggers during your commitment window, your contributions return automatically."
4. Causes section — disaster type cards (flood/earthquake/typhoon) with registered NGO names and their minimum/target amounts shown
5. **Active disasters** — list of current disaster events. Each shows: name, severity, "Payout executing…" or "Payout completed — review open". No voting UI.
6. **Post-payout review notice** — if an open `post_payout_reviews` row exists for this pool: amber banner "A recent payout is up for community review — share your feedback on how funds were allocated."
7. Registered NGOs — cards showing: name, disaster types, minimum amount, target amount, priority order
8. Live pool activity feed (audit_log, Realtime)
9. Footer

**Technical notes:**
- `GET /api/pools/:country`
- `POST /api/contributions/initiate` → returns `grantRedirectUrl`
- Commitment window sets `pool_members.commitment_window` and calculates `commitment_ends_at`
- `GET /api/reviews/:poolId/latest` → show review notice if status = 'OPEN'
- NGO cards: show `ngo_disaster_configs.minimum_amount` + `target_amount` + `priority_order`
- Disaster section: show payout status, NOT voting status. "Automatic payout triggered ✓"

---

### Page 1C — Public Transparency Dashboard (`/transparency`)

**Sections:**
1. Nav
2. Hero: "Every transaction. Every trigger. Every transfer. Public and permanent."
3. Platform stats: Total contributed / Total transferred to NGOs / Active members / Disasters responded
4. Global reserve line chart (Recharts)
5. **Live audit feed** — Realtime `audit_log`. Each entry shows event_type badge:
   - `CONTRIBUTION` → green
   - `TRIGGER_CONFIRMED` → amber
   - `PAYOUT_EXECUTED` → meadow
   - `PAYOUT_CARRIED_FORWARD` → clay (explain "insufficient funds — NGO carried to next cycle")
   - `FUNDS_RETURNED` → sage
   - `REVIEW_OPENED` → bark
6. **Disaster response history** — table of completed events. Columns: date, event, country, amount, NGOs funded, carried-forward NGOs, OP payment IDs.
7. Country pool bar chart (Recharts)
8. Footer

**Technical notes:**
- All public — no auth
- `PAYOUT_CARRIED_FORWARD` entries need a clear explanation tooltip: "Pool had insufficient funds to meet this NGO's minimum — they'll be first priority in the next payout."
- No voting-related event types exist — they've been removed from audit_log

---

## Person 2 — Frontend: NGO Admin & Platform Admin Views

**Pages:** Auth flow + NGO registration + NGO dashboard + Admin config panel
**Auth required:** Yes (NGO_ADMIN or PLATFORM_ADMIN)
**Key data:** `ngos`, `ngo_disaster_configs`, `disbursements`, `disaster_events`, `admin_config`, `post_payout_reviews`

> Note: Person 2's React pages are already built (Signup, Login, Verify, Onboarding, NgoRegister, NgoDashboard, AdminConfig). These notes reflect the post-deconflict updates needed.

---

### Updates to NgoRegister.jsx

Add after wallet address verification:

**Disaster configuration section** — for each disaster type the NGO covers:
- Minimum amount input ($) — "Below this, we cannot run an operation"
- Target amount input ($) — "Ideal funding for full response" (optional)
- Priority notes text field — "e.g. Red Cross Japan handles flood logistics first, needs min $500"

This saves to `ngo_disaster_configs` table after NGO row is created.

```jsx
// After the disaster types multi-select, add:
const [disasterConfigs, setDisasterConfigs] = useState({})
// { 'FLOOD': { minimum: '', target: '', notes: '' }, ... }

// When a disaster type is selected, show config inputs for it
{disasterTypes.map(type => (
  <div key={type} className="p-4 rounded-xl border border-[rgba(44,24,16,0.12)] bg-[#EEF5EF]">
    <p className="font-semibold text-sm text-[#2C1810] mb-3">{type} configuration</p>
    <div className="grid grid-cols-2 gap-3">
      <input placeholder="Minimum amount ($)" type="number"
        value={disasterConfigs[type]?.minimum || ''}
        onChange={e => setDisasterConfigs(p => ({ ...p, [type]: { ...p[type], minimum: e.target.value } }))}
        className="..." />
      <input placeholder="Target amount ($) — optional" type="number"
        value={disasterConfigs[type]?.target || ''}
        onChange={e => setDisasterConfigs(p => ({ ...p, [type]: { ...p[type], target: e.target.value } }))}
        className="..." />
      <input placeholder="Notes for admin" className="col-span-2 ..."
        value={disasterConfigs[type]?.notes || ''}
        onChange={e => setDisasterConfigs(p => ({ ...p, [type]: { ...p[type], notes: e.target.value } }))}
      />
    </div>
  </div>
))}
```

After NGO insert, save configs:
```javascript
for (const [type, config] of Object.entries(disasterConfigs)) {
  if (!disasterTypes.includes(type)) continue
  await supabase.from('ngo_disaster_configs').insert({
    ngo_id: ngoId,
    disaster_type: type,
    minimum_amount: Math.round(parseFloat(config.minimum || 0) * 100),
    target_amount: config.target ? Math.round(parseFloat(config.target) * 100) : null,
    priority_order: 99, // admin assigns final priority
    notes: config.notes
  })
}
```

---

### Updates to NgoDashboard.jsx

**Remove:** Any voting-related UI (there is none in the current build — good)

**Add:** Carried-forward disbursements section

```jsx
// New section: Carried Forward
const carriedForward = disbursements.filter(d => d.payout_status === 'CARRIED_FORWARD')

{carriedForward.length > 0 && (
  <section>
    <p className="eyebrow">Carried Forward — Priority Next Cycle</p>
    {carriedForward.map(d => (
      <div key={d.id} className="card border-clay">
        <p>{d.disaster_events?.name}</p>
        <p className="text-sm text-bark">
          Pool had insufficient funds to meet our ${formatAmount(d.minimum_required)} minimum.
          We are first priority in the next payout.
        </p>
        <span className="badge clay">Carried forward</span>
      </div>
    ))}
  </section>
)}
```

**Add:** Disaster config display — show the NGO's registered minimums and targets per disaster type.

---

### Updates to AdminConfig.jsx

**Remove:** `default_block_quorum` and `default_voting_duration_hours` fields — these no longer exist in admin_config.

**Add:** NGO Priority Management section

```jsx
// After NGO verification queue, add:
<section>
  <p className="eyebrow">NGO Priority Configuration</p>
  <p className="text-sm text-bark mb-4">
    Set the priority order and minimum amounts for each NGO per disaster type.
    Lower priority number = higher priority in payout queue.
  </p>
  {verifiedNGOs.map(ngo => (
    <div key={ngo.id} className="card mb-4">
      <p className="font-semibold">{ngo.name} — {ngo.country}</p>
      {ngo.ngo_disaster_configs?.map(config => (
        <div key={config.id} className="grid grid-cols-4 gap-3 mt-3 items-center">
          <span className="badge">{config.disaster_type}</span>
          <input type="number" placeholder="Priority" value={config.priority_order}
            onChange={...} className="..." />
          <input type="number" placeholder="Min ($)" value={config.minimum_amount / 100}
            onChange={...} className="..." />
          <input type="number" placeholder="Target ($)" value={(config.target_amount || 0) / 100}
            onChange={...} className="..." />
        </div>
      ))}
      <button onClick={() => savePriorityConfig(ngo.id)}>Save priority →</button>
    </div>
  ))}
</section>
```

**Add:** Post-payout reviews section

```jsx
<section>
  <p className="eyebrow">Open Post-Payout Reviews</p>
  {openReviews.map(review => (
    <div key={review.id} className="card">
      <p>{review.disaster_events?.name} — {review.country_pools?.country_name}</p>
      <p className="text-sm">{review.submission_count} submissions · Closes {formatDate(review.closes_at)}</p>
      <button onClick={() => applyReviewResults(review.id)}>Apply results + close →</button>
      <button onClick={() => viewReviewSummary(review.id)}>View summary</button>
    </div>
  ))}
</section>
```

**Update** disaster confirm section copy:
- Old: "Your confirmation opens the community voting window"
- New: "Your confirmation triggers an immediate automatic payout to registered NGOs"

---

## Person 3 — Backend & Payments

**Owns:** Express API + Supabase schema + Open Payments + priority payout algorithm
**Reference:** TECHNICAL-SPEC.md Sections 2–9

### Setup Checklist (must complete before others can build)
```
□ Supabase project created
□ All tables from TECHNICAL-SPEC.md Section 2 deployed
  — NOTE: NO voting_windows table. NO votes table. They don't exist.
  — NEW: ngo_disaster_configs table
  — NEW: post_payout_reviews + review_submissions tables
□ admin_config seeded (no block_quorum or voting_duration fields)
□ global_reserve row seeded
□ Express server on localhost:3000
□ GET /api/pools working
□ Test wallets created on wallet.interledger-test.dev
```

### Key Implementation: Priority Queue
The most important backend function is `executePriorityPayout()` in TECHNICAL-SPEC.md Section 5.
Build and test this before the OP payout loop — the algorithm logic is separate from the payment execution.

Test it with mock data first:
```javascript
// Mock test
const result = priorityQueueAllocate(
  availableFunds = 19400, // $194
  ngos = [
    { name: 'Red Cross Japan', minimum: 50000, target: 200000, priority: 1 },
    { name: 'Peace Winds', minimum: 150000, target: 300000, priority: 2 }
  ]
)
// Expected: Red Cross funded ($194), Peace Winds carried forward (needs $1500 min)
```

### Payout Trigger (no voting)
`POST /api/disasters/confirm/:id` now:
1. Sets `admin_confirmed = true`, `status = 'EXECUTING'`
2. **Immediately calls** `executePriorityPayout(disasterEventId)`
3. No voting window is created — this step does not exist

---

## Person 4 — Trigger Engine & DevOps

**Owns:** GDACS polling + expired commitment returns + Supabase Realtime + deployment
**Reference:** TECHNICAL-SPEC.md Section 7

### Key Change From Previous Version
**Remove:** `resolveExpiredVotingWindows()` cron — this function no longer exists.

**Add:** `processExpiredCommitments()` cron (runs daily):
- Finds pool_members where `commitment_ends_at < now()` AND `status = 'ACTIVE'`
- Returns funds to member wallet via Open Payments (reverse payout flow)
- Updates `pool_members.status = 'EXPIRED'`
- Logs `FUNDS_RETURNED` to audit_log

### Trigger Flow Change
Old: GDACS detects → create event → admin confirms → voting window opens → window resolves → payout
New: GDACS detects → create event (PENDING_CONFIRMATION) → admin confirms → **payout executes immediately**

No voting window. No resolution cron. Admin confirmation IS the second source AND the execution trigger.

### Realtime Tables to Enable
```sql
alter publication supabase_realtime add table audit_log;
alter publication supabase_realtime add table disaster_events;
alter publication supabase_realtime add table country_pools;
alter publication supabase_realtime add table disbursements;
alter publication supabase_realtime add table post_payout_reviews;
-- NOTE: voting_windows and votes are NOT in this list — they don't exist
```

---

## Shared: Post-Payout Review UI (Person 1 builds the form, Person 3 builds the endpoint)

### Review Form (shown to DONOR after payout)
Triggered by: Realtime insert on `post_payout_reviews` OR notification check on dashboard load.

```jsx
// ReviewForm component — shown as modal or page
function ReviewForm({ review, disasterEvent, disbursements }) {
  const [payoutPct, setPayoutPct] = useState(null)
  const [priorities, setPriorities] = useState([])
  const [feedback, setFeedback] = useState('')

  return (
    <div className="card">
      <p className="eyebrow">Post-Payout Review</p>
      <h2>How did we handle the {disasterEvent.name}?</h2>
      <p className="text-sm text-bark">
        Your feedback shapes how funds are allocated in future disasters.
        This review does not affect the current payout.
      </p>

      {/* What happened */}
      <div className="funded-summary">
        {disbursements.filter(d => d.payout_status === 'COMPLETED').map(d => (
          <p>✓ {d.ngos.name} received {formatAmount(d.amount)}</p>
        ))}
        {disbursements.filter(d => d.payout_status === 'CARRIED_FORWARD').map(d => (
          <p className="text-clay">⚠ {d.ngos.name} was carried forward — minimum ${formatAmount(d.minimum_required)} not met</p>
        ))}
      </div>

      {/* Suggest payout % change */}
      <label>Suggested payout % next time</label>
      <input type="range" min="10" max="100" value={payoutPct || 40}
        onChange={e => setPayoutPct(e.target.value)} />

      {/* Free text */}
      <textarea placeholder="Any other feedback? (optional)"
        value={feedback} onChange={e => setFeedback(e.target.value)} />

      {/* Submit */}
      <button onClick={() => submitReview({ payoutPct, feedback })}>
        Submit feedback →
      </button>
      <p className="text-xs text-cricket">
        Closes {formatDate(review.closes_at)} · 7 days after payout
      </p>
    </div>
  )
}
```

---

## Navigation Map

| From | To | Trigger |
|------|----|---------|
| Homepage | `/pool/:country` | Country card CTA |
| Homepage | `/transparency` | Audit log link |
| Homepage | `/login` | "Get started" if not logged in |
| `/pool/:country` | GNAP redirect | "Contribute →" if logged in |
| GNAP callback | `/contribution-confirmed` | After payment completes |
| Disaster card | Inline payout status | No separate voting page |
| Post-payout review | Inline review form | Review banner on pool page or dashboard |
| `/signup` DONOR | `/onboarding` | After OTP verify |
| `/signup` NGO_ADMIN | `/ngo/register` | After OTP verify |
| `/login` → any role | Role-based redirect | After OTP verify |

---

## What Was Removed (do not rebuild these)

The following concepts are **gone** from vigilAnt. If you see any of these in code, delete them:

| Removed | Replaced by |
|---------|------------|
| `voting_windows` table | `post_payout_reviews` table |
| `votes` table | `review_submissions` table |
| Voter eligibility check (joined_at < disaster created_at) | N/A — all contributors can submit a review |
| `default_block_quorum` in admin_config | N/A — no blocking |
| `default_voting_duration_hours` in admin_config | Review window is fixed 7 days |
| "Vote to block" UI | "Post-payout review" UI |
| Voting countdown timer | Nothing — payouts are instant |
| `VOTING` status on disaster_events | `EXECUTING` status (immediate) |
| `BLOCKED` status on disaster_events | N/A |
| `resolveExpiredVotingWindows()` cron | `processExpiredCommitments()` cron |
| Realtime on voting_windows | Realtime on post_payout_reviews |
