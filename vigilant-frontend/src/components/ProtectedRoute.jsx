import { useEffect, useState } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { supabase } from '../lib/supabase'

export default function ProtectedRoute({ children, requiredRole }) {
  const [status, setStatus] = useState('loading') // 'loading' | 'ok' | 'unverified' | 'unauthed' | 'forbidden'
  const location = useLocation()

  useEffect(() => {
    const check = async () => {
      const { data: { user } } = await supabase.auth.getUser()

      if (!user) {
        setStatus('unauthed')
        return
      }

      // Block users who haven't confirmed their email (2FA gate)
      if (!user.email_confirmed_at) {
        setStatus('unverified')
        return
      }

      if (!requiredRole) {
        setStatus('ok')
        return
      }

      // Check role if required
      const { data: profile } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .single()

      if (!profile || profile.role !== requiredRole) {
        setStatus('forbidden')
        return
      }

      setStatus('ok')
    }

    check()
  }, [requiredRole])

  if (status === 'loading') return (
    <div className="min-h-screen flex items-center justify-center bg-[#FAF6EF]">
      <div className="w-8 h-8 border-2 border-[#4A7C59] border-t-transparent rounded-full animate-spin" />
    </div>
  )

  if (status === 'unauthed') return (
    <Navigate to="/login" state={{ from: location.pathname }} replace />
  )

  if (status === 'unverified') return (
    <Navigate to="/verify" replace />
  )

  if (status === 'forbidden') return (
    <Navigate to="/" replace />
  )

  return children
}