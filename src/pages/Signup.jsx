import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'

const TRUST_SIGNALS = [
  { icon: '🔒', text: 'Email-verified access — no passwords shared' },
  { icon: '🔑', text: 'GNAP authorisation — you control what vigilAnt can access' },
  { icon: '↩️', text: 'Funds return automatically if no disaster triggers' },
  { icon: '🌐', text: 'Works with any Open Payments-compatible wallet' },
]

export default function Signup() {
  const navigate = useNavigate()
  const [role, setRole] = useState(null) // 'DONOR' | 'NGO_ADMIN'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleSignup = async () => {
    if (!role) { setError('Please select how you want to use vigilAnt'); return }
    if (!email || !password) { setError('Email and password are required'); return }
    if (password.length < 8) { setError('Password must be at least 8 characters'); return }

    setLoading(true)
    setError('')

    const { error: signupError } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { role }, // stored in raw_user_meta_data, used by DB trigger
        emailRedirectTo: `${window.location.origin}/verify`,
      },
    })

    if (signupError) {
      setError(signupError.message)
      setLoading(false)
      return
    }

    // Store email + role in sessionStorage for the verify page
    sessionStorage.setItem('pendingEmail', email)
    sessionStorage.setItem('pendingRole', role)
    navigate('/verify')
  }

  return (
    <div className="min-h-screen bg-[#FAF6EF] pt-16 flex">
      {/* Google Fonts */}
      <link
        rel="stylesheet"
        href="https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,500;0,700;1,500&family=DM+Sans:wght@300;400;500;600&family=DM+Serif+Display:ital@0;1&display=swap"
      />

      {/* Left — Form */}
      <div className="flex-1 flex items-center justify-center px-6 py-16">
        <div className="w-full max-w-md">
          {/* Header */}
          <div className="mb-10">
            <p className="text-xs font-['DM_Sans'] font-medium uppercase tracking-[0.15em] text-[#C4956A] mb-3">
              Join vigilAnt
            </p>
            <h1 className="font-['Playfair_Display'] text-4xl font-bold text-[#2C1810] leading-tight">
              Store your grain.
              <br />
              <em className="text-[#4A7C59]">Be the ant.</em>
            </h1>
          </div>

          {/* Role selector */}
          <div className="mb-8">
            <p className="text-sm font-['DM_Sans'] font-medium text-[#2C1810] mb-3">
              I want to…
            </p>
            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={() => setRole('DONOR')}
                className={`p-4 rounded-2xl border-2 text-left transition-all ${
                  role === 'DONOR'
                    ? 'border-[#4A7C59] bg-[#EEF5EF]'
                    : 'border-[rgba(44,24,16,0.12)] bg-white hover:border-[#4A7C59]'
                }`}
              >
                <div className="text-2xl mb-2">🐜</div>
                <p className="font-['DM_Sans'] font-semibold text-[#2C1810] text-sm">
                  Contribute to a pool
                </p>
                <p className="font-['DM_Sans'] text-[#5C3D2E] text-xs mt-1">
                  Donate and vote on disaster response
                </p>
              </button>

              <button
                onClick={() => setRole('NGO_ADMIN')}
                className={`p-4 rounded-2xl border-2 text-left transition-all ${
                  role === 'NGO_ADMIN'
                    ? 'border-[#4A7C59] bg-[#EEF5EF]'
                    : 'border-[rgba(44,24,16,0.12)] bg-white hover:border-[#4A7C59]'
                }`}
              >
                <div className="text-2xl mb-2">🏢</div>
                <p className="font-['DM_Sans'] font-semibold text-[#2C1810] text-sm">
                  Represent an NGO
                </p>
                <p className="font-['DM_Sans'] text-[#5C3D2E] text-xs mt-1">
                  Register and receive disaster funds
                </p>
              </button>
            </div>
          </div>

          {/* Fields */}
          <div className="space-y-4 mb-6">
            <div>
              <label className="block text-sm font-['DM_Sans'] font-medium text-[#2C1810] mb-2">
                Email address
              </label>
              <input
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-4 py-3 rounded-xl border border-[rgba(44,24,16,0.15)] bg-white font-['DM_Sans'] text-[#2C1810] placeholder-[#8B9E8A] focus:outline-none focus:border-[#4A7C59] focus:ring-2 focus:ring-[#4A7C59]/20 transition-all"
              />
            </div>
            <div>
              <label className="block text-sm font-['DM_Sans'] font-medium text-[#2C1810] mb-2">
                Password
              </label>
              <input
                type="password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="Minimum 8 characters"
                className="w-full px-4 py-3 rounded-xl border border-[rgba(44,24,16,0.15)] bg-white font-['DM_Sans'] text-[#2C1810] placeholder-[#8B9E8A] focus:outline-none focus:border-[#4A7C59] focus:ring-2 focus:ring-[#4A7C59]/20 transition-all"
              />
            </div>
          </div>

          {/* Error */}
          {error && (
            <div className="mb-4 px-4 py-3 rounded-xl bg-red-50 border border-red-200">
              <p className="text-sm font-['DM_Sans'] text-red-700">{error}</p>
            </div>
          )}

          {/* CTA */}
          <button
            onClick={handleSignup}
            disabled={loading}
            className="w-full py-3.5 rounded-full bg-[#D4A017] text-white font-['DM_Sans'] font-semibold text-sm hover:bg-[#E8C547] hover:text-[#2C1810] transition-all hover:-translate-y-0.5 disabled:opacity-50 disabled:cursor-not-allowed disabled:transform-none"
          >
            {loading ? (
              <span className="flex items-center justify-center gap-2">
                <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                Creating account…
              </span>
            ) : (
              'Create account →'
            )}
          </button>

          <p className="mt-6 text-center text-sm font-['DM_Sans'] text-[#5C3D2E]">
            Already have an account?{' '}
            <Link to="/login" className="text-[#4A7C59] font-medium hover:underline">
              Log in
            </Link>
          </p>
        </div>
      </div>

      {/* Right — Trust signals */}
      <div className="hidden lg:flex w-96 bg-[#2C1810] flex-col justify-center px-12 py-16">
        <p className="font-['Playfair_Display'] text-2xl font-bold text-white mb-2">
          Why vigilAnt?
        </p>
        <p className="font-['DM_Sans'] text-[#8B9E8A] text-sm mb-10">
          Community-governed disaster funds for Southeast Asia.
        </p>
        <div className="space-y-6">
          {TRUST_SIGNALS.map((s, i) => (
            <div key={i} className="flex items-start gap-4">
              <span className="text-2xl flex-shrink-0">{s.icon}</span>
              <p className="font-['DM_Sans'] text-[#EEF5EF] text-sm leading-relaxed">{s.text}</p>
            </div>
          ))}
        </div>
        <div className="mt-12 pt-8 border-t border-[rgba(255,255,255,0.1)]">
          <p className="font-['DM_Sans'] text-[#8B9E8A] text-xs">
            Powered by Interledger Open Payments · GNAP authorisation
          </p>
        </div>
      </div>
    </div>
  )
}
