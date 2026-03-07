import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase, getCurrentUser } from '../lib/supabase'

const TRUST_SIGNALS = [
  { icon: '🔒', title: 'Public address, private balance', desc: 'Your wallet address is a URL — like an email address for money. Your balance stays private.' },
  { icon: '🔑', title: 'You approve once', desc: 'GNAP authorisation is scoped to this app only. You control exactly what vigilAnt can access.' },
  { icon: '↩️', title: 'Returns automatically', desc: 'If no disaster triggers in your commitment window, contributions return to your wallet.' },
  { icon: '🌐', title: 'Any compatible wallet', desc: 'Works with any Open Payments-compatible wallet. No lock-in.' },
]

export default function Onboarding() {
  const navigate = useNavigate()
  const [displayName, setDisplayName] = useState('')
  const [walletAddress, setWalletAddress] = useState('')
  const [walletStatus, setWalletStatus] = useState(null) // null | 'verifying' | 'valid' | 'invalid'
  const [walletInfo, setWalletInfo] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const verifyWallet = async () => {
    if (!walletAddress.trim()) return
    setWalletStatus('verifying')
    setWalletInfo(null)

    const BASE = import.meta.env.VITE_API_URL || 'http://localhost:3000'
    try {
      const res = await fetch(`${BASE}/api/wallet/verify?url=${encodeURIComponent(walletAddress.trim())}`)
      const data = await res.json()
      if (data.valid) {
        setWalletStatus('valid')
        setWalletInfo(data)
      } else {
        setWalletStatus('invalid')
      }
    } catch {
      setWalletStatus('invalid')
    }
  }

  const handleComplete = async () => {
    if (!displayName.trim()) { setError('Please enter a display name'); return }
    if (walletStatus !== 'valid') { setError('Please verify your wallet address'); return }

    setLoading(true)
    setError('')

    const user = await getCurrentUser()
    if (!user) { navigate('/login'); return }

    const { error: updateError } = await supabase
      .from('profiles')
      .update({
        display_name: displayName.trim(),
        wallet_address: walletAddress.trim(),
        role: 'DONOR',
      })
      .eq('id', user.id)

    if (updateError) {
      setError(updateError.message)
      setLoading(false)
      return
    }

    navigate('/')
  }

  return (
    <div className="min-h-screen bg-[#FAF6EF] pt-16 flex">
      <link
        rel="stylesheet"
        href="https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,500;0,700;1,500&family=DM+Sans:wght@300;400;500;600&family=DM+Serif+Display:ital@0;1&display=swap"
      />

      {/* Left — Form */}
      <div className="flex-1 flex items-center justify-center px-6 py-16">
        <div className="w-full max-w-md">

          {/* Progress indicator */}
          <div className="flex items-center gap-2 mb-10">
            <div className="w-6 h-6 rounded-full bg-[#4A7C59] flex items-center justify-center">
              <span className="text-white text-xs">✓</span>
            </div>
            <div className="flex-1 h-0.5 bg-[#4A7C59]" />
            <div className="w-6 h-6 rounded-full bg-[#4A7C59] flex items-center justify-center">
              <span className="text-white text-xs">✓</span>
            </div>
            <div className="flex-1 h-0.5 bg-[#4A7C59]" />
            <div className="w-6 h-6 rounded-full bg-[#D4A017] flex items-center justify-center">
              <span className="text-white text-xs font-bold">3</span>
            </div>
          </div>

          <p className="text-xs font-['DM_Sans'] font-medium uppercase tracking-[0.15em] text-[#C4956A] mb-3">
            One last step
          </p>
          <h1 className="font-['Playfair_Display'] text-3xl font-bold text-[#2C1810] mb-2">
            Connect your <em className="text-[#4A7C59]">wallet</em>
          </h1>
          <p className="font-['DM_Sans'] text-[#5C3D2E] text-sm mb-8 leading-relaxed">
            Your wallet address is how vigilAnt sends and receives funds on your behalf — using the Interledger Open Payments standard.
          </p>

          <div className="space-y-5 mb-6">
            {/* Display name */}
            <div>
              <label className="block text-sm font-['DM_Sans'] font-medium text-[#2C1810] mb-2">
                Your name (shown to other pod members)
              </label>
              <input
                type="text"
                value={displayName}
                onChange={e => setDisplayName(e.target.value)}
                placeholder="e.g. Jia Wei"
                className="w-full px-4 py-3 rounded-xl border border-[rgba(44,24,16,0.15)] bg-white font-['DM_Sans'] text-[#2C1810] placeholder-[#8B9E8A] focus:outline-none focus:border-[#4A7C59] focus:ring-2 focus:ring-[#4A7C59]/20 transition-all"
              />
            </div>

            {/* Wallet address */}
            <div>
              <label className="block text-sm font-['DM_Sans'] font-medium text-[#2C1810] mb-2">
                Open Payments wallet address
              </label>
              <div className="flex gap-2">
                <input
                  type="url"
                  value={walletAddress}
                  onChange={e => { setWalletAddress(e.target.value); setWalletStatus(null) }}
                  placeholder="https://wallet.interledger-test.dev/yourname"
                  className={`flex-1 px-4 py-3 rounded-xl border bg-white font-['DM_Sans'] text-[#2C1810] placeholder-[#8B9E8A] focus:outline-none transition-all text-sm ${
                    walletStatus === 'valid'
                      ? 'border-[#4A7C59] focus:border-[#4A7C59]'
                      : walletStatus === 'invalid'
                      ? 'border-red-400 focus:border-red-400'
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
                      <span className="w-3 h-3 border border-[#4A7C59] border-t-transparent rounded-full animate-spin" />
                      Verifying
                    </span>
                  ) : 'Verify'}
                </button>
              </div>

              {/* Wallet status */}
              {walletStatus === 'valid' && walletInfo && (
                <div className="mt-2 px-3 py-2 rounded-lg bg-[#EEF5EF] border border-[#4A7C59]/30 flex items-center gap-2">
                  <span className="text-[#4A7C59]">✓</span>
                  <span className="text-sm font-['DM_Sans'] text-[#4A7C59]">
                    Verified — <span className="font-medium">{walletInfo.publicName}</span> · Asset: {walletInfo.assetCode}
                  </span>
                </div>
              )}
              {walletStatus === 'invalid' && (
                <div className="mt-2 px-3 py-2 rounded-lg bg-red-50 border border-red-200">
                  <span className="text-sm font-['DM_Sans'] text-red-700">
                    Not a valid Open Payments wallet address
                  </span>
                </div>
              )}

              <p className="mt-2 text-xs font-['DM_Sans'] text-[#8B9E8A]">
                Don't have a wallet?{' '}
                <a
                  href="https://wallet.interledger-test.dev"
                  target="_blank"
                  rel="noreferrer"
                  className="text-[#4A7C59] hover:underline"
                >
                  Get a free test wallet ↗
                </a>
              </p>
            </div>
          </div>

          {error && (
            <div className="mb-4 px-4 py-3 rounded-xl bg-red-50 border border-red-200">
              <p className="text-sm font-['DM_Sans'] text-red-700">{error}</p>
            </div>
          )}

          <button
            onClick={handleComplete}
            disabled={loading || walletStatus !== 'valid'}
            className="w-full py-3.5 rounded-full bg-[#4A7C59] text-white font-['DM_Sans'] font-semibold text-sm hover:bg-[#2C1810] transition-all hover:-translate-y-0.5 disabled:opacity-50 disabled:cursor-not-allowed disabled:transform-none"
          >
            {loading ? (
              <span className="flex items-center justify-center gap-2">
                <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                Setting up…
              </span>
            ) : (
              'Join the colony →'
            )}
          </button>
        </div>
      </div>

      {/* Right — trust signals */}
      <div className="hidden lg:flex w-96 bg-[#EEF5EF] flex-col justify-center px-12 py-16">
        <p className="font-['Playfair_Display'] text-xl font-bold text-[#2C1810] mb-8">
          Your wallet address is <em className="text-[#4A7C59]">not your bank.</em>
        </p>
        <div className="space-y-6">
          {TRUST_SIGNALS.map((s, i) => (
            <div key={i} className="flex items-start gap-4">
              <span className="text-xl flex-shrink-0 mt-0.5">{s.icon}</span>
              <div>
                <p className="font-['DM_Sans'] font-semibold text-[#2C1810] text-sm">{s.title}</p>
                <p className="font-['DM_Sans'] text-[#5C3D2E] text-xs mt-0.5 leading-relaxed">{s.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
