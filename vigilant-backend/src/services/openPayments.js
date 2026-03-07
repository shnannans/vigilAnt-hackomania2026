import { getOPClient } from '../opClient.js'

export async function initiateContribution({
  poolWalletUrl,
  donorWalletUrl,
  amount,
  callbackUrl,
  nonce,
}) {
  const client = await getOPClient()

  // 1. Get wallet metadata — use THEIR assetCode/assetScale, not ours
  const poolWallet = await client.walletAddress.get({ url: poolWalletUrl })
  const donorWallet = await client.walletAddress.get({ url: donorWalletUrl })

  console.log('[OP] Pool wallet asset:', poolWallet.assetCode, poolWallet.assetScale)
  console.log('[OP] Donor wallet asset:', donorWallet.assetCode, donorWallet.assetScale)

  // 2. Non-interactive grant — incoming payment on pool wallet
  const incomingGrant = await client.grant.request(
    { url: poolWallet.authServer },
    {
      access_token: {
        access: [{ type: 'incoming-payment', actions: ['create', 'read', 'complete'] }],
      },
    }
  )

  // 3. Create incoming payment — use pool wallet's own assetCode/assetScale
  const incomingPayment = await client.incomingPayment.create(
    {
      url: poolWallet.resourceServer,
      accessToken: incomingGrant.access_token.value,
    },
    {
      walletAddress: poolWalletUrl,
      incomingAmount: {
        value: String(amount),
        assetCode: poolWallet.assetCode,
        assetScale: poolWallet.assetScale,
      },
      expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    }
  )

  console.log('[OP] Incoming payment created:', incomingPayment.id)

  // 4. Non-interactive grant — quote on donor wallet
  const quoteGrant = await client.grant.request(
    { url: donorWallet.authServer },
    {
      access_token: {
        access: [{ type: 'quote', actions: ['create', 'read'] }],
      },
    }
  )

  // 5. Create quote on donor wallet
  const quote = await client.quote.create(
    {
      url: donorWallet.resourceServer,
      accessToken: quoteGrant.access_token.value,
    },
    {
      walletAddress: donorWalletUrl,
      receiver: incomingPayment.id,
      method: 'ilp',
    }
  )

  console.log('[OP] Quote created:', quote.id, '| debit:', quote.debitAmount, '| receive:', quote.receiveAmount)

  // 6. Interactive grant — donor approves this
  const outgoingGrant = await client.grant.request(
    { url: donorWallet.authServer },
    {
      access_token: {
        access: [
          {
            type: 'outgoing-payment',
            actions: ['create', 'read'],
            identifier: donorWalletUrl,
            limits: {
              debitAmount: {
                value: quote.debitAmount.value,
                assetCode: quote.debitAmount.assetCode,
                assetScale: quote.debitAmount.assetScale,
              },
            },
          },
        ],
      },
      interact: {
        start: ['redirect'],
        finish: {
          method: 'redirect',
          uri: `${callbackUrl}?nonce=${nonce}`,
          nonce,
        },
      },
    }
  )

  console.log('[OP] GNAP redirect:', outgoingGrant.interact.redirect)

  const platformCutPct = 5
  const receivedAmount = parseInt(quote.receiveAmount?.value || amount)
  const platformCut = Math.floor(receivedAmount * (platformCutPct / 100))
  const netToPool = receivedAmount - platformCut

  return {
    grantRedirectUrl: outgoingGrant.interact.redirect,
    continueUri: outgoingGrant.continue.uri,
    continueToken: outgoingGrant.continue.access_token.value,
    incomingPaymentId: incomingPayment.id,
    quoteId: quote.id,
    quoteDetails: {
      debitAmount: quote.debitAmount,
      receiveAmount: quote.receiveAmount,
    },
    platformCut,
    netToPool,
  }
}

