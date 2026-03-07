import { Router } from 'express'
import { supabase } from '../supabase.js'
import { requireAuth, requireRole } from '../middleware/auth.js'

const router = Router()

/**
 * POST /api/ngo/register
 * Auth: NGO_ADMIN
 * Body: { name, walletAddress, country, contactEmail, disasterTypes, disasterConfigs }
 *
 * disasterConfigs: {
 *   'FLOOD': { minimum: '500', target: '2000', notes: '...' },
 *   'EARTHQUAKE': { minimum: '1000', target: '5000', notes: '...' }
 * }
 */
router.post('/register', requireAuth, requireRole('NGO_ADMIN'), async (req, res) => {
  const {
    name,
    walletAddress,
    country,
    contactEmail,
    disasterTypes = [],
    disasterConfigs = {},
  } = req.body

  if (!name || !walletAddress || !country) {
    return res.status(400).json({ error: 'name, walletAddress, and country are required' })
  }

  // Create NGO
  const { data: ngo, error: ngoError } = await supabase
    .from('ngos')
    .insert({
      name,
      wallet_address: walletAddress,
      country: country.toUpperCase(),
      contact_email: contactEmail || req.user.email,
      verified: false, // Admin must verify
    })
    .select()
    .single()

  if (ngoError) return res.status(500).json({ error: ngoError.message })

  // Save disaster configs
  const configRows = []
  for (const type of disasterTypes) {
    const config = disasterConfigs[type] || {}
    configRows.push({
      ngo_id: ngo.id,
      disaster_type: type,
      minimum_amount: config.minimum ? Math.round(parseFloat(config.minimum) * 100) : 0,
      target_amount: config.target ? Math.round(parseFloat(config.target) * 100) : null,
      priority_order: 99, // Admin assigns final priority
      notes: config.notes || null,
    })
  }

  if (configRows.length > 0) {
    const { error: cfgError } = await supabase
      .from('ngo_disaster_configs')
      .upsert(configRows, { onConflict: 'ngo_id,disaster_type', ignoreDuplicates: false })
    if (cfgError) console.warn('[NGO REGISTER] disaster_configs upsert warning:', cfgError.message)
  }

  // Link NGO to the relevant country pool
  const { data: pool } = await supabase
    .from('country_pools')
    .select('id')
    .eq('country', country.toUpperCase())
    .single()

  if (pool && disasterTypes.length > 0) {
    const poolNgoRows = disasterTypes.map(type => ({
      pool_id: pool.id,
      ngo_id: ngo.id,
      disaster_type: type,
      active: true,
    }))

    const { error: pngError } = await supabase
      .from('pool_ngos')
      .upsert(poolNgoRows, { onConflict: 'pool_id,ngo_id,disaster_type', ignoreDuplicates: true })
    if (pngError) console.warn('[NGO REGISTER] pool_ngos upsert warning:', pngError.message)
  }

  await supabase.from('audit_log').insert({
    event_type: 'NGO_REGISTERED',
    description: `NGO registered (pending verification): ${name}`,
    metadata: { ngo_id: ngo.id, country, disaster_types: disasterTypes },
  })

  res.status(201).json({
    message: 'NGO registered. Pending admin verification.',
    ngo,
  })
})

/**
 * GET /api/ngo/dashboard
 * Auth: NGO_ADMIN
 * Returns their NGO's data + disbursements
 */
router.get('/dashboard', requireAuth, requireRole('NGO_ADMIN'), async (req, res) => {
  const { data: ngo, error } = await supabase
    .from('ngos')
    .select(`
      *,
      ngo_disaster_configs (*),
      disbursements (
        id, amount, minimum_required, target_amount, payout_status,
        priority_order, op_outgoing_payment_id, created_at, completed_at,
        disaster_events ( id, name, event_type, severity, country, status )
      )
    `)
    .eq('contact_email', req.user.email)
    .single()

  if (error) return res.status(404).json({ error: 'No NGO found for this account' })
  res.json(ngo)
})

/**
 * GET /api/ngo/disbursements
 * Auth: NGO_ADMIN
 */
router.get('/disbursements', requireAuth, requireRole('NGO_ADMIN'), async (req, res) => {
  const { data: ngo } = await supabase
    .from('ngos')
    .select('id')
    .eq('contact_email', req.user.email)
    .single()

  if (!ngo) return res.status(404).json({ error: 'No NGO found for this account' })

  const { data, error } = await supabase
    .from('disbursements')
    .select(`
      *,
      disaster_events ( id, name, event_type, country, severity )
    `)
    .eq('ngo_id', ngo.id)
    .order('created_at', { ascending: false })

  if (error) return res.status(500).json({ error: error.message })
  res.json(data)
})

/**
 * PUT /api/ngo/disaster-config
 * Auth: NGO_ADMIN
 * Body: { disasterType, minimumAmount, targetAmount, notes }
 */
router.put('/disaster-config', requireAuth, requireRole('NGO_ADMIN'), async (req, res) => {
  const { disasterType, minimumAmount, targetAmount, notes } = req.body

  const { data: ngo } = await supabase
    .from('ngos')
    .select('id')
    .eq('contact_email', req.user.email)
    .single()

  if (!ngo) return res.status(404).json({ error: 'No NGO found for this account' })

  const { data, error } = await supabase
    .from('ngo_disaster_configs')
    .upsert({
      ngo_id: ngo.id,
      disaster_type: disasterType,
      minimum_amount: minimumAmount ? Math.round(parseFloat(minimumAmount) * 100) : 0,
      target_amount: targetAmount ? Math.round(parseFloat(targetAmount) * 100) : null,
      notes: notes || null,
      priority_order: 99,
    }, { onConflict: 'ngo_id,disaster_type' })
    .select()
    .single()

  if (error) return res.status(500).json({ error: error.message })
  res.json(data)
})

export default router