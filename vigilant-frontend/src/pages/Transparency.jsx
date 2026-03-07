import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, BarChart, Bar, Cell } from 'recharts'
import Footer from '../components/Footer'
import { supabase } from '../lib/supabase'

const BASE = import.meta.env.VITE_API_URL || 'http://localhost:3000'

// Fallback mock data — shown while loading or if API fails
const MOCK_RESERVE_GROWTH = [
  { month: 'Oct', balance: 0      },
  { month: 'Nov', balance: 45000  },
  { month: 'Dec', balance: 89000  },
  { month: 'Jan', balance: 110000 },
  { month: 'Feb', balance: 125000 },
  { month: 'Mar', balance: 125000 },
]

const EVENT_BADGE = {
  CONTRIBUTION:          { label: 'Contribution',       bg: '#EEF5EF', text: '#4A7C59' },
  TRIGGER_CONFIRMED:     { label: 'Trigger Confirmed',  bg: '#FEF9C3', text: '#854D0E' },
  PAYOUT_EXECUTED:       { label: 'Payout Executed',    bg: '#2C1810', text: '#FAF6EF' },
  PAYOUT_CARRIED_FORWARD:{ label: 'Carried Forward',    bg: '#FEF3C7', text: '#92400E' },
  FUNDS_RETURNED:        { label: 'Funds Returned',     bg: '#EEF5EF', text: '#7A9E7E' },
  REVIEW_OPENED:         { label: 'Review Opened',      bg: '#F5F3EF', text: '#5C3D2E' },
}

const FILTER_OPTIONS = ['ALL', ...Object.keys(EVENT_BADGE)]
const COUNTRY_COLORS = ['#4A7C59', '#D4A017', '#5C3D2E', '#8B9E8A', '#C4956A']
const FLAG = { JP: '🇯🇵', TH: '🇹🇭', PH: '🇵🇭', ID: '🇮🇩', MY: '🇲🇾' }

function CarriedTooltip() {
  return (
    <div className="absolute bottom-full left-0 mb-2 w-64 bg-soil text-cream rounded-xl p-3 text-xs font-sans z-10 shadow-lg">
      Pool had insufficient funds to meet this NGO's minimum. They'll be first priority in the next payout cycle.
    </div>
  )
}

function StatCard({ icon, label, value, sub }) {
  return (
    <div className="bg-white rounded-2xl p-6 border border-soil/5" style={{ boxShadow: '0 2px 20px rgba(44,24,16,0.08)' }}>
      <div className="text-2xl mb-2">{icon}</div>
      <p className="font-sans text-2xl font-bold text-soil mb-0.5">{value}</p>
      <p className="font-sans text-xs font-semibold uppercase tracking-wider text-clay">{label}</p>
      {sub && <p className="font-sans text-xs text-cricket mt-1">{sub}</p>}
    </div>
  )
}

const ChartTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-xl p-3 text-xs bg-soil text-cream shadow-lg">
      <p className="text-clay mb-1">{label}</p>
      <p>Reserve: <strong>${(payload[0].value / 100).toLocaleString()}</strong></p>
    </div>
  )
}

