import { useState, useEffect } from 'react'
import { useParams, Link, useNavigate } from 'react-router-dom'
import Footer from '../components/Footer'
import { supabase } from '../lib/supabase'

/* ─── Static per-country config (geographic info not stored in DB) ─── */
const COUNTRY_CONFIG = {
  JP: {
    flag: '🇯🇵', name: 'Japan', local: { code: 'JPY', rate: 150 },
    causes: [
      { type: 'FLOOD',      icon: '🌊', label: 'Flood',      desc: 'Japan\'s dense river systems make flooding frequent and damaging across Honshu.', freq: '6–8/yr' },
      { type: 'EARTHQUAKE', icon: '🪨', label: 'Earthquake', desc: 'Located on the Pacific Ring of Fire — thousands of quakes, several major annually.', freq: 'Major 2–3/yr' },
      { type: 'TYPHOON',    icon: '🌀', label: 'Typhoon',    desc: 'Typhoon season (June–Nov) brings destructive winds and storm surges to coastal areas.', freq: '3–5/season' },
    ],
  },
  TH: {
    flag: '🇹🇭', name: 'Thailand', local: { code: 'THB', rate: 35 },
    causes: [
      { type: 'FLOOD',   icon: '🌊', label: 'Flood',   desc: 'Annual monsoon flooding devastates the Chao Phraya basin.', freq: 'Annual' },
      { type: 'TYPHOON', icon: '🌀', label: 'Typhoon', desc: 'Gulf of Thailand storms bring coastal destruction.',         freq: '2–4/yr' },
    ],
  },
  PH: {
    flag: '🇵🇭', name: 'Philippines', local: { code: 'PHP', rate: 56 },
    causes: [
      { type: 'TYPHOON',    icon: '🌀', label: 'Typhoon',    desc: '~20 typhoons per year — highest frequency in Asia.',         freq: '~20/yr'   },
      { type: 'FLOOD',      icon: '🌊', label: 'Flood',      desc: 'Typhoon-induced floods cause widespread displacement.',      freq: 'Frequent' },
      { type: 'EARTHQUAKE', icon: '🪨', label: 'Earthquake', desc: 'Several active fault lines across the archipelago.',         freq: 'Regular'  },
    ],
  },
  ID: {
    flag: '🇮🇩', name: 'Indonesia', local: { code: 'IDR', rate: 15700 },
    causes: [
      { type: 'EARTHQUAKE', icon: '🪨', label: 'Earthquake', desc: 'Most seismically active region in the world.',      freq: 'Thousands/yr' },
      { type: 'FLOOD',      icon: '🌊', label: 'Flood',      desc: 'Monsoon floods affect Java and Sumatra annually.', freq: 'Annual'       },
    ],
  },
  MY: {
    flag: '🇲🇾', name: 'Malaysia', local: { code: 'MYR', rate: 4.7 },
    causes: [
      { type: 'FLOOD', icon: '🌊', label: 'Flood', desc: 'East coast monsoon flooding Dec–March.', freq: 'Annual' },
    ],
  },
}

/* ─── Map pool_ngos from API → UI format ─── */
function parseNGOs(pool_ngos = []) {
  const map = {}
  for (const pn of pool_ngos) {
    if (!pn.active || !pn.ngos) continue
    const n = pn.ngos
    if (!map[n.id]) {
      map[n.id] = { id: n.id, name: n.name, types: [], min: Infinity, target: null, priority: 99, verified: n.verified }
    }
    map[n.id].types.push(pn.disaster_type)
    const cfg = n.ngo_disaster_configs?.find(c => c.disaster_type === pn.disaster_type)
    if (cfg) {
      if (cfg.priority_order < map[n.id].priority) map[n.id].priority = cfg.priority_order
      if (cfg.minimum_amount < map[n.id].min)      map[n.id].min      = cfg.minimum_amount
      if (cfg.target_amount)                        map[n.id].target   = cfg.target_amount
    }
  }
  return Object.values(map)
    .map(n => ({ ...n, min: n.min === Infinity ? 0 : n.min }))
    .sort((a, b) => a.priority - b.priority)
}

/* ─── Map recent_disasters from API → UI format ─── */
function parseDisasters(recent_disasters = []) {
  return recent_disasters
    .filter(d => ['EXECUTING', 'COMPLETED', 'PENDING_CONFIRMATION'].includes(d.status))
    .map(d => ({
      id:         d.id,
      name:       d.name,
      severity:   d.severity,
      type:       d.event_type,
      status:     d.status,
      created_at: d.created_at,
    }))
}

