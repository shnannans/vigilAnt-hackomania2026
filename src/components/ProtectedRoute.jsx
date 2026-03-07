import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { getCurrentProfile } from '../lib/supabase'

// Usage:
// <ProtectedRoute allowedRoles={['DONOR']}><PageComponent /></ProtectedRoute>
// <ProtectedRoute allowedRoles={['NGO_ADMIN']}><NgoDashboard /></ProtectedRoute>
// <ProtectedRoute allowedRoles={['PLATFORM_ADMIN']}><AdminConfig /></ProtectedRoute>

export default function ProtectedRoute({ children, allowedRoles = [] }) {
  const [profile, setProfile] = useState(undefined) // undefined = loading
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    getCurrentProfile().then(p => {
      setProfile(p)
      setLoading(false)
    })
  }, [])

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAF6EF]">
        <div className="flex flex-col items-center gap-4">
          <div className="w-8 h-8 border-2 border-[#4A7C59] border-t-transparent rounded-full animate-spin" />
          <p className="text-[#5C3D2E] font-['DM_Sans']">Loading...</p>
        </div>
      </div>
    )
  }

  if (!profile) {
    return <Navigate to="/login" replace />
  }

  if (allowedRoles.length > 0 && !allowedRoles.includes(profile.role)) {
    // Redirect to appropriate home based on actual role
    if (profile.role === 'NGO_ADMIN') return <Navigate to="/ngo/dashboard" replace />
    if (profile.role === 'PLATFORM_ADMIN') return <Navigate to="/admin" replace />
    return <Navigate to="/" replace />
  }

  return children
}
