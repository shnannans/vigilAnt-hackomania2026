import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, BarChart, Bar, Cell } from 'recharts'
import Footer from '../components/Footer'
import { supabase } from '../lib/supabase'

/* ─── Mock data ─── */
const MOCK_STATS = { contributed: 116600, to_ngos: 48200, members: 137, disasters: 4 }

const MOCK_RESERVE_GROWTH = [
  { month: 'Jan', balance: 8200  },
  { month: 'Feb', balance: 21500 },
  { month: 'Mar', balance: 38900 },
  { month: 'Apr', balance: 55000 },
  { month: 'May', balance: 72400 },
  { month: 'Jun', balance: 89100 },
  { month: 'Jul', balance: 125000},
]

const MOCK_COUNTRY_RESERVES = [
  { name: '🇯🇵 Japan',       v: 4850 },
  { name: '🇹🇭 Thailand',    v: 3120 },
  { name: '🇮🇩 Indonesia',   v: 2240 },
  { name: '🇵🇭 Philippines', v:  890 },
  { name: '🇲🇾 Malaysia',    v:  560 },
]

const MOCK_AUDIT = [
  { id:'e1', type:'PAYOUT_EXECUTED',        desc:'Red Cross Japan received payout for Flood in Nagoya',                         amount:120000, wallet_from:'pool-japan',    wallet_to:'red-cross-japan',   at: new Date(Date.now()-5*60000).toISOString()     },
  { id:'e2', type:'PAYOUT_CARRIED_FORWARD', desc:'Peace Winds Japan — minimum $1,500 not met, carried to next cycle',           amount:null,   wallet_from:'pool-japan',    wallet_to:'peace-winds-japan', at: new Date(Date.now()-5*60000).toISOString()     },
  { id:'e3', type:'TRIGGER_CONFIRMED',      desc:'Admin confirmed: Flood in Nagoya — payout executing automatically',           amount:null,   wallet_from:'admin',         wallet_to:null,                at: new Date(Date.now()-22*60000).toISOString()    },
  { id:'e4', type:'REVIEW_OPENED',          desc:'Post-payout review opened — Flood in Nagoya, Japan (7 days)',                 amount:null,   wallet_from:null,            wallet_to:null,                at: new Date(Date.now()-4*60000).toISOString()     },
  { id:'e5', type:'CONTRIBUTION',           desc:'New pre-committed pledge to Japan pod',                                       amount:2500,   wallet_from:'wallet.../alice',wallet_to:'pool-japan',        at: new Date(Date.now()-1.5*3600000).toISOString() },
  { id:'e6', type:'FUNDS_RETURNED',         desc:'Commitment window expired — funds returned to contributor',                   amount:1000,   wallet_from:'pool-thailand', wallet_to:'wallet.../bob',     at: new Date(Date.now()-2*3600000).toISOString()   },
  { id:'e7', type:'CONTRIBUTION',           desc:'New pre-committed pledge to Thailand pod',                                    amount:1000,   wallet_from:'wallet.../carol',wallet_to:'pool-thailand',     at: new Date(Date.now()-5*3600000).toISOString()   },
  { id:'e8', type:'PAYOUT_EXECUTED',        desc:'Thai Red Cross received payout for Bangkok Flood',                            amount:87000,  wallet_from:'pool-thailand', wallet_to:'thai-red-cross',    at: new Date(Date.now()-2*86400000).toISOString()  },
  { id:'e9', type:'CONTRIBUTION',           desc:'New pre-committed pledge to Indonesia pod',                                   amount:5000,   wallet_from:'wallet.../dave', wallet_to:'pool-indonesia',   at: new Date(Date.now()-3*86400000).toISOString()  },
]

const MOCK_HISTORY = [
  { id:'h1', date:'2026-02-14', event:'Bangkok Flood',          country:'🇹🇭 Thailand',    amount:870,  ngos_funded:['Thai Red Cross'],         carried:[],                       op:'op_1a2b3c4d',  status:'COMPLETED' },
  { id:'h2', date:'2026-01-22', event:'Java Earthquake M6.2',   country:'🇮🇩 Indonesia',   amount:540,  ngos_funded:['BNPB Indonesia'],          carried:[],                       op:'op_2b3c4d5e',  status:'COMPLETED' },
  { id:'h3', date:'2025-12-05', event:'Luzon Typhoon Egay',     country:'🇵🇭 Philippines', amount:1200, ngos_funded:['Red Cross Philippines'],   carried:[],                       op:'op_3c4d5e6f',  status:'COMPLETED' },
  { id:'h4', date:'2025-11-18', event:'Osaka Earthquake M5.8',  country:'🇯🇵 Japan',       amount:480,  ngos_funded:['Red Cross Japan'],         carried:['Peace Winds Japan'],    op:'op_4d5e6f7a',  status:'COMPLETED' },
]

