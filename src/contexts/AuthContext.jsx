import { createContext, useContext, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

const AuthContext = createContext({})

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [flatData, setFlatData] = useState(null)
  const [userRole, setUserRole] = useState(null) // 'owner' | 'president' | 'treasurer'
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) loadUserData(session.user)
      else setLoading(false)
    })
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session) loadUserData(session.user)
      else { setUser(null); setFlatData(null); setUserRole(null); setLoading(false) }
    })
    return () => subscription.unsubscribe()
  }, [])

  async function loadUserData(authUser) {
    setUser(authUser)
    const username = authUser.email?.split('@')[0]?.toUpperCase()
    const { data: flat } = await supabase.from('flats').select('*').eq('login_username', username).maybeSingle()
    if (flat) {
      setFlatData(flat)
      const { data: roleData } = await supabase.from('user_roles').select('role').eq('flat_no', flat.flat_no).maybeSingle()
      setUserRole(roleData?.role || 'owner')
    }
    setLoading(false)
  }

  const isAdmin = userRole === 'president' || userRole === 'treasurer'

  async function login(username, password) {
    const email = `${username.toUpperCase()}@hrrapartment.local`
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) throw error
  }

  async function logout() {
    await supabase.auth.signOut()
  }

  async function changePassword(flatNo, newPassword) {
    // Admin can reset any user's password via a Supabase Edge Function or admin API
    // For now we use the current user's update
    const { error } = await supabase.auth.updateUser({ password: newPassword })
    if (error) throw error
  }

  return (
    <AuthContext.Provider value={{ user, flatData, userRole, isAdmin, loading, login, logout, changePassword }}>
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)