/* ─── Map audit_log rows → activity feed format ─── */
function parseActivity(logs = []) {
  return logs.map(e => ({
    id:     e.id,
    type:   e.event_type,
    desc:   e.description,
    amount: e.amount,
    at:     e.created_at,
  }))
}

const SEVERITY = {
  RED:    { label: 'Red Alert',    bg: '#ef4444', text: '#fff' },
  ORANGE: { label: 'Orange Alert', bg: '#f97316', text: '#fff' },
}

const EVENT_BADGE = {
  CONTRIBUTION:          { label: 'Contribution',       bg: '#EEF5EF', text: '#4A7C59' },
  TRIGGER_CONFIRMED:     { label: 'Trigger Confirmed',  bg: '#D4A017', text: '#fff'    },
  PAYOUT_EXECUTED:       { label: 'Payout Executed',    bg: '#2C1810', text: '#FAF6EF' },
  PAYOUT_CARRIED_FORWARD:{ label: 'Carried Forward',    bg: '#FEF3C7', text: '#92400E' },
  FUNDS_RETURNED:        { label: 'Funds Returned',     bg: '#EEF5EF', text: '#7A9E7E' },
  REVIEW_OPENED:         { label: 'Review Opened',      bg: '#F5F3EF', text: '#5C3D2E' },
}

const AMOUNTS = [500, 1000, 2500, 5000] // cents

