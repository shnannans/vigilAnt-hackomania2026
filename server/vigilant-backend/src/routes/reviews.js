import { Router } from 'express'
import { supabase } from '../supabase.js'
import { requireAuth, requireRole } from '../middleware/auth.js'

const router = Router()

/**
 * GET /api/reviews/:poolId/latest
 * Public — returns the most recent OPEN review for a pool.
 * Used by: Country Pool Page review banner
 */
router.get('/:poolId/latest', async (req, res) => {
  const { data, error } = await supabase
    .from('post_payout_reviews')
    .select(`
      id, status, opens_at, closes_at, created_at,
      disaster_events ( id, name, event_type, payout_amount )
    `)
    .eq('pool_id', req.params.poolId)
    .eq('status', 'OPEN')
    .order('created_at', { ascending: false })
    .limit(1)
    .single()

  if (error) return res.json(null) // No open review — return null (not an error)
  res.json(data)
})

/**
 * GET /api/reviews/:reviewId/detail
 * Returns full review including disbursements (for the review form)
 */
router.get('/:reviewId/detail', requireAuth, async (req, res) => {
  const { data: review, error } = await supabase
    .from('post_payout_reviews')
    .select(`
      *,
      disaster_events (
        id, name, event_type, payout_amount,
        disbursements (
          id, amount, minimum_required, payout_status,
          ngos ( id, name )
        )
      ),
      country_pools ( id, country_name )
    `)
    .eq('id', req.params.reviewId)
    .single()

  if (error) return res.status(404).json({ error: 'Review not found' })

  // Check if current user already submitted
  const { data: existing } = await supabase
    .from('review_submissions')
    .select('id')
    .eq('review_id', req.params.reviewId)
    .eq('user_id', req.user.id)
    .single()

  res.json({ ...review, alreadySubmitted: !!existing })
})

/**
 * POST /api/reviews/:reviewId/submit
 * Auth: DONOR
 * Body: { suggestedPayoutPercentage, feedbackText, suggestedNgoPriorities }
 * 1-person-1-review enforced via unique constraint on (review_id, user_id)
 */
router.post('/:reviewId/submit', requireAuth, requireRole('DONOR'), async (req, res) => {
  const {
    suggestedPayoutPercentage,
    suggestedNgoPriorities,
    feedbackText,
  } = req.body

  // Check review is still open
  const { data: review } = await supabase
    .from('post_payout_reviews')
    .select('status, pool_id')
    .eq('id', req.params.reviewId)
    .single()

  if (!review) return res.status(404).json({ error: 'Review not found' })
  if (review.status !== 'OPEN') {
    return res.status(400).json({ error: 'This review is closed' })
  }

  // Verify user is a contributor to this pool
  const { data: membership } = await supabase
    .from('pool_members')
    .select('id')
    .eq('pool_id', review.pool_id)
    .eq('user_id', req.user.id)
    .single()

  if (!membership) {
    return res.status(403).json({ error: 'You must be a contributor to this pool to submit a review' })
  }

  const { data, error } = await supabase
    .from('review_submissions')
    .insert({
      review_id: req.params.reviewId,
      pool_id: review.pool_id,
      user_id: req.user.id,
      suggested_payout_percentage: suggestedPayoutPercentage || null,
      suggested_ngo_priorities: suggestedNgoPriorities || null,
      feedback_text: feedbackText || null,
    })
    .select()
    .single()

  if (error) {
    if (error.code === '23505') { // unique violation
      return res.status(400).json({ error: 'You have already submitted a review for this payout' })
    }
    return res.status(500).json({ error: error.message })
  }

  res.json({ message: 'Review submitted. Thank you for your feedback.', submission: data })
})

/**
 * GET /api/reviews/:reviewId/results
 * Auth: PLATFORM_ADMIN
 * Aggregate of all submissions for admin to review and apply
 */
router.get('/:reviewId/results', requireAuth, requireRole('PLATFORM_ADMIN'), async (req, res) => {
  const { data: submissions } = await supabase
    .from('review_submissions')
    .select('*')
    .eq('review_id', req.params.reviewId)

  if (!submissions?.length) {
    return res.json({ submissions: [], summary: { totalSubmissions: 0 } })
  }

  const payoutSuggestions = submissions
    .map(s => s.suggested_payout_percentage)
    .filter(Boolean)
    .sort((a, b) => a - b)

  const medianPayout = payoutSuggestions.length
    ? payoutSuggestions[Math.floor(payoutSuggestions.length / 2)]
    : null

  const feedbackTexts = submissions
    .map(s => s.feedback_text)
    .filter(Boolean)

  res.json({
    submissions,
    summary: {
      totalSubmissions: submissions.length,
      medianSuggestedPayoutPct: medianPayout,
      feedbackTexts,
    },
  })
})

/**
 * POST /api/reviews/:reviewId/apply
 * Auth: PLATFORM_ADMIN
 * Applies aggregated review results and closes the review
 */
router.post('/:reviewId/apply', requireAuth, requireRole('PLATFORM_ADMIN'), async (req, res) => {
  const { data: review } = await supabase
    .from('post_payout_reviews')
    .select('*, country_pools(id)')
    .eq('id', req.params.reviewId)
    .single()

  if (!review) return res.status(404).json({ error: 'Review not found' })

  const { data: submissions } = await supabase
    .from('review_submissions')
    .select('suggested_payout_percentage')
    .eq('review_id', req.params.reviewId)
    .not('suggested_payout_percentage', 'is', null)

  // Apply median payout percentage suggestion
  if (submissions?.length > 0) {
    const values = submissions.map(s => s.suggested_payout_percentage).sort((a, b) => a - b)
    const median = values[Math.floor(values.length / 2)]

    await supabase
      .from('country_pools')
      .update({ payout_percentage: median })
      .eq('id', review.pool_id)

    await supabase.from('audit_log').insert({
      event_type: 'RULE_UPDATED',
      pool_id: review.pool_id,
      disaster_event_id: review.disaster_event_id,
      description: `Payout % updated to ${median}% based on ${submissions.length} review submissions`,
      metadata: { field: 'payout_percentage', new_value: median, submissions: submissions.length },
    })
  }

  // Close review
  await supabase
    .from('post_payout_reviews')
    .update({ status: 'CLOSED' })
    .eq('id', req.params.reviewId)

  res.json({ message: 'Review results applied and review closed' })
})

export default router