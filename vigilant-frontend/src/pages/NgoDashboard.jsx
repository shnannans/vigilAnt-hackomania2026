import { useState, useEffect } from 'react'
import { supabase, getCurrentUser } from '../lib/supabase'

function truncateAddress(addr, chars = 20) {
  if (!addr) return '—'
  return addr.length > chars ? addr.slice(0, chars) + '…' : addr
}

function formatAmount(baseUnits, assetCode = 'USD', scale = 2) {
  const amount = baseUnits / Math.pow(10, scale)
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: assetCode }).format(amount)
}

function StatusBadge({ status }) {
  const styles = {
    PENDING: 'bg-amber-100 text-amber-800',
    COMPLETED: 'bg-[#EEF5EF] text-[#4A7C59]',
    FAILED: 'bg-red-100 text-red-800',
  }
  return (
    <span className={`px-2.5 py-1 rounded-full text-xs font-['DM_Sans'] font-semibold ${styles[status] || styles.PENDING}`}>
      {status}
    </span>
  )
}

function SeverityBadge({ severity }) {
  const styles = {
    RED: 'bg-red-100 text-red-800',
    ORANGE: 'bg-orange-100 text-orange-800',
    GREEN: 'bg-green-100 text-green-800',
  }
  return (
    <span className={`px-2.5 py-1 rounded-full text-xs font-['DM_Sans'] font-semibold ${styles[severity] || styles.ORANGE}`}>
      {severity}
    </span>
  )
}

const COUNTRY_FLAGS = { TH: '🇹🇭', JP: '🇯🇵', PH: '🇵🇭', ID: '🇮🇩', MY: '🇲🇾' }

