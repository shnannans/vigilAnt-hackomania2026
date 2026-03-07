import express from 'express'
import cors from 'cors'
import 'dotenv/config'
import { createClient } from '@supabase/supabase-js'
import cron from 'node-cron'
import { runTriggerEngine } from './crons/triggerEngine.js'
import { processExpiredCommitments } from './crons/expiredCommitments.js'

export const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY  // service role — bypasses RLS
)

const app = express()

app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:5173',
  credentials: true,
}))
app.use(express.json())

// ── Helper: extract user from Bearer token ──
async function getUser(req) {
  const token = req.headers.authorization?.replace('Bearer ', '')
  if (!token) return null
  const { data: { user } } = await supabase.auth.getUser(token)
  return user || null
}

async function requireRole(req, res, role) {
  const user = await getUser(req)
  if (!user) { res.status(401).json({ error: 'Unauthorised' }); return null }
  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if (!profile || profile.role !== role) { res.status(403).json({ error: 'Forbidden' }); return null }
  return user
}

// ── PUBLIC ROUTES ────────────────────────────────────────────────

app.get('/api/pools', async (req, res) => {
  const { data, error } = await supabase
    .from('country_pools').select('*').order('country')
  if (error) return res.status(500).json({ error: error.message })
  res.json(data)
})

app.get('/api/pools/:country', async (req, res) => {
  const { data, error } = await supabase
    .from('country_pools')
    .select('*, pool_ngos(*, ngos(*, ngo_disaster_configs(*)))')
    .eq('country', req.params.country.toUpperCase())
    .single()
  if (error) return res.status(500).json({ error: error.message })
  res.json(data)
})

app.post('/api/pools/:id/join', async (req, res) => {
  const user = await getUser(req)
  if (!user) return res.status(401).json({ error: 'Unauthorised' })
  const { commitmentWindow } = req.body // '3_MONTHS' | '6_MONTHS' | '12_MONTHS'

  const windowMonths = { '3_MONTHS': 3, '6_MONTHS': 6, '12_MONTHS': 12 }
  const months = windowMonths[commitmentWindow] || 6
  const endsAt = new Date()
  endsAt.setMonth(endsAt.getMonth() + months)

  const { error } = await supabase.from('pool_members').upsert({
    pool_id: req.params.id,
    user_id: user.id,
    commitment_window: commitmentWindow,
    commitment_ends_at: endsAt.toISOString(),
    status: 'ACTIVE',
  }, { onConflict: 'pool_id,user_id' })

  if (error) return res.status(500).json({ error: error.message })

  // Increment member count
  await supabase.rpc('increment_member_count', { pool_id: req.params.id })

  res.json({ success: true })
})

app.get('/api/disasters', async (req, res) => {
  const { data, error } = await supabase
    .from('disaster_events')
    .select('*, country_pools(country_name)')
    .in('status', ['PENDING_CONFIRMATION', 'EXECUTING', 'COMPLETED'])
    .order('created_at', { ascending: false })
    .limit(20)
  if (error) return res.status(500).json({ error: error.message })
  res.json(data)
})

app.get('/api/audit-log', async (req, res) => {
  const { data, error } = await supabase
    .from('audit_log')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(50)
  if (error) return res.status(500).json({ error: error.message })
  res.json(data)
})

// Wallet verify — real OP SDK call or mock
app.get('/api/wallet/verify', async (req, res) => {
  const url = req.query.url
  if (!url) return res.json({ valid: false })
  try {
    // TODO (Person 3): replace with real Open Payments SDK call:
    // const walletAddress = await client.walletAddress.get({ url })
    // res.json({ valid: true, publicName: walletAddress.publicName, assetCode: walletAddress.assetCode })
    //
    // Mock for now — accepts any ilp.interledger-test.dev URL
    const isTestWallet = url.includes('ilp.interledger-test.dev') || url.includes('wallet.interledger-test.dev')
    if (!isTestWallet) return res.json({ valid: false })
    res.json({ valid: true, publicName: url.split('/').pop(), assetCode: 'USD' })
  } catch {
    res.json({ valid: false })
  }
})