/* ─── Event badge config — includes new v3 types ─── */
const EVENT_BADGE = {
  CONTRIBUTION:          { label: 'Contribution',       bg: '#EEF5EF', text: '#4A7C59', dot: '#4A7C59' },
  TRIGGER_CONFIRMED:     { label: 'Trigger Confirmed',  bg: '#FEF9C3', text: '#854D0E', dot: '#D4A017' },
  PAYOUT_EXECUTED:       { label: 'Payout Executed',    bg: '#2C1810', text: '#FAF6EF', dot: '#4A7C59' },
  PAYOUT_CARRIED_FORWARD:{ label: 'Carried Forward',    bg: '#FEF3C7', text: '#92400E', dot: '#C4956A' },
  FUNDS_RETURNED:        { label: 'Funds Returned',     bg: '#EEF5EF', text: '#7A9E7E', dot: '#7A9E7E' },
  REVIEW_OPENED:         { label: 'Review Opened',      bg: '#F5F3EF', text: '#5C3D2E', dot: '#8B9E8A' },
}

const FILTER_OPTIONS = ['ALL', ...Object.keys(EVENT_BADGE)]
const COUNTRY_COLORS = ['#4A7C59','#D4A017','#5C3D2E','#8B9E8A','#C4956A']

/* ─── Normalize API row → display shape ─── */
function normalizeEntry(e) {
  return {
    ...e,
    type: e.event_type  || e.type,
    desc: e.description || e.desc,
    at:   e.created_at  || e.at,
  }
}

/* ─── Tooltip explanations for carried-forward ─── */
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
      <p>Reserve: <strong>${payload[0].value.toLocaleString()}</strong></p>
    </div>
  )
}

