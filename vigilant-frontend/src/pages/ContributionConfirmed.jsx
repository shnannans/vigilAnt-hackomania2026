import { Link, useSearchParams } from 'react-router-dom'
import Footer from '../components/Footer'

export default function ContributionConfirmed() {
  const [params] = useSearchParams()
  const country   = params.get('country')   || 'JP'
  const amount    = params.get('amount')    || '10.00'
  const frequency = params.get('frequency') || 'ONE_TIME'
  const window_mo = params.get('window')    || '6'

  const flags = { JP:'🇯🇵', TH:'🇹🇭', PH:'🇵🇭', ID:'🇮🇩', MY:'🇲🇾' }
  const names  = { JP:'Japan', TH:'Thailand', PH:'Philippines', ID:'Indonesia', MY:'Malaysia' }

  const cancelled = parseFloat(amount) === 0

  if (cancelled) return (
    <div className="bg-cream min-h-screen flex items-center justify-center px-6">
      <div className="bg-white rounded-2xl p-10 max-w-md w-full text-center"
           style={{ boxShadow: '0 4px 32px rgba(44,24,16,0.12)' }}>
        <div className="w-16 h-16 rounded-full bg-frost flex items-center justify-center mx-auto mb-5">
          <span className="text-3xl">↩</span>
        </div>
        <p className="font-sans text-xs font-semibold uppercase tracking-widest text-clay mb-2">
          Contribution cancelled
        </p>
        <h2 className="font-display font-bold text-soil mb-3" style={{ fontSize: '1.8rem' }}>
          No funds were moved.
        </h2>
        <p className="font-sans text-sm text-bark mb-8">
          You declined the payment in your wallet. Your pod is still open — come back anytime to pre-commit a pledge.
        </p>
        <div className="flex gap-3">
          <Link to={`/pool/${country.toLowerCase()}`}
            className="flex-1 font-sans py-3 rounded-full text-sm font-semibold border border-soil/15 text-bark text-center transition-all hover:-translate-y-0.5">
            Try again →
          </Link>
          <Link to="/"
            className="flex-1 font-sans py-3 rounded-full text-sm font-semibold bg-meadow text-white text-center transition-all hover:-translate-y-0.5">
            Back home
          </Link>
        </div>
      </div>
    </div>
  )

  return (
    <div className="bg-cream min-h-screen">
      <section className="pt-28 pb-20 px-6 flex flex-col items-center">
        <div className="max-w-md w-full">

          <div className="bg-white rounded-2xl p-8 border border-soil/5 text-center"
               style={{ boxShadow: '0 4px 32px rgba(44,24,16,0.12)' }}>

            <div className="w-16 h-16 rounded-full bg-frost flex items-center justify-center mx-auto mb-5">
              <span className="text-3xl">🐜</span>
            </div>

            <p className="font-sans text-xs font-semibold uppercase tracking-widest text-clay mb-2">
              Impact receipt
            </p>
            <h1 className="font-display font-bold text-soil mb-2" style={{ fontSize: '1.8rem' }}>
              You joined the swarm.
            </h1>
            <p className="font-sans text-sm text-bark mb-6">
              Your pre-committed pledge is now part of the{' '}
              <strong className="text-soil">{flags[country]} {names[country]}</strong> pod.
            </p>

            <div className="bg-frost rounded-xl p-5 text-left mb-6">
              {[
                { label: 'Amount',            value: `$${amount} USD` },
                { label: 'Frequency',         value: frequency === 'MONTHLY' ? 'Monthly' : 'One-time' },
                { label: 'Commitment window', value: `${window_mo} months` },
                { label: 'Pod',               value: `${flags[country]} ${names[country]} Emergency Fund` },
                { label: 'Status',            value: '✓ Confirmed' },
              ].map(({ label, value }) => (
                <div key={label} className="flex justify-between items-center py-2.5 border-b border-soil/8 last:border-0">
                  <span className="font-sans text-xs text-cricket">{label}</span>
                  <span className="font-sans text-sm font-semibold text-soil">{value}</span>
                </div>
              ))}
            </div>

            <div className="bg-meadow/10 rounded-xl px-4 py-3 mb-6 text-left">
              <p className="font-sans text-xs text-meadow font-medium">
                ↩ If no disaster triggers in {window_mo} months, your contribution returns automatically via Interledger Open Payments.
              </p>
            </div>

            <p className="font-sans text-xs text-cricket mb-6">
              🔒 Processed via Interledger Open Payments · GNAP · Publicly logged
            </p>

            <div className="flex flex-col sm:flex-row gap-3">
              <Link to={`/pool/${country.toLowerCase()}`}
                className="font-sans flex-1 text-center py-2.5 rounded-full text-sm font-semibold border border-meadow text-meadow transition-all hover:-translate-y-0.5">
                View pod →
              </Link>
              <Link to="/transparency"
                className="font-sans flex-1 text-center py-2.5 rounded-full text-sm font-semibold bg-amber text-white transition-all hover:-translate-y-0.5">
                Audit log →
              </Link>
            </div>
          </div>
        </div>
      </section>
      <Footer />
    </div>
  )
}