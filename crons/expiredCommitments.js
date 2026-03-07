import { supabase } from '../server.js'  // correct relative path from crons/

export async function processExpiredCommitments() {
  const { data: expired, error } = await supabase
    .from('pool_members')
    .select('*, country_pools(*), profiles(*)')
    .eq('status', 'ACTIVE')
    .lt('commitment_ends_at', new Date().toISOString())

  if (error) {
    console.error('[EXPIRY] Query error:', error.message)
    return
  }

  console.log(`[EXPIRY] Found ${expired?.length || 0} expired commitments`)

  for (const member of expired || []) {
    // Mark expired first — safe even if return payment fails
    await supabase.from('pool_members')
      .update({ status: 'EXPIRED' })
      .eq('id', member.id)

    // Deduct from pool balance
    if (member.total_contributed > 0 && member.country_pools) {
      const currentBalance = member.country_pools.reserve_amount || 0
      await supabase.from('country_pools')
        .update({ reserve_amount: Math.max(0, currentBalance - member.total_contributed) })
        .eq('id', member.pool_id)

      // TODO (Person 3): execute Open Payments return transfer
      // await returnFundsToMember({
      //   memberWallet: member.profiles?.wallet_address,
      //   poolWallet: member.country_pools?.wallet_address,
      //   amount: member.total_contributed,
      // })
      console.log(`[EXPIRY] Would return $${(member.total_contributed / 100).toFixed(2)} to ${member.profiles?.email}`)
    }

    await supabase.from('audit_log').insert({
      event_type: 'FUNDS_RETURNED',
      pool_id: member.pool_id,
      user_id: member.user_id,
      amount: member.total_contributed,
      description: `Commitment window expired — funds queued for return`,
      metadata: {
        commitment_window: member.commitment_window,
        commitment_ends_at: member.commitment_ends_at,
        member_wallet: member.profiles?.wallet_address,
      },
    })
  }

  console.log(`[EXPIRY] Processed ${expired?.length || 0} expired commitments`)
}
