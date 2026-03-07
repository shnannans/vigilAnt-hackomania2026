import { useState, useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import Footer from '../components/Footer'
import { supabase } from '../lib/supabase'
import heroImg from '../assets/vigilAnt Transparent Hero.png'

/* ─── Mock data (swap for real API calls when Person 3 backend is ready) ─── */
const MOCK_POOLS = [
  { country: 'JP', name: 'Japan',       flag: '🇯🇵', reserve: 485000, members: 47, status: 'ACTIVE',    disasters: ['🌊 Flood', '🪨 Earthquake', '🌀 Typhoon'] },
  { country: 'TH', name: 'Thailand',    flag: '🇹🇭', reserve: 312000, members: 31, status: 'ACTIVE',    disasters: ['🌊 Flood', '🌀 Typhoon'] },
  { country: 'PH', name: 'Philippines', flag: '🇵🇭', reserve: 89000,  members: 19, status: 'LOW',       disasters: ['🌊 Flood', '🌀 Typhoon', '🪨 Earthquake'] },
  { country: 'ID', name: 'Indonesia',   flag: '🇮🇩', reserve: 224000, members: 28, status: 'ACTIVE',    disasters: ['🪨 Earthquake', '🌋 Volcano', '🌊 Flood'] },
  { country: 'MY', name: 'Malaysia',    flag: '🇲🇾', reserve: 56000,  members: 12, status: 'BUILDING',  disasters: ['🌊 Flood', '🌀 Typhoon'] },
]

const MOCK_DISASTERS = [
  { id: 'd1', name: 'Flood in Nagoya',          country: 'JP', flag: '🇯🇵', severity: 'ORANGE', status: 'COMPLETED', ngo: 'Red Cross Japan',           amount: 120000 },
  { id: 'd2', name: 'Typhoon Mawar',            country: 'PH', flag: '🇵🇭', severity: 'RED',    status: 'EXECUTING', ngo: 'Red Cross Philippines',     amount: null   },
  { id: 'd3', name: 'Sumatra Earthquake M 6.1', country: 'ID', flag: '🇮🇩', severity: 'ORANGE', status: 'COMPLETED', ngo: 'BNPB Indonesia',             amount: 87000  },
]

const MOCK_RESERVE = { balance: 125000, member_count: 137, country_count: 5 }

const FLAGS = { JP: '🇯🇵', TH: '🇹🇭', PH: '🇵🇭', ID: '🇮🇩', MY: '🇲🇾' }

/* ─── Status badge config ─── */
const STATUS = {
  ACTIVE:   { label: 'Ant Hill 🐜', bg: '#4A7C59', text: '#fff'     },
  BUILDING: { label: 'Building',    bg: '#D4A017', text: '#fff'     },
  LOW:      { label: 'Needs Help',  bg: '#EEF5EF', text: '#8B9E8A'  },
}

const SEVERITY = {
  RED:    { label: 'Red Alert',    bg: '#ef4444', text: '#fff' },
  ORANGE: { label: 'Orange Alert', bg: '#f97316', text: '#fff' },
}

/* ─── Animated counter on scroll ─── */
function AnimatedCounter({ target, prefix = '$', suffix = '' }) {
  const [val, setVal] = useState(0)
  const ref = useRef()
  useEffect(() => {
    const obs = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return
      let n = 0
      const step = target / (1400 / 16)
      const t = setInterval(() => {
        n += step
        if (n >= target) { setVal(target); clearInterval(t) }
        else setVal(Math.floor(n))
      }, 16)
    }, { threshold: 0.3 })
    if (ref.current) obs.observe(ref.current)
    return () => obs.disconnect()
  }, [target])
  return <span ref={ref}>{prefix}{val.toLocaleString()}{suffix}</span>
}

/* ─── Scroll reveal ─── */
function useReveal() {
  const ref = useRef()
  useEffect(() => {
    const obs = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) e.target.classList.add('visible')
    }, { threshold: 0.1 })
    if (ref.current) obs.observe(ref.current)
    return () => obs.disconnect()
  }, [])
  return ref
}

