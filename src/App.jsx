import { BrowserRouter, Routes, Route } from 'react-router-dom'
import Navbar from './components/Navbar'
import ProtectedRoute from './components/ProtectedRoute'
import ContributionConfirmed from './pages/ContributionConfirmed'

import Home from './pages/Home'
import PoolDetail from './pages/PoolDetail'
import Transparency from './pages/Transparency'

// Person 2 pages
import Signup from './pages/Signup'
import Login from './pages/Login'
import Verify from './pages/Verify'
import Onboarding from './pages/Onboarding'
import NgoRegister from './pages/NgoRegister'
import NgoDashboard from './pages/NgoDashboard'
import AdminConfig from './pages/AdminConfig'

// Placeholder for routes Person 1 will build
const Placeholder = ({ name }) => (
  <div className="min-h-screen flex items-center justify-center bg-[#FAF6EF] pt-16">
    <p className="font-['DM_Sans'] text-[#5C3D2E] text-lg">{name} — Person 1 builds this</p>
  </div>
)

export default function App() {
  return (
    <BrowserRouter>
      <Navbar />
      <Routes>
        {/* Person 1 routes */}
        <Route path="/" element={<Home />} />
        <Route path="/pool/:country" element={<PoolDetail />} />
        <Route path="/transparency" element={<Transparency />} />
        <Route path="/how-it-works" element={<Placeholder name="How It Works" />} />

        {/* Person 2 — Auth (public) */}
        <Route path="/signup" element={<Signup />} />
        <Route path="/login" element={<Login />} />
        <Route path="/verify" element={<Verify />} />

        {/* Person 2 — Donor onboarding */}
        <Route
          path="/onboarding"
          element={
            <ProtectedRoute allowedRoles={['DONOR']}>
              <Onboarding />
            </ProtectedRoute>
          }
        />

        {/* Person 2 — NGO */}
        <Route path="/ngo/register" element={<NgoRegister />} />
        <Route
          path="/ngo/dashboard"
          element={
            <ProtectedRoute allowedRoles={['NGO_ADMIN']}>
              <NgoDashboard />
            </ProtectedRoute>
          }
        />

        {/* Person 2 — Admin */}
        <Route
          path="/admin"
          element={
            <ProtectedRoute allowedRoles={['PLATFORM_ADMIN']}>
              <AdminConfig />
            </ProtectedRoute>
          }
        />

        {/* Person 1 / Person 3 — post-GNAP callback */}
        <Route
          path="/contribution-confirmed"
          element={<ContributionConfirmed />}
        />

        {/* 404 */}
        <Route
          path="*"
          element={
            <div className="min-h-screen flex items-center justify-center bg-[#FAF6EF] pt-16">
              <div className="text-center">
                <p className="font-['Playfair_Display'] text-6xl text-[#2C1810] mb-4">404</p>
                <p className="font-['DM_Sans'] text-[#5C3D2E]">Page not found</p>
              </div>
            </div>
          }
        />
      </Routes>
    </BrowserRouter>
  )
}