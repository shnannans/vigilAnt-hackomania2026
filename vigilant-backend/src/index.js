// config.js MUST be first — loads .env before any other module runs
import './config.js'

import express from 'express'
import cors from 'cors'
import cron from 'node-cron'

import authRouter from './routes/auth.js'
import poolsRouter from './routes/pools.js'
import contributionsRouter from './routes/contributions.js'
import disastersRouter from './routes/disasters.js'
import payoutsRouter from './routes/payouts.js'
import reviewsRouter from './routes/reviews.js'
import adminRouter from './routes/admin.js'
import ngoRouter from './routes/ngo.js'
import walletRouter from './routes/wallet.js'
import auditLogRouter from './routes/auditLog.js'

import { runTriggerEngine } from './services/triggerEngine.js'
import { processExpiredCommitments } from './services/expiredCommitments.js'
import { supabase } from './supabase.js'

const app = express()
const PORT = process.env.PORT || 3000

app.use(cors({
  origin: '*',
  credentials: false,
}))

app.use(express.json())

// ─── Health check ────────────────────────────────────────────────────────────
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() })
})

// ─── Public global-reserve alias ─────────────────────────────────────────────
// MUST be before app.use('/api/admin', adminRouter) because that router
// requires PLATFORM_ADMIN auth. Home.jsx calls this without any token.
app.get('/api/admin/global-reserve', async (req, res) => {
  const { data: reserve, error } = await supabase
    .from('global_reserve')
    .select('balance, asset_code, last_updated')
    .eq('id', 1)
    .single()

  if (error) return res.status(500).json({ error: error.message })

  // Also fetch recent transactions for the admin panel
  const { data: transactions } = await supabase
    .from('global_reserve_transactions')
    .select('transaction_type, amount, notes, created_at')
    .order('created_at', { ascending: false })
    .limit(10)

  res.json({ reserve, transactions: transactions || [] })
})

// ─── Routes ──────────────────────────────────────────────────────────────────
app.use('/api/auth',          authRouter)
app.use('/api/pools',         poolsRouter)
app.use('/api/contributions', contributionsRouter)
app.use('/api/grants',        contributionsRouter)   // GNAP callback lives here
app.use('/api/disasters',     disastersRouter)
app.use('/api/payouts',       payoutsRouter)
app.use('/api/reviews',       reviewsRouter)
app.use('/api/admin',         adminRouter)           // protected — after the public alias above
app.use('/api/ngo',           ngoRouter)
app.use('/api/wallet',        walletRouter)
app.use('/api/audit-log',     auditLogRouter)        // public — used by Transparency + PoolDetail

// ─── CRON Jobs ───────────────────────────────────────────────────────────────
if (process.env.NODE_ENV !== 'production' || process.env.ENABLE_CRONS === 'true') {
  cron.schedule('*/15 * * * *', async () => {
    console.log('[CRON] Running trigger engine...')
    await runTriggerEngine()
  })

  cron.schedule('0 0 * * *', async () => {
    console.log('[CRON] Processing expired commitments...')
    await processExpiredCommitments()
  })

  console.log('[CRON] Scheduled jobs active')
}

// ─── Global error handler ────────────────────────────────────────────────────
app.use((err, req, res, next) => {
  console.error('[ERROR]', err)
  res.status(500).json({ error: 'Internal server error', details: err.message })
})

app.listen(PORT, () => {
  console.log(`vigilAnt backend running on http://localhost:${PORT}`)
})

export default app