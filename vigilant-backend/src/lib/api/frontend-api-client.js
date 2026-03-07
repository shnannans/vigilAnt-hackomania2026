/**
 * vigilAnt Frontend API Client
 * ─────────────────────────────
 * Drop this file into your Vite React project at: src/lib/api.js
 *
 * Usage:
 *   import { api } from '@/lib/api'
 *   const pools = await api.pools.getAll()
 *
 * Auth:
 *   After login, call api.setToken(accessToken)
 *   Token is stored in memory (not localStorage for security)
 */

const BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000'

let _authToken = null

/**
 * Set the auth token after login
 */
export function setToken(token) {
  _authToken = token
}

export function clearToken() {
  _authToken = null
}

async function request(path, options = {}) {
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  }

  if (_authToken) {
    headers['Authorization'] = `Bearer ${_authToken}`
  }

  const response = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers,
  })

  if (!response.ok) {
    const error = await response.json().catch(() => ({ error: response.statusText }))
    throw new Error(error.error || `HTTP ${response.status}`)
  }

  return response.json()
}

// ─── API object ──────────────────────────────────────────────────────────────

export const api = {

  // ── Auth ──────────────────────────────────────────────────────────────────
  auth: {
    signup: (data) => request('/api/auth/signup', { method: 'POST', body: JSON.stringify(data) }),
    verifyOtp: (data) => request('/api/auth/verify-otp', { method: 'POST', body: JSON.stringify(data) }),
    login: (data) => request('/api/auth/login', { method: 'POST', body: JSON.stringify(data) }),
    logout: () => request('/api/auth/logout', { method: 'POST' }),
    me: () => request('/api/auth/me'),
  },

  // ── Pools ─────────────────────────────────────────────────────────────────
  pools: {
    getAll: () => request('/api/pools'),
    // country = 'JP' | 'TH' | 'PH' | 'ID' | 'MY'
    getByCountry: (country) => request(`/api/pools/${country}`),
    join: (poolId, commitmentWindow) =>
      request(`/api/pools/${poolId}/join`, {
        method: 'POST',
        body: JSON.stringify({ commitmentWindow }),
      }),
  },

  // ── Contributions ─────────────────────────────────────────────────────────
  contributions: {
    /**
     * Initiate contribution
     * Returns { grantRedirectUrl, quoteDetails, platformCut, netToPool }
     * Then redirect user to grantRedirectUrl
     */
    initiate: (data) =>
      request('/api/contributions/initiate', {
        method: 'POST',
        body: JSON.stringify(data),
        // data = { poolId, donorWalletAddress, amount (base units), assetCode, commitmentWindow }
      }),
  },

  // ── Disasters ─────────────────────────────────────────────────────────────
  disasters: {
    // status = 'PENDING_CONFIRMATION' | 'EXECUTING' | 'COMPLETED' | 'FAILED'
    getAll: (params = {}) => {
      const q = new URLSearchParams(params).toString()
      return request(`/api/disasters${q ? '?' + q : ''}`)
    },
    getById: (id) => request(`/api/disasters/${id}`),
    confirm: (id) => request(`/api/disasters/confirm/${id}`, { method: 'POST' }),
  },

  // ── Reviews ───────────────────────────────────────────────────────────────
  reviews: {
    getLatest: (poolId) => request(`/api/reviews/${poolId}/latest`),
    getDetail: (reviewId) => request(`/api/reviews/${reviewId}/detail`),
    submit: (reviewId, data) =>
      request(`/api/reviews/${reviewId}/submit`, {
        method: 'POST',
        body: JSON.stringify(data),
        // data = { suggestedPayoutPercentage, feedbackText, suggestedNgoPriorities }
      }),
    getResults: (reviewId) => request(`/api/reviews/${reviewId}/results`),
    apply: (reviewId) => request(`/api/reviews/${reviewId}/apply`, { method: 'POST' }),
  },

  // ── Admin ─────────────────────────────────────────────────────────────────
  admin: {
    getConfig: () => request('/api/admin/config'),
    updateConfig: (data) =>
      request('/api/admin/config', { method: 'PUT', body: JSON.stringify(data) }),
    getGlobalReserve: () => request('/api/admin/global-reserve'),
    deployReserve: (data) =>
      request('/api/admin/global-reserve/deploy', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    getNGOs: () => request('/api/admin/ngos'),
    verifyNGO: (id) => request(`/api/admin/ngos/verify/${id}`, { method: 'POST' }),
    updateNGOConfig: (ngoId, disasterType, data) =>
      request(`/api/admin/ngo-config/${ngoId}/${disasterType}`, {
        method: 'PUT',
        body: JSON.stringify(data),
      }),
    getAuditLog: (params = {}) => {
      const q = new URLSearchParams(params).toString()
      return request(`/api/admin/audit-log${q ? '?' + q : ''}`)
    },
  },

  // ── NGO ───────────────────────────────────────────────────────────────────
  ngo: {
    register: (data) =>
      request('/api/ngo/register', { method: 'POST', body: JSON.stringify(data) }),
    getDashboard: () => request('/api/ngo/dashboard'),
    getDisbursements: () => request('/api/ngo/disbursements'),
    updateDisasterConfig: (data) =>
      request('/api/ngo/disaster-config', { method: 'PUT', body: JSON.stringify(data) }),
  },

  // ── Wallet ────────────────────────────────────────────────────────────────
  wallet: {
    verify: (url) => request(`/api/wallet/verify?url=${encodeURIComponent(url)}`),
  },
}

// ─── Amount helpers (same logic as backend formatters.js) ────────────────────

/** Convert base units to display dollars: 1000 → "10.00" */
export function formatAmount(baseUnits, assetCode = 'USD', assetScale = 2) {
  const value = baseUnits / Math.pow(10, assetScale)
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: assetCode,
    minimumFractionDigits: 2,
  }).format(value)
}

/** Convert dollars to base units: 10 → 1000 */
export function toBaseUnits(dollars, assetScale = 2) {
  return Math.round(parseFloat(dollars) * Math.pow(10, assetScale))
}

/** Country flag emoji */
export const countryFlag = { JP: '🇯🇵', TH: '🇹🇭', PH: '🇵🇭', ID: '🇮🇩', MY: '🇲🇾' }
