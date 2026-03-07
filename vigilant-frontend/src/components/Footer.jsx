import { Link, useNavigate } from 'react-router-dom'
import logo from '../assets/vigilAnt Logo.png'

export default function Footer() {
  const navigate = useNavigate()

  const scrollToCauses = (e) => {
    e.preventDefault()
    const el = document.getElementById('causes')
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' })
    } else {
      // Not on home page — navigate there then scroll
      navigate('/')
      setTimeout(() => {
        document.getElementById('causes')?.scrollIntoView({ behavior: 'smooth' })
      }, 300)
    }
  }

  const platformLinks = [
    { label: 'Browse Pods',  onClick: scrollToCauses, to: null },
    { label: 'Transparency', to: '/transparency' },
    { label: 'For NGOs',     to: '/ngo/register' },
  ]

  return (
    <footer className="bg-soil text-cream">
      <div className="max-w-7xl mx-auto px-6 py-14 grid grid-cols-1 md:grid-cols-4 gap-10">

        {/* Brand */}
        <div className="md:col-span-2">
          <div className="flex items-center gap-2 mb-4">
            <img src={logo} alt="vigilAnt" className="h-20 w-auto" />
          </div>
          <p className="font-sans text-sm text-clay leading-relaxed max-w-xs">
            Swarm for good. Community-governed emergency funds for Asia, built on Interledger Open Payments.
          </p>
          <p className="font-sans text-xs text-sage mt-4">
            Powered by Interledger Open Payments · GNAP authorisation
          </p>
        </div>

        {/* Platform links */}
        <div>
          <p className="font-sans text-xs font-semibold uppercase tracking-widest text-clay mb-4">Platform</p>
          <div className="flex flex-col gap-2.5">
            {platformLinks.map(({ label, to, onClick }) =>
              onClick ? (
                <a key={label} href="#causes" onClick={onClick}
                  className="font-sans text-sm text-cricket hover:text-cream transition-colors cursor-pointer">
                  {label}
                </a>
              ) : (
                <Link key={label} to={to}
                  className="font-sans text-sm text-cricket hover:text-cream transition-colors">
                  {label}
                </Link>
              )
            )}
          </div>
        </div>

        {/* Country pod links */}
        <div>
          <p className="font-sans text-xs font-semibold uppercase tracking-widest text-clay mb-4">Country Pods</p>
          <div className="flex flex-col gap-2.5">
            {[
              ['🇯🇵', 'Japan',       'jp'],
              ['🇹🇭', 'Thailand',    'th'],
              ['🇵🇭', 'Philippines', 'ph'],
              ['🇮🇩', 'Indonesia',   'id'],
              ['🇲🇾', 'Malaysia',    'my'],
            ].map(([flag, name, code]) => (
              <Link key={code} to={`/pool/${code}`}
                className="font-sans text-sm text-cricket hover:text-cream transition-colors">
                {flag} {name}
              </Link>
            ))}
          </div>
        </div>

      </div>

      <div className="max-w-7xl mx-auto px-6 py-5 border-t border-cream/10 flex flex-col md:flex-row items-center justify-between gap-3">
        <p className="font-sans text-xs text-cricket">© 2026 vigilAnt. Built at HackOMania 2026.</p>
        <p className="font-sans text-xs text-cricket">
          Every transaction is public.{' '}
          <Link to="/transparency" className="underline text-sage hover:text-cream transition-colors">
            View audit log →
          </Link>
        </p>
      </div>
    </footer>
  )
}