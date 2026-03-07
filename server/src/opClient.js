import { createAuthenticatedClient } from '@interledger/open-payments'

let _client = null

/**
 * Returns a singleton Open Payments authenticated client.
 * The client is initialised lazily on first use.
 *
 * Wallet addresses on the test network look like:
 *   https://wallet.interledger-test.dev/vigilant-platform
 *
 * Keys: generate on wallet.interledger-test.dev → Settings → Keys
 * Save the private key file as ./private.key in the project root.
 */
export async function getOPClient() {
  if (_client) return _client

  _client = await createAuthenticatedClient({
    walletAddressUrl: process.env.OP_PLATFORM_WALLET,
    privateKey: process.env.OP_PRIVATE_KEY_PATH || './private.key',
    keyId: process.env.OP_KEY_ID,
  })

  console.log('[OP] Authenticated client ready')
  return _client
}

/**
 * Map country code → pool wallet address from env
 */
export function getPoolWalletAddress(country) {
  const map = {
    JP: process.env.OP_POOL_WALLET_JP,
    TH: process.env.OP_POOL_WALLET_TH,
    PH: process.env.OP_POOL_WALLET_PH,
    ID: process.env.OP_POOL_WALLET_ID,
    MY: process.env.OP_POOL_WALLET_MY,
  }
  return map[country?.toUpperCase()] || null
}