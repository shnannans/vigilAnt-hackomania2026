import { supabase } from '../supabase.js'

/**
 * requireAuth — verifies the Supabase JWT from Authorization header.
 * Sets req.user (Supabase auth user) and req.profile (our profiles row).
 *
 * Frontend sends:  Authorization: Bearer <supabase_access_token>
 * Get the token via: supabase.auth.getSession() on the frontend
 */
export const requireAuth = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization
    if (!authHeader?.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Missing authorization header' })
    }

    const token = authHeader.replace('Bearer ', '')

    const { data: { user }, error } = await supabase.auth.getUser(token)
    if (error || !user) {
      return res.status(401).json({ error: 'Invalid or expired token' })
    }

    // Fetch profile for role checks
    const { data: profile } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .single()

    req.user = user
    req.profile = profile
    next()
  } catch (err) {
    console.error('[AUTH]', err)
    res.status(401).json({ error: 'Authentication failed' })
  }
}

/**
 * requireRole — must be used AFTER requireAuth.
 * Usage: router.post('/route', requireAuth, requireRole('PLATFORM_ADMIN'), handler)
 */
export const requireRole = (role) => (req, res, next) => {
  if (!req.profile) {
    return res.status(401).json({ error: 'Not authenticated' })
  }
  if (req.profile.role !== role) {
    return res.status(403).json({
      error: 'Forbidden',
      required: role,
      actual: req.profile.role,
    })
  }
  next()
}

/**
 * optionalAuth — attaches user if token present, but doesn't reject if missing.
 * Useful for public routes that show extra data when logged in.
 */
export const optionalAuth = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization
    if (!authHeader?.startsWith('Bearer ')) return next()

    const token = authHeader.replace('Bearer ', '')
    const { data: { user } } = await supabase.auth.getUser(token)
    if (user) {
      const { data: profile } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .single()
      req.user = user
      req.profile = profile
    }
  } catch (_) { /* silent */ }
  next()
}