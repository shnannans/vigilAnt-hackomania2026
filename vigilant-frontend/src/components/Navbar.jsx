import { useState, useEffect } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { supabase, getCurrentProfile } from '../lib/supabase'
import logo from '../assets/vigilAnt Logo.png'

export default function Navbar() {
  const [profile, setProfile] = useState(null)
  const [scrolled, setScrolled] = useState(false)
  const location = useLocation()
  const navigate = useNavigate()

  useEffect(() => {
    getCurrentProfile().then(setProfile)
    const { data: listener } = supabase.auth.onAuthStateChange(() => {
      getCurrentProfile().then(setProfile)
    })
    return () => listener.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 10)
    window.addEventListener('scroll', handleScroll)
    return () => window.removeEventListener('scroll', handleScroll)
  }, [])

  const handleSignOut = async () => {
    await supabase.auth.signOut()
    setProfile(null)
    navigate('/')
  }

  const isActive = (path) => location.pathname === path

  return (
    <nav
      className="fixed top-0 left-0 right-0 z-50 transition-all duration-300"
      style={{
        background: scrolled ? 'rgba(250,246,239,0.92)' : 'rgba(250,246,239,0.75)',
        backdropFilter: 'blur(16px)',
        borderBottom: '1px solid rgba(44,24,16,0.08)',
      }}
    >
      <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
        {/* Logo */}
        <Link to="/" className="flex items-center gap-2">
            <img src={logo} alt="vigilAnt" className="h-20 w-auto" />
        </Link>

        {/* Links */}
        <div className="hidden md:flex items-center gap-8">
          <Link
            to="/"
            className={`text-sm font-['DM_Sans'] font-medium transition-colors ${
              isActive('/') ? 'text-[#4A7C59]' : 'text-[#5C3D2E] hover:text-[#2C1810]'
            }`}
          >
            Browse Causes
          </Link>
          <Link
            to="/transparency"
            className={`text-sm font-['DM_Sans'] font-medium transition-colors ${
              isActive('/transparency') ? 'text-[#4A7C59]' : 'text-[#5C3D2E] hover:text-[#2C1810]'
            }`}
          >
            Transparency
          </Link>

          {profile?.role === 'PLATFORM_ADMIN' && (
            <Link
              to="/admin"
              className={`text-sm font-['DM_Sans'] font-medium transition-colors ${
                isActive('/admin') ? 'text-[#4A7C59]' : 'text-[#5C3D2E] hover:text-[#2C1810]'
              }`}
            >
              Admin
            </Link>
          )}

          {profile?.role === 'NGO_ADMIN' && (
            <Link
              to="/ngo/dashboard"
              className={`text-sm font-['DM_Sans'] font-medium transition-colors ${
                isActive('/ngo/dashboard') ? 'text-[#4A7C59]' : 'text-[#5C3D2E] hover:text-[#2C1810]'
              }`}
            >
              NGO Dashboard
            </Link>
          )}
        </div>

        {/* Auth CTA */}
        <div className="flex items-center gap-3">
          {profile ? (
            <div className="flex items-center gap-3">
              <span className="text-sm font-['DM_Sans'] text-[#5C3D2E]">
                {profile.display_name || profile.email?.split('@')[0]}
              </span>
              <button
                onClick={handleSignOut}
                className="text-sm font-['DM_Sans'] font-medium text-[#5C3D2E] hover:text-[#2C1810] transition-colors"
              >
                Sign out
              </button>
            </div>
          ) : (
            <>
              <Link
                to="/login"
                className="text-sm font-['DM_Sans'] font-medium text-[#5C3D2E] hover:text-[#2C1810] transition-colors"
              >
                Log in
              </Link>
              <Link
                to="/signup"
                className="text-sm font-['DM_Sans'] font-semibold bg-[#D4A017] text-white px-5 py-2 rounded-full hover:bg-[#E8C547] hover:text-[#2C1810] transition-all hover:-translate-y-0.5"
              >
                Get started →
              </Link>
            </>
          )}
        </div>
      </div>
    </nav>
  )
}
