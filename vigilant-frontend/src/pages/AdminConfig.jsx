import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'

// All fetch() calls use this base — reads VITE_API_URL from .env, falls back to localhost
const BASE = import.meta.env.VITE_API_URL || 'http://localhost:3000'
const API = (path) => `${BASE}/api${path}`

function formatAmount(baseUnits, scale = 2) {
  return `$${(baseUnits / Math.pow(10, scale)).toLocaleString('en-US', { minimumFractionDigits: 2 })}`
}

const COUNTRY_FLAGS = { TH: '🇹🇭', JP: '🇯🇵', PH: '🇵🇭', ID: '🇮🇩', MY: '🇲🇾' }

export default function AdminConfig() {
  const [config, setConfig] = useState(null)
  const [globalReserve, setGlobalReserve] = useState(null)
  const [reserveTransactions, setReserveTransactions] = useState([])
  const [pendingNGOs, setPendingNGOs] = useState([])
  const [pendingDisasters, setPendingDisasters] = useState([])
  const [pools, setPools] = useState([])

  const [deployPoolId, setDeployPoolId] = useState('')
  const [deployAmount, setDeployAmount] = useState('')
  const [saving, setSaving] = useState(false)
  const [deploying, setDeploying] = useState(false)
  const [verifyingId, setVerifyingId] = useState(null)
  const [confirmingId, setConfirmingId] = useState(null)
  const [saveMsg, setSaveMsg] = useState('')

  const [verifiedNGOs, setVerifiedNGOs] = useState([])
  const [openReviews, setOpenReviews] = useState([])
  const [savingPriority, setSavingPriority] = useState(null)
  const [priorityEdits, setPriorityEdits] = useState({})

  // Supabase v2: get session token via getSession(), not the removed session() method
  const getToken = async () => {
    const { data } = await supabase.auth.getSession()
    return data.session?.access_token || null
  }

  const authHeaders = async () => {
    const token = await getToken()
    return token
      ? { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
      : { 'Content-Type': 'application/json' }
  }

  useEffect(() => {
    loadAll()

    // Realtime: new disasters
    const channel = supabase
      .channel('admin-disasters')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'disaster_events' },
        payload => setPendingDisasters(prev => [payload.new, ...prev])
      )
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'disaster_events' },
        payload => setPendingDisasters(prev =>
          prev
            .filter(d => d.id !== payload.new.id || payload.new.status === 'PENDING_CONFIRMATION')
            .map(d => d.id === payload.new.id ? payload.new : d)
        )
      )
      .subscribe()

    return () => supabase.removeChannel(channel)
  }, [])

  const loadAll = async () => {
    const headers = await authHeaders()

    const [configRes, reserveRes, ngosRes, disastersRes, poolsRes, verifiedRes, reviewsRes] = await Promise.all([
      fetch(API('/admin/config'), { headers }),
      fetch(API('/admin/global-reserve')),   // public endpoint — no auth needed
      supabase.from('ngos').select('*').eq('verified', false).order('created_at', { ascending: false }),
      supabase.from('disaster_events')
        .select('*, country_pools(country_name)')
        .eq('status', 'PENDING_CONFIRMATION')
        .order('created_at', { ascending: false }),
      supabase.from('country_pools').select('id, country, country_name, reserve_amount').order('country'),
      supabase.from('ngos').select('*, ngo_disaster_configs(*)').eq('verified', true).order('name'),
      supabase.from('post_payout_reviews')
        .select('*, disaster_events(name), country_pools(country_name), review_submissions(count)')
        .eq('status', 'OPEN')
        .order('created_at', { ascending: false }),
    ])

    if (configRes.ok) setConfig(await configRes.json())

    if (reserveRes.ok) {
      // Backend returns { reserve: { balance, ... }, transactions: [...] }
      const data = await reserveRes.json()
      setGlobalReserve(data.reserve)
      setReserveTransactions(data.transactions || [])
    }

    setPendingNGOs(ngosRes.data || [])
    setPendingDisasters(disastersRes.data || [])
    setPools(poolsRes.data || [])
    setVerifiedNGOs(verifiedRes.data || [])
    setOpenReviews(reviewsRes.data || [])

    // Seed priority edit state from DB values
    const edits = {}
    for (const ngo of verifiedRes.data || []) {
      for (const cfg of ngo.ngo_disaster_configs || []) {
        edits[cfg.id] = {
          priority_order: cfg.priority_order,
          minimum_amount: cfg.minimum_amount / 100,
          target_amount: cfg.target_amount ? cfg.target_amount / 100 : '',
        }
      }
    }
    setPriorityEdits(edits)
  }

  const handleSaveConfig = async () => {
    setSaving(true)
    setSaveMsg('')
    const headers = await authHeaders()
    await fetch(API('/admin/config'), {
      method: 'PUT',
      headers,
      body: JSON.stringify(config),
    })
    setSaving(false)
    setSaveMsg('Changes saved ✓')
    setTimeout(() => setSaveMsg(''), 3000)
  }

  const handleVerifyNGO = async (id) => {
    setVerifyingId(id)
    const headers = await authHeaders()
    await fetch(API(`/admin/ngos/verify/${id}`), { method: 'POST', headers })
    setPendingNGOs(prev => prev.filter(n => n.id !== id))
    setVerifyingId(null)
  }

  const handleConfirmTrigger = async (disasterId) => {
    setConfirmingId(disasterId)
    const headers = await authHeaders()
    await fetch(API(`/disasters/confirm/${disasterId}`), {
      method: 'POST',
      headers,
      body: JSON.stringify({ adminNote: 'Confirmed via admin panel' }),
    })
    setPendingDisasters(prev => prev.filter(d => d.id !== disasterId))
    setConfirmingId(null)
  }

  const handleSavePriority = async (ngoId) => {
    setSavingPriority(ngoId)
    const ngo = verifiedNGOs.find(n => n.id === ngoId)
    for (const cfg of ngo?.ngo_disaster_configs || []) {
      const edits = priorityEdits[cfg.id]
      if (!edits) continue
      await supabase.from('ngo_disaster_configs').update({
        priority_order: parseInt(edits.priority_order),
        minimum_amount: Math.round(parseFloat(edits.minimum_amount || 0) * 100),
        target_amount: edits.target_amount ? Math.round(parseFloat(edits.target_amount) * 100) : null,
      }).eq('id', cfg.id)
    }
    setSavingPriority(null)
  }

  const handleApplyReview = async (reviewId) => {
    const headers = await authHeaders()
    await fetch(API(`/reviews/${reviewId}/apply`), { method: 'POST', headers })
    setOpenReviews(prev => prev.filter(r => r.id !== reviewId))
  }

  const handleDeployReserve = async () => {
    if (!deployPoolId || !deployAmount) return
    setDeploying(true)
    const amountBaseUnits = Math.round(parseFloat(deployAmount) * 100)
    const headers = await authHeaders()
    await fetch(API('/admin/global-reserve/deploy'), {
      method: 'POST',
      headers,
      body: JSON.stringify({ poolId: deployPoolId, amount: amountBaseUnits }),
    })
    setDeploying(false)
    setDeployAmount('')
    setDeployPoolId('')
    loadAll()
  }

  if (!config) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAF6EF]">
        <div className="w-8 h-8 border-2 border-[#4A7C59] border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#FAF6EF] pt-16 pb-16">
      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,500;0,700;1,500&family=DM+Sans:wght@300;400;500;600&family=DM+Serif+Display:ital@0;1&display=swap" />

      <div className="max-w-5xl mx-auto px-6 pt-10 space-y-10">

        {/* Header */}
        <div>
          <p className="text-xs font-['DM_Sans'] font-medium uppercase tracking-[0.15em] text-[#C4956A] mb-2">
            Platform Administration
          </p>
          <h1 className="font-['Playfair_Display'] text-4xl font-bold text-[#2C1810]">
            Configuration
          </h1>
        </div>

        {/* ── DISASTER TRIGGER CONFIRMATION ── most important for demo */}
        <section>
          <div className="flex items-center justify-between mb-4">
            <p className="text-xs font-['DM_Sans'] font-medium uppercase tracking-[0.15em] text-[#C4956A]">
              Disasters Awaiting Confirmation
            </p>
            {pendingDisasters.length > 0 && (
              <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 text-xs font-['DM_Sans'] font-semibold">
                {pendingDisasters.length} pending
              </span>
            )}
          </div>

          {pendingDisasters.length === 0 ? (
            <div className="bg-white rounded-2xl border border-[rgba(44,24,16,0.08)] p-8 text-center">
              <p className="font-['DM_Sans'] text-[#8B9E8A]">
                No disasters awaiting confirmation — the trigger engine is watching.
              </p>
              <div className="flex items-center justify-center gap-2 mt-2">
                <span className="w-2 h-2 bg-[#4A7C59] rounded-full animate-pulse" />
                <span className="text-xs font-['DM_Sans'] text-[#4A7C59]">All systems monitoring</span>
              </div>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {pendingDisasters.map(event => (
                <div key={event.id} className="bg-white rounded-2xl border-2 border-amber-200 p-6">
                  <div className="flex items-start justify-between mb-4">
                    <div>
                      <span className="text-xs font-['DM_Sans'] font-medium uppercase tracking-[0.1em] text-[#C4956A]">
                        {event.source_api} detected
                      </span>
                      <h3 className="font-['Playfair_Display'] text-xl font-bold text-[#2C1810] mt-1">
                        {event.name}
                      </h3>
                      <p className="text-sm font-['DM_Sans'] text-[#5C3D2E] mt-1">
                        {COUNTRY_FLAGS[event.country]} {event.country} · {event.location}
                      </p>
                    </div>
                    <span className={`px-2.5 py-1 rounded-full text-xs font-['DM_Sans'] font-semibold ${
                      event.severity === 'RED' ? 'bg-red-100 text-red-800' : 'bg-orange-100 text-orange-800'
                    }`}>
                      {event.severity}
                    </span>
                  </div>

                  <div className="bg-amber-50 rounded-xl p-3 mb-4">
                    <p className="text-xs font-['DM_Sans'] text-amber-800">
                      <span className="font-semibold">1 of 2 sources confirmed</span> — your confirmation triggers an immediate automatic payout to registered NGO partners.
                    </p>
                  </div>

                  <button
                    onClick={() => handleConfirmTrigger(event.id)}
                    disabled={confirmingId === event.id}
                    className="w-full py-3 rounded-full bg-[#D4A017] text-white font-['DM_Sans'] font-semibold text-sm hover:bg-[#E8C547] hover:text-[#2C1810] transition-all hover:-translate-y-0.5 disabled:opacity-50 disabled:transform-none"
                  >
                    {confirmingId === event.id ? (
                      <span className="flex items-center justify-center gap-2">
                        <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                        Confirming — payout executing…
                      </span>
                    ) : (
                      '✓ Confirm Trigger — Execute Payout Now →'
                    )}
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* ── GLOBAL CONFIG ── */}
        <section>
          <p className="text-xs font-['DM_Sans'] font-medium uppercase tracking-[0.15em] text-[#C4956A] mb-4">
            Global Settings
          </p>
          <div className="bg-white rounded-2xl border border-[rgba(44,24,16,0.08)] p-8">
            <div className="grid md:grid-cols-2 gap-6">

              <div>
                <label className="block text-sm font-['DM_Sans'] font-medium text-[#2C1810] mb-1">
                  Platform cut (% of each donation → global reserve)
                </label>
                <div className="flex items-center gap-3">
                  <input
                    type="range" min="0" max="20" step="0.5"
                    value={config.platform_cut_percentage}
                    onChange={e => setConfig(c => ({ ...c, platform_cut_percentage: parseFloat(e.target.value) }))}
                    className="flex-1 accent-[#4A7C59]"
                  />
                  <span className="w-12 text-right font-['DM_Sans'] font-semibold text-[#2C1810]">
                    {config.platform_cut_percentage}%
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-sm font-['DM_Sans'] font-medium text-[#2C1810] mb-1">
                  Default payout (% of pool released per trigger)
                </label>
                <div className="flex items-center gap-3">
                  <input
                    type="range" min="10" max="100" step="5"
                    value={config.default_payout_percentage}
                    onChange={e => setConfig(c => ({ ...c, default_payout_percentage: parseFloat(e.target.value) }))}
                    className="flex-1 accent-[#4A7C59]"
                  />
                  <span className="w-12 text-right font-['DM_Sans'] font-semibold text-[#2C1810]">
                    {config.default_payout_percentage}%
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-sm font-['DM_Sans'] font-medium text-[#2C1810] mb-2">
                  Default NGO split formula
                </label>
                <select
                  value={config.default_ngo_split}
                  onChange={e => setConfig(c => ({ ...c, default_ngo_split: e.target.value }))}
                  className="w-full px-4 py-3 rounded-xl border border-[rgba(44,24,16,0.15)] font-['DM_Sans'] text-[#2C1810] focus:outline-none focus:border-[#4A7C59] transition-all bg-white"
                >
                  <option value="PRIORITY">Priority queue</option>
                  <option value="EQUAL">Equal split</option>
                  <option value="SEVERITY">Weighted by disaster severity</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-['DM_Sans'] font-medium text-[#2C1810] mb-2">
                  Reserve minimum ($) — pool won't pay below this
                </label>
                <input
                  type="number" min="0"
                  value={config.default_reserve_minimum / 100}
                  onChange={e => setConfig(c => ({ ...c, default_reserve_minimum: Math.round(parseFloat(e.target.value) * 100) }))}
                  className="w-full px-4 py-3 rounded-xl border border-[rgba(44,24,16,0.15)] font-['DM_Sans'] text-[#2C1810] focus:outline-none focus:border-[#4A7C59] focus:ring-2 focus:ring-[#4A7C59]/20 transition-all"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-sm font-['DM_Sans'] font-medium text-[#2C1810] mb-2">
                  vigilAnt global wallet address
                </label>
                <input
                  type="url"
                  value={config.global_wallet_address || ''}
                  onChange={e => setConfig(c => ({ ...c, global_wallet_address: e.target.value }))}
                  placeholder="https://ilp.interledger-test.dev/vigilant-reserve"
                  className="w-full px-4 py-3 rounded-xl border border-[rgba(44,24,16,0.15)] font-['DM_Sans'] text-[#2C1810] placeholder-[#8B9E8A] focus:outline-none focus:border-[#4A7C59] focus:ring-2 focus:ring-[#4A7C59]/20 transition-all"
                />
              </div>
            </div>

            <div className="flex items-center gap-4 mt-6 pt-6 border-t border-[rgba(44,24,16,0.06)]">
              <button
                onClick={handleSaveConfig}
                disabled={saving}
                className="px-8 py-3 rounded-full bg-[#D4A017] text-white font-['DM_Sans'] font-semibold text-sm hover:bg-[#E8C547] hover:text-[#2C1810] transition-all hover:-translate-y-0.5 disabled:opacity-50"
              >
                {saving ? 'Saving…' : 'Save changes →'}
              </button>
              {saveMsg && (
                <span className="text-sm font-['DM_Sans'] text-[#4A7C59] font-medium">{saveMsg}</span>
              )}
            </div>
          </div>
        </section>

        {/* ── GLOBAL RESERVE ── */}
        <section>
          <p className="text-xs font-['DM_Sans'] font-medium uppercase tracking-[0.15em] text-[#C4956A] mb-4">
            Global Reserve
          </p>
          <div className="grid md:grid-cols-2 gap-6">
            <div className="bg-[#2C1810] rounded-2xl p-6 text-white">
              <p className="text-xs font-['DM_Sans'] text-[#8B9E8A] mb-1">Current balance</p>
              <p className="font-['Playfair_Display'] text-4xl font-bold mb-6">
                {globalReserve ? formatAmount(globalReserve.balance) : '—'}
              </p>
              <div className="space-y-3">
                <select
                  value={deployPoolId}
                  onChange={e => setDeployPoolId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-[rgba(255,255,255,0.1)] text-white font-['DM_Sans'] text-sm focus:outline-none focus:ring-2 focus:ring-[#4A7C59]/40"
                >
                  <option value="">Select country pool…</option>
                  {pools.map(p => (
                    <option key={p.id} value={p.id}>
                      {COUNTRY_FLAGS[p.country]} {p.country_name} — {formatAmount(p.reserve_amount || 0)}
                    </option>
                  ))}
                </select>
                <div className="flex gap-2">
                  <input
                    type="number" placeholder="Amount ($)"
                    value={deployAmount}
                    onChange={e => setDeployAmount(e.target.value)}
                    className="flex-1 px-3 py-2.5 rounded-xl bg-[rgba(255,255,255,0.1)] text-white placeholder-[#8B9E8A] font-['DM_Sans'] text-sm focus:outline-none focus:ring-2 focus:ring-[#4A7C59]/40"
                  />
                  <button
                    onClick={handleDeployReserve}
                    disabled={deploying || !deployPoolId || !deployAmount}
                    className="px-4 py-2.5 rounded-xl bg-[#4A7C59] text-white font-['DM_Sans'] font-semibold text-sm hover:bg-[#7A9E7E] transition-all disabled:opacity-50"
                  >
                    {deploying ? '…' : 'Deploy →'}
                  </button>
                </div>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-[rgba(44,24,16,0.08)] p-6">
              <p className="font-['DM_Sans'] font-semibold text-[#2C1810] mb-4">Recent transactions</p>
              {reserveTransactions.length === 0 ? (
                <p className="text-sm font-['DM_Sans'] text-[#8B9E8A]">No transactions yet</p>
              ) : (
                <div className="space-y-3">
                  {reserveTransactions.slice(0, 5).map((t, i) => (
                    <div key={i} className="flex items-center justify-between">
                      <div>
                        <p className="text-sm font-['DM_Sans'] font-medium text-[#2C1810]">
                          {t.transaction_type === 'INFLOW_FROM_CONTRIBUTION' ? '↑ Contribution inflow' : '↓ Deployed to pool'}
                        </p>
                        <p className="text-xs font-['DM_Sans'] text-[#8B9E8A]">
                          {new Date(t.created_at).toLocaleDateString()}
                        </p>
                      </div>
                      <span className={`font-['DM_Sans'] font-semibold text-sm ${
                        t.transaction_type === 'INFLOW_FROM_CONTRIBUTION' ? 'text-[#4A7C59]' : 'text-[#C4956A]'
                      }`}>
                        {t.transaction_type === 'INFLOW_FROM_CONTRIBUTION' ? '+' : '−'}{formatAmount(t.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* ── NGO VERIFICATION QUEUE ── */}
        <section>
          <p className="text-xs font-['DM_Sans'] font-medium uppercase tracking-[0.15em] text-[#C4956A] mb-4">
            NGO Verification Queue
          </p>
          {pendingNGOs.length === 0 ? (
            <div className="bg-white rounded-2xl border border-[rgba(44,24,16,0.08)] p-8 text-center">
              <p className="font-['DM_Sans'] text-[#8B9E8A]">No NGOs pending verification</p>
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-[rgba(44,24,16,0.08)] overflow-hidden">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-[rgba(44,24,16,0.06)]">
                    {['Organisation', 'Country', 'Wallet Address', 'Disaster Types', 'Action'].map(h => (
                      <th key={h} className="px-6 py-4 text-left text-xs font-['DM_Sans'] font-semibold uppercase tracking-[0.08em] text-[#8B9E8A]">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {pendingNGOs.map((ngo, i) => (
                    <tr key={ngo.id} className={`border-b border-[rgba(44,24,16,0.04)] ${i % 2 === 0 ? '' : 'bg-[#FAF6EF]'}`}>
                      <td className="px-6 py-4">
                        <p className="font-['DM_Sans'] font-semibold text-[#2C1810] text-sm">{ngo.name}</p>
                        <p className="font-['DM_Sans'] text-[#8B9E8A] text-xs">{ngo.contact_email}</p>
                      </td>
                      <td className="px-6 py-4 text-sm font-['DM_Sans'] text-[#5C3D2E]">
                        {COUNTRY_FLAGS[ngo.country]} {ngo.country}
                      </td>
                      <td className="px-6 py-4">
                        <code className="text-xs font-mono text-[#5C3D2E] bg-[#EEF5EF] px-2 py-1 rounded">
                          {ngo.wallet_address?.slice(0, 30)}…
                        </code>
                      </td>
                      <td className="px-6 py-4 text-xs font-['DM_Sans'] text-[#5C3D2E]">
                        {Array.isArray(ngo.disaster_types) ? ngo.disaster_types.join(', ') : '—'}
                      </td>
                      <td className="px-6 py-4">
                        <button
                          onClick={() => handleVerifyNGO(ngo.id)}
                          disabled={verifyingId === ngo.id}
                          className="px-4 py-2 rounded-full bg-[#EEF5EF] text-[#4A7C59] font-['DM_Sans'] font-semibold text-xs hover:bg-[#4A7C59] hover:text-white transition-all disabled:opacity-50"
                        >
                          {verifyingId === ngo.id ? '…' : '✓ Verify'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* ── NGO PRIORITY CONFIGURATION ── */}
        <section>
          <p className="text-xs font-['DM_Sans'] font-medium uppercase tracking-[0.15em] text-[#C4956A] mb-2">
            NGO Priority Configuration
          </p>
          <p className="text-sm font-['DM_Sans'] text-[#5C3D2E] mb-4">
            Set each NGO's priority order, minimum, and target per disaster type.
            Lower priority number = funded first in the payout queue.
          </p>
          {verifiedNGOs.length === 0 ? (
            <div className="bg-white rounded-2xl border border-[rgba(44,24,16,0.08)] p-8 text-center">
              <p className="font-['DM_Sans'] text-[#8B9E8A]">No verified NGOs yet</p>
            </div>
          ) : (
            <div className="space-y-4">
              {verifiedNGOs.map(ngo => (
                <div key={ngo.id} className="bg-white rounded-2xl border border-[rgba(44,24,16,0.08)] p-6">
                  <div className="flex items-center justify-between mb-4">
                    <div>
                      <p className="font-['DM_Sans'] font-semibold text-[#2C1810]">{ngo.name}</p>
                      <p className="text-xs font-['DM_Sans'] text-[#8B9E8A]">{COUNTRY_FLAGS[ngo.country]} {ngo.country} · {ngo.wallet_address?.slice(0, 35)}…</p>
                    </div>
                    <button
                      onClick={() => handleSavePriority(ngo.id)}
                      disabled={savingPriority === ngo.id}
                      className="px-4 py-2 rounded-full bg-[#EEF5EF] text-[#4A7C59] font-['DM_Sans'] font-semibold text-xs hover:bg-[#4A7C59] hover:text-white transition-all disabled:opacity-50"
                    >
                      {savingPriority === ngo.id ? 'Saving…' : 'Save →'}
                    </button>
                  </div>

                  {(ngo.ngo_disaster_configs || []).length === 0 ? (
                    <p className="text-xs font-['DM_Sans'] text-[#8B9E8A] italic">No disaster types configured yet</p>
                  ) : (
                    <div className="space-y-3">
                      <div className="grid grid-cols-4 gap-3 text-xs font-['DM_Sans'] font-semibold uppercase tracking-[0.08em] text-[#8B9E8A]">
                        <span>Disaster type</span>
                        <span>Priority order</span>
                        <span>Minimum ($)</span>
                        <span>Target ($)</span>
                      </div>
                      {ngo.ngo_disaster_configs.map(cfg => (
                        <div key={cfg.id} className="grid grid-cols-4 gap-3 items-center">
                          <span className="px-2.5 py-1 rounded-full bg-[#EEF5EF] text-[#4A7C59] text-xs font-['DM_Sans'] font-semibold w-fit">
                            {cfg.disaster_type}
                          </span>
                          <input
                            type="number" min="1" max="99" placeholder="1"
                            value={priorityEdits[cfg.id]?.priority_order ?? cfg.priority_order}
                            onChange={e => setPriorityEdits(p => ({ ...p, [cfg.id]: { ...p[cfg.id], priority_order: e.target.value } }))}
                            className="px-3 py-2 rounded-xl border border-[rgba(44,24,16,0.15)] font-['DM_Sans'] text-sm text-[#2C1810] focus:outline-none focus:border-[#4A7C59] transition-all"
                          />
                          <input
                            type="number" min="0" placeholder="0"
                            value={priorityEdits[cfg.id]?.minimum_amount ?? cfg.minimum_amount / 100}
                            onChange={e => setPriorityEdits(p => ({ ...p, [cfg.id]: { ...p[cfg.id], minimum_amount: e.target.value } }))}
                            className="px-3 py-2 rounded-xl border border-[rgba(44,24,16,0.15)] font-['DM_Sans'] text-sm text-[#2C1810] focus:outline-none focus:border-[#4A7C59] transition-all"
                          />
                          <input
                            type="number" min="0" placeholder="No cap"
                            value={priorityEdits[cfg.id]?.target_amount ?? (cfg.target_amount ? cfg.target_amount / 100 : '')}
                            onChange={e => setPriorityEdits(p => ({ ...p, [cfg.id]: { ...p[cfg.id], target_amount: e.target.value } }))}
                            className="px-3 py-2 rounded-xl border border-[rgba(44,24,16,0.15)] font-['DM_Sans'] text-sm text-[#2C1810] focus:outline-none focus:border-[#4A7C59] transition-all"
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* ── OPEN POST-PAYOUT REVIEWS ── */}
        <section>
          <div className="flex items-center justify-between mb-4">
            <p className="text-xs font-['DM_Sans'] font-medium uppercase tracking-[0.15em] text-[#C4956A]">
              Open Post-Payout Reviews
            </p>
            {openReviews.length > 0 && (
              <span className="px-2.5 py-1 rounded-full bg-[#EEF5EF] text-[#4A7C59] text-xs font-['DM_Sans'] font-semibold">
                {openReviews.length} open
              </span>
            )}
          </div>
          <p className="text-sm font-['DM_Sans'] text-[#5C3D2E] mb-4">
            After each payout, contributors have 7 days to submit feedback.
            Applying results updates the pool's governance rules for the next disaster cycle only.
          </p>
          {openReviews.length === 0 ? (
            <div className="bg-white rounded-2xl border border-[rgba(44,24,16,0.08)] p-8 text-center">
              <p className="font-['DM_Sans'] text-[#8B9E8A]">No open reviews</p>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {openReviews.map(review => {
                const submissionCount = review.review_submissions?.[0]?.count || 0
                const daysLeft = Math.max(0, Math.ceil((new Date(review.closes_at) - Date.now()) / 86400000))
                return (
                  <div key={review.id} className="bg-white rounded-2xl border border-[rgba(44,24,16,0.08)] p-6">
                    <p className="font-['DM_Sans'] font-semibold text-[#2C1810] mb-1">
                      {review.disaster_events?.name}
                    </p>
                    <p className="text-sm font-['DM_Sans'] text-[#5C3D2E] mb-4">
                      {review.country_pools?.country_name} · {submissionCount} submission{submissionCount !== 1 ? 's' : ''} · {daysLeft}d remaining
                    </p>
                    <div className="flex gap-2">
                      <button
                        onClick={() => handleApplyReview(review.id)}
                        className="flex-1 py-2.5 rounded-full bg-[#D4A017] text-white font-['DM_Sans'] font-semibold text-xs hover:bg-[#E8C547] hover:text-[#2C1810] transition-all"
                      >
                        Apply results + close →
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>

      </div>
    </div>
  )
}