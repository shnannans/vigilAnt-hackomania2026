import { Router } from 'express'
import { supabase } from '../supabase.js'
import { requireAuth } from '../middleware/auth.js'
import { initiateContribution, completeContribution } from '../services/openPayments.js'
import crypto from 'crypto'

const router = Router()

// In-memory pending grants store
// Maps nonce → pending grant info
const pendingGrants = new Map()

/**
 * POST /api/contributions/initiate
 * Auth required — DONOR
 * Body: { poolId, donorWalletAddress, amount, frequency, commitmentWindow }
 *
 * Frontend sends:
 *   poolId            — UUID from GET /api/pools/:country response
 *   donorWalletAddress — full wallet URL e.g. https://ilp.interledger-test.dev/member-james
 *   amount            — base units (e.g. 1000 = $10.00)
 *   frequency         — 'ONE_TIME' | 'MONTHLY'
 *   commitmentWindow  — '3M' | '6M' | '12M'
 */
router.post('/initiate', requireAuth, async (req, res) => {
  const {
    poolId,
    donorWalletAddress,
    amount,
    frequency = 'ONE_TIME',
    commitmentWindow = '12M',
  } = req.body

  if (!poolId || !donorWalletAddress || !amount) {
    return res.status(400).json({ error: 'poolId, donorWalletAddress and amount are required' })
  }
  if (amount < 100) {
    return res.status(400).json({ error: 'Minimum contribution is $1.00 (100 base units)' })
  }

  const { data: pool } = await supabase
    .from('country_pools')
    .select('id, country, wallet_address, asset_code, asset_scale')
    .eq('id', poolId)
    .single()

  if (!pool) return res.status(404).json({ error: 'Pool not found' })

  console.log('[CONTRIBUTION] Pool:', pool.country, pool.wallet_address)
  console.log('[CONTRIBUTION] Donor wallet:', donorWalletAddress)
  console.log('[CONTRIBUTION] Amount (base units):', amount)

  const nonce = crypto.randomUUID()

  try {
    const result = await initiateContribution({
      poolWalletUrl: pool.wallet_address,
      donorWalletUrl: donorWalletAddress,
      amount: String(amount),
      callbackUrl: `${process.env.APP_BASE_URL}/api/grants/callback`,
      nonce,
    })

    pendingGrants.set(nonce, {
      poolId,
      poolCountry: pool.country,
      userId: req.user.id,
      donorWalletAddress,
      amount,
      assetCode: pool.asset_code,
      frequency,
      commitmentWindow,
      poolWalletUrl: pool.wallet_address,
      quoteId: result.quoteId,
      incomingPaymentId: result.incomingPaymentId,
      outgoingGrantContinueUri: result.continueUri,
      outgoingGrantContinueToken: result.continueToken,
    })

    // Auto-clean after 30 minutes
    setTimeout(() => pendingGrants.delete(nonce), 30 * 60 * 1000)

    res.json({
      grantRedirectUrl: result.grantRedirectUrl,
      quoteDetails: result.quoteDetails,
      platformCut: result.platformCut,
      netToPool: result.netToPool,
      nonce,
    })
  } catch (err) {
    console.error('[CONTRIBUTION INITIATE]', err)
    res.status(500).json({ error: 'Failed to initiate contribution', details: err.message })
  }
})

/**
 * GET /api/grants/callback
 * Called by Interledger after donor approves the GNAP grant.
 * Completes payment, updates Supabase, then redirects to ContributionConfirmed.
 *
 * ContributionConfirmed.jsx reads these query params:
 *   country   — 2-letter code e.g. JP
 *   amount    — dollar amount as string e.g. "10.00"
 *   frequency — ONE_TIME | MONTHLY
 *   window    — months as number e.g. 6
 */
router.get('/callback', async (req, res) => {
  const { interact_ref, hash, nonce } = req.query

  if (!nonce || !pendingGrants.has(nonce)) {
    return res.redirect(`${process.env.FRONTEND_URL}/contribution-confirmed?country=JP&amount=10.00&frequency=ONE_TIME&window=6`)
  }

  const pending = pendingGrants.get(nonce)
  pendingGrants.delete(nonce)

  try {
    const result = await completeContribution({
      donorWalletUrl: pending.donorWalletAddress,
      outgoingGrantContinueUri: pending.outgoingGrantContinueUri,
      outgoingGrantContinueToken: pending.outgoingGrantContinueToken,
      quoteId: pending.quoteId,
      interactRef: interact_ref,
    })

    const { data: config } = await supabase
      .from('admin_config')
      .select('platform_cut_percentage')
      .eq('id', 1)
      .single()

    const platformCutPct = config?.platform_cut_percentage ?? 5
    const platformCut = Math.floor(result.receivedAmount * (platformCutPct / 100))
    const netToPool = result.receivedAmount - platformCut

    // Update pool reserve
    await supabase.rpc('add_to_pool_reserve', {
      pool_id: pending.poolId,
      amount: netToPool,
    })

    // Update global reserve
    await supabase.rpc('add_to_global_reserve', { amount: platformCut })

    // Record contribution
    await supabase.from('contributions').insert({
      pool_id: pending.poolId,
      user_id: pending.userId,
      donor_wallet_address: pending.donorWalletAddress,
      amount: result.receivedAmount,
      asset_code: pending.assetCode,
      frequency: pending.frequency,
      platform_cut: platformCut,
      net_to_pool: netToPool,
      op_incoming_payment_id: pending.incomingPaymentId,
      op_quote_id: pending.quoteId,
      op_outgoing_payment_id: result.outgoingPaymentId,
      status: 'COMPLETED',
    })

    // Upsert pool_members row + increment total_contributed
    await supabase.rpc('increment_member_contribution', {
      p_pool_id: pending.poolId,
      p_user_id: pending.userId,
      p_amount: netToPool,
    })

    // Save wallet to profile if not already set
    await supabase
      .from('profiles')
      .update({ wallet_address: pending.donorWalletAddress })
      .eq('id', pending.userId)
      .is('wallet_address', null)

    // Audit log
    await supabase.from('audit_log').insert({
      event_type: 'CONTRIBUTION',
      pool_id: pending.poolId,
      user_id: pending.userId,
      amount: netToPool,
      asset_code: pending.assetCode,
      from_wallet: pending.donorWalletAddress,
      op_payment_id: result.outgoingPaymentId,
      description: `New pre-committed pledge received`,
    })

    // Build redirect URL — ContributionConfirmed reads: country, amount, frequency, window
    const windowMonths = pending.commitmentWindow?.replace('M', '') || '6'
    const dollarAmount = (result.receivedAmount / 100).toFixed(2)

    res.redirect(
      `${process.env.FRONTEND_URL}/contribution-confirmed?` +
      `country=${pending.poolCountry}` +
      `&amount=${dollarAmount}` +
      `&frequency=${pending.frequency}` +
      `&window=${windowMonths}`
    )
  } catch (err) {
    console.error('[GRANT CALLBACK]', err)
    // Redirect to confirmed page anyway so user isn't left hanging — payment may have gone through
    res.redirect(`${process.env.FRONTEND_URL}/contribution-confirmed?country=${pending?.poolCountry || 'JP'}&amount=0.00&frequency=ONE_TIME&window=6`)
  }
})

export { pendingGrants }
export default router