export default function NgoDashboard() {
  const [ngo, setNgo] = useState(null)
  const [disbursements, setDisbursements] = useState([])
  const [assignedPools, setAssignedPools] = useState([])
  const [activeDisasters, setActiveDisasters] = useState([])
  const [loading, setLoading] = useState(true)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    loadDashboard()

    // Realtime: disbursements update when payment completes
    const channel = supabase
      .channel('ngo-disbursements')
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'disbursements' },
        payload => {
          setDisbursements(prev =>
            prev.map(d => d.id === payload.new.id ? payload.new : d)
          )
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [])

  const loadDashboard = async () => {
    const user = await getCurrentUser()
    if (!user) return

    // Get NGO profile
    const { data: ngoData } = await supabase
      .from('ngos')
      .select('*')
      .eq('contact_email', user.email)
      .single()

    if (!ngoData) { setLoading(false); return }
    setNgo(ngoData)

    // Get disbursements
    const { data: disbData } = await supabase
      .from('disbursements')
      .select('*, disaster_events(name, event_type, country, severity), country_pools(country_name)')
      .eq('ngo_id', ngoData.id)
      .order('created_at', { ascending: false })

    setDisbursements(disbData || [])

    // Get assigned pools
    const { data: poolData } = await supabase
      .from('pool_ngos')
      .select('*, country_pools(*)')
      .eq('ngo_id', ngoData.id)
      .eq('active', true)

    setAssignedPools(poolData || [])

    // Get active disasters in assigned countries
    const countries = (poolData || []).map(p => p.country_pools?.country).filter(Boolean)
    if (countries.length > 0) {
      const { data: disasterData } = await supabase
        .from('disaster_events')
        .select('*')
        .in('country', countries)
        .in('status', ['EXECUTING', 'PENDING_CONFIRMATION', 'COMPLETED'])
        .order('created_at', { ascending: false })
        .limit(5)

      setActiveDisasters(disasterData || [])
    }

    setLoading(false)
  }

  const copyToClipboard = (text) => {
    navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const totalReceived = disbursements
    .filter(d => d.status === 'COMPLETED')
    .reduce((sum, d) => sum + (d.amount || 0), 0)

  const pendingAmount = disbursements
    .filter(d => d.status === 'PENDING')
    .reduce((sum, d) => sum + (d.amount || 0), 0)

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAF6EF]">
        <div className="w-8 h-8 border-2 border-[#4A7C59] border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  if (!ngo) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAF6EF] pt-16 px-6">
        <div className="text-center">
          <p className="font-['DM_Sans'] text-[#5C3D2E] mb-4">No NGO profile found for this account.</p>
          <a href="/ngo/register" className="text-[#4A7C59] font-medium hover:underline">Register your organisation →</a>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#FAF6EF] pt-16">
      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,500;0,700;1,500&family=DM+Sans:wght@300;400;500;600&family=DM+Serif+Display:ital@0;1&display=swap" />

      {/* Header */}
      <div className="bg-[#2C1810] text-white pt-10 pb-8 px-6">
        <div className="max-w-6xl mx-auto">
          <div className="flex items-start justify-between flex-wrap gap-4 mb-8">
            <div>
              <p className="text-xs font-['DM_Sans'] uppercase tracking-[0.15em] text-[#C4956A] mb-2">NGO Dashboard</p>
              <h1 className="font-['Playfair_Display'] text-3xl font-bold mb-2">
                {ngo.name}
              </h1>
              <div className="flex items-center gap-3 flex-wrap">
                <span className="text-sm font-['DM_Sans'] text-[#8B9E8A]">
                  {truncateAddress(ngo.wallet_address, 40)}
                </span>
                <button
                  onClick={() => copyToClipboard(ngo.wallet_address)}
                  className="text-xs font-['DM_Sans'] text-[#4A7C59] hover:text-[#7A9E7E] transition-colors"
                >
                  {copied ? '✓ Copied' : 'Copy address'}
                </button>
                {ngo.verified ? (
                  <span className="px-2.5 py-1 rounded-full bg-[#4A7C59]/30 text-[#7A9E7E] text-xs font-['DM_Sans'] font-semibold">
                    ✓ Verified
                  </span>
                ) : (
                  <span className="px-2.5 py-1 rounded-full bg-amber-900/40 text-amber-400 text-xs font-['DM_Sans'] font-semibold">
                    ⏳ Pending verification
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Stats */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[
              { label: 'Total Received', value: formatAmount(totalReceived) },
              { label: 'Pending Disbursements', value: formatAmount(pendingAmount) },
              { label: 'Active Disasters', value: activeDisasters.length },
              { label: 'Pools Assigned', value: assignedPools.length },
            ].map((s, i) => (
              <div key={i} className="bg-[rgba(255,255,255,0.07)] rounded-2xl px-5 py-4">
                <p className="text-xs font-['DM_Sans'] text-[#8B9E8A] mb-1">{s.label}</p>
                <p className="font-['Playfair_Display'] text-2xl font-bold text-white">{s.value}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-6 py-10 space-y-10">

        {/* Active disasters — payout status (no voting) */}
        {activeDisasters.length > 0 && (
          <section>
            <p className="text-xs font-['DM_Sans'] font-medium uppercase tracking-[0.15em] text-[#C4956A] mb-4">
              Active Disasters in Your Region
            </p>
            <div className="grid gap-4 md:grid-cols-2">
              {activeDisasters.map(event => {
                const statusConfig = {
                  PENDING_CONFIRMATION: { label: 'Awaiting admin confirmation', color: 'bg-amber-100 text-amber-800', icon: '⏳' },
                  EXECUTING:            { label: 'Payout executing…',           color: 'bg-blue-100 text-blue-800',   icon: '⚡' },
                  COMPLETED:            { label: 'Payout completed ✓',          color: 'bg-[#EEF5EF] text-[#4A7C59]', icon: '✓'  },
                }
                const s = statusConfig[event.status] || statusConfig.PENDING_CONFIRMATION
                return (
                  <div key={event.id} className="bg-white rounded-2xl border border-[rgba(44,24,16,0.08)] p-6">
                    <div className="flex items-start justify-between mb-3">
                      <div>
                        <p className="font-['DM_Sans'] font-semibold text-[#2C1810]">{event.name}</p>
                        <p className="text-sm font-['DM_Sans'] text-[#5C3D2E] mt-0.5">
                          {COUNTRY_FLAGS[event.country]} {event.country}
                        </p>
                      </div>
                      <SeverityBadge severity={event.severity} />
                    </div>
                    <div className={`mt-3 px-3 py-2 rounded-xl flex items-center gap-2 ${s.color}`}>
                      <span>{s.icon}</span>
                      <span className="text-xs font-['DM_Sans'] font-semibold">{s.label}</span>
                    </div>
                    {event.status === 'EXECUTING' && (
                      <p className="text-xs font-['DM_Sans'] text-[#8B9E8A] mt-2 italic">
                        Funds transfer automatically — no action required from your organisation.
                      </p>
                    )}
                  </div>
                )
              })}
            </div>
          </section>
        )}

        {/* Carried-forward disbursements */}
        {disbursements.filter(d => d.payout_status === 'CARRIED_FORWARD').length > 0 && (
          <section>
            <p className="text-xs font-['DM_Sans'] font-medium uppercase tracking-[0.15em] text-[#C4956A] mb-2">
              Carried Forward — Priority Next Cycle
            </p>
            <p className="text-sm font-['DM_Sans'] text-[#5C3D2E] mb-4">
              The pool had insufficient funds to meet your minimum for these events.
              Your organisation will be first priority in the next payout.
            </p>
            <div className="grid gap-4 md:grid-cols-2">
              {disbursements.filter(d => d.payout_status === 'CARRIED_FORWARD').map(d => (
                <div key={d.id} className="bg-white rounded-2xl border-2 border-[#C4956A]/30 p-6">
                  <div className="flex items-start justify-between mb-3">
                    <div>
                      <p className="font-['DM_Sans'] font-semibold text-[#2C1810]">
                        {d.disaster_events?.name || 'Disaster event'}
                      </p>
                      <p className="text-sm font-['DM_Sans'] text-[#5C3D2E]">
                        {COUNTRY_FLAGS[d.disaster_events?.country]} {d.country_pools?.country_name}
                      </p>
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-[#C4956A]/15 text-[#C4956A] text-xs font-['DM_Sans'] font-semibold">
                      Carried forward
                    </span>
                  </div>
                  <p className="text-sm font-['DM_Sans'] text-[#5C3D2E]">
                    Minimum required:{' '}
                    <span className="font-semibold text-[#2C1810]">
                      {formatAmount(d.minimum_required || 0)}
                    </span>
                  </p>
                  <p className="text-xs font-['DM_Sans'] text-[#8B9E8A] mt-1">
                    Pool lacked sufficient funds for this payout — you are first priority in the next cycle.
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Pending disbursements */}
        <section>
          <p className="text-xs font-['DM_Sans'] font-medium uppercase tracking-[0.15em] text-[#C4956A] mb-4">
            Pending Disbursements
          </p>
          {disbursements.filter(d => d.payout_status === 'PENDING').length === 0 ? (
            <div className="bg-white rounded-2xl border border-[rgba(44,24,16,0.08)] p-8 text-center">
              <p className="font-['DM_Sans'] text-[#8B9E8A]">No pending disbursements</p>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {disbursements.filter(d => d.payout_status === 'PENDING').map(d => (
                <div key={d.id} className="bg-white rounded-2xl border border-[rgba(44,24,16,0.08)] p-6">
                  <div className="flex items-start justify-between mb-4">
                    <div>
                      <p className="font-['DM_Sans'] font-semibold text-[#2C1810]">
                        {d.disaster_events?.name || 'Disaster event'}
                      </p>
                      <p className="text-sm font-['DM_Sans'] text-[#5C3D2E]">
                        {COUNTRY_FLAGS[d.disaster_events?.country]} {d.country_pools?.country_name}
                      </p>
                    </div>
                    <StatusBadge status={d.payout_status} />
                  </div>
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-2xl font-['Playfair_Display'] font-bold text-[#2C1810]">
                        {formatAmount(d.amount || 0)}
                      </p>
                      {d.split_percentage && (
                        <p className="text-xs font-['DM_Sans'] text-[#8B9E8A]">
                          {d.split_percentage}% of pool payout
                        </p>
                      )}
                    </div>
                    <div className="text-right">
                      <p className="text-xs font-['DM_Sans'] text-[#8B9E8A]">OP Payment ID</p>
                      <p className="text-xs font-['DM_Sans'] text-[#5C3D2E] italic">Processing…</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Disbursement history */}
        <section>
          <p className="text-xs font-['DM_Sans'] font-medium uppercase tracking-[0.15em] text-[#C4956A] mb-4">
            Disbursement History
          </p>
          <div className="bg-white rounded-2xl border border-[rgba(44,24,16,0.08)] overflow-hidden">
            {disbursements.filter(d => d.payout_status === 'COMPLETED').length === 0 ? (
              <div className="p-8 text-center">
                <p className="font-['DM_Sans'] text-[#8B9E8A]">No completed disbursements yet</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-[rgba(44,24,16,0.06)]">
                      {['Date', 'Disaster Event', 'Country', 'Amount', 'OP Payment ID', 'Status'].map(h => (
                        <th key={h} className="px-6 py-4 text-left text-xs font-['DM_Sans'] font-semibold uppercase tracking-[0.08em] text-[#8B9E8A]">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {disbursements.filter(d => d.payout_status === 'COMPLETED').map((d, i) => (
                      <tr key={d.id} className={`border-b border-[rgba(44,24,16,0.04)] ${i % 2 === 0 ? '' : 'bg-[#FAF6EF]'}`}>
                        <td className="px-6 py-4 text-sm font-['DM_Sans'] text-[#5C3D2E]">
                          {new Date(d.completed_at || d.created_at).toLocaleDateString()}
                        </td>
                        <td className="px-6 py-4 text-sm font-['DM_Sans'] font-medium text-[#2C1810]">
                          {d.disaster_events?.name || '—'}
                        </td>
                        <td className="px-6 py-4 text-sm font-['DM_Sans'] text-[#5C3D2E]">
                          {COUNTRY_FLAGS[d.disaster_events?.country]} {d.country_pools?.country_name}
                        </td>
                        <td className="px-6 py-4 text-sm font-['DM_Sans'] font-semibold text-[#2C1810]">
                          {formatAmount(d.amount || 0)}
                        </td>
                        <td className="px-6 py-4">
                          {d.op_outgoing_payment_id ? (
                            <div className="flex items-center gap-2">
                              <code className="text-xs font-mono text-[#5C3D2E] bg-[#EEF5EF] px-2 py-1 rounded">
                                {d.op_outgoing_payment_id.slice(0, 12)}…
                              </code>
                              <button
                                onClick={() => copyToClipboard(d.op_outgoing_payment_id)}
                                className="text-[#4A7C59] text-xs hover:underline"
                              >
                                Copy
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs font-['DM_Sans'] text-[#8B9E8A]">—</span>
                          )}
                        </td>
                        <td className="px-6 py-4">
                          <StatusBadge status={d.payout_status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>

        {/* Assigned pools */}
        <section>
          <p className="text-xs font-['DM_Sans'] font-medium uppercase tracking-[0.15em] text-[#C4956A] mb-4">
            Assigned Pools
          </p>
          {assignedPools.length === 0 ? (
            <div className="bg-white rounded-2xl border border-[rgba(44,24,16,0.08)] p-8 text-center">
              <p className="font-['DM_Sans'] text-[#8B9E8A]">
                {ngo.verified
                  ? 'No pools assigned yet — a platform admin will assign you to relevant country pools.'
                  : 'Pools will be assigned after your organisation is verified.'}
              </p>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-3">
              {assignedPools.map(p => (
                <div key={p.id} className="bg-white rounded-2xl border border-[rgba(44,24,16,0.08)] p-5">
                  <div className="flex items-center gap-2 mb-3">
                    <span className="text-2xl">{COUNTRY_FLAGS[p.country_pools?.country]}</span>
                    <p className="font-['DM_Sans'] font-semibold text-[#2C1810]">
                      {p.country_pools?.country_name}
                    </p>
                  </div>
                  <div className="space-y-1.5 text-sm font-['DM_Sans'] text-[#5C3D2E]">
                    {p.disaster_type && (
                      <p>Covers: <span className="font-medium text-[#2C1810]">{p.disaster_type}</span></p>
                    )}
                    {p.split_percentage && (
                      <p>Split: <span className="font-medium text-[#2C1810]">{p.split_percentage}%</span></p>
                    )}
                    <p>Pool reserve:{' '}
                      <span className="font-medium text-[#2C1810]">
                        {formatAmount(p.country_pools?.reserve_amount || 0)}
                      </span>
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
