import { Router } from 'express'
import { supabase } from '../supabase.js'
import { requireAuth, requireRole } from '../middleware/auth.js'

const router = Router()

// All admin routes require PLATFORM_ADMIN
router.use(requireAuth, requireRole('PLATFORM_ADMIN'))

/**
 * GET /api/admin/config
 */
router.get('/config', async (req, res) => {
  const { data, error } = await supabase
    .from('admin_config')
    .select('*')
    .eq('id', 1)
    .single()
  if (error) return res.status(500).json({ error: error.message })
  res.json(data)
})

/**
 * PUT /api/admin/config
 * Body: { platformCutPercentage, defaultPayoutPercentage, defaultReserveMinimum, ... }
 * NOTE: No block_quorum or voting_duration — those are removed
 */
router.put('/config', async (req, res) => {
  const allowed = [
    'platform_cut_percentage',
    'default_payout_percentage',
    'default_reserve_minimum',
    'max_global_deploy_percentage',
    'default_ngo_split',
    'global_wallet_address',
  ]

  const updates = {}
  for (const key of allowed) {
    if (req.body[key] !== undefined) updates[key] = req.body[key]
  }
  updates.updated_at = new Date().toISOString()

  const { data, error } = await supabase
    .from('admin_config')
    .update(updates)
    .eq('id', 1)
    .select()
    .single()

  if (error) return res.status(500).json({ error: error.message })

  await supabase.from('audit_log').insert({
    event_type: 'RULE_UPDATED',
    description: `Admin config updated: ${Object.keys(updates).join(', ')}`,
    metadata: updates,
  })

  res.json(data)
})

/**
 * GET /api/admin/global-reserve
 */
router.get('/global-reserve', async (req, res) => {
  const { data, error } = await supabase
    .from('global_reserve')
    .select('*')
    .eq('id', 1)
    .single()
  if (error) return res.status(500).json({ error: error.message })
  res.json(data)
})

/**
 * POST /api/admin/global-reserve/deploy
 * Body: { poolId, amount }
 * Manually deploys global reserve funds to a country pool
 */
router.post('/global-reserve/deploy', async (req, res) => {
  const { poolId, amount, notes } = req.body
  if (!poolId || !amount) return res.status(400).json({ error: 'poolId and amount required' })

  // Check reserve has enough
  const { data: reserve } = await supabase.from('global_reserve').select('balance').eq('id', 1).single()
  if (reserve.balance < amount) {
    return res.status(400).json({ error: 'Insufficient global reserve balance' })
  }

  // Deduct from reserve, add to pool
  await supabase.rpc('deploy_global_reserve', { pool_id: poolId, amount })

  // Record transaction
  await supabase.from('global_reserve_transactions').insert({
    transaction_type: 'MANUAL_DEPLOYMENT',
    amount,
    from_entity: 'global_reserve',
    to_entity: poolId,
    pool_id: poolId,
    notes: notes || 'Manual admin deployment',
  })

  await supabase.from('audit_log').insert({
    event_type: 'GLOBAL_RESERVE_DEPLOY',
    pool_id: poolId,
    amount,
    description: `Admin deployed ${amount} from global reserve to pool`,
  })

  res.json({ message: 'Deployed successfully', amount })
})

/**
 * GET /api/admin/ngos
 * Returns all NGOs with their disaster configs
 */
router.get('/ngos', async (req, res) => {
  const { data, error } = await supabase
    .from('ngos')
    .select(`*, ngo_disaster_configs (*)`)
    .order('verified', { ascending: false })
    .order('name')

  if (error) return res.status(500).json({ error: error.message })
  res.json(data)
})

/**
 * POST /api/admin/ngos/verify/:id
 * Marks an NGO as verified (required before they appear in payout queue)
 */
router.post('/ngos/verify/:id', async (req, res) => {
  const { data, error } = await supabase
    .from('ngos')
    .update({ verified: true })
    .eq('id', req.params.id)
    .select()
    .single()

  if (error) return res.status(500).json({ error: error.message })

  await supabase.from('audit_log').insert({
    event_type: 'NGO_REGISTERED',
    description: `NGO verified: ${data.name}`,
    metadata: { ngo_id: data.id, ngo_name: data.name },
  })

  res.json(data)
})

router.post('/manual-trigger', async (req, res) => {
  const { createManualTrigger } = await import('../services/triggerEngine.js')
  const event = await createManualTrigger(req.body)
  res.json(event)
})

/**
 * PUT /api/admin/ngo-config/:ngoId/:disasterType
 * Body: { minimumAmount, targetAmount, priorityOrder }
 * Admin sets priority order and amounts for an NGO's disaster config
 */
router.put('/ngo-config/:ngoId/:disasterType', async (req, res) => {
  const { ngoId, disasterType } = req.params
  const { minimumAmount, targetAmount, priorityOrder } = req.body

  const { data, error } = await supabase
    .from('ngo_disaster_configs')
    .update({
      minimum_amount: minimumAmount !== undefined ? Math.round(minimumAmount * 100) : undefined,
      target_amount: targetAmount !== undefined ? Math.round(targetAmount * 100) : undefined,
      priority_order: priorityOrder,
    })
    .eq('ngo_id', ngoId)
    .eq('disaster_type', disasterType)
    .select()
    .single()

  if (error) return res.status(500).json({ error: error.message })
  res.json(data)
})

/**
 * GET /api/admin/audit-log
 * Full audit log for admin view
 */
router.get('/audit-log', async (req, res) => {
  const { page = 0, limit = 50, event_type } = req.query

  let query = supabase
    .from('audit_log')
    .select(`
      id, event_type, amount, asset_code, from_wallet, to_wallet,
      op_payment_id, description, metadata, created_at,
      country_pools ( country_name ),
      profiles ( display_name, email )
    `)
    .order('created_at', { ascending: false })
    .range(page * limit, (page + 1) * limit - 1)

  if (event_type) query = query.eq('event_type', event_type)

  const { data, error } = await query
  if (error) return res.status(500).json({ error: error.message })
  res.json(data)
})

export default router