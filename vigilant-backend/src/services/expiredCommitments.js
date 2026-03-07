import { supabase } from '../supabase.js'
import { returnFundsToContributor } from './openPayments.js'

/**
 * CRON: Runs daily at midnight.
 * Finds pool members whose commitment window has expired AND no disaster
 * triggered during their window, then returns their funds via Open Payments.
 */
export async function processExpiredCommitments() {
  console.log('[COMMITMENTS] Processing expired commitment windows...')

  const { data: expiredMembers, error } = await supabase
    .from('pool_members')
    .select(`
      *,
      country_pools ( id, country, wallet_address, asset_code, asset_scale, member_count ),
      profiles ( id, email, wallet_address )
    `)
    .eq('status', 'ACTIVE')
    .lt('commitment_ends_at', new Date().toISOString())

  if (error) {
    console.error('[COMMITMENTS] Query failed:', error.message)
    return
  }

  console.log(`[COMMITMENTS] Found ${expiredMembers?.length || 0} expired members`)

  for (const member of expiredMembers || []) {
    await processExpiredMember(member)
  }
}

async function processExpiredMember(member) {
  const pool = member.country_pools
  const profile = member.profiles

  // Update status first to prevent double-processing on retry
  await supabase
    .from('pool_members')
    .update({ status: 'EXPIRED' })
    .eq('id', member.id)

  // Only return funds if they have a wallet address and contributed something
  if (!profile?.wallet_address || !member.total_contributed || member.total_contributed <= 0) {
    console.log(`[COMMITMENTS] Member ${member.user_id} has no wallet or zero contribution — marking expired only`)
    return
  }

  try {
    // Return their total contribution via Open Payments
    const payment = await returnFundsToContributor({
      poolWalletUrl: pool.wallet_address,
      contributorWalletUrl: profile.wallet_address,
      amount: member.total_contributed,
      metadata: {
        reason: 'commitment_window_expired',
        poolMemberId: member.id,
        userId: member.user_id,
      },
    })

    // Subtract from pool reserve using RPC (safe atomic update)
    await supabase.rpc('add_to_pool_reserve', {
      pool_id: pool.id,
      amount: -member.total_contributed,   // negative = subtract
    })

    // Decrement member count (floor at 0)
    const newCount = Math.max(0, (pool.member_count || 1) - 1)
    await supabase
      .from('country_pools')
      .update({ member_count: newCount })
      .eq('id', pool.id)

    // Mark contribution records as RETURNED
    await supabase
      .from('contributions')
      .update({ status: 'RETURNED' })
      .eq('pool_id', pool.id)
      .eq('user_id', member.user_id)

    await supabase.from('audit_log').insert({
      event_type: 'FUNDS_RETURNED',
      pool_id: pool.id,
      user_id: member.user_id,
      amount: member.total_contributed,
      asset_code: pool.asset_code,
      from_wallet: pool.wallet_address,
      to_wallet: profile.wallet_address,
      op_payment_id: payment.paymentId,
      description: `Commitment window expired — funds returned to contributor`,
    })

    console.log(`[COMMITMENTS] Returned ${member.total_contributed} to ${profile.email}`)
  } catch (err) {
    console.error(`[COMMITMENTS] Failed to return funds for ${profile?.email}:`, err.message)

    // Re-mark as ACTIVE so it retries tomorrow
    await supabase
      .from('pool_members')
      .update({ status: 'ACTIVE' })
      .eq('id', member.id)
  }
}