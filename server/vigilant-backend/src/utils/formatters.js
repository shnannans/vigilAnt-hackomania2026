/**
 * Format base units (cents) to display dollars
 * 1000 → "$10.00"
 */
export function formatAmount(baseUnits, assetCode = 'USD', assetScale = 2) {
  const value = baseUnits / Math.pow(10, assetScale)
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: assetCode,
  }).format(value)
}

/**
 * Convert dollars to base units
 * "$10.00" or 10 → 1000
 */
export function toBaseUnits(dollars, assetScale = 2) {
  return Math.round(parseFloat(dollars) * Math.pow(10, assetScale))
}

/**
 * Calculate commitment end date from window string
 * '3M' | '6M' | '12M'
 */
export function getCommitmentEndDate(window) {
  const months = parseInt(window)
  const date = new Date()
  date.setMonth(date.getMonth() + months)
  return date.toISOString()
}

/**
 * Country code → flag emoji
 */
export function countryFlag(code) {
  const flags = { JP: '🇯🇵', TH: '🇹🇭', PH: '🇵🇭', ID: '🇮🇩', MY: '🇲🇾' }
  return flags[code?.toUpperCase()] || '🌏'
}