import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import toast from 'react-hot-toast'

const ownerNav = [
  { path: '/dashboard', icon: '🏠', label: 'Dashboard' },
  { path: '/maintenance', icon: '💳', label: 'My Payments' },
  { path: '/events', icon: '🎉', label: 'Events' },
  { path: '/balance', icon: '📊', label: 'Balance & Expenses' },
]

const adminNav = [
  { path: '/dashboard', icon: '🏠', label: 'Dashboard' },
  { path: '/maintenance', icon: '💳', label: 'Maintenance' },
  { path: '/expenses', icon: '💰', label: 'Expenses' },
  { path: '/events', icon: '🎉', label: 'Events' },
  { path: '/flats', icon: '🏢', label: 'Flats & Residents' },
  { path: '/admin', icon: '⚙️', label: 'Admin' },
]

export default function Layout({ children }) {
  const { flatData, userRole, isAdmin, logout } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [sidebarOpen, setSidebarOpen] = useState(false)

  const nav = isAdmin ? adminNav : ownerNav

  async function handleLogout() {
    await logout()
    navigate('/login')
    toast.success('Logged out')
  }

  return (
    <div className="app-layout">
      {/* Mobile overlay */}
      {sidebarOpen && <div className="sidebar-overlay" onClick={() => setSidebarOpen(false)} />}

      {/* Sidebar */}
      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="sidebar-header">
          <div className="sidebar-logo">HRR</div>
          <div className="sidebar-title">
            <div className="sidebar-name">{flatData?.resident_name || 'Resident'}</div>
            <div className="sidebar-flat">
              {flatData?.flat_no && `Flat ${flatData.flat_no}`}
              {' · '}
              <span className={`role-tag ${userRole}`}>{userRole}</span>
            </div>
          </div>
        </div>

        <nav className="sidebar-nav">
          {nav.map(item => (
            <Link
              key={item.path}
              to={item.path}
              className={`nav-item ${location.pathname === item.path ? 'active' : ''}`}
              onClick={() => setSidebarOpen(false)}
            >
              <span className="nav-icon">{item.icon}</span>
              <span>{item.label}</span>
            </Link>
          ))}
        </nav>

        <button className="sidebar-logout" onClick={handleLogout}>
          🚪 Logout
        </button>
      </aside>

      {/* Main content */}
      <div className="main-content">
        <header className="topbar">
          <button className="menu-btn" onClick={() => setSidebarOpen(!sidebarOpen)}>☰</button>
          <div className="topbar-title">HRR Apartments</div>
          <div className="topbar-user">Flat {flatData?.flat_no}</div>
        </header>
        <main className="page-content">
          {children}
        </main>
      </div>
    </div>
  )
}
