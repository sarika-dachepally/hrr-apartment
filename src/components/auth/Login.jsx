import { useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import toast from 'react-hot-toast'

export default function Login() {
  const { login } = useAuth()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e) {
    e.preventDefault()
    if (!username || !password) return toast.error('Enter username and password')
    setLoading(true)
    try {
      await login(username.trim(), password)
    } catch {
      toast.error('Invalid credentials. Contact President if you forgot your password.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="login-logo">
          <div className="logo-circle">HRR</div>
          <h1>Hare Ram Residency</h1>
          <p>Resident Management Portal</p>
        </div>
        <form onSubmit={handleSubmit} className="login-form">
          <div className="field">
            <label>Username</label>
            <input
              type="text"
              placeholder="e.g. HRR101"
              value={username}
              onChange={e => setUsername(e.target.value.toUpperCase())}
              autoComplete="username"
            />
            <span className="hint">Format: HRR + Flat No (HRR101 to HRR512)</span>
          </div>
          <div className="field">
            <label>Password</label>
            <input
              type="password"
              placeholder="Enter your password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              autoComplete="current-password"
            />
          </div>
          <button type="submit" className="btn-primary btn-full" disabled={loading}>
            {loading ? 'Signing in...' : 'Sign In'}
          </button>
          <p className="forgot-hint">Forgot password? Contact your President or Treasurer.</p>
        </form>
      </div>
    </div>
  )
}