export async function completeContribution({
  donorWalletUrl,
  outgoingGrantContinueUri,
  outgoingGrantContinueToken,
  quoteId,
  interactRef,
}) {
  const client = await getOPClient()

  const donorWallet = await client.walletAddress.get({ url: donorWalletUrl })

  // Continue grant after donor approved
  const continuedGrant = await client.grant.continue(
    {
      url: outgoingGrantContinueUri,
      accessToken: outgoingGrantContinueToken,
    },
    { interact_ref: interactRef }
  )

  // Create outgoing payment — funds move here
  const outgoingPayment = await client.outgoingPayment.create(
    {
      url: donorWallet.resourceServer,
      accessToken: continuedGrant.access_token.value,
    },
    {
      walletAddress: donorWalletUrl,
      quoteId,
    }
  )

  console.log('[OP] Outgoing payment created:', outgoingPayment.id)

  return {
    outgoingPaymentId: outgoingPayment.id,
    receivedAmount: parseInt(outgoingPayment.receiveAmount?.value || 0),
    sentAmount: parseInt(outgoingPayment.sentAmount?.value || 0),
    status: outgoingPayment.failed ? 'FAILED' : 'COMPLETED',
  }
}

export async function disburseSingleNGO({
  poolWalletUrl,
  ngoWalletUrl,
  amount,
  metadata = {},
}) {
  const client = await getOPClient()

  const ngoWallet = await client.walletAddress.get({ url: ngoWalletUrl })
  const poolWallet = await client.walletAddress.get({ url: poolWalletUrl })

  // 1. Non-interactive grant — incoming payment on NGO wallet
  const ngoIncomingGrant = await client.grant.request(
    { url: ngoWallet.authServer },
    {
      access_token: {
        access: [{ type: 'incoming-payment', actions: ['create', 'read', 'complete'] }],
      },
    }
  )

  // 2. Open-ended incoming payment on NGO wallet
  const ngoIncomingPayment = await client.incomingPayment.create(
    {
      url: ngoWallet.resourceServer,
      accessToken: ngoIncomingGrant.access_token.value,
    },
    {
      walletAddress: ngoWalletUrl,
      metadata,
    }
  )

  // 3. Non-interactive grant — quote on pool wallet
  const poolQuoteGrant = await client.grant.request(
    { url: poolWallet.authServer },
    {
      access_token: {
        access: [{ type: 'quote', actions: ['create', 'read'] }],
      },
    }
  )

  // 4. Fixed-send quote — use pool wallet's own assetCode/assetScale
  const quote = await client.quote.create(
    {
      url: poolWallet.resourceServer,
      accessToken: poolQuoteGrant.access_token.value,
    },
    {
      walletAddress: poolWalletUrl,
      receiver: ngoIncomingPayment.id,
      method: 'ilp',
      debitAmount: {
        value: String(amount),
        assetCode: poolWallet.assetCode,
        assetScale: poolWallet.assetScale,
      },
    }
  )

  // 5. Non-interactive outgoing grant on pool wallet
  const poolOutgoingGrant = await client.grant.request(
    { url: poolWallet.authServer },
    {
      access_token: {
        access: [
          {
            type: 'outgoing-payment',
            actions: ['create', 'read'],
            identifier: poolWalletUrl,
            limits: {
              debitAmount: {
                value: String(amount),
                assetCode: poolWallet.assetCode,
                assetScale: poolWallet.assetScale,
              },
            },
          },
        ],
      },
    }
  )

  // 6. Create outgoing payment
  const payment = await client.outgoingPayment.create(
    {
      url: poolWallet.resourceServer,
      accessToken: poolOutgoingGrant.access_token.value,
    },
    {
      walletAddress: poolWalletUrl,
      quoteId: quote.id,
    }
  )

  return {
    paymentId: payment.id,
    sentAmount: parseInt(payment.sentAmount?.value || amount),
    failed: payment.failed || false,
  }
}

export async function returnFundsToContributor({
  poolWalletUrl,
  contributorWalletUrl,
  amount,
  metadata = {},
}) {
  return disburseSingleNGO({
    poolWalletUrl,
    ngoWalletUrl: contributorWalletUrl,
    amount,
    metadata,
  })
}