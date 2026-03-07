import { useState, useRef, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'

async function getCurrentProfile() {
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null
  const { data } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  return data
}

export default function Verify() {
  const navigate = useNavigate()
  const [otp,      setOtp]      = useState(['', '', '', '', '', '', '', ''])  // 8 digits
  const [loading,  setLoading]  = useState(false)
  const [resending,setResending]= useState(false)
  const [error,    setError]    = useState('')
  const [resent,   setResent]   = useState(false)
  const inputRefs = useRef([])

  const email      = sessionStorage.getItem('pendingEmail') || ''
  const role       = sessionStorage.getItem('pendingRole')  || 'DONOR'
  const verifyType = sessionStorage.getItem('verifyType')   || 'signup'

  useEffect(() => {
    if (!email) navigate('/signup')
    inputRefs.current[0]?.focus()
  }, [])

  const handleOtpChange = (index, value) => {
    if (!/^\d*$/.test(value)) return
    const newOtp = [...otp]
    newOtp[index] = value.slice(-1)
    setOtp(newOtp)

    // Auto-advance
    if (value && index < 7) {
      inputRefs.current[index + 1]?.focus()
    }

    // Auto-submit on last digit
    if (value && index === 7) {
      const fullOtp = [...newOtp.slice(0, 7), value.slice(-1)].join('')
      if (fullOtp.length === 8) handleVerify(fullOtp)
    }
  }

  const handleKeyDown = (index, e) => {
    if (e.key === 'Backspace' && !otp[index] && index > 0) {
      inputRefs.current[index - 1]?.focus()
    }
  }

  const handlePaste = (e) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 8)
    if (pasted.length === 8) {
      setOtp(pasted.split(''))
      handleVerify(pasted)
    }
  }

  const handleVerify = async (code) => {
    const token = code || otp.join('')
    if (token.length !== 8) { setError('Enter the 8-digit code from your email'); return }

    setLoading(true)
    setError('')

    const { error: verifyError } = await supabase.auth.verifyOtp({
      email,
      token,
      type: verifyType === 'email' ? 'email' : 'signup',
    })

    if (verifyError) {
      setError('Invalid or expired code. Try resending.')
      setLoading(false)
      setOtp(['', '', '', '', '', '', '', ''])
      inputRefs.current[0]?.focus()
      return
    }

    // Clean up
    sessionStorage.removeItem('pendingEmail')
    sessionStorage.removeItem('pendingRole')
    sessionStorage.removeItem('verifyType')

    // Redirect based on role
    if (verifyType === 'signup') {
      if (role === 'NGO_ADMIN') navigate('/ngo/register')
      else navigate('/onboarding')
    } else {
      const profile = await getCurrentProfile()
      if (!profile) { navigate('/onboarding'); return }
      if (profile.role === 'NGO_ADMIN') navigate('/ngo/dashboard')
      else if (profile.role === 'PLATFORM_ADMIN') navigate('/admin')
      else navigate('/')
    }
  }

  const handleResend = async () => {
    setResending(true)
    setError('')
    await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: false } })
    setResent(true)
    setResending(false)
    setOtp(['', '', '', '', '', '', '', ''])
    inputRefs.current[0]?.focus()
    setTimeout(() => setResent(false), 5000)
  }

  return (
    <div className="min-h-screen bg-[#FAF6EF] pt-16 flex items-center justify-center px-6">
      <link
        rel="stylesheet"
        href="https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,500;0,700;1,500&family=DM+Sans:wght@300;400;500;600&family=DM+Serif+Display:ital@0;1&display=swap"
      />

      <div className="w-full max-w-md">
        {/* Icon */}
        <div className="w-16 h-16 rounded-2xl bg-[#EEF5EF] flex items-center justify-center text-3xl mb-8">
          ✉️
        </div>

        <p className="text-xs font-['DM_Sans'] font-medium uppercase tracking-[0.15em] text-[#C4956A] mb-3">
          Email verification (2FA)
        </p>
        <h1 className="font-['Playfair_Display'] text-3xl font-bold text-[#2C1810] mb-3">
          Check your email
        </h1>
        <p className="font-['DM_Sans'] text-[#5C3D2E] text-sm mb-10 leading-relaxed">
          We sent an 8-digit code to{' '}
          <span className="font-medium text-[#2C1810]">{email}</span>.
          <br />Enter it below to verify your identity.
        </p>

        {/* 8 OTP inputs */}
        <div className="flex gap-2 mb-6" onPaste={handlePaste}>
          {otp.map((digit, i) => (
            <input
              key={i}
              ref={el => (inputRefs.current[i] = el)}
              type="text"
              inputMode="numeric"
              maxLength={1}
              value={digit}
              onChange={e => handleOtpChange(i, e.target.value)}
              onKeyDown={e => handleKeyDown(i, e)}
              className={`w-12 h-14 text-center text-xl font-['DM_Sans'] font-semibold text-[#2C1810] rounded-xl border-2 bg-white focus:outline-none transition-all ${
                digit
                  ? 'border-[#4A7C59] bg-[#EEF5EF]'
                  : 'border-[rgba(44,24,16,0.15)] focus:border-[#4A7C59] focus:ring-2 focus:ring-[#4A7C59]/20'
              }`}
            />
          ))}
        </div>

        {/* Error */}
        {error && (
          <div className="mb-4 px-4 py-3 rounded-xl bg-red-50 border border-red-200">
            <p className="text-sm font-['DM_Sans'] text-red-700">{error}</p>
          </div>
        )}

        {/* Resent confirmation */}
        {resent && (
          <div className="mb-4 px-4 py-3 rounded-xl bg-[#EEF5EF] border border-[#4A7C59]/30">
            <p className="text-sm font-['DM_Sans'] text-[#4A7C59]">✓ New code sent — check your email</p>
          </div>
        )}

        {/* Verify button */}
        <button
          onClick={() => handleVerify()}
          disabled={loading || otp.join('').length !== 8}
          className="w-full py-3.5 rounded-full bg-[#D4A017] text-white font-['DM_Sans'] font-semibold text-sm hover:bg-[#E8C547] hover:text-[#2C1810] transition-all hover:-translate-y-0.5 disabled:opacity-50 disabled:cursor-not-allowed disabled:transform-none mb-4"
        >
          {loading ? (
            <span className="flex items-center justify-center gap-2">
              <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              Verifying…
            </span>
          ) : (
            'Verify code →'
          )}
        </button>

        {/* Resend */}
        <p className="text-center text-sm font-['DM_Sans'] text-[#5C3D2E]">
          Didn't receive a code?{' '}
          <button
            onClick={handleResend}
            disabled={resending}
            className="text-[#4A7C59] font-medium hover:underline disabled:opacity-50"
          >
            {resending ? 'Sending…' : 'Resend code'}
          </button>
        </p>
      </div>
    </div>
  )
}