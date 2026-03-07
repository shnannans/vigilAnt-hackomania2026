import { Router } from 'express'
import { getOPClient } from '../opClient.js'

const router = Router()

/**
 * GET /api/wallet/verify?url=https://wallet.interledger-test.dev/username
 * Public — verifies a wallet address is valid Open Payments wallet.
 * Used by: Contribution form wallet input, NGO registration wallet input
 */
router.get('/verify', async (req, res) => {
  const { url } = req.query
  if (!url) return res.status(400).json({ error: 'url query param required' })

  try {
    const client = await getOPClient()
    const info = await client.walletAddress.get({ url })
    res.json({
      valid: true,
      publicName: info.publicName,
      assetCode: info.assetCode,
      assetScale: info.assetScale,
      url: info.id,
    })
  } catch (err) {
    res.json({
      valid: false,
      error: 'Not a valid Open Payments wallet address',
    })
  }
})

export default router
