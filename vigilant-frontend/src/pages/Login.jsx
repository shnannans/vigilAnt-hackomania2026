import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase, getCurrentProfile } from '../lib/supabase'

export default function Login() {
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleLogin = async () => {
    if (!email || !password) { setError('Email and password are required'); return }
    setLoading(true)
    setError('')

    const { error: loginError } = await supabase.auth.signInWithPassword({ email, password })

    if (loginError) {
      setError(loginError.message)
      setLoading(false)
      return
    }

    sessionStorage.setItem('pendingEmail', email)
    sessionStorage.setItem('verifyType', 'email')
    const { error: otpError } = await supabase.auth.signInWithOtp({ email })
    if (otpError) { await redirectByRole(); return }
    navigate('/verify')
    setLoading(false)
  }

  const redirectByRole = async () => {
    const profile = await getCurrentProfile()
    if (!profile) { navigate('/onboarding'); return }
    if (profile.role === 'NGO_ADMIN') navigate('/ngo/dashboard')
    else if (profile.role === 'PLATFORM_ADMIN') navigate('/admin')
    else navigate('/')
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
          <div className="mb-10">
            <p className="text-xs font-['DM_Sans'] font-medium uppercase tracking-[0.15em] text-[#C4956A] mb-3">
              Welcome back
            </p>
            <h1 className="font-['Playfair_Display'] text-4xl font-bold text-[#2C1810] leading-tight">
              The colony
              <br />
              <em className="text-[#4A7C59]">awaits you.</em>
            </h1>
          </div>

          <div className="space-y-4 mb-6">
            <div>
              <label className="block text-sm font-['DM_Sans'] font-medium text-[#2C1810] mb-2">
                Email address
              </label>
              <input
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleLogin()}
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
                onKeyDown={e => e.key === 'Enter' && handleLogin()}
                placeholder="Your password"
                className="w-full px-4 py-3 rounded-xl border border-[rgba(44,24,16,0.15)] bg-white font-['DM_Sans'] text-[#2C1810] placeholder-[#8B9E8A] focus:outline-none focus:border-[#4A7C59] focus:ring-2 focus:ring-[#4A7C59]/20 transition-all"
              />
            </div>
          </div>

          {error && (
            <div className="mb-4 px-4 py-3 rounded-xl bg-red-50 border border-red-200">
              <p className="text-sm font-['DM_Sans'] text-red-700">{error}</p>
            </div>
          )}

          <button
            onClick={handleLogin}
            disabled={loading}
            className="w-full py-3.5 rounded-full bg-[#D4A017] text-white font-['DM_Sans'] font-semibold text-sm hover:bg-[#E8C547] hover:text-[#2C1810] transition-all hover:-translate-y-0.5 disabled:opacity-50 disabled:cursor-not-allowed disabled:transform-none"
          >
            {loading ? (
              <span className="flex items-center justify-center gap-2">
                <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                Signing in…
              </span>
            ) : (
              'Sign in →'
            )}
          </button>

          <p className="mt-6 text-center text-sm font-['DM_Sans'] text-[#5C3D2E]">
            Don't have an account?{' '}
            <Link to="/signup" className="text-[#4A7C59] font-medium hover:underline">
              Sign up
            </Link>
          </p>
        </div>
      </div>

      {/* Right — decorative */}
      <div className="hidden lg:flex w-96 bg-[#EEF5EF] flex-col justify-center items-center px-12 py-16">
        <div className="text-center">
          <div className="text-8xl mb-6">🐜</div>
          <p className="font-['Playfair_Display'] text-xl font-bold text-[#2C1810] mb-3">
            The ant prepared
            <br />
            <em className="text-[#4A7C59]">all summer long.</em>
          </p>
          <p className="font-['DM_Sans'] text-[#5C3D2E] text-sm leading-relaxed">
            Your community pool keeps growing, watching,
            and waiting — ready for when it's needed most.
          </p>
        </div>
      </div>
    </div>
  )
}
