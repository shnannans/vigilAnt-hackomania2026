import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase, getCurrentUser } from '../lib/supabase'

const COUNTRIES = [
  { code: 'JP', name: 'Japan', flag: '🇯🇵' },
  { code: 'TH', name: 'Thailand', flag: '🇹🇭' },
  { code: 'PH', name: 'Philippines', flag: '🇵🇭' },
  { code: 'ID', name: 'Indonesia', flag: '🇮🇩' },
  { code: 'MY', name: 'Malaysia', flag: '🇲🇾' },
]

const DISASTER_TYPES = [
  { id: 'FLOOD', label: 'Flood', icon: '🌊' },
  { id: 'EARTHQUAKE', label: 'Earthquake', icon: '🌏' },
  { id: 'TYPHOON', label: 'Typhoon', icon: '🌀' },
  { id: 'WILDFIRE', label: 'Wildfire', icon: '🔥' },
]

const TIMELINE = [
  { label: 'Registration submitted', done: false, active: true },
  { label: 'Under review by vigilAnt team', done: false, active: false },
  { label: 'Organisation verified', done: false, active: false },
  { label: 'Ready to receive funds', done: false, active: false },
]

export default function NgoRegister() {
  const navigate = useNavigate()
  const [submitted, setSubmitted] = useState(false)

  const [orgName, setOrgName] = useState('')
  const [country, setCountry] = useState('')
  const [contactEmail, setContactEmail] = useState('')
  const [walletAddress, setWalletAddress] = useState('')
  const [walletStatus, setWalletStatus] = useState(null)
  const [walletInfo, setWalletInfo] = useState(null)
  const [disasterTypes, setDisasterTypes] = useState([])
  const [disasterConfigs, setDisasterConfigs] = useState({})
  // { 'FLOOD': { minimum: '', target: '', notes: '' }, ... }
  const [fileName, setFileName] = useState('')

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const toggleDisasterType = (id) => {
    setDisasterTypes(prev =>
      prev.includes(id) ? prev.filter(d => d !== id) : [...prev, id]
    )
  }

  const verifyWallet = async () => {
    if (!walletAddress.trim()) return
    setWalletStatus('verifying')
    const BASE = import.meta.env.VITE_API_URL || 'http://localhost:3000'
    try {
      const res = await fetch(`${BASE}/api/wallet/verify?url=${encodeURIComponent(walletAddress.trim())}`)
      const data = await res.json()
      if (data.valid) { setWalletStatus('valid'); setWalletInfo(data) }
      else setWalletStatus('invalid')
    } catch {
      setWalletStatus('invalid')
    }
  }

  const handleSubmit = async () => {
    if (!orgName.trim()) { setError('Organisation name is required'); return }
    if (!country) { setError('Please select a country'); return }
    if (!contactEmail.trim()) { setError('Contact email is required'); return }
    if (walletStatus !== 'valid') { setError('Please verify your wallet address'); return }
    if (disasterTypes.length === 0) { setError('Select at least one disaster type'); return }

    setLoading(true)
    setError('')

    const user = await getCurrentUser()

    // Update profile role
    if (user) {
      await supabase.from('profiles').update({ role: 'NGO_ADMIN', display_name: orgName }).eq('id', user.id)
    }

    const { data: ngoData, error: ngoError } = await supabase.from('ngos').insert({
      name: orgName.trim(),
      wallet_address: walletAddress.trim(),
      country,
      contact_email: contactEmail.trim(),
      verified: false,
    }).select().single()

    if (ngoError) {
      setError(ngoError.message)
      setLoading(false)
      return
    }

    // Save per-disaster-type configurations
    for (const type of disasterTypes) {
      const cfg = disasterConfigs[type] || {}
      await supabase.from('ngo_disaster_configs').insert({
        ngo_id: ngoData.id,
        disaster_type: type,
        minimum_amount: cfg.minimum ? Math.round(parseFloat(cfg.minimum) * 100) : 0,
        target_amount: cfg.target ? Math.round(parseFloat(cfg.target) * 100) : null,
        priority_order: 99, // admin sets final priority after verification
        notes: cfg.notes || null,
      })
    }

    // Link NGO to the country pool so it appears in the payout queue after verification
    const { data: pool } = await supabase
      .from('country_pools')
      .select('id')
      .eq('country', country)
      .single()

    if (pool && disasterTypes.length > 0) {
      const poolNgoRows = disasterTypes.map(type => ({
        pool_id: pool.id,
        ngo_id: ngoData.id,
        disaster_type: type,
        active: true,
      }))
      await supabase
        .from('pool_ngos')
        .upsert(poolNgoRows, { onConflict: 'pool_id,ngo_id,disaster_type', ignoreDuplicates: true })
    }

    setSubmitted(true)
    setLoading(false)
  }

  // Success state
  if (submitted) {
    return (
      <div className="min-h-screen bg-[#FAF6EF] pt-16 flex items-center justify-center px-6">
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,500;0,700;1,500&family=DM+Sans:wght@300;400;500;600&family=DM+Serif+Display:ital@0;1&display=swap" />
        <div className="w-full max-w-md">
          <div className="bg-white rounded-3xl border border-[rgba(44,24,16,0.08)] shadow-lg p-10 text-center">
            <div className="text-5xl mb-6">🐜</div>
            <h2 className="font-['Playfair_Display'] text-2xl font-bold text-[#2C1810] mb-3">
              Registration submitted
            </h2>
            <p className="font-['DM_Sans'] text-[#5C3D2E] text-sm mb-8 leading-relaxed">
              Your organisation is under review. You'll receive an email once verified by the vigilAnt team.
            </p>

            {/* Timeline */}
            <div className="text-left space-y-0 mb-8">
              {[
                { label: 'Registration submitted', done: true },
                { label: 'Under review by vigilAnt team', done: false, active: true },
                { label: 'Organisation verified', done: false },
                { label: 'Ready to receive funds', done: false },
              ].map((step, i, arr) => (
                <div key={i} className="flex items-start gap-3">
                  <div className="flex flex-col items-center">
                    <div className={`w-5 h-5 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5 ${
                      step.done ? 'bg-[#4A7C59]' : step.active ? 'bg-[#D4A017]' : 'bg-[rgba(44,24,16,0.1)]'
                    }`}>
                      {step.done && <span className="text-white text-xs">✓</span>}
                      {step.active && <span className="w-2 h-2 bg-white rounded-full animate-pulse" />}
                    </div>
                    {i < arr.length - 1 && (
                      <div className={`w-0.5 h-6 mt-1 ${step.done ? 'bg-[#4A7C59]' : 'bg-[rgba(44,24,16,0.1)]'}`} />
                    )}
                  </div>
                  <p className={`text-sm font-['DM_Sans'] pt-0.5 ${
                    step.done ? 'text-[#4A7C59] font-medium' : step.active ? 'text-[#D4A017] font-medium' : 'text-[#8B9E8A]'
                  }`}>
                    {step.label}
                  </p>
                </div>
              ))}
            </div>

            <button
              onClick={() => navigate('/')}
              className="w-full py-3 rounded-full bg-[#EEF5EF] text-[#4A7C59] font-['DM_Sans'] font-semibold text-sm hover:bg-[#4A7C59] hover:text-white transition-all"
            >
              Browse causes while you wait
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#FAF6EF] pt-16 pb-16">
      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,500;0,700;1,500&family=DM+Sans:wght@300;400;500;600&family=DM+Serif+Display:ital@0;1&display=swap" />

      <div className="max-w-2xl mx-auto px-6 pt-12">
        <p className="text-xs font-['DM_Sans'] font-medium uppercase tracking-[0.15em] text-[#C4956A] mb-3">
          NGO Registration
        </p>
        <h1 className="font-['Playfair_Display'] text-4xl font-bold text-[#2C1810] mb-2">
          Register your <em className="text-[#4A7C59]">organisation</em>
        </h1>
        <p className="font-['DM_Sans'] text-[#5C3D2E] text-sm mb-10 leading-relaxed">
          Once verified, your organisation will receive automatic fund transfers when a disaster triggers in your country.
        </p>

        <div className="bg-white rounded-3xl border border-[rgba(44,24,16,0.08)] shadow-sm p-8 space-y-6">

          {/* Org name */}
          <div>
            <label className="block text-sm font-['DM_Sans'] font-medium text-[#2C1810] mb-2">
              Organisation name
            </label>
            <input
              type="text"
              value={orgName}
              onChange={e => setOrgName(e.target.value)}
              placeholder="e.g. Red Cross Japan"
              className="w-full px-4 py-3 rounded-xl border border-[rgba(44,24,16,0.15)] font-['DM_Sans'] text-[#2C1810] placeholder-[#8B9E8A] focus:outline-none focus:border-[#4A7C59] focus:ring-2 focus:ring-[#4A7C59]/20 transition-all"
            />
          </div>

          {/* Country */}
          <div>
            <label className="block text-sm font-['DM_Sans'] font-medium text-[#2C1810] mb-2">
              Country of operation
            </label>
            <div className="grid grid-cols-5 gap-2">
              {COUNTRIES.map(c => (
                <button
                  key={c.code}
                  onClick={() => setCountry(c.code)}
                  className={`p-3 rounded-xl border-2 text-center transition-all ${
                    country === c.code
                      ? 'border-[#4A7C59] bg-[#EEF5EF]'
                      : 'border-[rgba(44,24,16,0.12)] hover:border-[#4A7C59]'
                  }`}
                >
                  <div className="text-2xl mb-1">{c.flag}</div>
                  <div className="text-xs font-['DM_Sans'] font-medium text-[#2C1810]">{c.name}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Contact email */}
          <div>
            <label className="block text-sm font-['DM_Sans'] font-medium text-[#2C1810] mb-2">
              Contact email
            </label>
            <input
              type="email"
              value={contactEmail}
              onChange={e => setContactEmail(e.target.value)}
              placeholder="contact@yourorg.org"
              className="w-full px-4 py-3 rounded-xl border border-[rgba(44,24,16,0.15)] font-['DM_Sans'] text-[#2C1810] placeholder-[#8B9E8A] focus:outline-none focus:border-[#4A7C59] focus:ring-2 focus:ring-[#4A7C59]/20 transition-all"
            />
          </div>

          {/* Wallet address */}
          <div>
            <label className="block text-sm font-['DM_Sans'] font-medium text-[#2C1810] mb-2">
              Open Payments wallet address
            </label>
            <p className="text-xs font-['DM_Sans'] text-[#8B9E8A] mb-2">
              This is where disaster funds will be sent automatically when a trigger fires.
            </p>
            <div className="flex gap-2">
              <input
                type="url"
                value={walletAddress}
                onChange={e => { setWalletAddress(e.target.value); setWalletStatus(null) }}
                placeholder="https://wallet.interledger-test.dev/your-org"
                className={`flex-1 px-4 py-3 rounded-xl border font-['DM_Sans'] text-[#2C1810] placeholder-[#8B9E8A] focus:outline-none transition-all text-sm ${
                  walletStatus === 'valid' ? 'border-[#4A7C59]'
                  : walletStatus === 'invalid' ? 'border-red-400'
                  : 'border-[rgba(44,24,16,0.15)] focus:border-[#4A7C59] focus:ring-2 focus:ring-[#4A7C59]/20'
                }`}
              />
              <button
                onClick={verifyWallet}
                disabled={!walletAddress.trim() || walletStatus === 'verifying'}
                className="px-4 py-3 rounded-xl bg-[#EEF5EF] text-[#4A7C59] font-['DM_Sans'] font-semibold text-sm hover:bg-[#4A7C59] hover:text-white transition-all disabled:opacity-50 whitespace-nowrap"
              >
                {walletStatus === 'verifying' ? (
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-3 border border-current border-t-transparent rounded-full animate-spin" />
                    Verifying
                  </span>
                ) : 'Verify'}
              </button>
            </div>
            {walletStatus === 'valid' && walletInfo && (
              <div className="mt-2 px-3 py-2 rounded-lg bg-[#EEF5EF] border border-[#4A7C59]/30 flex items-center gap-2">
                <span className="text-[#4A7C59]">✓</span>
                <span className="text-sm font-['DM_Sans'] text-[#4A7C59]">
                  Verified — <span className="font-medium">{walletInfo.publicName}</span> · {walletInfo.assetCode}
                </span>
              </div>
            )}
            {walletStatus === 'invalid' && (
              <div className="mt-2 px-3 py-2 rounded-lg bg-red-50 border border-red-200">
                <span className="text-sm font-['DM_Sans'] text-red-700">Not a valid Open Payments wallet address</span>
              </div>
            )}
          </div>

          {/* Disaster types */}
          <div>
            <label className="block text-sm font-['DM_Sans'] font-medium text-[#2C1810] mb-2">
              Disaster types covered
            </label>
            <div className="grid grid-cols-4 gap-2">
              {DISASTER_TYPES.map(d => (
                <button
                  key={d.id}
                  onClick={() => toggleDisasterType(d.id)}
                  className={`p-3 rounded-xl border-2 text-center transition-all ${
                    disasterTypes.includes(d.id)
                      ? 'border-[#4A7C59] bg-[#EEF5EF]'
                      : 'border-[rgba(44,24,16,0.12)] hover:border-[#4A7C59]'
                  }`}
                >
                  <div className="text-2xl mb-1">{d.icon}</div>
                  <div className="text-xs font-['DM_Sans'] font-medium text-[#2C1810]">{d.label}</div>
                </button>
              ))}
            </div>

            {/* Per-disaster-type configuration — shown when types are selected */}
            {disasterTypes.length > 0 && (
              <div className="mt-4 space-y-3">
                <p className="text-xs font-['DM_Sans'] font-medium text-[#5C3D2E]">
                  Set minimum and target funding amounts per disaster type.
                  The system won't send funds below your minimum — it ensures you can actually run an operation.
                </p>
                {disasterTypes.map(type => {
                  const d = DISASTER_TYPES.find(dt => dt.id === type)
                  const cfg = disasterConfigs[type] || {}
                  return (
                    <div key={type} className="p-4 rounded-xl border border-[rgba(44,24,16,0.12)] bg-[#EEF5EF]">
                      <p className="font-['DM_Sans'] font-semibold text-sm text-[#2C1810] mb-3">
                        {d?.icon} {d?.label} configuration
                      </p>
                      <div className="grid grid-cols-2 gap-3 mb-3">
                        <div>
                          <label className="block text-xs font-['DM_Sans'] font-medium text-[#5C3D2E] mb-1">
                            Minimum to operate ($) <span className="text-red-500">*</span>
                          </label>
                          <input
                            type="number" min="0" placeholder="e.g. 500"
                            value={cfg.minimum || ''}
                            onChange={e => setDisasterConfigs(p => ({ ...p, [type]: { ...p[type], minimum: e.target.value } }))}
                            className="w-full px-3 py-2 rounded-xl border border-[rgba(44,24,16,0.15)] bg-white font-['DM_Sans'] text-sm text-[#2C1810] placeholder-[#8B9E8A] focus:outline-none focus:border-[#4A7C59] transition-all"
                          />
                          <p className="text-xs text-[#8B9E8A] mt-1">Below this, do not send funds</p>
                        </div>
                        <div>
                          <label className="block text-xs font-['DM_Sans'] font-medium text-[#5C3D2E] mb-1">
                            Ideal target ($) <span className="text-[#8B9E8A] font-normal">(optional)</span>
                          </label>
                          <input
                            type="number" min="0" placeholder="e.g. 2000"
                            value={cfg.target || ''}
                            onChange={e => setDisasterConfigs(p => ({ ...p, [type]: { ...p[type], target: e.target.value } }))}
                            className="w-full px-3 py-2 rounded-xl border border-[rgba(44,24,16,0.15)] bg-white font-['DM_Sans'] text-sm text-[#2C1810] placeholder-[#8B9E8A] focus:outline-none focus:border-[#4A7C59] transition-all"
                          />
                          <p className="text-xs text-[#8B9E8A] mt-1">Cap — remainder stays in pool</p>
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-['DM_Sans'] font-medium text-[#5C3D2E] mb-1">
                          Notes for admin
                        </label>
                        <input
                          type="text"
                          placeholder={`e.g. ${d?.label} logistics require min $500 for relief kits and transport`}
                          value={cfg.notes || ''}
                          onChange={e => setDisasterConfigs(p => ({ ...p, [type]: { ...p[type], notes: e.target.value } }))}
                          className="w-full px-3 py-2 rounded-xl border border-[rgba(44,24,16,0.15)] bg-white font-['DM_Sans'] text-sm text-[#2C1810] placeholder-[#8B9E8A] focus:outline-none focus:border-[#4A7C59] transition-all"
                        />
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          {/* Document upload (mock) */}
          <div>
            <label className="block text-sm font-['DM_Sans'] font-medium text-[#2C1810] mb-2">
              Verification documents <span className="text-[#8B9E8A] font-normal">(optional)</span>
            </label>
            <label className="flex items-center gap-3 px-4 py-3 rounded-xl border-2 border-dashed border-[rgba(44,24,16,0.2)] cursor-pointer hover:border-[#4A7C59] transition-all">
              <span className="text-xl">📎</span>
              <span className="font-['DM_Sans'] text-sm text-[#5C3D2E]">
                {fileName || 'Upload registration certificate or similar'}
              </span>
              <input
                type="file"
                className="hidden"
                onChange={e => setFileName(e.target.files[0]?.name || '')}
              />
            </label>
          </div>

          {/* Error */}
          {error && (
            <div className="px-4 py-3 rounded-xl bg-red-50 border border-red-200">
              <p className="text-sm font-['DM_Sans'] text-red-700">{error}</p>
            </div>
          )}

          {/* Submit */}
          <button
            onClick={handleSubmit}
            disabled={loading}
            className="w-full py-3.5 rounded-full bg-[#D4A017] text-white font-['DM_Sans'] font-semibold text-sm hover:bg-[#E8C547] hover:text-[#2C1810] transition-all hover:-translate-y-0.5 disabled:opacity-50 disabled:cursor-not-allowed disabled:transform-none"
          >
            {loading ? (
              <span className="flex items-center justify-center gap-2">
                <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                Submitting…
              </span>
            ) : (
              'Submit for review →'
            )}
          </button>
        </div>
      </div>
    </div>
  )
}