// ── ADMIN ROUTES ─────────────────────────────────────────────────

// GET admin config
app.get('/api/admin/config', async (req, res) => {
  const user = await requireRole(req, res, 'PLATFORM_ADMIN')
  if (!user) return
  const { data, error } = await supabase
    .from('admin_config').select('*').limit(1).single()
  if (error) return res.status(500).json({ error: error.message })
  res.json(data)
})

// PUT admin config
app.put('/api/admin/config', async (req, res) => {
  const user = await requireRole(req, res, 'PLATFORM_ADMIN')
  if (!user) return
  const { platform_cut_percentage, default_payout_percentage, default_reserve_minimum, default_ngo_split, global_wallet_address } = req.body
  const { error } = await supabase.from('admin_config').update({
    platform_cut_percentage,
    default_payout_percentage,
    default_reserve_minimum,
    default_ngo_split,
    global_wallet_address,
  }).eq('id', 1)
  if (error) return res.status(500).json({ error: error.message })
  res.json({ success: true })
})

// GET global reserve — returns { reserve, transactions }
app.get('/api/admin/global-reserve', async (req, res) => {
  const user = await requireRole(req, res, 'PLATFORM_ADMIN')
  if (!user) return
  const [reserveRes, txRes] = await Promise.all([
    supabase.from('global_reserve').select('*').eq('id', 1).single(),
    supabase.from('global_reserve_transactions').select('*').order('created_at', { ascending: false }).limit(10),
  ])
  if (reserveRes.error) return res.status(500).json({ error: reserveRes.error.message })
  res.json({ reserve: reserveRes.data, transactions: txRes.data || [] })
})

// POST deploy global reserve to a pool
app.post('/api/admin/global-reserve/deploy', async (req, res) => {
  const user = await requireRole(req, res, 'PLATFORM_ADMIN')
  if (!user) return
  const { poolId, amount } = req.body // amount in base units

  // Deduct from global reserve
  const { data: reserve } = await supabase.from('global_reserve').select('balance').eq('id', 1).single()
  if (!reserve || reserve.balance < amount) return res.status(400).json({ error: 'Insufficient reserve' })

  await supabase.from('global_reserve').update({ balance: reserve.balance - amount }).eq('id', 1)

  // Add to pool
  const { data: pool } = await supabase.from('country_pools').select('reserve_amount').eq('id', poolId).single()
  await supabase.from('country_pools').update({ reserve_amount: (pool?.reserve_amount || 0) + amount }).eq('id', poolId)

  // Log transaction
  await supabase.from('global_reserve_transactions').insert({
    transaction_type: 'DEPLOYED_TO_POOL',
    amount,
    from_entity: 'global_reserve',
    to_entity: poolId,
    pool_id: poolId,
  })

  await supabase.from('audit_log').insert({
    event_type: 'GLOBAL_RESERVE_DEPLOY',
    pool_id: poolId,
    amount,
    description: `Admin deployed $${amount / 100} from global reserve to pool`,
  })

  res.json({ success: true })
})

// GET all NGOs (admin)
app.get('/api/admin/ngos', async (req, res) => {
  const user = await requireRole(req, res, 'PLATFORM_ADMIN')
  if (!user) return
  const { data, error } = await supabase.from('ngos').select('*, ngo_disaster_configs(*)').order('name')
  if (error) return res.status(500).json({ error: error.message })
  res.json(data)
})

// POST verify NGO
app.post('/api/admin/ngos/verify/:id', async (req, res) => {
  const user = await requireRole(req, res, 'PLATFORM_ADMIN')
  if (!user) return
  const { error } = await supabase.from('ngos').update({ verified: true }).eq('id', req.params.id)
  if (error) return res.status(500).json({ error: error.message })
  await supabase.from('audit_log').insert({
    event_type: 'NGO_REGISTERED',
    description: `NGO ${req.params.id} verified by admin`,
  })
  res.json({ success: true })
})

