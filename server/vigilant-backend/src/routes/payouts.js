import { Router } from 'express'
import { requireAuth, requireRole } from '../middleware/auth.js'
import { executePriorityPayout } from '../services/priorityPayout.js'
import { supabase } from '../supabase.js'

const router = Router()

/**
 * POST /api/payouts/execute/:disasterEventId
 * Auth: PLATFORM_ADMIN only
 * Manual re-trigger of payout (e.g. if it failed first time)
 * Normally called automatically from disasters/confirm — this is a fallback.
 */
router.post('/execute/:disasterEventId', requireAuth, requireRole('PLATFORM_ADMIN'), async (req, res) => {
  const { disasterEventId } = req.params

  const { data: event } = await supabase
    .from('disaster_events')
    .select('status, name')
    .eq('id', disasterEventId)
    .single()

  if (!event) return res.status(404).json({ error: 'Event not found' })
  if (event.status === 'COMPLETED') {
    return res.status(400).json({ error: 'Payout already completed' })
  }

  res.json({ message: 'Payout re-triggered', eventId: disasterEventId })

  executePriorityPayout(disasterEventId).catch(err => {
    console.error('[PAYOUT RE-TRIGGER ERROR]', err)
  })
})

export default router