/* ─── Disaster event card — NO voting UI ─── */
function DisasterCard({ d }) {
  const sev = SEVERITY[d.severity] || SEVERITY.ORANGE
  const done = d.status === 'COMPLETED'
  return (
    <div className="flex-shrink-0 w-64 rounded-2xl p-5 bg-white border border-soil/5"
         style={{ boxShadow: '0 2px 20px rgba(44,24,16,0.08)' }}>
      <div className="flex items-start justify-between mb-3">
        <span className="text-xl">{d.flag}</span>
        <span className="font-sans text-xs font-semibold px-2 py-0.5 rounded-full"
              style={{ background: sev.bg, color: sev.text }}>{sev.label}</span>
      </div>
      <h3 className="font-sans font-semibold text-sm text-soil leading-snug mb-3">{d.name}</h3>

      {/* Payout status — automatic, no voting */}
      <div className={`flex items-center gap-2 px-3 py-2 rounded-xl mb-3 ${done ? 'bg-frost' : 'bg-amber/10'}`}>
        {done ? (
          <>
            <span className="text-meadow text-xs">✓</span>
            <span className="font-sans text-xs font-medium text-meadow">Funds transferred</span>
          </>
        ) : (
          <>
            <span className="inline-block w-2 h-2 rounded-full bg-amber animate-pulse" />
            <span className="font-sans text-xs font-medium text-bark">Payout executing…</span>
          </>
        )}
      </div>

      {done && d.amount && (
        <p className="font-sans text-xs text-cricket">
          <span className="text-meadow font-semibold">${(d.amount / 100).toLocaleString()}</span> → {d.ngo}
        </p>
      )}
      {!done && (
        <p className="font-sans text-xs text-cricket">{d.ngo}</p>
      )}
    </div>
  )
}

/* ─── Country pool card ─── */
function PoolCard({ pool }) {
  const cfg = STATUS[pool.status] || STATUS.BUILDING
  const ref = useReveal()
  const pct = Math.min(100, (pool.reserve / 1000000) * 100)
  return (
    <div ref={ref} className="reveal bg-white rounded-2xl p-6 border border-soil/5 flex flex-col gap-4 transition-transform hover:-translate-y-1"
         style={{ boxShadow: '0 2px 20px rgba(44,24,16,0.08)' }}>
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-2.5">
          <span className="text-2xl">{pool.flag}</span>
          <div>
            <p className="font-sans font-semibold text-sm text-soil">{pool.name}</p>
            <p className="font-sans text-xs text-cricket">{pool.members} members</p>
          </div>
        </div>
        <span className="font-sans text-xs font-semibold px-2.5 py-1 rounded-full"
              style={{ background: cfg.bg, color: cfg.text }}>{cfg.label}</span>
      </div>

      <div>
        <p className="font-sans text-xs font-medium uppercase tracking-wider text-clay mb-0.5">Pod reserve</p>
        <p className="font-sans text-xl font-semibold text-soil">
          ${(pool.reserve / 100).toLocaleString()}
        </p>
      </div>

      {/* Progress bar */}
      <div className="h-2 rounded-full bg-frost overflow-hidden">
        <div className="h-full rounded-full transition-all duration-1000"
             style={{ width: `${pct}%`, background: 'linear-gradient(90deg, #4A7C59, #7A9E7E)' }} />
      </div>

      <div className="flex flex-wrap gap-1">
        {(pool.disasters || []).map(d => (
          <span key={d} className="font-sans text-xs px-2 py-0.5 rounded-full bg-frost text-bark">{d}</span>
        ))}
      </div>

      <Link to={`/pool/${pool.country.toLowerCase()}`}
        className="font-sans text-xs font-semibold py-2.5 rounded-full bg-meadow text-white text-center transition-all hover:-translate-y-0.5 mt-auto">
        View pod →
      </Link>
    </div>
  )
}

