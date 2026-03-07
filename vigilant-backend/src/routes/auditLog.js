import { Router } from 'express'
import { supabase } from '../supabase.js'

const router = Router()

/**
 * GET /api/audit-log
 * PUBLIC — no auth required.
 * Used by Transparency.jsx and PoolDetail.jsx live feed.
 * Query params: pool_id, limit (default 50)
 */
router.get('/', async (req, res) => {
  const { pool_id, limit = 50 } = req.query

  let query = supabase
    .from('audit_log')
    .select('id, event_type, amount, asset_code, from_wallet, to_wallet, description, created_at, pool_id')
    .order('created_at', { ascending: false })
    .limit(Number(limit))

  if (pool_id) query = query.eq('pool_id', pool_id)

  const { data, error } = await query
  if (error) return res.status(500).json({ error: error.message })
  res.json(data || [])
})

export default router
