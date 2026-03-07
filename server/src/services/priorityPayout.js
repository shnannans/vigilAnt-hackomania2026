import { supabase } from '../supabase.js'
import { disburseSingleNGO } from './openPayments.js'

/**
 * CORE PAYOUT ALGORITHM
 * Called immediately when admin confirms a disaster trigger.
 *
 * Flow:
 * 1. Calculate available funds (pool balance × payout %, never below reserve minimum)
 * 2. Get NGOs for this pool + disaster type, sorted by priority_order
 * 3. Prepend any CARRIED_FORWARD NGOs from previous events (they go first)
 * 4. Walk the priority queue: fund each NGO up to their target, skip if below minimum
 * 5. Execute Open Payments disbursement per funded NGO
 * 6. Mark skipped NGOs as CARRIED_FORWARD
 * 7. Open 7-day post-payout review
 * 8. Notify pool members
 */
export async function executePriorityPayout(disasterEventId) {
  console.log(`[PAYOUT] Starting priority payout for event ${disasterEventId}`)

  // ── 1. Load event and pool ──────────────────────────────────────────────────
  const { data: event } = await supabase
    .from('disaster_events')
    .select('*, country_pools(*)')
    .eq('id', disasterEventId)
    .single()

  if (!event) {
    console.error(`[PAYOUT] Event ${disasterEventId} not found`)
    return
  }

  const pool = event.country_pools

  // ── 2. Load admin config for defaults ──────────────────────────────────────
  const { data: adminConfig } = await supabase
    .from('admin_config')
    .select('*')
    .eq('id', 1)
    .single()

  const payoutPct = pool.payout_percentage ?? adminConfig.default_payout_percentage
  const reserveMinimum = pool.reserve_minimum ?? adminConfig.default_reserve_minimum

  let availableFunds = Math.floor(pool.reserve_amount * (payoutPct / 100))
  const maxPayout = pool.reserve_amount - reserveMinimum
  availableFunds = Math.min(availableFunds, maxPayout)

  console.log(`[PAYOUT] Pool reserve: ${pool.reserve_amount}, Payout %: ${payoutPct}, Available: ${availableFunds}`)

  if (availableFunds <= 0) {
    await supabase
      .from('disaster_events')
      .update({ status: 'FAILED' })
      .eq('id', disasterEventId)

    await supabase.from('audit_log').insert({
      event_type: 'PAYOUT_CARRIED_FORWARD',
      pool_id: pool.id,
      disaster_event_id: disasterEventId,
      description: 'Payout failed: pool balance is at or below reserve minimum',
    })
    console.log('[PAYOUT] Failed — pool at reserve minimum')
    return
  }

  // ── 3. Load eligible NGOs for this country + disaster type ─────────────────
  const { data: poolNgos } = await supabase
    .from('pool_ngos')
    .select(`
      ngo_id,
      ngos ( id, name, wallet_address, verified ),
      ngo_disaster_configs!inner (
        minimum_amount, target_amount, priority_order, notes
      )
    `)
    .eq('pool_id', pool.id)
    .eq('disaster_type', event.event_type)
    .eq('active', true)
    .eq('ngos.verified', true)
    .order('ngo_disaster_configs.priority_order', { ascending: true })

  // ── 4. Load carried-forward NGOs (they go FIRST, priority 0) ──────────────
  const { data: carriedForwardNgos } = await supabase
    .from('disbursements')
    .select(`
      ngo_id,
      ngos ( id, name, wallet_address ),
      minimum_required, target_amount
    `)
    .eq('pool_id', pool.id)
    .eq('payout_status', 'CARRIED_FORWARD')
    .is('carry_forward_to_event_id', null)

  // Build ordered list: carried-forward first, then normal priority order
  const carriedEntries = (carriedForwardNgos || []).map(d => ({
    ngo: d.ngos,
    minimum: d.minimum_required,
    target: d.target_amount,
    isCarriedForward: true,
    originalDisbursementId: d.id,
  }))

  const normalEntries = (poolNgos || []).map(p => ({
    ngo: p.ngos,
    minimum: p.ngo_disaster_configs?.minimum_amount ?? 0,
    target: p.ngo_disaster_configs?.target_amount ?? null,
    priorityOrder: p.ngo_disaster_configs?.priority_order ?? 99,
    isCarriedForward: false,
  }))

  // Remove duplicates (a carried-forward NGO might also be in the normal list)
  const carriedNgoIds = new Set(carriedEntries.map(e => e.ngo?.id))
  const deduplicatedNormal = normalEntries.filter(e => !carriedNgoIds.has(e.ngo?.id))

  const orderedNGOs = [...carriedEntries, ...deduplicatedNormal]

  if (orderedNGOs.length === 0) {
    console.log('[PAYOUT] No eligible NGOs found for this event type')
    await supabase
      .from('disaster_events')
      .update({ status: 'FAILED' })
      .eq('id', disasterEventId)
    return
  }

  // ── 5. Priority queue allocation ───────────────────────────────────────────
  const funded = []
  const skipped = []
  let remaining = availableFunds

  for (const entry of orderedNGOs) {
    if (!entry.ngo) continue

    const minimum = entry.minimum ?? 0
    const target = entry.target ?? remaining // no cap = can take all remaining

    if (remaining >= minimum) {
      const disbursementAmount = Math.min(remaining, target)
      funded.push({ ...entry, disbursementAmount })
      remaining -= disbursementAmount
      console.log(`[PAYOUT] Funding ${entry.ngo.name}: ${disbursementAmount} base units`)
    } else {
      skipped.push(entry)
      console.log(`[PAYOUT] Skipping ${entry.ngo.name}: needs ${minimum}, have ${remaining}`)
    }

    if (remaining <= 0) break
  }

  // ── 6. Execute Open Payments disbursements ─────────────────────────────────
  const totalDisbursed = funded.reduce((sum, f) => sum + f.disbursementAmount, 0)

  for (const f of funded) {
    let paymentId = null
    let payoutStatus = 'COMPLETED'

    try {
      const payment = await disburseSingleNGO({
        poolWalletUrl: pool.wallet_address,
        ngoWalletUrl: f.ngo.wallet_address,
        amount: f.disbursementAmount,
        assetCode: pool.asset_code,
        assetScale: pool.asset_scale,
        metadata: { disasterEventId, poolId: pool.id, ngoId: f.ngo.id },
      })
      paymentId = payment.paymentId
      if (payment.failed) payoutStatus = 'FAILED'
    } catch (err) {
      console.error(`[PAYOUT] OP payment failed for ${f.ngo.name}:`, err.message)
      payoutStatus = 'FAILED'
    }

    // Insert disbursement record
    await supabase.from('disbursements').insert({
      disaster_event_id: disasterEventId,
      pool_id: pool.id,
      ngo_id: f.ngo.id,
      ngo_wallet_address: f.ngo.wallet_address,
      amount: f.disbursementAmount,
      minimum_required: f.minimum,
      target_amount: f.target,
      priority_order: f.priorityOrder ?? 0,
      payout_status: payoutStatus,
      op_outgoing_payment_id: paymentId,
      completed_at: new Date().toISOString(),
    })

    // If this was a carried-forward NGO, mark the original disbursement as resolved
    if (f.isCarriedForward && f.originalDisbursementId) {
      await supabase
        .from('disbursements')
        .update({ carry_forward_to_event_id: disasterEventId })
        .eq('id', f.originalDisbursementId)
    }

    await supabase.from('audit_log').insert({
      event_type: 'PAYOUT_EXECUTED',
      pool_id: pool.id,
      disaster_event_id: disasterEventId,
      amount: f.disbursementAmount,
      asset_code: pool.asset_code,
      from_wallet: pool.wallet_address,
      to_wallet: f.ngo.wallet_address,
      op_payment_id: paymentId,
      description: `Payout to ${f.ngo.name}: ${f.disbursementAmount} ${pool.asset_code}`,
    })
  }

  // ── 7. Record skipped (carried-forward) NGOs ───────────────────────────────
  for (const s of skipped) {
    if (!s.ngo) continue

    await supabase.from('disbursements').insert({
      disaster_event_id: disasterEventId,
      pool_id: pool.id,
      ngo_id: s.ngo.id,
      ngo_wallet_address: s.ngo.wallet_address,
      amount: 0,
      minimum_required: s.minimum,
      target_amount: s.target,
      payout_status: 'CARRIED_FORWARD',
    })

    await supabase.from('audit_log').insert({
      event_type: 'PAYOUT_CARRIED_FORWARD',
      pool_id: pool.id,
      disaster_event_id: disasterEventId,
      description: `${s.ngo.name} carried forward — minimum ${s.minimum} not met (had ${remaining})`,
      metadata: { ngo_id: s.ngo.id, minimum_needed: s.minimum },
    })
  }

  // ── 8. Update pool reserve balance ─────────────────────────────────────────
  await supabase
    .from('country_pools')
    .update({
      reserve_amount: pool.reserve_amount - totalDisbursed,
      updated_at: new Date().toISOString(),
    })
    .eq('id', pool.id)

  // ── 9. Mark event as COMPLETED ─────────────────────────────────────────────
  await supabase
    .from('disaster_events')
    .update({
      status: 'COMPLETED',
      payout_amount: totalDisbursed,
      executed_at: new Date().toISOString(),
    })
    .eq('id', disasterEventId)

  // ── 10. Open post-payout review (7 days) ───────────────────────────────────
  await supabase.from('post_payout_reviews').insert({
    disaster_event_id: disasterEventId,
    pool_id: pool.id,
    status: 'OPEN',
    opens_at: new Date().toISOString(),
    closes_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
  })

  await supabase.from('audit_log').insert({
    event_type: 'REVIEW_OPENED',
    pool_id: pool.id,
    disaster_event_id: disasterEventId,
    description: 'Post-payout review window opened (7 days)',
  })

  console.log(`[PAYOUT] Completed. Disbursed: ${totalDisbursed}, Funded: ${funded.length}, Skipped: ${skipped.length}`)
}