export default function Transparency() {
  const [audit,       setAudit]       = useState(MOCK_AUDIT)
  const [filter,      setFilter]      = useState('ALL')
  const [realtimeLive,setRealtimeLive]= useState(false)
  const [copied,      setCopied]      = useState(null)
  const [page,        setPage]        = useState(1)
  const [tooltipId,   setTooltipId]   = useState(null)
  const PER_PAGE = 7

  useEffect(() => {
    const BASE = import.meta.env.VITE_API_URL || 'http://localhost:3000'
    fetch(`${BASE}/api/audit-log`).then(r => r.json())
      .then(data => { if (data?.length) setAudit(data.map(normalizeEntry)) })
      .catch(() => {})
  }, [])

  useEffect(() => {
    const ch = supabase.channel('transparency-audit')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'audit_log' },
        ({ new: n }) => setAudit(prev => [normalizeEntry(n), ...prev]))
      .subscribe(status => setRealtimeLive(status === 'SUBSCRIBED'))

    const fallback = setInterval(() => {
      const BASE = import.meta.env.VITE_API_URL || 'http://localhost:3000'
      fetch(`${BASE}/api/audit-log`).then(r => r.json())
        .then(data => { if (data?.length) setAudit(data.map(normalizeEntry)) })
        .catch(() => {})
    }, 30000)

    return () => { supabase.removeChannel(ch); clearInterval(fallback) }
  }, [])

  const usd = c => (c / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' })
  const copyOp = (id, text) => {
    navigator.clipboard.writeText(text)
    setCopied(id)
    setTimeout(() => setCopied(null), 1500)
  }

  const filtered = filter === 'ALL' ? audit : audit.filter(e => e.type === filter)
  const paged    = filtered.slice(0, page * PER_PAGE)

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
          <StatCard icon="💸" label="Total contributed"   value={usd(MOCK_STATS.contributed)} sub="Across all pods" />
          <StatCard icon="🏥" label="Transferred to NGOs" value={usd(MOCK_STATS.to_ngos)}     sub="In verified payouts" />
          <StatCard icon="🐜" label="Active members"      value={MOCK_STATS.members}           sub="Across 5 countries" />
          <StatCard icon="⚡" label="Disasters responded" value={MOCK_STATS.disasters}         sub="Automatic payouts" />
        </div>
      </section>

      {/* ── RESERVE GROWTH CHART ── */}
      <section className="pb-16 px-6 bg-frost">
        <div className="max-w-7xl mx-auto py-16">
          <p className="font-sans text-xs font-semibold uppercase tracking-widest text-clay mb-2">Reserve growth</p>
          <h2 className="font-display font-bold text-soil mb-8" style={{ fontSize: 'clamp(1.4rem,3vw,2rem)' }}>
            Global reserve <em className="text-meadow">over time</em>
          </h2>
          <div className="bg-white rounded-2xl p-6 border border-soil/5" style={{ boxShadow: '0 2px 20px rgba(44,24,16,0.08)' }}>
            <ResponsiveContainer width="100%" height={240}>
              <LineChart data={MOCK_RESERVE_GROWTH} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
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

          {/* Header + live indicator */}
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
            {/* Filter chips */}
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
              <p className="font-sans text-sm text-cricket text-center py-12">No events matching this filter</p>
            ) : (
              paged.map((e, i) => {
                const badge = EVENT_BADGE[e.type] || { label: e.type, bg: '#EEF5EF', text: '#5C3D2E' }
                const isCarried = e.type === 'PAYOUT_CARRIED_FORWARD'
                return (
                  <div key={e.id || i}
                    className={`flex flex-col md:flex-row md:items-center gap-3 px-5 py-4 border-b border-soil/5 ${isCarried ? 'bg-amber/5' : ''}`}>
                    <span className="font-sans text-xs font-semibold px-2.5 py-1 rounded-full w-fit flex-shrink-0"
                          style={{ background: badge.bg, color: badge.text }}>{badge.label}</span>

                    <div className="flex-1 min-w-0">
                      <p className="font-sans text-sm text-soil">{e.desc}</p>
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
                      {e.amount ? `${e.amount > 0 ? '+' : ''}${usd(e.amount)}` : '—'}
                    </span>
                    <span className="font-sans text-xs text-cricket flex-shrink-0">
                      {new Date(e.at).toLocaleString('en-SG', { month:'short', day:'numeric', hour:'2-digit', minute:'2-digit' })}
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
                  {['Date','Event','Country','Amount','NGOs funded','Carried forward','OP ID','Status'].map(h => (
                    <th key={h} className="font-sans text-left px-4 py-3 text-xs font-semibold uppercase tracking-wider text-clay">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {MOCK_HISTORY.map(row => (
                  <tr key={row.id} className="border-t border-soil/5">
                    <td className="font-sans px-4 py-3 text-xs text-cricket">{row.date}</td>
                    <td className="font-sans px-4 py-3 font-medium text-soil">{row.event}</td>
                    <td className="font-sans px-4 py-3 text-bark">{row.country}</td>
                    <td className="font-sans px-4 py-3 font-semibold text-meadow">${row.amount.toLocaleString()}</td>
                    <td className="font-sans px-4 py-3 text-xs text-bark">{row.ngos_funded.join(', ')}</td>
                    <td className="font-sans px-4 py-3 text-xs">
                      {row.carried.length > 0
                        ? <span className="text-clay">{row.carried.join(', ')}</span>
                        : <span className="text-cricket">—</span>
                      }
                    </td>
                    <td className="font-sans px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-mono text-cricket">{row.op.substring(0, 12)}…</span>
                        <button onClick={() => copyOp(row.id, row.op)}
                          className="font-sans text-xs px-2 py-0.5 rounded bg-frost transition-colors"
                          style={{ color: copied === row.id ? '#4A7C59' : '#8B9E8A' }}>
                          {copied === row.id ? '✓' : 'Copy'}
                        </button>
                      </div>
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
              <BarChart data={MOCK_COUNTRY_RESERVES} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
                <CartesianGrid stroke="#EEF5EF" strokeDasharray="3 3" vertical={false}/>
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#8B9E8A' }} axisLine={false} tickLine={false}/>
                <YAxis tickFormatter={v => `$${v}`} tick={{ fontSize: 11, fill: '#8B9E8A' }} axisLine={false} tickLine={false}/>
                <Tooltip
                  contentStyle={{ background: '#2C1810', border: 'none', borderRadius: '12px', color: '#FAF6EF', fontSize: '12px' }}
                  formatter={v => [`$${v.toLocaleString()}`, 'Pod reserve']}
                />
                <Bar dataKey="v" radius={[6,6,0,0]}>
                  {MOCK_COUNTRY_RESERVES.map((_, i) => (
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
