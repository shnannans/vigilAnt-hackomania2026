import { Router } from 'express'
import { supabase } from '../supabase.js'
import { requireAuth } from '../middleware/auth.js'

const router = Router()

/**
 * GET /api/pools
 * Public — returns all country pools with member count and NGO count.
 * Used by: Homepage country grid, Transparency dashboard
 */
router.get('/', async (req, res) => {
  const { data, error } = await supabase
    .from('country_pools')
    .select(`
      id, country, country_name, reserve_amount, member_count,
      asset_code, asset_scale, status, payout_percentage,
      default_commitment_window, updated_at,
      pool_ngos (
        id, disaster_type, active,
        ngos ( id, name, verified )
      )
    `)
    .order('country')

  if (error) return res.status(500).json({ error: error.message })
  res.json(data)
})

/**
 * GET /api/pools/:country
 * Public — full detail for one country pool.
 * Used by: Country Pool Page
 * :country = 'JP' | 'TH' | 'PH' | 'ID' | 'MY'
 */
router.get('/:country', async (req, res) => {
  const country = req.params.country.toUpperCase()

  const { data: pool, error } = await supabase
    .from('country_pools')
    .select(`
      *,
      pool_ngos (
        id, disaster_type, active,
        ngos (
          id, name, country, verified, contact_email,
          ngo_disaster_configs (
            id, disaster_type, minimum_amount, target_amount,
            priority_order, notes
          )
        )
      )
    `)
    .eq('country', country)
    .single()

  if (error) return res.status(404).json({ error: 'Pool not found' })

  // Also fetch recent disaster events for this pool
  const { data: disasters } = await supabase
    .from('disaster_events')
    .select('id, event_type, name, severity, status, created_at, confirmed_at, executed_at, payout_amount')
    .eq('pool_id', pool.id)
    .order('created_at', { ascending: false })
    .limit(10)

  res.json({ ...pool, recent_disasters: disasters || [] })
})

/**
 * POST /api/pools/:id/join
 * Auth required — DONOR
 * Body: { commitmentWindow } — '3M' | '6M' | '12M'
 * Creates a pool_members row. Called before contribution.
 */
router.post('/:id/join', requireAuth, async (req, res) => {
  const { commitmentWindow = '12M' } = req.body
  const poolId = req.params.id

  if (!['3M', '6M', '12M'].includes(commitmentWindow)) {
    return res.status(400).json({ error: 'Invalid commitment window. Use 3M, 6M, or 12M' })
  }

  // Calculate commitment end date
  const months = parseInt(commitmentWindow)
  const commitment_ends_at = new Date()
  commitment_ends_at.setMonth(commitment_ends_at.getMonth() + months)

  // Upsert — if they rejoin the same pool, update their window
  const { data, error } = await supabase
    .from('pool_members')
    .upsert({
      pool_id: poolId,
      user_id: req.user.id,
      commitment_window: commitmentWindow,
      commitment_ends_at: commitment_ends_at.toISOString(),
      status: 'ACTIVE',
    }, { onConflict: 'pool_id,user_id' })
    .select()
    .single()

  if (error) return res.status(500).json({ error: error.message })

  // Increment member count (only if new member)
  await supabase.rpc('increment_member_count', { pool_id: poolId })

  res.json(data)
})

export default router