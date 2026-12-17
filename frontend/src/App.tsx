import { useState } from 'react'
import { Route, Routes, useLocation } from 'react-router-dom'
import { ProtectedRoute, Sidebar, Topbar } from './components'
import { Dashboard } from './pages/Dashboard'
import { Login } from './pages/Login'
import { Register } from './pages/Register'
import { ProjectDetail } from './pages/ProjectDetail'
import { Projects } from './pages/Projects'
import { Profile } from './pages/Profile'
import { Settings } from './pages/Settings'
import { Students } from './pages/Students'
import { StudentProfile } from './pages/StudentProfile'
import { NotFound } from './pages/NotFound'
import { DemoDaysAdmin } from './pages/DemoDaysAdmin'
import { DemoDayBoard } from './pages/DemoDayBoard'
import { DemoDayLike } from './pages/DemoDayLike'
import { DemoDayJudge } from './pages/DemoDayJudge'
import { DemoDayEditor } from './pages/DemoDayEditor'
import { DemoDayResults } from './pages/DemoDayResults'
import { DemoDayPodium } from './pages/DemoDayPodium'
import './App.css'

export default function App() {
  return (
    <Routes>
      {/* Viewers land here from the QR code on their phones: no sidebar or top bar. */}
      <Route path="/demo-day/:id/like" element={<DemoDayLike />} />
      {/* Judges score from their own phones or laptops: no app chrome, Russian interface. */}
      <Route path="/demo-day/:id/jury" element={<DemoDayJudge />} />
      <Route path="/demo-day/:id/jury/:presenterId" element={<DemoDayJudge />} />
      {/* Projector reveal: full screen, no app chrome. */}
      <Route
        path="/demo-day/:id/podium"
        element={
          <ProtectedRoute roles={['admin']}>
            <DemoDayPodium />
          </ProtectedRoute>
        }
      />
      <Route path="*" element={<AppShell />} />
    </Routes>
  )
}

function AppShell() {
  const location = useLocation()
  const [search, setSearch] = useState('')
  const isDashboard = location.pathname === '/'

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Перейти к содержимому</a>
      <Sidebar />
      <div className="app-shell__main">
        <Topbar search={isDashboard ? search : undefined} onSearchChange={isDashboard ? setSearch : undefined} />
        <main id="main-content" className="app-shell__content" tabIndex={-1}>
          <Routes>
            <Route path="/" element={<Dashboard search={search} />} />
            <Route path="/projects/:id" element={<ProjectDetail />} />
            {/* Share links; api/share.ts adds preview meta tags for this path. */}
            <Route path="/p/:id" element={<ProjectDetail />} />
            <Route path="/students/:id" element={<StudentProfile />} />
            <Route path="/demo-day" element={<DemoDayBoard />} />
            <Route path="/demo-day/:id" element={<DemoDayBoard />} />
            <Route path="/demo-day/:id/results" element={<DemoDayResults />} />
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route
              path="/profile"
              element={
                <ProtectedRoute roles={['student']}>
                  <Profile />
                </ProtectedRoute>
              }
            />
            <Route
              path="/projects"
              element={
                <ProtectedRoute roles={['admin']}>
                  <Projects />
                </ProtectedRoute>
              }
            />
            <Route
              path="/students"
              element={
                <ProtectedRoute roles={['admin']}>
                  <Students />
                </ProtectedRoute>
              }
            />
            <Route
              path="/settings"
              element={
                <ProtectedRoute roles={['admin']}>
                  <Settings />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/demo-days"
              element={
                <ProtectedRoute roles={['admin']}>
                  <DemoDaysAdmin />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/demo-days/:id"
              element={
                <ProtectedRoute roles={['admin']}>
                  <DemoDayEditor />
                </ProtectedRoute>
              }
            />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </main>
      </div>
    </div>
  )
}
