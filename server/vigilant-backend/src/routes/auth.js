import { Router } from 'express'
import { supabase, supabaseAnon } from '../supabase.js'
import { requireAuth } from '../middleware/auth.js'

const router = Router()

/**
 * POST /api/auth/signup
 * Body: { email, password, role, displayName }
 * role: 'DONOR' | 'NGO_ADMIN' (PLATFORM_ADMIN is set manually in Supabase)
 */
router.post('/signup', async (req, res) => {
  const { email, password, role = 'DONOR', displayName } = req.body

  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password required' })
  }
  if (!['DONOR', 'NGO_ADMIN'].includes(role)) {
    return res.status(400).json({ error: 'Invalid role. Must be DONOR or NGO_ADMIN' })
  }

  const { data, error } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: false, // OTP flow
    user_metadata: { role, display_name: displayName },
  })

  if (error) return res.status(400).json({ error: error.message })

  // Create profile row
  await supabase.from('profiles').insert({
    id: data.user.id,
    email,
    display_name: displayName || email.split('@')[0],
    role,
  })

  // Send OTP email
  await supabaseAnon.auth.signInWithOtp({ email })

  res.json({ message: 'Account created. Check your email for the verification code.', userId: data.user.id })
})

/**
 * POST /api/auth/verify-otp
 * Body: { email, token }
 * Verifies the 6-digit OTP from email
 */
router.post('/verify-otp', async (req, res) => {
  const { email, token } = req.body

  const { data, error } = await supabaseAnon.auth.verifyOtp({
    email,
    token,
    type: 'email',
  })

  if (error) return res.status(400).json({ error: error.message })

  // Fetch profile for role-based redirect info
  const { data: profile } = await supabase
    .from('profiles')
    .select('role, display_name')
    .eq('id', data.user.id)
    .single()

  res.json({
    accessToken: data.session.access_token,
    refreshToken: data.session.refresh_token,
    user: {
      id: data.user.id,
      email: data.user.email,
      role: profile?.role,
      displayName: profile?.display_name,
    },
  })
})

/**
 * POST /api/auth/login
 * Body: { email, password }
 */
router.post('/login', async (req, res) => {
  const { email, password } = req.body

  const { data, error } = await supabaseAnon.auth.signInWithPassword({ email, password })
  if (error) return res.status(401).json({ error: error.message })

  const { data: profile } = await supabase
    .from('profiles')
    .select('role, display_name, wallet_address')
    .eq('id', data.user.id)
    .single()

  res.json({
    accessToken: data.session.access_token,
    refreshToken: data.session.refresh_token,
    user: {
      id: data.user.id,
      email: data.user.email,
      role: profile?.role,
      displayName: profile?.display_name,
      walletAddress: profile?.wallet_address,
    },
  })
})

/**
 * POST /api/auth/logout
 * Requires: Authorization header
 */
router.post('/logout', requireAuth, async (req, res) => {
  await supabaseAnon.auth.signOut()
  res.json({ message: 'Logged out' })
})

/**
 * GET /api/auth/me
 * Returns current user profile
 */
router.get('/me', requireAuth, async (req, res) => {
  res.json({
    id: req.user.id,
    email: req.user.email,
    role: req.profile?.role,
    displayName: req.profile?.display_name,
    walletAddress: req.profile?.wallet_address,
    country: req.profile?.country,
  })
})

export default router