// PUT NGO disaster config priority/amounts
app.put('/api/admin/ngo-config/:ngoId/:disasterType', async (req, res) => {
  const user = await requireRole(req, res, 'PLATFORM_ADMIN')
  if (!user) return
  const { minimumAmount, targetAmount, priorityOrder } = req.body
  const { error } = await supabase.from('ngo_disaster_configs').update({
    minimum_amount: minimumAmount,
    target_amount: targetAmount,
    priority_order: priorityOrder,
  }).eq('ngo_id', req.params.ngoId).eq('disaster_type', req.params.disasterType)
  if (error) return res.status(500).json({ error: error.message })
  res.json({ success: true })
})

// ── DISASTER CONFIRM + PAYOUT ─────────────────────────────────────

// POST confirm disaster trigger — executes payout immediately
app.post('/api/disasters/confirm/:id', async (req, res) => {
  const user = await requireRole(req, res, 'PLATFORM_ADMIN')
  if (!user) return

  // Mark as confirmed + executing
  await supabase.from('disaster_events').update({
    admin_confirmed: true,
    status: 'EXECUTING',
  }).eq('id', req.params.id)

  await supabase.from('audit_log').insert({
    event_type: 'TRIGGER_CONFIRMED',
    disaster_event_id: req.params.id,
    description: `Admin confirmed trigger — payout executing`,
  })

  // TODO (Person 3): call executePriorityPayout(req.params.id) here
  // import { executePriorityPayout } from './payments/payoutEngine.js'
  // await executePriorityPayout(req.params.id)
  //
  // For now — mark completed and open review (demo mode)
  await supabase.from('disaster_events').update({ status: 'COMPLETED' }).eq('id', req.params.id)

  // Open post-payout review (7 days)
  const closesAt = new Date()
  closesAt.setDate(closesAt.getDate() + 7)
  await supabase.from('post_payout_reviews').insert({
    disaster_event_id: req.params.id,
    pool_id: req.body.poolId, // frontend should send this
    status: 'OPEN',
    opens_at: new Date().toISOString(),
    closes_at: closesAt.toISOString(),
  })

  await supabase.from('audit_log').insert({
    event_type: 'REVIEW_OPENED',
    disaster_event_id: req.params.id,
    description: `Post-payout review opened — closes in 7 days`,
  })

  res.json({ success: true, message: 'Trigger confirmed. Payout executing. Review window opened.' })
})

// ── REVIEWS ──────────────────────────────────────────────────────

app.get('/api/reviews/:poolId/latest', async (req, res) => {
  const { data, error } = await supabase
    .from('post_payout_reviews')
    .select('*, disaster_events(name), review_submissions(count)')
    .eq('pool_id', req.params.poolId)
    .eq('status', 'OPEN')
    .order('created_at', { ascending: false })
    .limit(1)
    .single()
  if (error) return res.status(404).json({ review: null })
  res.json(data)
})

app.post('/api/reviews/:reviewId/submit', async (req, res) => {
  const user = await getUser(req)
  if (!user) return res.status(401).json({ error: 'Unauthorised' })
  const { suggested_payout_percentage, suggested_ngo_split, suggested_ngo_priorities, feedback_text } = req.body

  // Get the review to find pool_id
  const { data: review } = await supabase.from('post_payout_reviews').select('pool_id').eq('id', req.params.reviewId).single()
  if (!review) return res.status(404).json({ error: 'Review not found' })

  const { error } = await supabase.from('review_submissions').upsert({
    review_id: req.params.reviewId,
    pool_id: review.pool_id,
    user_id: user.id,
    suggested_payout_percentage,
    suggested_ngo_split,
    suggested_ngo_priorities,
    feedback_text,
  }, { onConflict: 'review_id,user_id' })

  if (error) return res.status(500).json({ error: error.message })
  res.json({ success: true })
})

