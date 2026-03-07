import { Router } from 'express'
import { supabase } from '../supabase.js'
import { requireAuth, requireRole } from '../middleware/auth.js'
import { executePriorityPayout } from '../services/priorityPayout.js'

const router = Router()

/**
 * GET /api/disasters
 * Public — returns disaster events.
 * Query params: status (PENDING_CONFIRMATION|EXECUTING|COMPLETED|FAILED), country
 * Used by: Homepage active disasters strip, Transparency dashboard
 */
router.get('/', async (req, res) => {
  const { status, country } = req.query

  let query = supabase
    .from('disaster_events')
    .select(`
      id, event_type, name, severity, location, country, status,
      admin_confirmed, payout_amount, created_at, confirmed_at, executed_at,
      country_pools ( id, country_name )
    `)
    .order('created_at', { ascending: false })
    .limit(50)

  if (status) query = query.eq('status', status)
  if (country) query = query.eq('country', country.toUpperCase())

  const { data, error } = await query
  if (error) return res.status(500).json({ error: error.message })
  res.json(data)
})

/**
 * GET /api/disasters/:id
 * Public — full detail for one event including disbursements
 */
router.get('/:id', async (req, res) => {
  const { data, error } = await supabase
    .from('disaster_events')
    .select(`
      *,
      country_pools ( id, country_name, reserve_amount ),
      disbursements (
        id, amount, minimum_required, target_amount, payout_status,
        priority_order, op_outgoing_payment_id, created_at, completed_at,
        ngos ( id, name, wallet_address )
      )
    `)
    .eq('id', req.params.id)
    .single()

  if (error) return res.status(404).json({ error: 'Event not found' })
  res.json(data)
})

/**
 * POST /api/disasters/confirm/:id
 * Auth: PLATFORM_ADMIN only
 *
 * Confirms the disaster trigger and IMMEDIATELY executes payout.
 * No voting window. Admin confirmation IS the execution trigger.
 */
router.post('/confirm/:id', requireAuth, requireRole('PLATFORM_ADMIN'), async (req, res) => {
  const { id } = req.params

  // Check event exists and is in correct state
  const { data: event } = await supabase
    .from('disaster_events')
    .select('*')
    .eq('id', id)
    .single()

  if (!event) return res.status(404).json({ error: 'Event not found' })
  if (event.status !== 'PENDING_CONFIRMATION') {
    return res.status(400).json({
      error: `Event is already ${event.status}. Can only confirm PENDING_CONFIRMATION events.`
    })
  }

  // Update status to EXECUTING
  await supabase
    .from('disaster_events')
    .update({
      admin_confirmed: true,
      status: 'EXECUTING',
      confirmed_at: new Date().toISOString(),
    })
    .eq('id', id)

  // Log confirmation
  await supabase.from('audit_log').insert({
    event_type: 'TRIGGER_CONFIRMED',
    pool_id: event.pool_id,
    disaster_event_id: id,
    user_id: req.user.id,
    description: `Admin confirmed trigger for: ${event.name}`,
  })

  // Respond immediately — payout runs async (don't make admin wait)
  res.json({
    message: 'Trigger confirmed. Payout executing...',
    eventId: id,
    eventName: event.name,
  })

  // Execute payout asynchronously
  executePriorityPayout(id).catch(err => {
    console.error('[PAYOUT ERROR]', err)
  })
})

export default router