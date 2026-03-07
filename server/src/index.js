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

import { runTriggerEngine } from './services/triggerEngine.js'
import { processExpiredCommitments } from './services/expiredCommitments.js'

const app = express()
const PORT = process.env.PORT || 3000

app.use(cors({
  origin: '*',  // allow all origins during dev
  credentials: false,
}))

app.use(express.json())

// ─── Health check ────────────────────────────────────────────────────────────
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() })
})

// ─── Routes ──────────────────────────────────────────────────────────────────
app.use('/api/auth',          authRouter)
app.use('/api/pools',         poolsRouter)
app.use('/api/contributions', contributionsRouter)
app.use('/api/grants', contributionsRouter)
app.use('/api/disasters',     disastersRouter)
app.use('/api/payouts',       payoutsRouter)
app.use('/api/reviews',       reviewsRouter)
app.use('/api/admin',         adminRouter)
app.use('/api/ngo',           ngoRouter)
app.use('/api/wallet',        walletRouter)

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