/* ─── Main page ─── */
export default function Home() {
  const [pools,    setPools]    = useState(MOCK_POOLS)
  const [disasters,setDisasters]= useState(MOCK_DISASTERS)
  const [reserve,  setReserve]  = useState(MOCK_RESERVE)
  const [loading,  setLoading]  = useState(false)

  const howRef = useReveal()

  useEffect(() => {
    const BASE = import.meta.env.VITE_API_URL || 'http://localhost:3000'
    setLoading(true)
    Promise.allSettled([
      fetch(`${BASE}/api/pools`).then(r => r.json()),
      fetch(`${BASE}/api/disasters`).then(r => r.json()),
      fetch(`${BASE}/api/admin/global-reserve`).then(r => r.json()),
    ]).then(([p, d, r]) => {
      const normalizedPools = p.status === 'fulfilled' && Array.isArray(p.value) && p.value.length
        ? p.value.map(pool => ({
            country:  pool.country,
            name:     pool.country_name,
            flag:     FLAGS[pool.country] || '',
            reserve:  pool.reserve_amount,
            members:  pool.member_count,
            status:   pool.status,
            disasters: [],
          }))
        : null
      if (normalizedPools) setPools(normalizedPools)

      if (d.status === 'fulfilled' && Array.isArray(d.value) && d.value.length)
        setDisasters(d.value.map(dis => ({
          id:       dis.id,
          name:     dis.name,
          country:  dis.country,
          flag:     FLAGS[dis.country] || '',
          severity: dis.severity,
          status:   dis.status,
          ngo:      dis.country_pools?.country_name || '',
          amount:   dis.payout_amount,
        })))

      if (r.status === 'fulfilled' && r.value?.reserve?.balance != null) {
        const pools = normalizedPools || MOCK_POOLS
        setReserve({
          balance:       r.value.reserve.balance,
          member_count:  pools.reduce((s, pl) => s + (pl.members || 0), 0),
          country_count: pools.length,
        })
      }
    }).finally(() => setLoading(false))
  }, [])

  /* Supabase Realtime — pool balances + new disaster events */
  useEffect(() => {
    const poolCh = supabase.channel('home-pools')
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'country_pools' },
        ({ new: n }) => setPools(prev => prev.map(p => p.country === n.country ? { ...p, ...n } : p)))
      .subscribe()

    const disCh = supabase.channel('home-disasters')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'disaster_events' },
        ({ new: n }) => setDisasters(prev => [n, ...prev]))
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'disaster_events' },
        ({ new: n }) => setDisasters(prev => prev.map(d => d.id === n.id ? { ...d, ...n } : d)))
      .subscribe()

    return () => { supabase.removeChannel(poolCh); supabase.removeChannel(disCh) }
  }, [])

  const activeDisasters = disasters.filter(d => ['EXECUTING','COMPLETED'].includes(d.status))

  return (
    <div className="bg-cream min-h-screen">

      {/* ── HERO ── */}
      <section className="pt-28 pb-20 px-6">
        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">

          {/* Copy */}
          <div>
            <p className="font-sans text-xs font-semibold uppercase tracking-widest text-clay mb-5">
              Community emergency funds · Asia
            </p>
            <h1 className="font-display text-soil mb-6" style={{ fontSize: 'clamp(2.2rem,5vw,3.6rem)', fontWeight: 700, lineHeight: 1.13 }}>
              The ant builds<br/>
              <em className="text-meadow">before the storm.</em><br/>
              The cricket waits.
            </h1>
            <p className="font-sans text-base text-bark leading-relaxed mb-8 max-w-md">
              When disaster strikes, aid takes <strong className="text-soil">72 hours</strong> to arrive.
              vigilAnt communities pre-commit contributions so funds are ready and release{' '}
              <strong className="text-soil">automatically</strong> the moment a verified disaster triggers.
            </p>
            <div className="flex flex-wrap gap-3">
              <a href="#causes"
                className="font-sans inline-flex items-center gap-2 px-6 py-3 rounded-full font-semibold text-sm bg-amber text-white shadow-sm transition-all hover:-translate-y-0.5">
                Browse causes →
              </a>
              <a href="#how-it-works"
                className="font-sans inline-flex items-center gap-2 px-6 py-3 rounded-full font-medium text-sm border border-meadow text-meadow transition-all hover:-translate-y-0.5">
                How it works
              </a>
            </div>
          </div>

          <img src={heroImg} alt="vigilAnt" className="w-full max-w-full mx-auto" />
        </div>
      </section>

      {/* ── GLOBAL RESERVE WIDGET ── */}
      <section className="px-6 pb-16">
        <div className="max-w-7xl mx-auto">
          <div className="rounded-2xl p-8 md:p-10 flex flex-col md:flex-row items-center justify-between gap-8"
               style={{ background: 'linear-gradient(135deg, #2C1810 0%, #4A2C1A 100%)' }}>
            <div>
              <p className="font-sans text-xs font-semibold uppercase tracking-widest text-clay mb-2">
                Global reserve
              </p>
              <h2 className="font-display font-bold text-cream" style={{ fontSize: 'clamp(2rem,4vw,3rem)' }}>
                <AnimatedCounter target={Math.floor(reserve.balance / 100)} />
              </h2>
              <p className="font-sans text-sm text-sage mt-2">
                Pre-committed by{' '}
                <strong className="text-harvest">{reserve.member_count}</strong> members across{' '}
                <strong className="text-harvest">{reserve.country_count}</strong> countries
              </p>
              <p className="font-sans text-xs text-cricket mt-1">
                Acts as emergency overflow for underfunded country pools
              </p>
            </div>
            <div className="flex flex-col items-center md:items-end gap-3">
              <div className="flex items-center gap-2 px-4 py-2 rounded-full"
                   style={{ background: 'rgba(74,124,89,0.2)', border: '1px solid rgba(74,124,89,0.3)' }}>
                <span className="w-2 h-2 rounded-full bg-meadow animate-pulse" />
                <span className="font-sans text-xs font-medium text-sage">Live · Interledger Open Payments</span>
              </div>
              <Link to="/transparency"
                className="font-sans text-xs font-semibold px-5 py-2 rounded-full transition-all hover:-translate-y-0.5"
                style={{ background: 'rgba(212,160,23,0.15)', color: '#E8C547', border: '1px solid rgba(212,160,23,0.3)' }}>
                View full audit log →
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* ── ACTIVE DISASTERS STRIP ── */}
      {activeDisasters.length > 0 && (
        <section className="px-6 pb-16">
          <div className="max-w-7xl mx-auto">
            <div className="flex items-center gap-2 mb-5">
              <span className="w-2.5 h-2.5 rounded-full bg-amber animate-pulse" />
              <p className="font-sans text-xs font-semibold uppercase tracking-widest text-clay">
                Recent disaster events
              </p>
            </div>
            <div className="flex gap-4 overflow-x-auto pb-3" style={{ scrollbarWidth: 'none' }}>
              {activeDisasters.map(d => <DisasterCard key={d.id} d={d} />)}
            </div>
            <p className="font-sans text-xs text-cricket mt-4">
              ⚡ All payouts execute automatically on verified trigger — no community approval required.
            </p>
          </div>
        </section>
      )}

      {/* ── COUNTRY CAUSES GRID ── */}
      <section id="causes" className="px-6 pb-20 bg-frost">
        <div className="max-w-7xl mx-auto py-16">
          <p className="font-sans text-xs font-semibold uppercase tracking-widest text-clay mb-3 text-center">
            Country pods
          </p>
          <h2 className="font-display font-bold text-soil text-center mb-3"
              style={{ fontSize: 'clamp(1.8rem,4vw,2.8rem)' }}>
            Choose where your<br/><em className="text-meadow">pre-commitment lands</em>
          </h2>
          <p className="font-sans text-sm text-bark text-center mb-12 max-w-lg mx-auto">
            Each country pod has its own reserve, governance rules, and registered NGO partners ready
            to receive funds the moment a verified disaster triggers.
          </p>

          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-5">
              {[1,2,3,4,5].map(i => (
                <div key={i} className="rounded-2xl bg-white h-64 animate-pulse" />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-5">
              {pools.map(p => <PoolCard key={p.country} pool={p} />)}
            </div>
          )}
        </div>
      </section>

      {/* ── HOW IT WORKS ── */}
      <section id="how-it-works" ref={howRef} className="bg-soil px-6 py-20 reveal">
        <div className="max-w-5xl mx-auto">
          <p className="font-sans text-xs font-semibold uppercase tracking-widest text-clay mb-3 text-center">
            How vigilAnt works
          </p>
          <h2 className="font-display font-bold text-cream text-center mb-16"
              style={{ fontSize: 'clamp(1.8rem,4vw,2.5rem)' }}>
            Three steps to <em className="text-harvest">instant relief</em>
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              {
                step: '01', icon: '🐜',
                title: 'Pre-commit',
                desc: 'Join your country\'s pod and pre-commit a contribution for 3, 6, or 12 months. Your community collectively governs the rules. If no disaster triggers, your contribution returns automatically.',
              },
              {
                step: '02', icon: '⚡',
                title: 'Trigger fires',
                desc: 'When a verified disaster API detects an event meeting your pod\'s threshold, the system confirms automatically. No manual approval delay — the trigger IS the release.',
              },
              {
                step: '03', icon: '🏥',
                title: 'NGO receives',
                desc: 'Funds transfer instantly via Interledger Open Payments to priority-ordered NGO partners. Every transfer is logged publicly. Underfunded NGOs are carried forward to the next cycle.',
              },
            ].map((s, i) => (
              <div key={i} className="flex flex-col gap-4 p-6 rounded-2xl"
                   style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}>
                <div className="flex items-center gap-3">
                  <span className="text-3xl">{s.icon}</span>
                  <span className="font-sans text-xs font-semibold text-clay">{s.step}</span>
                </div>
                <h3 className="font-sans font-semibold text-lg text-cream">{s.title}</h3>
                <p className="font-sans text-sm leading-relaxed text-cricket">{s.desc}</p>
              </div>
            ))}
          </div>

          <div className="mt-12 text-center">
            <Link to="/signup"
              className="font-sans inline-flex items-center gap-2 px-8 py-3.5 rounded-full font-semibold text-sm bg-amber text-white transition-all hover:-translate-y-0.5">
              Join a pod →
            </Link>
          </div>
        </div>
      </section>

      <Footer />
    </div>
  )
}