app.post('/api/reviews/:reviewId/apply', async (req, res) => {
  const user = await requireRole(req, res, 'PLATFORM_ADMIN')
  if (!user) return

  // Get all submissions for this review
  const { data: review } = await supabase.from('post_payout_reviews')
    .select('pool_id, review_submissions(*)').eq('id', req.params.reviewId).single()
  if (!review) return res.status(404).json({ error: 'Review not found' })

  const subs = review.review_submissions || []
  if (subs.length > 0) {
    // Average suggested payout percentage
    const avgPayout = Math.round(subs.reduce((s, r) => s + (r.suggested_payout_percentage || 40), 0) / subs.length)
    await supabase.from('country_pools').update({ payout_percentage: avgPayout }).eq('id', review.pool_id)
  }

  // Close the review
  await supabase.from('post_payout_reviews').update({ status: 'CLOSED' }).eq('id', req.params.reviewId)

  await supabase.from('audit_log').insert({
    event_type: 'RULE_UPDATED',
    pool_id: review.pool_id,
    description: `Post-payout review applied — ${subs.length} submissions averaged`,
  })

  res.json({ success: true })
})

// ── NGO ROUTES ───────────────────────────────────────────────────

app.post('/api/ngo/register', async (req, res) => {
  // Frontend does Supabase insert directly — this route is for backend-only use
  res.status(200).json({ message: 'Use Supabase client directly from frontend' })
})

app.get('/api/ngo/dashboard', async (req, res) => {
  const user = await getUser(req)
  if (!user) return res.status(401).json({ error: 'Unauthorised' })
  const { data, error } = await supabase
    .from('ngos').select('*, ngo_disaster_configs(*)')
    .eq('contact_email', user.email).single()
  if (error) return res.status(404).json({ error: 'NGO not found' })
  res.json(data)
})

app.get('/api/ngo/disbursements', async (req, res) => {
  const user = await getUser(req)
  if (!user) return res.status(401).json({ error: 'Unauthorised' })
  const { data: ngo } = await supabase.from('ngos').select('id').eq('contact_email', user.email).single()
  if (!ngo) return res.status(404).json({ error: 'NGO not found' })
  const { data, error } = await supabase
    .from('disbursements')
    .select('*, disaster_events(name, event_type, country, severity), country_pools(country_name)')
    .eq('ngo_id', ngo.id)
    .order('created_at', { ascending: false })
  if (error) return res.status(500).json({ error: error.message })
  res.json(data)
})

// ── CONTRIBUTION (stub for Person 3) ─────────────────────────────

app.post('/api/contributions/initiate', (req, res) => {
  // TODO (Person 3): Open Payments GNAP flow
  // 1. client.walletAddress.get(donorWallet)
  // 2. client.walletAddress.get(poolWallet)
  // 3. Create incoming payment on pool wallet
  // 4. Create quote on donor wallet
  // 5. Create interactive grant → return { grantRedirectUrl, quoteDetails }
  res.status(501).json({ error: 'Person 3 implements Open Payments flow here' })
})

app.get('/api/grants/callback', (req, res) => {
  // TODO (Person 3): Handle GNAP redirect callback
  // Continue grant, create outgoing payment, calculate platform cut, update DB
  res.status(501).json({ error: 'Person 3 implements GNAP callback here' })
})

// ── CRONS ─────────────────────────────────────────────────────────

// Every 15 minutes — poll GDACS for new disasters
cron.schedule('*/15 * * * *', () => {
  console.log('[CRON] Running trigger engine...')
  runTriggerEngine().catch(console.error)
})

// Daily at midnight SGT (16:00 UTC) — process expired commitment windows
cron.schedule('0 16 * * *', () => {
  console.log('[CRON] Processing expired commitments...')
  processExpiredCommitments().catch(console.error)
})

const PORT = process.env.PORT || 3000
app.listen(PORT, () => {
  console.log(`✅ vigilAnt backend running on port ${PORT}`)
  console.log(`   GDACS polling every 15 minutes`)
  console.log(`   Commitment expiry check daily at midnight SGT`)
})