export default function Transparency() {
  const [audit,        setAudit]        = useState([])
  const [stats,        setStats]        = useState(null)
  const [countryBars,  setCountryBars]  = useState([])
  const [disasters,    setDisasters]    = useState([])
  const [reserveBalance, setReserveBalance] = useState(125000)
  const [filter,       setFilter]       = useState('ALL')
  const [realtimeLive, setRealtimeLive] = useState(false)
  const [copied,       setCopied]       = useState(null)
  const [page,         setPage]         = useState(1)
  const [tooltipId,    setTooltipId]    = useState(null)
  const PER_PAGE = 7

  // Load everything on mount
  useEffect(() => {
    Promise.allSettled([
      fetch(`${BASE}/api/audit-log?limit=50`).then(r => r.json()),
      fetch(`${BASE}/api/pools`).then(r => r.json()),
      fetch(`${BASE}/api/disasters`).then(r => r.json()),
      fetch(`${BASE}/api/admin/global-reserve`).then(r => r.json()),
    ]).then(([auditRes, poolsRes, disastersRes, reserveRes]) => {
      // Audit log
      if (auditRes.status === 'fulfilled' && auditRes.value?.length) {
        setAudit(auditRes.value)
      }

      // Stats + country bar chart from pools
      if (poolsRes.status === 'fulfilled' && poolsRes.value?.length) {
        const pools = poolsRes.value
        const totalReserve = pools.reduce((s, p) => s + (p.reserve_amount || 0), 0)
        const totalMembers = pools.reduce((s, p) => s + (p.member_count || 0), 0)

        setStats({
          contributed: totalReserve,
          members: totalMembers,
          countries: pools.length,
        })

        setCountryBars(pools.map(p => ({
          name: `${FLAG[p.country] || ''} ${p.country_name || p.country}`,
          v: p.reserve_amount || 0,
        })))
      }

      // Disaster history
      if (disastersRes.status === 'fulfilled' && disastersRes.value?.length) {
        setDisasters(disastersRes.value.filter(d => d.status === 'COMPLETED'))
      }

      // Global reserve balance
      if (reserveRes.status === 'fulfilled' && reserveRes.value?.reserve) {
        setReserveBalance(reserveRes.value.reserve.balance || 125000)
      }
    })
  }, [])

  // Realtime — new audit log entries + 30s fallback poll
  useEffect(() => {
    const ch = supabase.channel('transparency-audit')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'audit_log' },
        ({ new: n }) => setAudit(prev => [n, ...prev]))
      .subscribe(status => setRealtimeLive(status === 'SUBSCRIBED'))

    const fallback = setInterval(() => {
      fetch(`${BASE}/api/audit-log?limit=50`).then(r => r.json())
        .then(data => { if (data?.length) setAudit(data) })
        .catch(() => {})
    }, 30000)

    return () => { supabase.removeChannel(ch); clearInterval(fallback) }
  }, [])

  const usd = (c, baseUnits = true) => {
    const dollars = baseUnits ? c / 100 : c
    return dollars.toLocaleString('en-US', { style: 'currency', currency: 'USD' })
  }

  const copyOp = (id, text) => {
    navigator.clipboard.writeText(text)
    setCopied(id)
    setTimeout(() => setCopied(null), 1500)
  }

  // Derive payout total from audit log
  const payoutTotal = audit
    .filter(e => e.event_type === 'PAYOUT_EXECUTED' && e.amount)
    .reduce((s, e) => s + (e.amount || 0), 0)

  const disasterCount = [...new Set(
    audit.filter(e => e.event_type === 'PAYOUT_EXECUTED').map(e => e.disaster_event_id)
  )].length

  const filtered = filter === 'ALL'
    ? audit
    : audit.filter(e => (e.event_type || e.type) === filter)
  const paged = filtered.slice(0, page * PER_PAGE)

  // Build reserve growth from audit log timestamps
  const reserveGrowth = (() => {
    if (!audit.length) return MOCK_RESERVE_GROWTH
    const contributions = audit
      .filter(e => (e.event_type || e.type) === 'CONTRIBUTION' && e.amount)
      .sort((a, b) => new Date(a.created_at || a.at) - new Date(b.created_at || b.at))
    if (contributions.length < 2) return MOCK_RESERVE_GROWTH

    const months = {}
    let running = 0
    for (const c of contributions) {
      const d = new Date(c.created_at || c.at)
      const key = d.toLocaleString('en-SG', { month: 'short' })
      running += Math.floor((c.amount || 0) * 0.05) // 5% platform cut
      months[key] = running
    }
    return Object.entries(months).map(([month, balance]) => ({ month, balance }))
  })()

  return (
    <div className="bg-cream min-h-screen">

      {/* ── HERO ── */}
      <section className="pt-28 pb-16 px-6 bg-soil">
        <div className="max-w-5xl mx-auto text-center">
          <p className="font-sans text-xs font-semibold uppercase tracking-widest text-clay mb-5">Public audit log</p>
          <h1 className="font-display font-bold text-cream" style={{ fontSize: 'clamp(1.8rem,4vw,3rem)', lineHeight: 1.2 }}>
            Every transaction.<br/>
            Every trigger. Every transfer.<br/>
            <em className="text-harvest">Public and permanent.</em>
          </h1>
          <p className="font-sans text-sm text-sage mt-5 max-w-md mx-auto">
            vigilAnt runs on radical transparency. Every contribution, trigger, payout, and return is logged here in real time.
          </p>
        </div>
      </section>

      {/* ── PLATFORM STATS ── */}
      <section className="py-16 px-6">
        <div className="max-w-7xl mx-auto grid grid-cols-2 md:grid-cols-4 gap-5">
          <StatCard icon="💸" label="Total in pools"     value={usd(stats?.contributed ?? 0)}  sub="Across all country pods" />
          <StatCard icon="🏥" label="Transferred to NGOs" value={usd(payoutTotal)}              sub="In verified payouts" />
          <StatCard icon="🐜" label="Active members"      value={stats?.members ?? '—'}         sub={`Across ${stats?.countries ?? 5} countries`} />
          <StatCard icon="⚡" label="Disasters responded" value={disasterCount || disasters.length} sub="Automatic payouts" />
        </div>
      </section>

      {/* ── RESERVE GROWTH CHART ── */}
      <section className="pb-16 px-6 bg-frost">
        <div className="max-w-7xl mx-auto py-16">
          <p className="font-sans text-xs font-semibold uppercase tracking-widest text-clay mb-2">Reserve growth</p>
          <h2 className="font-display font-bold text-soil mb-2" style={{ fontSize: 'clamp(1.4rem,3vw,2rem)' }}>
            Global reserve <em className="text-meadow">over time</em>
          </h2>
          <p className="font-sans text-xs text-cricket mb-8">
            Current balance: <strong className="text-soil">{usd(reserveBalance)}</strong> — 5% platform cut on every contribution
          </p>
          <div className="bg-white rounded-2xl p-6 border border-soil/5" style={{ boxShadow: '0 2px 20px rgba(44,24,16,0.08)' }}>
            <ResponsiveContainer width="100%" height={240}>
              <LineChart data={reserveGrowth} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
                <CartesianGrid stroke="#EEF5EF" strokeDasharray="3 3"/>
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#8B9E8A' }} axisLine={false} tickLine={false}/>
                <YAxis tickFormatter={v => `$${(v/100).toLocaleString()}`} tick={{ fontSize: 11, fill: '#8B9E8A' }} axisLine={false} tickLine={false}/>
                <Tooltip content={<ChartTooltip />}/>
                <Line type="monotone" dataKey="balance" stroke="#4A7C59" strokeWidth={2.5}
                  dot={{ fill: '#4A7C59', r: 4 }} activeDot={{ r: 6 }}/>
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* ── LIVE AUDIT FEED ── */}
      <section className="py-16 px-6">
        <div className="max-w-7xl mx-auto">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
            <div>
              <p className="font-sans text-xs font-semibold uppercase tracking-widest text-clay mb-1">Live audit feed</p>
              <div className="flex items-center gap-2">
                <span className={`w-2 h-2 rounded-full ${realtimeLive ? 'bg-meadow animate-pulse' : 'bg-cricket'}`} />
                <span className={`font-sans text-xs ${realtimeLive ? 'text-meadow' : 'text-cricket'}`}>
                  {realtimeLive ? 'Live' : 'Connecting…'}
                </span>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {FILTER_OPTIONS.map(f => (
                <button key={f} onClick={() => { setFilter(f); setPage(1) }}
                  className="font-sans text-xs font-medium px-3 py-1.5 rounded-full transition-all"
                  style={{
                    background: filter === f ? '#2C1810' : '#EEF5EF',
                    color:      filter === f ? '#FAF6EF' : '#5C3D2E',
                  }}>
                  {f === 'ALL' ? 'All' : f.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, l => l.toUpperCase())}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-soil/5 overflow-hidden" style={{ boxShadow: '0 2px 20px rgba(44,24,16,0.08)' }}>
            {paged.length === 0 ? (
              <p className="font-sans text-sm text-cricket text-center py-12">
                {audit.length === 0 ? 'No events yet — activity will appear here in real time.' : 'No events matching this filter'}
              </p>
            ) : (
              paged.map((e, i) => {
                const type = e.event_type || e.type
                const badge = EVENT_BADGE[type] || { label: type, bg: '#EEF5EF', text: '#5C3D2E' }
                const isCarried = type === 'PAYOUT_CARRIED_FORWARD'
                const timestamp = e.created_at || e.at
                return (
                  <div key={e.id || i}
                    className={`flex flex-col md:flex-row md:items-center gap-3 px-5 py-4 border-b border-soil/5 ${isCarried ? 'bg-amber/5' : ''}`}>
                    <span className="font-sans text-xs font-semibold px-2.5 py-1 rounded-full w-fit flex-shrink-0"
                          style={{ background: badge.bg, color: badge.text }}>{badge.label}</span>

                    <div className="flex-1 min-w-0">
                      <p className="font-sans text-sm text-soil">{e.description || e.desc || type}</p>
                      {isCarried && (
                        <div className="relative inline-block mt-1">
                          <button
                            onMouseEnter={() => setTooltipId(e.id)}
                            onMouseLeave={() => setTooltipId(null)}
                            className="font-sans text-xs text-clay underline underline-offset-2">
                            Why carried forward?
                          </button>
                          {tooltipId === e.id && <CarriedTooltip />}
                        </div>
                      )}
                    </div>

                    <span className="font-sans text-xs font-semibold text-meadow flex-shrink-0">
                      {e.amount ? `+${usd(e.amount)}` : '—'}
                    </span>
                    {e.op_payment_id && (
                      <button onClick={() => copyOp(e.id, e.op_payment_id)}
                        className="font-sans text-xs px-2 py-0.5 rounded bg-frost flex-shrink-0"
                        style={{ color: copied === e.id ? '#4A7C59' : '#8B9E8A' }}>
                        {copied === e.id ? '✓' : 'OP ID'}
                      </button>
                    )}
                    <span className="font-sans text-xs text-cricket flex-shrink-0">
                      {timestamp ? new Date(timestamp).toLocaleString('en-SG', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'}
                    </span>
                  </div>
                )
              })
            )}
          </div>

          {paged.length < filtered.length && (
            <div className="text-center mt-6">
              <button onClick={() => setPage(p => p + 1)}
                className="font-sans px-6 py-2.5 rounded-full text-sm font-medium border border-meadow text-meadow transition-all hover:-translate-y-0.5">
                Load more
              </button>
            </div>
          )}
        </div>
      </section>

      {/* ── DISASTER RESPONSE HISTORY ── */}
      <section className="pb-16 px-6 bg-frost">
        <div className="max-w-7xl mx-auto py-16">
          <p className="font-sans text-xs font-semibold uppercase tracking-widest text-clay mb-2">Disaster response history</p>
          <h2 className="font-display font-bold text-soil mb-8" style={{ fontSize: 'clamp(1.4rem,3vw,2rem)' }}>
            Completed <em className="text-meadow">payouts</em>
          </h2>
          <div className="bg-white rounded-2xl border border-soil/5 overflow-x-auto" style={{ boxShadow: '0 2px 20px rgba(44,24,16,0.08)' }}>
            <table className="w-full text-sm min-w-[700px]">
              <thead>
                <tr className="bg-frost">
                  {['Date', 'Event', 'Country', 'Amount', 'Status'].map(h => (
                    <th key={h} className="font-sans text-left px-4 py-3 text-xs font-semibold uppercase tracking-wider text-clay">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {disasters.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="font-sans text-sm text-cricket text-center px-4 py-10">
                      No completed payouts yet
                    </td>
                  </tr>
                ) : disasters.map(row => (
                  <tr key={row.id} className="border-t border-soil/5">
                    <td className="font-sans px-4 py-3 text-xs text-cricket">
                      {new Date(row.confirmed_at || row.created_at).toLocaleDateString('en-SG')}
                    </td>
                    <td className="font-sans px-4 py-3 font-medium text-soil">{row.name}</td>
                    <td className="font-sans px-4 py-3 text-bark">
                      {FLAG[row.country] || ''} {row.country_pools?.country_name || row.country}
                    </td>
                    <td className="font-sans px-4 py-3 font-semibold text-meadow">
                      {row.payout_amount ? usd(row.payout_amount) : '—'}
                    </td>
                    <td className="font-sans px-4 py-3">
                      <span className="font-sans text-xs font-semibold px-2 py-0.5 rounded-full bg-frost text-meadow">
                        {row.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* ── COUNTRY POOL BAR CHART ── */}
      <section className="py-16 px-6">
        <div className="max-w-7xl mx-auto">
          <p className="font-sans text-xs font-semibold uppercase tracking-widest text-clay mb-2">Pod reserves</p>
          <h2 className="font-display font-bold text-soil mb-8" style={{ fontSize: 'clamp(1.4rem,3vw,2rem)' }}>
            Reserve by <em className="text-meadow">country</em>
          </h2>
          <div className="bg-white rounded-2xl p-6 border border-soil/5" style={{ boxShadow: '0 2px 20px rgba(44,24,16,0.08)' }}>
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={countryBars} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
                <CartesianGrid stroke="#EEF5EF" strokeDasharray="3 3" vertical={false}/>
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#8B9E8A' }} axisLine={false} tickLine={false}/>
                <YAxis tickFormatter={v => `$${(v/100).toLocaleString()}`} tick={{ fontSize: 11, fill: '#8B9E8A' }} axisLine={false} tickLine={false}/>
                <Tooltip
                  contentStyle={{ background: '#2C1810', border: 'none', borderRadius: '12px', color: '#FAF6EF', fontSize: '12px' }}
                  formatter={v => [usd(v), 'Pod reserve']}
                />
                <Bar dataKey="v" radius={[6, 6, 0, 0]}>
                  {countryBars.map((_, i) => (
                    <Cell key={i} fill={COUNTRY_COLORS[i % COUNTRY_COLORS.length]}/>
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      <Footer />
    </div>
  )
}