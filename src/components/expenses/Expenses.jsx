import { useEffect, useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { supabase } from '../../lib/supabase'
import toast from 'react-hot-toast'

export default function Expenses() {
  const { flatData, isAdmin } = useAuth()
  const [months, setMonths] = useState([])
  const [selectedMonth, setSelectedMonth] = useState(null)
  const [expenses, setExpenses] = useState([])
  const [payments, setPayments] = useState([])
  const [showForm, setShowForm] = useState(false)
  const [editingBalance, setEditingBalance] = useState(false)
  const [newBalance, setNewBalance] = useState('')
  const [form, setForm] = useState({ description: '', amount: '', expense_date: new Date().toISOString().split('T')[0] })
  const [loading, setLoading] = useState(true)

  useEffect(() => { loadData() }, [])

  async function loadData() {
    const { data: monthsData } = await supabase.from('months').select('*').order('month_date', { ascending: false })
    setMonths(monthsData || [])
    const current = monthsData?.find(m => m.is_current) || monthsData?.[0]
    if (current) { setSelectedMonth(current); await loadMonthData(current) }
    setLoading(false)
  }

  async function loadMonthData(month) {
    const [{ data: exp }, { data: pay }] = await Promise.all([
      supabase.from('expenses').select('*').eq('month_id', month.id).order('expense_date', { ascending: false }),
      supabase.from('maintenance_payments').select('amount').eq('month_id', month.id).eq('status', 'approved')
    ])
    setExpenses(exp || [])
    setPayments(pay || [])
  }

  async function handleMonthChange(monthId) {
    const month = months.find(m => m.id === monthId)
    setSelectedMonth(month)
    await loadMonthData(month)
  }

  async function addExpense(e) {
    e.preventDefault()
    if (!form.description || !form.amount || Number(form.amount) <= 0) return toast.error('Fill all fields')
    if (form.expense_date < monthMin) return toast.error(`Date cannot be before ${selectedMonth.month_label}`)
    const { error } = await supabase.from('expenses').insert({
      month_id: selectedMonth.id,
      description: form.description,
      amount: Number(form.amount),
      expense_date: form.expense_date,
      added_by: flatData?.flat_no
    })
    if (error) return toast.error(error.message)
    toast.success('Expense added')
    setShowForm(false)
    setForm({ description: '', amount: '', expense_date: new Date().toISOString().split('T')[0] })
    await loadMonthData(selectedMonth)
  }

  async function deleteExpense(id) {
    if (!confirm('Delete this expense?')) return
    await supabase.from('expenses').delete().eq('id', id)
    toast.success('Expense deleted')
    await loadMonthData(selectedMonth)
  }

  async function saveBalance() {
    const val = Number(newBalance)
    if (isNaN(val)) return toast.error('Enter a valid amount')
    await supabase.from('months').update({ opening_balance: val }).eq('id', selectedMonth.id)
    setSelectedMonth({ ...selectedMonth, opening_balance: val })
    setEditingBalance(false)
    toast.success('Opening balance updated')
  }

  const collected = payments.reduce((s, p) => s + Number(p.amount), 0)
  const spent = expenses.reduce((s, e) => s + Number(e.amount), 0)
  const openingBalance = Number(selectedMonth?.opening_balance || 0)
  const available = openingBalance + collected - spent

  // Date bounds for the selected month
  const monthMin = selectedMonth?.month_date?.slice(0, 7) + '-01' || ''
  const monthMax = (() => {
    if (!selectedMonth?.month_date) return ''
    const [y, m] = selectedMonth.month_date.split('-').map(Number)
    const last = new Date(y, m, 0)
    return `${last.getFullYear()}-${String(last.getMonth() + 1).padStart(2, '0')}-${String(last.getDate()).padStart(2, '0')}`
  })()

  if (loading) return <div className="page-loader">Loading...</div>

  return (
    <div className="page">
      <div className="page-header">
        <h2>💰 Expenses & Balance</h2>
        {isAdmin && (
          <button className="btn-primary" onClick={() => {
            const today = new Date().toISOString().split('T')[0]
            const defaultDate = today >= monthMin ? today : monthMin
            setForm({ description: '', amount: '', expense_date: defaultDate })
            setShowForm(true)
          }}>+ Add Expense</button>
        )}
      </div>

      <div className="month-selector">
        <label>Month</label>
        <select value={selectedMonth?.id || ''} onChange={e => handleMonthChange(e.target.value)}>
          {months.map(m => <option key={m.id} value={m.id}>{m.month_label}{m.is_current ? ' (Current)' : ''}</option>)}
        </select>
      </div>

      {/* Balance summary */}
      <div className="balance-card">
        <h3>Balance Summary — {selectedMonth?.month_label}</h3>
        <div className="balance-grid">
          <div className="balance-row">
            <span>Opening Balance</span>
            <div className="balance-value-row">
              {editingBalance && isAdmin ? (
                <>
                  <input type="number" value={newBalance} onChange={e => setNewBalance(e.target.value)} className="inline-input" />
                  <button className="btn-success btn-sm" onClick={saveBalance}>Save</button>
                  <button className="btn-outline btn-sm" onClick={() => setEditingBalance(false)}>Cancel</button>
                </>
              ) : (
                <>
                  <span className="balance-amount">₹{openingBalance.toLocaleString('en-IN')}</span>
                  {isAdmin && <button className="btn-link" onClick={() => { setEditingBalance(true); setNewBalance(openingBalance.toString()) }}>✏️ Edit</button>}
                </>
              )}
            </div>
          </div>
          <div className="balance-row">
            <span>+ Collected This Month</span>
            <span className="balance-amount green">₹{collected.toLocaleString('en-IN')}</span>
          </div>
          <div className="balance-row">
            <span>− Expenses This Month</span>
            <span className="balance-amount red">₹{spent.toLocaleString('en-IN')}</span>
          </div>
          <div className="balance-row total-row">
            <span>= Available Balance</span>
            <span className={`balance-amount ${available >= 0 ? 'green' : 'red'}`}>₹{available.toLocaleString('en-IN')}</span>
          </div>
        </div>
      </div>

      {/* Add expense form */}
      {showForm && isAdmin && (
        <div className="modal-overlay" onClick={() => setShowForm(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <h3>Add Expense</h3>
            <form onSubmit={addExpense} className="form">
              <div className="field">
                <label>Description *</label>
                <input value={form.description} onChange={e => setForm({...form, description: e.target.value})} placeholder="e.g. Water tank cleaning" />
              </div>
              <div className="field">
                <label>Amount (₹) *</label>
                <input type="number" value={form.amount} onChange={e => setForm({...form, amount: e.target.value})} placeholder="0" />
              </div>
              <div className="field">
                <label>Date *</label>
                <input type="date" value={form.expense_date} min={monthMin} onChange={e => setForm({...form, expense_date: e.target.value})} />
              </div>
              <div className="form-actions">
                <button type="button" className="btn-outline" onClick={() => setShowForm(false)}>Cancel</button>
                <button type="submit" className="btn-primary">Add Expense</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Expenses list */}
      <div className="section-header">
        <h3>Expenses ({expenses.length})</h3>
      </div>
      {expenses.length === 0 ? (
        <div className="empty-state">No expenses recorded for this month</div>
      ) : (
        <div className="expenses-list">
          {expenses.map(exp => (
            <div key={exp.id} className="expense-item">
              <div className="expense-info">
                <strong>{exp.description}</strong>
                <span>{new Date(exp.expense_date).toLocaleDateString('en-IN')}</span>
              </div>
              <div className="expense-right">
                <span className="expense-amount">₹{Number(exp.amount).toLocaleString('en-IN')}</span>
                {isAdmin && <button className="btn-danger-sm" onClick={() => deleteExpense(exp.id)}>🗑</button>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