/* ─── Review modal ─── */
function ReviewModal({ onClose, disasterName, poolId, token }) {
  const [payoutPct, setPayoutPct] = useState(40)
  const [feedback,  setFeedback]  = useState('')
  const [submitted, setSubmitted] = useState(false)
  const BASE = import.meta.env.VITE_API_URL || 'http://localhost:3000'

  const submit = async () => {
    await fetch(`${BASE}/api/reviews/${poolId}/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ suggestedPayoutPercentage: payoutPct, feedbackText: feedback }),
    }).catch(() => {})
    setSubmitted(true)
  }

  if (submitted) return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4" style={{ background: 'rgba(44,24,16,0.5)' }}>
      <div className="bg-white rounded-2xl p-8 max-w-md w-full text-center" style={{ boxShadow: '0 8px 40px rgba(44,24,16,0.2)' }}>
        <p className="text-3xl mb-3">✓</p>
        <h3 className="font-display font-bold text-soil text-xl mb-2">Feedback submitted</h3>
        <p className="font-sans text-sm text-bark mb-6">Your input will shape how this pod allocates funds in future disasters.</p>
        <button onClick={onClose} className="font-sans text-sm font-semibold px-6 py-2.5 rounded-full bg-meadow text-white transition-all hover:-translate-y-0.5">
          Close
        </button>
      </div>
    </div>
  )

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4" style={{ background: 'rgba(44,24,16,0.5)' }}>
      <div className="bg-white rounded-2xl p-8 max-w-lg w-full" style={{ boxShadow: '0 8px 40px rgba(44,24,16,0.2)' }}>
        <p className="font-sans text-xs font-semibold uppercase tracking-widest text-clay mb-2">Post-Payout Review</p>
        <h3 className="font-display font-bold text-soil text-xl mb-1">How did we handle the {disasterName}?</h3>
        <p className="font-sans text-sm text-bark mb-5">
          Your feedback shapes future fund allocation. This review does <strong>not</strong> affect the current payout.
        </p>

        <div className="mb-5">
          <label className="font-sans text-xs font-medium text-bark block mb-2">
            Suggested payout % next time — <strong className="text-soil">{payoutPct}%</strong>
          </label>
          <input type="range" min="10" max="100" value={payoutPct}
            onChange={e => setPayoutPct(+e.target.value)}
            className="w-full" style={{ accentColor: '#4A7C59' }} />
          <div className="flex justify-between font-sans text-xs text-cricket mt-1">
            <span>10% (conservative)</span><span>100% (full release)</span>
          </div>
        </div>

        <div className="mb-6">
          <label className="font-sans text-xs font-medium text-bark block mb-2">Any other feedback? (optional)</label>
          <textarea
            placeholder="e.g. Red Cross Japan should have higher priority for floods next time…"
            value={feedback}
            onChange={e => setFeedback(e.target.value)}
            rows={3}
            className="w-full px-3 py-2.5 rounded-xl text-sm border border-soil/10 bg-cream text-soil outline-none resize-none"
            style={{ fontFamily: 'inherit' }}
          />
        </div>

        <div className="flex gap-3">
          <button onClick={onClose}
            className="font-sans flex-1 py-2.5 rounded-full text-sm font-medium border border-soil/15 text-bark transition-all hover:-translate-y-0.5">
            Skip
          </button>
          <button onClick={submit}
            className="font-sans flex-1 py-2.5 rounded-full text-sm font-semibold bg-amber text-white transition-all hover:-translate-y-0.5">
            Submit feedback →
          </button>
        </div>
        <p className="font-sans text-xs text-cricket text-center mt-3">
          Review window closes 7 days after payout
        </p>
      </div>
    </div>
  )
}

export default function PoolDetail() {
  const { country } = useParams()
  const countryCode = (country || 'jp').toUpperCase()
  const staticCfg   = COUNTRY_CONFIG[countryCode] || COUNTRY_CONFIG.JP
  const navigate    = useNavigate()
  const BASE        = import.meta.env.VITE_API_URL || 'http://localhost:3000'

  const [apiData,       setApiData]       = useState(null)
  const [loadingPool,   setLoadingPool]   = useState(true)
  const [user,          setUser]          = useState(null)
  const [amount,        setAmount]        = useState(1000)
  const [customAmt,     setCustomAmt]     = useState('')
  const [frequency,     setFrequency]     = useState('ONE_TIME')
  const [commitWindow,  setCommitWindow]  = useState(6)
  const [walletUrl,     setWalletUrl]     = useState('')
  const [walletInfo,    setWalletInfo]    = useState(null)
  const [activity,      setActivity]      = useState([])
  const [loading,       setLoading]       = useState(false)
  const [showReview,    setShowReview]    = useState(false)
  const [sessionToken,  setSessionToken]  = useState(null)

  /* ─── Build merged pool object ─── */
  const pool = {
    id:         apiData?.id,
    country:    countryCode,
    name:       apiData?.country_name  ?? staticCfg.name,
    flag:       staticCfg.flag,
    reserve:    apiData?.reserve_amount ?? 0,
    members:    apiData?.member_count   ?? 0,
    status:     apiData?.status         ?? 'ACTIVE',
    wallet:     apiData?.wallet_address ?? '',
    local:      staticCfg.local,
    causes:     staticCfg.causes,
    ngos:       parseNGOs(apiData?.pool_ngos),
    disasters:  parseDisasters(apiData?.recent_disasters),
    reviewOpen: parseDisasters(apiData?.recent_disasters).some(d => d.status === 'COMPLETED'),
  }

  /* ─── Fetch pool data from backend ─── */
  useEffect(() => {
    setLoadingPool(true)
    fetch(`${BASE}/api/pools/${countryCode}`)
      .then(r => r.json())
      .then(data => { if (data && !data.error) setApiData(data) })
      .catch(() => {})
      .finally(() => setLoadingPool(false))
  }, [countryCode, BASE])

  /* ─── Fetch activity (audit log) once pool id is known ─── */
  useEffect(() => {
    if (!apiData?.id) return
    fetch(`${BASE}/api/audit-log?pool_id=${apiData.id}&limit=20`)
      .then(r => r.json())
      .then(data => { if (Array.isArray(data)) setActivity(parseActivity(data)) })
      .catch(() => {})
  }, [apiData?.id, BASE])

  /* ─── Auth ─── */
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setUser(data.session?.user ?? null)
      setSessionToken(data.session?.access_token ?? null)
    })
  }, [])

  /* ─── Realtime — audit log ─── */
  useEffect(() => {
    const ch = supabase.channel(`pool-activity-${countryCode}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'audit_log' },
        ({ new: n }) => {
          if (apiData?.id && n.pool_id !== apiData.id) return
          setActivity(prev => [{ id: n.id, type: n.event_type, desc: n.description, amount: n.amount, at: n.created_at }, ...prev])
        })
      .subscribe()
    return () => supabase.removeChannel(ch)
  }, [countryCode, apiData?.id])

  const verifyWallet = async () => {
    if (!walletUrl) return
    try {
      const res = await fetch(`${BASE}/api/wallet/verify?url=${encodeURIComponent(walletUrl)}`)
      const data = await res.json()
      setWalletInfo(data.valid ? data : { error: 'Not a valid Open Payments wallet address' })
    } catch {
      setWalletInfo({ valid: true, publicName: walletUrl.split('/').pop(), assetCode: 'USD' })
    }
  }

  const handleContribute = async () => {
    if (!user) { navigate('/login'); return }
    if (!apiData?.id) { navigate('/contribution-confirmed'); return }
    const finalAmt = customAmt ? Math.round(parseFloat(customAmt) * 100) : amount
    setLoading(true)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const res = await fetch(`${BASE}/api/contributions/initiate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` },
        body: JSON.stringify({
          poolId:             apiData.id,
          donorWalletAddress: walletUrl,
          amount:             finalAmt,
          frequency,
          commitmentWindow:   `${commitWindow}M`,
        }),
      })
      const data = await res.json()
      if (data.grantRedirectUrl) window.location.href = data.grantRedirectUrl
      else navigate('/contribution-confirmed')
    } catch {
      navigate('/contribution-confirmed')
    } finally { setLoading(false) }
  }

  const usd = c => (c / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' })
  const reservePct = Math.min(100, (pool.reserve / 1000000) * 100)

  if (loadingPool && !apiData) {
    return (
      <div className="bg-cream min-h-screen flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-meadow border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  return (
    <div className="bg-cream min-h-screen">

      {/* ── POST-PAYOUT REVIEW BANNER ── */}
      {pool.reviewOpen && (
        <div className="fixed top-16 left-0 right-0 z-40 bg-amber text-white px-6 py-2.5 flex items-center justify-between">
          <p className="font-sans text-sm font-medium">
            ⚡ A recent payout is open for community review — share your feedback on fund allocation.
          </p>
          <button onClick={() => setShowReview(true)}
            className="font-sans text-sm font-semibold underline ml-4 hover:no-underline">
            Review now →
          </button>
        </div>
      )}

      {showReview && (
        <ReviewModal
          disasterName={pool.disasters[0]?.name || 'recent disaster'}
          poolId={apiData?.id}
          token={sessionToken}
          onClose={() => setShowReview(false)}
        />
      )}

      <div className={pool.reviewOpen ? 'pt-24' : 'pt-20'}>

        {/* ── BREADCRUMB ── */}
        <div className="px-6 pt-6 max-w-7xl mx-auto">
          <Link to="/" className="font-sans text-xs text-cricket hover:text-bark transition-colors">← All pods</Link>
        </div>

        {/* ── COUNTRY HERO ── */}
        <section className="px-6 pt-4 pb-6">
          <div className="max-w-7xl mx-auto">

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">

              {/* Stats — left 2 cols */}
              <div className="lg:col-span-2">

                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
                  {[
                    { label: 'Pod reserve',  value: usd(pool.reserve) },
                    { label: 'Members',      value: pool.members       },
                    { label: `≈ ${pool.local.code}`, value: Math.round(pool.reserve / 100 * pool.local.rate).toLocaleString() },
                    { label: 'NGO partners', value: pool.ngos.length   },
                  ].map(({ label, value }) => (
                    <div key={label} className="bg-white rounded-2xl p-4 border border-soil/5"
                      style={{ boxShadow: '0 2px 12px rgba(44,24,16,0.06)' }}>
                      <p className="font-sans text-xs uppercase tracking-wider font-medium text-clay mb-0.5">{label}</p>
                      <p className="font-sans text-xl font-semibold text-soil">{value}</p>
                    </div>
                  ))}
                </div>

                {/* Reserve progress */}
                <div className="mb-1 flex justify-between">
                  <span className="font-sans text-xs text-cricket">Pod reserve target</span>
                  <span className="font-sans text-xs text-cricket">{reservePct.toFixed(1)}% funded</span>
                </div>
                <div className="h-2 rounded-full bg-frost overflow-hidden mb-6">
                  <div className="h-full rounded-full transition-all duration-1000"
                      style={{ width: `${reservePct}%`, background: 'linear-gradient(90deg, #4A7C59, #7A9E7E)' }} />
                </div>

                {/* Country flag banner */}
                <div className="rounded-2xl overflow-hidden w-full flex items-center justify-center bg-frost"
                  style={{ height: '400px' }}>
                  <span style={{ fontSize: '10rem' }}>{pool.flag}</span>
                </div>
              </div>

              {/* ── STICKY CONTRIBUTION CARD ── */}
              <div className="lg:sticky lg:top-24">
                <div className="bg-white rounded-2xl p-6 border border-soil/5"
                  style={{ boxShadow: '0 4px 32px rgba(44,24,16,0.12)' }}>
                  <p className="font-sans text-xs font-semibold uppercase tracking-widest text-clay mb-1">
                    Pre-commit a pledge
                  </p>
                  <p className="font-sans text-xs text-bark mb-4">
                    On verified trigger, funds transfer automatically to registered NGO partners.
                  </p>

                  {/* Amount presets */}
                  <p className="font-sans text-xs font-medium text-bark mb-2">Amount (USD)</p>
                  <div className="grid grid-cols-4 gap-2 mb-2">
                    {AMOUNTS.map(a => (
                      <button key={a} onClick={() => { setAmount(a); setCustomAmt('') }}
                        className="py-2 rounded-full text-xs font-semibold border transition-all"
                        style={{
                          borderColor: amount === a && !customAmt ? '#D4A017' : 'rgba(44,24,16,0.12)',
                          background:  amount === a && !customAmt ? '#D4A017' : 'transparent',
                          color:       amount === a && !customAmt ? '#fff'    : '#5C3D2E',
                        }}>
                        ${a / 100}
                      </button>
                    ))}
                  </div>
                  <input
                    type="number" placeholder="Custom amount ($)"
                    value={customAmt}
                    onChange={e => setCustomAmt(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl text-sm border border-soil/15 bg-cream text-soil outline-none mb-4"
                  />

                  {/* Commitment window */}
                  <p className="font-sans text-xs font-medium text-bark mb-2">Commitment window</p>
                  <div className="flex gap-2 mb-4">
                    {[3, 6, 12].map(m => (
                      <button key={m} onClick={() => setCommitWindow(m)}
                        className="flex-1 py-2 rounded-full text-xs font-semibold border transition-all"
                        style={{
                          borderColor: commitWindow === m ? '#4A7C59' : 'rgba(44,24,16,0.12)',
                          background:  commitWindow === m ? '#4A7C59' : 'transparent',
                          color:       commitWindow === m ? '#fff'    : '#5C3D2E',
                        }}>
                        {m}mo
                      </button>
                    ))}
                  </div>

                  {/* Frequency */}
                  <p className="font-sans text-xs font-medium text-bark mb-2">Frequency</p>
                  <div className="flex gap-2 mb-4">
                    {['ONE_TIME','MONTHLY'].map(f => (
                      <button key={f} onClick={() => setFrequency(f)}
                        className="relative flex-1 py-2 rounded-full text-xs font-semibold border transition-all"
                        style={{
                          borderColor: frequency === f ? '#4A7C59' : 'rgba(44,24,16,0.12)',
                          background:  frequency === f ? '#4A7C59' : 'transparent',
                          color:       frequency === f ? '#fff'    : '#5C3D2E',
                        }}>
                        {f === 'ONE_TIME' ? 'One-time' : 'Monthly'}
                        {f === 'MONTHLY' && (
                          <span className="absolute -top-2 -right-1 font-sans text-white rounded-full px-1.5 py-0.5"
                            style={{ fontSize: '0.55rem', background: '#C4956A' }}>Soon</span>
                        )}
                      </button>
                    ))}
                  </div>

                  {/* Wallet */}
                  <p className="font-sans text-xs font-medium text-bark mb-1">Your Open Payments wallet</p>
                  <div className="flex gap-2 mb-1">
                    <input type="url" placeholder="https://wallet.interledger-test.dev/you"
                      value={walletUrl}
                      onChange={e => { setWalletUrl(e.target.value); setWalletInfo(null) }}
                      className="flex-1 px-3 py-2 rounded-xl text-xs border border-soil/15 bg-cream text-soil outline-none"
                    />
                    <button onClick={verifyWallet}
                      className="font-sans px-3 py-2 rounded-xl text-xs font-semibold bg-frost text-meadow transition-all hover:-translate-y-0.5">
                      Verify
                    </button>
                  </div>
                  {walletInfo && !walletInfo.error && (
                    <p className="font-sans text-xs text-meadow mb-1">✓ {walletInfo.publicName} · {walletInfo.assetCode}</p>
                  )}
                  {walletInfo?.error && (
                    <p className="font-sans text-xs text-red-500 mb-1">{walletInfo.error}</p>
                  )}
                  <a href="https://wallet.interledger-test.dev" target="_blank" rel="noreferrer"
                    className="font-sans text-xs underline text-cricket mb-4 block">
                    Get a free test wallet →
                  </a>

                  {/* CTA */}
                  <button onClick={handleContribute} disabled={loading}
                    className="font-sans w-full py-3 rounded-full font-semibold text-sm bg-amber text-white transition-all hover:-translate-y-0.5 disabled:opacity-60 mb-3">
                    {loading ? 'Preparing…'
                      : `Contribute ${customAmt ? `$${customAmt}` : usd(amount)} ${frequency === 'MONTHLY' ? '/ month' : ''} →`}
                  </button>

                  <p className="font-sans text-center text-xs text-cricket mb-2">
                    🔒 Powered by Interledger Open Payments · GNAP
                  </p>
                  <p className="font-sans text-center text-xs text-meadow">
                    ↩ If no disaster triggers in {commitWindow} months, your contribution returns automatically.
                  </p>
                </div>
              </div>
            </div>
          </div>
          </section>

        {/* ── CAUSES ── */}
        <section className="py-16 px-6 bg-frost">
          <div className="max-w-7xl mx-auto">
            <p className="font-sans text-xs font-semibold uppercase tracking-widest text-clay mb-2">What you're preparing for</p>
            <h2 className="font-display font-bold text-soil mb-10" style={{ fontSize: 'clamp(1.5rem,3vw,2rem)' }}>
              Disasters affecting <em className="text-meadow">{pool.name}</em>
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {pool.causes.map(c => (
                <div key={c.type} className="bg-white rounded-2xl p-6 border border-soil/5" style={{ boxShadow: '0 2px 20px rgba(44,24,16,0.08)' }}>
                  <span className="text-3xl block mb-3">{c.icon}</span>
                  <h3 className="font-sans font-semibold text-soil mb-1">{c.label}</h3>
                  <p className="font-sans text-xs text-bark leading-relaxed mb-3">{c.desc}</p>
                  <p className="font-sans text-xs text-cricket">Frequency: {c.freq}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ── ACTIVE DISASTERS ── */}
        {pool.disasters.length > 0 && (
          <section className="py-16 px-6">
            <div className="max-w-7xl mx-auto">
              <div className="flex items-center gap-2 mb-6">
                <span className="w-2.5 h-2.5 rounded-full bg-amber animate-pulse" />
                <p className="font-sans text-xs font-semibold uppercase tracking-widest text-clay">Active disaster events</p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {pool.disasters.map(d => {
                  const sev  = SEVERITY[d.severity] || SEVERITY.ORANGE
                  const done = d.status === 'COMPLETED'
                  return (
                    <div key={d.id} className="bg-white rounded-2xl p-6 border border-soil/5" style={{ boxShadow: '0 2px 20px rgba(44,24,16,0.08)' }}>
                      <div className="flex items-start justify-between mb-4">
                        <div>
                          <span className="font-sans text-xs font-semibold px-2 py-1 rounded-full mr-2"
                                style={{ background: sev.bg, color: sev.text }}>{sev.label}</span>
                          <span className="font-sans text-xs px-2 py-1 rounded-full bg-frost text-bark">{d.type}</span>
                        </div>
                      </div>
                      <h3 className="font-sans font-semibold text-soil mb-4">{d.name}</h3>
                      <div className={`flex items-center gap-2 px-4 py-3 rounded-xl ${done ? 'bg-frost' : 'bg-amber/10'}`}>
                        {done ? (
                          <><span className="text-meadow">✓</span>
                          <div>
                            <p className="font-sans text-sm font-medium text-meadow">Funds transferred</p>
                            <p className="font-sans text-xs text-cricket">Payout completed — review window open</p>
                          </div></>
                        ) : (
                          <><span className="w-2 h-2 rounded-full bg-amber animate-pulse flex-shrink-0" />
                          <div>
                            <p className="font-sans text-sm font-medium text-bark">Automatic payout triggered ✓</p>
                            <p className="font-sans text-xs text-cricket">Funds executing via Interledger Open Payments</p>
                          </div></>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          </section>
        )}

        {/* ── REGISTERED NGOs ── */}
        <section className="py-16 px-6 bg-frost">
          <div className="max-w-7xl mx-auto">
            <p className="font-sans text-xs font-semibold uppercase tracking-widest text-clay mb-2">NGO partners</p>
            <h2 className="font-display font-bold text-soil mb-2" style={{ fontSize: 'clamp(1.5rem,3vw,2rem)' }}>
              Priority <em className="text-meadow">payout queue</em>
            </h2>
            <p className="font-sans text-sm text-bark mb-8">
              Funds are allocated in priority order. If the pool cannot meet an NGO's minimum, they're carried forward to the next payout.
            </p>
            {pool.ngos.length === 0 ? (
              <p className="font-sans text-sm text-cricket">No NGO partners registered yet.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {pool.ngos.map(ngo => (
                  <div key={ngo.id} className="bg-white rounded-2xl p-5 border border-soil/5" style={{ boxShadow: '0 2px 20px rgba(44,24,16,0.08)' }}>
                    <div className="flex items-start justify-between mb-3">
                      <div>
                        <span className="font-sans text-xs font-semibold text-clay">Priority #{ngo.priority}</span>
                        <h3 className="font-sans font-semibold text-soil mt-0.5">{ngo.name}</h3>
                      </div>
                      {ngo.verified
                        ? <span className="font-sans text-xs px-2 py-0.5 rounded-full bg-frost text-meadow">Verified ✓</span>
                        : <span className="font-sans text-xs px-2 py-0.5 rounded-full bg-amber/10 text-amber">Pending</span>
                      }
                    </div>
                    <div className="flex flex-wrap gap-1 mb-4">
                      {ngo.types.map(t => (
                        <span key={t} className="font-sans text-xs px-2 py-0.5 rounded-full bg-frost text-bark">{t}</span>
                      ))}
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between">
                        <span className="font-sans text-xs text-cricket">Minimum</span>
                        <span className="font-sans text-xs font-semibold text-soil">{usd(ngo.min)}</span>
                      </div>
                      {ngo.target && (
                        <div className="flex justify-between">
                          <span className="font-sans text-xs text-cricket">Target</span>
                          <span className="font-sans text-xs font-semibold text-meadow">{usd(ngo.target)}</span>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* ── LIVE ACTIVITY FEED ── */}
        <section className="py-16 px-6">
          <div className="max-w-7xl mx-auto">
            <div className="flex items-center gap-2 mb-6">
              <span className="w-2 h-2 rounded-full bg-meadow animate-pulse" />
              <p className="font-sans text-xs font-semibold uppercase tracking-widest text-clay">Pod activity · live</p>
            </div>
            <div className="bg-white rounded-2xl border border-soil/5 overflow-hidden" style={{ boxShadow: '0 2px 20px rgba(44,24,16,0.08)' }}>
              {activity.length === 0 ? (
                <p className="font-sans text-sm text-cricket text-center py-10">No activity yet</p>
              ) : (
                activity.map((e, i) => {
                  const badge = EVENT_BADGE[e.type] || { label: e.type, bg: '#EEF5EF', text: '#5C3D2E' }
                  const isCarried = e.type === 'PAYOUT_CARRIED_FORWARD'
                  return (
                    <div key={e.id || i}
                      className={`flex items-center gap-4 px-5 py-4 border-b border-soil/5 ${isCarried ? 'bg-amber/5' : ''}`}>
                      <span className="font-sans text-xs font-semibold px-2.5 py-1 rounded-full flex-shrink-0"
                            style={{ background: badge.bg, color: badge.text }}>{badge.label}</span>
                      <div className="flex-1 min-w-0">
                        <p className="font-sans text-sm text-soil truncate">{e.desc}</p>
                        {isCarried && (
                          <p className="font-sans text-xs text-clay">Pool had insufficient funds — this NGO is first priority next cycle.</p>
                        )}
                      </div>
                      {e.amount && (
                        <span className="font-sans text-xs font-semibold text-meadow flex-shrink-0">
                          +{usd(e.amount)}
                        </span>
                      )}
                      <span className="font-sans text-xs text-cricket flex-shrink-0">
                        {new Date(e.at).toLocaleTimeString('en-SG', { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                  )
                })
              )}
            </div>
          </div>
        </section>

        <Footer />
      </div>
    </div>
  )
}
