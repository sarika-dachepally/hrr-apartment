import { useEffect, useState } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { supabase } from '../lib/supabase'
import { Link } from 'react-router-dom'

export default function Dashboard() {
  const { flatData, isAdmin } = useAuth()
  const [months, setMonths] = useState([])
  const [selectedMonth, setSelectedMonth] = useState(null)
  const [monthStats, setMonthStats] = useState(null)
  const [overallStats, setOverallStats] = useState(null)
  const [myPaymentHistory, setMyPaymentHistory] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => { init() }, [flatData])

  async function init() {
    const { data: monthsData } = await supabase.from('months').select('*').order('month_date', { ascending: false })
    const allMonths = monthsData || []
    setMonths(allMonths)
    const current = allMonths.find(m => m.is_current) || allMonths[0]
    await Promise.all([
      current ? loadMonthStats(current) : Promise.resolve(),
      loadOverallStats(allMonths)
    ])
    if (current) setSelectedMonth(current)
    setLoading(false)
  }

  async function loadMonthStats(month) {
    if (isAdmin) {
      const [{ data: payments }, { data: allFlats }, { data: expenses }] = await Promise.all([
        supabase.from('maintenance_payments').select('*').eq('month_id', month.id),
        supabase.from('flats').select('flat_no'),
        supabase.from('expenses').select('amount').eq('month_id', month.id)
      ])
      const paid = payments?.filter(p => p.status === 'approved').length || 0
      const pending = payments?.filter(p => p.status === 'pending').length || 0
      const total = allFlats?.length || 60
      const collected = payments?.filter(p => p.status === 'approved').reduce((s, p) => s + Number(p.amount), 0) || 0
      const spent = expenses?.reduce((s, e) => s + Number(e.amount), 0) || 0
      const balance = Number(month.opening_balance) + collected - spent
      setMonthStats({ total, paid, pending, notPaid: total - paid - pending, collected, spent, balance })
    } else if (flatData) {
      const [{ data: payment }, { data: expenses }, { data: allPayments }] = await Promise.all([
        supabase.from('maintenance_payments').select('*').eq('month_id', month.id).eq('flat_no', flatData.flat_no).maybeSingle(),
        supabase.from('expenses').select('amount').eq('month_id', month.id),
        supabase.from('maintenance_payments').select('amount').eq('month_id', month.id).eq('status', 'approved')
      ])
      const spent = expenses?.reduce((s, e) => s + Number(e.amount), 0) || 0
      const collected = allPayments?.reduce((s, p) => s + Number(p.amount), 0) || 0
      const balance = Number(month.opening_balance) + collected - spent
      setMonthStats({ payment, spent, balance, collected })
    }
  }

  async function loadOverallStats(allMonths) {
    if (isAdmin) {
      const [{ data: allPayments }, { data: allExpenses }] = await Promise.all([
        supabase.from('maintenance_payments').select('amount').eq('status', 'approved'),
        supabase.from('expenses').select('amount')
      ])
      const totalCollected = allPayments?.reduce((s, p) => s + Number(p.amount), 0) || 0
      const totalSpent = allExpenses?.reduce((s, e) => s + Number(e.amount), 0) || 0
      setOverallStats({ totalCollected, totalSpent, monthCount: allMonths?.length || 0 })
    } else if (flatData) {
      const { data: myPays } = await supabase.from('maintenance_payments').select('*')
        .eq('flat_no', flatData.flat_no).order('submitted_at', { ascending: false })
      const withLabels = (myPays || []).map(p => ({
        ...p,
        month_label: allMonths?.find(m => m.id === p.month_id)?.month_label || '—'
      }))
      setMyPaymentHistory(withLabels)
    }
  }

  async function handleMonthChange(monthId) {
    const month = months.find(m => m.id === monthId)
    setSelectedMonth(month)
    await loadMonthStats(month)
  }

  const myPaymentForMonth = monthStats?.payment || null

  if (loading) return <div className="page-loader">Loading dashboard...</div>

  return (
    <div className="page">
      <div className="page-header">
        <h2>Welcome, {flatData?.resident_name?.split(' ')[0]} 👋</h2>
      </div>

      {months.length > 0 && (
        <div className="month-selector">
          <label>Month</label>
          <select value={selectedMonth?.id || ''} onChange={e => handleMonthChange(e.target.value)}>
            {months.map(m => <option key={m.id} value={m.id}>{m.month_label}{m.is_current ? ' (Current)' : ''}</option>)}
          </select>
        </div>
      )}

      {isAdmin ? (
        <>
          {monthStats && selectedMonth && (
            <>
              <div className="section-header" style={{ marginBottom: '8px' }}>
                <h3>{selectedMonth.month_label}{selectedMonth.is_current ? ' (Current)' : ''}</h3>
              </div>
              <div className="stats-grid">
                <div className="stat-card"><div className="stat-label">Total Flats</div><div className="stat-value">{monthStats.total}</div></div>
                <div className="stat-card green"><div className="stat-label">Paid</div><div className="stat-value">{monthStats.paid}</div></div>
                <div className="stat-card amber"><div className="stat-label">Pending Approval</div><div className="stat-value">{monthStats.pending}</div></div>
                <div className="stat-card red"><div className="stat-label">Not Paid</div><div className="stat-value">{monthStats.notPaid}</div></div>
              </div>
              <div className="stats-grid" style={{ marginTop: '10px' }}>
                <div className="stat-card blue"><div className="stat-label">Collected</div><div className="stat-value">₹{(monthStats.collected || 0).toLocaleString('en-IN')}</div></div>
                <div className="stat-card"><div className="stat-label">Expenses</div><div className="stat-value">₹{(monthStats.spent || 0).toLocaleString('en-IN')}</div></div>
                <div className="stat-card green"><div className="stat-label">Available Balance</div><div className="stat-value">₹{(monthStats.balance || 0).toLocaleString('en-IN')}</div></div>
              </div>
            </>
          )}

          {overallStats && (
            <>
              <div className="section-header" style={{ marginTop: '24px', marginBottom: '8px' }}>
                <h3>Overall Summary — All Months</h3>
              </div>
              <div className="stats-grid">
                <div className="stat-card blue"><div className="stat-label">Total Collected (All Time)</div><div className="stat-value">₹{overallStats.totalCollected.toLocaleString('en-IN')}</div></div>
                <div className="stat-card red"><div className="stat-label">Total Spent (All Time)</div><div className="stat-value">₹{overallStats.totalSpent.toLocaleString('en-IN')}</div></div>
                <div className="stat-card"><div className="stat-label">Months on Record</div><div className="stat-value">{overallStats.monthCount}</div></div>
              </div>
            </>
          )}

          <div className="quick-links" style={{ marginTop: '24px' }}>
            <Link to="/maintenance" className="quick-link">
              <span>💳</span><div><strong>Review Payments</strong><small>Approve pending submissions</small></div>
            </Link>
            <Link to="/expenses" className="quick-link">
              <span>💰</span><div><strong>Add Expense</strong><small>Record this month's spending</small></div>
            </Link>
            <Link to="/flats" className="quick-link">
              <span>🏢</span><div><strong>Manage Flats</strong><small>Update resident details</small></div>
            </Link>
            <Link to="/admin" className="quick-link">
              <span>⚙️</span><div><strong>Admin Panel</strong><small>Passwords, months, settings</small></div>
            </Link>
          </div>
        </>
      ) : (
        <>
          <div className="owner-payment-card">
            <h3>{selectedMonth?.month_label} — Maintenance</h3>
            <div className="payment-status-block">
              {!myPaymentForMonth && (
                <div className="status-box pending-box">
                  <div className="status-icon">⏳</div>
                  <div>
                    <strong>Not submitted yet</strong>
                    <p>Amount due: ₹{selectedMonth?.maintenance_amount?.toLocaleString('en-IN') || '—'}</p>
                  </div>
                  <Link to="/maintenance" className="btn-primary">Pay Now</Link>
                </div>
              )}
              {myPaymentForMonth?.status === 'pending' && (
                <div className="status-box amber-box">
                  <div className="status-icon">🕐</div>
                  <div>
                    <strong>Awaiting Approval</strong>
                    <p>₹{Number(myPaymentForMonth.amount).toLocaleString('en-IN')} · {myPaymentForMonth.payment_mode}</p>
                  </div>
                </div>
              )}
              {myPaymentForMonth?.status === 'approved' && (
                <div className="status-box green-box">
                  <div className="status-icon">✅</div>
                  <div>
                    <strong>Payment Approved</strong>
                    <p>₹{Number(myPaymentForMonth.amount).toLocaleString('en-IN')} · {myPaymentForMonth.payment_mode}</p>
                  </div>
                </div>
              )}
              {myPaymentForMonth?.status === 'rejected' && (
                <div className="status-box red-box">
                  <div className="status-icon">❌</div>
                  <div>
                    <strong>Payment Rejected</strong>
                    <p>{myPaymentForMonth.rejection_reason || 'Please resubmit'}</p>
                  </div>
                  <Link to="/maintenance" className="btn-primary">Resubmit</Link>
                </div>
              )}
            </div>
          </div>

          <div className="stats-grid" style={{ marginTop: '16px' }}>
            <div className="stat-card blue"><div className="stat-label">Collected This Month</div><div className="stat-value">₹{(monthStats?.collected || 0).toLocaleString('en-IN')}</div></div>
            <div className="stat-card"><div className="stat-label">Expenses This Month</div><div className="stat-value">₹{(monthStats?.spent || 0).toLocaleString('en-IN')}</div></div>
            <div className="stat-card green"><div className="stat-label">Available Balance</div><div className="stat-value">₹{(monthStats?.balance || 0).toLocaleString('en-IN')}</div></div>
          </div>

          {myPaymentHistory.length > 0 && (
            <>
              <div className="section-header" style={{ marginTop: '24px' }}><h3>My Payment History</h3></div>
              <div className="owner-history-list">
                {myPaymentHistory.map(p => (
                  <div key={p.id} className="owner-history-item">
                    <div className="owner-history-info">
                      <strong>{p.month_label}</strong>
                      <span>₹{Number(p.amount).toLocaleString('en-IN')} · {p.payment_mode}</span>
                    </div>
                    <span className={`status-badge status-${p.status}`}>
                      {p.status === 'approved' ? '✅ Paid' : p.status === 'pending' ? '⏳ Pending' : '❌ Rejected'}
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </div>
  )
}