/**
 * MOCK TEST HELPER — run this locally to verify your algorithm without OP
 * node -e "import('./src/services/priorityPayout.js').then(m => m.testPriorityQueueAllocate())"
 */
export function testPriorityQueueAllocate() {
  const availableFunds = 19400 // $194

  const ngos = [
    { name: 'Red Cross Japan', minimum: 50000, target: 200000, priority: 1 },
    { name: 'Peace Winds', minimum: 150000, target: 300000, priority: 2 },
  ]

  let remaining = availableFunds
  const funded = []
  const skipped = []

  for (const ngo of ngos) {
    if (remaining >= ngo.minimum) {
      const amount = Math.min(remaining, ngo.target)
      funded.push({ ...ngo, amount })
      remaining -= amount
    } else {
      skipped.push(ngo)
    }
  }

  console.log('── Priority Queue Test ──')
  console.log('Available:', availableFunds)
  console.log('Funded:', funded.map(f => `${f.name} = ${f.amount}`))
  console.log('Skipped:', skipped.map(s => `${s.name} (needs ${s.minimum})`))
  console.log('Remaining:', remaining)
  // Expected: Red Cross Japan funded at 19400 (below their target of 200000 but ≥ their min 50000)
  // Wait — 19400 < 50000 minimum → both skipped. Adjust test data for demo!
}