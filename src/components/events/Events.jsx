import { useEffect, useState, useRef } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { supabase } from '../../lib/supabase'
import toast from 'react-hot-toast'

function getMonthLabel(startMonth, monthNumber) {
  if (!startMonth) return `Month ${monthNumber}`
  const [y, m] = startMonth.split('-').map(Number)
  const date = new Date(y, m - 1 + monthNumber - 1, 1)
  return date.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
}

const STATUS_ORDER = { not_submitted: 0, pending: 1, approved: 2, rejected: 3 }

export default function Events() {
  const { flatData, isAdmin } = useAuth()
  const [events, setEvents] = useState([])
  const [selectedEvent, setSelectedEvent] = useState(null)
  const [eventPayments, setEventPayments] = useState([])
  const [eventExpenses, setEventExpenses] = useState([])
  const [flats, setFlats] = useState([])
  const [showCreateEvent, setShowCreateEvent] = useState(false)
  const [showSubmitPayment, setShowSubmitPayment] = useState(false)
  const [showAddExpense, setShowAddExpense] = useState(false)
  const [showAdminAddPayment, setShowAdminAddPayment] = useState(false)
  const [filter, setFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [filterFloor, setFilterFloor] = useState('all')
  const [showDashboard, setShowDashboard] = useState(false)
  const [adminUploading, setAdminUploading] = useState(false)
  const [eventForm, setEventForm] = useState({
    name: '', description: '', contribution_type: 'fixed', fixed_amount: '',
    num_months: 1, start_month: new Date().toISOString().split('T')[0].slice(0, 7) + '-01',
    opening_balance: '0'
  })
  const [payForm, setPayForm] = useState({ amount: '', payment_mode: 'online', screenshot: null, month_number: 1 })
  const [expForm, setExpForm] = useState({ description: '', amount: '', expense_date: new Date().toISOString().split('T')[0] })
  const [adminPayForm, setAdminPayForm] = useState({ flat_no: '', month_number: 1, amount: '', payment_mode: 'cash', screenshot: null })
  const adminFileRef = useRef()

  useEffect(() => { loadData() }, [])

  async function loadData() {
    const [{ data: eventsData }, { data: flatsData }] = await Promise.all([
      supabase.from('events').select('*').order('created_at', { ascending: false }),
      supabase.from('flats').select('*').order('flat_no')
    ])
    setEvents(eventsData || [])
    setFlats(flatsData || [])
    if (eventsData?.length > 0) {
      setSelectedEvent(eventsData[0])
      await loadEventData(eventsData[0])
    }
    setLoading(false)
  }

  async function loadEventData(event) {
    const [{ data: payments }, { data: expenses }] = await Promise.all([
      supabase.from('event_payments').select('*').eq('event_id', event.id).order('submitted_at', { ascending: false }),
      supabase.from('event_expenses').select('*').eq('event_id', event.id).order('expense_date', { ascending: false })
    ])
    setEventPayments(payments || [])
    setEventExpenses(expenses || [])
  }

  async function createEvent(e) {
    e.preventDefault()
    if (!eventForm.name) return toast.error('Enter event name')
    if (eventForm.contribution_type === 'fixed' && !eventForm.fixed_amount) return toast.error('Enter fixed amount')
    const { data, error } = await supabase.from('events').insert({
      name: eventForm.name,
      description: eventForm.description,
      contribution_type: eventForm.contribution_type,
      fixed_amount: eventForm.contribution_type === 'fixed' ? Number(eventForm.fixed_amount) : null,
      num_months: Number(eventForm.num_months),
      start_month: eventForm.start_month,
      opening_balance: Number(eventForm.opening_balance) || 0
    }).select().single()
    if (error) return toast.error(error.message)
    toast.success('Event created!')
    setShowCreateEvent(false)
    setEventForm({ name: '', description: '', contribution_type: 'fixed', fixed_amount: '', num_months: 1, start_month: new Date().toISOString().split('T')[0].slice(0, 7) + '-01', opening_balance: '0' })
    const newEvents = [data, ...events]
    setEvents(newEvents)
    setSelectedEvent(data)
    setEventPayments([])
    setEventExpenses([])
    setFilter('all')
    setSearch('')
  }

  async function submitEventPayment(e) {
    e.preventDefault()
    if (!payForm.amount || Number(payForm.amount) <= 0) return toast.error('Enter amount')
    const existing = eventPayments.find(p => p.flat_no === flatData.flat_no && p.month_number === Number(payForm.month_number))
    if (existing) return toast.error(`You already have a ${existing.status} payment for this month`)
    let screenshotUrl = null, screenshotPath = null
    if (payForm.screenshot) {
      const ext = payForm.screenshot.name.split('.').pop()
      const path = `events/${selectedEvent.id}/${flatData.flat_no}_m${payForm.month_number}_${Date.now()}.${ext}`
      await supabase.storage.from('screenshots').upload(path, payForm.screenshot)
      const { data } = supabase.storage.from('screenshots').getPublicUrl(path)
      screenshotUrl = data.publicUrl; screenshotPath = path
    }
    const { error } = await supabase.from('event_payments').insert({
      event_id: selectedEvent.id, flat_no: flatData.flat_no,
      month_number: Number(payForm.month_number), amount: Number(payForm.amount),
      payment_mode: payForm.payment_mode, screenshot_url: screenshotUrl,
      screenshot_path: screenshotPath, status: 'pending'
    })
    if (error) return toast.error(error.message)
    toast.success('Payment submitted!')
    setShowSubmitPayment(false)
    setPayForm({ amount: '', payment_mode: 'online', screenshot: null, month_number: 1 })
    await loadEventData(selectedEvent)
  }

  async function handleAdminAddPayment(e) {
    e.preventDefault()
    if (!adminPayForm.flat_no) return toast.error('Select a flat')
    if (!adminPayForm.amount || Number(adminPayForm.amount) <= 0) return toast.error('Enter a valid amount')
    const existing = eventPayments.find(p =>
      p.flat_no === adminPayForm.flat_no && p.month_number === Number(adminPayForm.month_number)
    )
    if (existing) return toast.error(`Payment already recorded for Flat ${adminPayForm.flat_no} — ${getMonthLabel(selectedEvent.start_month, adminPayForm.month_number)}`)
    setAdminUploading(true)
    try {
      let screenshotUrl = null, screenshotPath = null
      if (adminPayForm.screenshot) {
        const ext = adminPayForm.screenshot.name.split('.').pop()
        const path = `events/${selectedEvent.id}/${adminPayForm.flat_no}_m${adminPayForm.month_number}_${Date.now()}.${ext}`
        const { error: upErr } = await supabase.storage.from('screenshots').upload(path, adminPayForm.screenshot, { contentType: adminPayForm.screenshot.type })
        if (upErr) throw upErr
        const { data: urlData } = supabase.storage.from('screenshots').getPublicUrl(path)
        screenshotUrl = urlData.publicUrl
        screenshotPath = path
      }
      const now = new Date().toISOString()
      const trashAt = new Date(Date.now() + 20 * 24 * 60 * 60 * 1000).toISOString()
      const { data: inserted, error } = await supabase.from('event_payments').insert({
        event_id: selectedEvent.id,
        flat_no: adminPayForm.flat_no,
        month_number: Number(adminPayForm.month_number),
        amount: Number(adminPayForm.amount),
        payment_mode: adminPayForm.payment_mode,
        screenshot_url: screenshotUrl,
        screenshot_path: screenshotPath,
        status: 'approved',
        reviewed_at: now,
        reviewed_by: flatData?.flat_no,
        trash_scheduled_at: screenshotPath ? trashAt : null
      }).select().single()
      if (error) throw error
      if (screenshotPath) {
        await supabase.from('trashed_screenshots').insert({
          original_path: screenshotPath, original_url: screenshotUrl,
          payment_type: 'event', payment_id: inserted.id,
          flat_no: adminPayForm.flat_no, trashed_at: now, delete_at: trashAt
        })
      }
      toast.success(`Payment for Flat ${adminPayForm.flat_no} recorded and approved`)
      setShowAdminAddPayment(false)
      setAdminPayForm({ flat_no: '', month_number: 1, amount: '', payment_mode: 'cash', screenshot: null })
      await loadEventData(selectedEvent)
    } catch (err) {
      toast.error(err.message || 'Failed to add payment')
    } finally {
      setAdminUploading(false)
    }
  }

  async function approveEventPayment(payment) {
    await supabase.from('event_payments').update({
      status: 'approved', reviewed_at: new Date().toISOString(), reviewed_by: flatData?.flat_no,
      trash_scheduled_at: new Date(Date.now() + 20 * 24 * 60 * 60 * 1000).toISOString()
    }).eq('id', payment.id)
    if (payment.screenshot_path) {
      await supabase.from('trashed_screenshots').insert({
        original_path: payment.screenshot_path, original_url: payment.screenshot_url,
        payment_type: 'event', payment_id: payment.id, flat_no: payment.flat_no,
        trashed_at: new Date().toISOString(),
        delete_at: new Date(Date.now() + 20 * 24 * 60 * 60 * 1000).toISOString()
      })
    }
    toast.success('Approved')
    await loadEventData(selectedEvent)
  }

  async function rejectEventPayment(payment, reason) {
    await supabase.from('event_payments').update({
      status: 'rejected', reviewed_at: new Date().toISOString(),
      reviewed_by: flatData?.flat_no, rejection_reason: reason || null
    }).eq('id', payment.id)
    toast.success('Rejected')
    await loadEventData(selectedEvent)
  }

  async function addEventExpense(e) {
    e.preventDefault()
    if (!expForm.description || !expForm.amount) return toast.error('Fill all fields')
    await supabase.from('event_expenses').insert({
      event_id: selectedEvent.id, description: expForm.description,
      amount: Number(expForm.amount), expense_date: expForm.expense_date, added_by: flatData?.flat_no
    })
    toast.success('Expense added')
    setShowAddExpense(false)
    setExpForm({ description: '', amount: '', expense_date: new Date().toISOString().split('T')[0] })
    await loadEventData(selectedEvent)
  }

  // Merged list: one entry per (flat × month), sorted: Not Paid → Pending → Paid → Rejected
  function getMergedEventList() {
    if (!selectedEvent || flats.length === 0) return []
    const numMonths = Number(selectedEvent.num_months) || 1
    const paymentMap = new Map()
    eventPayments.forEach(p => paymentMap.set(`${p.flat_no}-${p.month_number}`, p))
    const items = []
    for (let month = 1; month <= numMonths; month++) {
      const monthLabel = getMonthLabel(selectedEvent.start_month, month)
      for (const flat of flats) {
        const payment = paymentMap.get(`${flat.flat_no}-${month}`)
        if (payment) {
          items.push({ ...payment, resident_name: flat.resident_name, _monthLabel: monthLabel })
        } else {
          items.push({ flat_no: flat.flat_no, resident_name: flat.resident_name, month_number: month, _monthLabel: monthLabel, status: 'not_submitted', _synthetic: true })
        }
      }
    }
    items.sort((a, b) => {
      const sd = (STATUS_ORDER[a.status] ?? 99) - (STATUS_ORDER[b.status] ?? 99)
      if (sd !== 0) return sd
      const fd = a.flat_no.localeCompare(b.flat_no)
      if (fd !== 0) return fd
      return (a.month_number || 0) - (b.month_number || 0)
    })
    return items
  }

  const getGroupedData = () => {
    let list = getMergedEventList()
    if (filterFloor !== 'all') list = list.filter(p => p.flat_no?.toString()[0] === filterFloor)
    if (search.trim()) {
      const q = search.trim().toLowerCase()
      list = list.filter(p => p.flat_no?.toLowerCase().includes(q) || p.resident_name?.toLowerCase().includes(q))
    }
    const byFlat = new Map()
    list.forEach(item => {
      if (!byFlat.has(item.flat_no)) byFlat.set(item.flat_no, { flat_no: item.flat_no, resident_name: item.resident_name, items: [] })
      byFlat.get(item.flat_no).items.push(item)
    })
    let groups = Array.from(byFlat.values())
    if (filter === 'pending') groups = groups.filter(g => g.items.some(i => i.status === 'pending'))
    else if (filter === 'paid') groups = groups.filter(g => g.items.every(i => i.status === 'approved'))
    else if (filter === 'partial_paid') groups = groups.filter(g => g.items.some(i => i.status === 'approved') && g.items.some(i => i.status !== 'approved'))
    else if (filter === 'not_submitted') groups = groups.filter(g => g.items.some(i => i.status === 'not_submitted'))
    return groups
  }

  const collected = eventPayments.filter(p => p.status === 'approved').reduce((s, p) => s + Number(p.amount), 0)
  const spent = eventExpenses.reduce((s, e) => s + Number(e.amount), 0)
  const opening = Number(selectedEvent?.opening_balance || 0)
  const balance = opening + collected - spent
  const pendingCount = eventPayments.filter(p => p.status === 'pending').length
  const numMonths = Number(selectedEvent?.num_months || 1)
  const paidSlots = eventPayments.filter(p => p.status === 'approved').length
  const totalSlots = 60 * numMonths

  const myEventPayments = eventPayments.filter(p => p.flat_no === flatData?.flat_no)
  const myActiveMonths = new Set(myEventPayments.filter(p => p.status !== 'rejected').map(p => p.month_number))
  const canSubmit = selectedEvent?.is_active && !isAdmin && myActiveMonths.size < numMonths

  if (loading) return <div className="page-loader">Loading...</div>

  return (
    <div className="page">
      <div className="page-header">
        <h2>🎉 Events</h2>
        <div className="header-actions">
          {isAdmin && selectedEvent?.is_active && (
            <button className="btn-primary" onClick={() => {
              setAdminPayForm({ flat_no: '', month_number: 1, amount: selectedEvent?.contribution_type === 'fixed' ? String(selectedEvent.fixed_amount || '') : '', payment_mode: 'cash', screenshot: null })
              setShowAdminAddPayment(true)
            }}>+ Add Payment</button>
          )}
          {isAdmin && <button className="btn-outline" onClick={() => setShowAddExpense(true)}>+ Add Expense</button>}
          {isAdmin && <button className="btn-outline" onClick={() => setShowCreateEvent(true)}>+ New Event</button>}
          {canSubmit && <button className="btn-primary" onClick={() => setShowSubmitPayment(true)}>+ Submit Payment</button>}
          {selectedEvent && <button className="btn-primary" onClick={() => setShowDashboard(true)}>📊 Dashboard</button>}
        </div>
      </div>

      {events.length === 0 ? (
        <div className="empty-state">{isAdmin ? 'No events yet. Create one!' : 'No active events'}</div>
      ) : (
        <>
          <div className="event-tabs">
            {events.map(ev => (
              <button key={ev.id} className={`event-tab ${selectedEvent?.id === ev.id ? 'active' : ''}`}
                onClick={() => { setSelectedEvent(ev); loadEventData(ev); setFilter('all'); setSearch(''); setFilterFloor('all') }}>
                {ev.name}
                <span className={`event-status ${ev.is_active ? 'active' : 'closed'}`}>{ev.is_active ? 'Active' : 'Closed'}</span>
              </button>
            ))}
          </div>

          {selectedEvent && (
            <>
              {/* Pending banner */}
              {isAdmin && pendingCount > 0 && (
                <button className="pending-banner" onClick={() => setFilter('pending')}>
                  ⏳ {pendingCount} payment{pendingCount > 1 ? 's' : ''} pending approval — click to review
                </button>
              )}

              {/* Filters + search + Dashboard button on one line */}
              <div className="event-filters-bar">
                <input type="text" className="search-input" placeholder="🔍 Search flat or name..." value={search} onChange={e => setSearch(e.target.value)} />
                {isAdmin && (
                  <>
                    <div className="event-filters-sep" />
                    <div className="filter-group">
                      {['all','pending','paid','partial_paid','not_submitted'].map(f => (
                        <button key={f} className={`filter-tab ${filter === f ? 'active' : ''}`} onClick={() => setFilter(f)}>
                          {f === 'all' ? 'All' : f === 'pending' ? '⏳ Pending' : f === 'paid' ? '✅ Paid' : f === 'partial_paid' ? '⚡ Partial' : '❌ Not Paid'}
                        </button>
                      ))}
                    </div>
                  </>
                )}
                <div className="event-filters-sep" />
                <div className="filter-group">
                  {['all','1','2','3','4','5'].map(f => (
                    <button key={f} className={`filter-tab ${filterFloor === f ? 'active' : ''}`} onClick={() => setFilterFloor(f)}>
                      {f === 'all' ? 'All Floors' : `Floor ${f}`}
                    </button>
                  ))}
                </div>
              </div>

              {/* Dashboard modal */}
              {showDashboard && (
                <div className="modal-overlay" onClick={() => setShowDashboard(false)}>
                  <div className="modal modal-lg" onClick={e => e.stopPropagation()}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
                      <h3>📊 {selectedEvent.name} — Dashboard</h3>
                      <button className="btn-outline btn-sm" onClick={() => setShowDashboard(false)}>✕ Close</button>
                    </div>
                    <div className="stats-grid" style={{ marginBottom: '14px' }}>
                      {opening > 0 && (
                        <div className="stat-card blue">
                          <div className="stat-label">Opening Balance</div>
                          <div className="stat-value">₹{opening.toLocaleString('en-IN')}</div>
                        </div>
                      )}
                      <div className="stat-card green">
                        <div className="stat-label">Total Collected</div>
                        <div className="stat-value">₹{collected.toLocaleString('en-IN')}</div>
                      </div>
                      <div className="stat-card red">
                        <div className="stat-label">Total Spent</div>
                        <div className="stat-value">₹{spent.toLocaleString('en-IN')}</div>
                      </div>
                      <div className={`stat-card ${balance >= 0 ? 'green' : 'red'}`}>
                        <div className="stat-label">Available Balance</div>
                        <div className="stat-value" style={{ color: balance >= 0 ? 'var(--success)' : 'var(--danger)' }}>₹{balance.toLocaleString('en-IN')}</div>
                      </div>
                      <div className="stat-card">
                        <div className="stat-label">Paid Slots</div>
                        <div className="stat-value">{paidSlots} / {totalSlots}</div>
                      </div>
                      {pendingCount > 0 && (
                        <div className="stat-card amber">
                          <div className="stat-label">Pending Approval</div>
                          <div className="stat-value">{pendingCount}</div>
                        </div>
                      )}
                    </div>
                    {eventExpenses.length > 0 && (
                      <>
                        <div style={{ fontWeight: 600, fontSize: '13px', marginBottom: '8px', color: 'var(--gray-700)' }}>Expense Breakdown</div>
                        <div className="expenses-list">
                          {eventExpenses.map(exp => (
                            <div key={exp.id} className="expense-item">
                              <div className="expense-info">
                                <strong>{exp.description}</strong>
                                <span>{new Date(exp.expense_date).toLocaleDateString('en-IN')}</span>
                              </div>
                              <span className="expense-amount">₹{Number(exp.amount).toLocaleString('en-IN')}</span>
                            </div>
                          ))}
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '8px', fontWeight: 600, fontSize: '13px', color: 'var(--danger)' }}>
                          Total: ₹{spent.toLocaleString('en-IN')}
                        </div>
                      </>
                    )}
                    {eventExpenses.length === 0 && (
                      <div className="empty-state" style={{ padding: '16px' }}>No expenses recorded yet</div>
                    )}
                  </div>
                </div>
              )}

              {/* All flats — 5 columns when All Floors, horizontal row when single floor */}
              {(() => {
                const groups = getGroupedData()
                if (filterFloor === 'all') return (
                  <div className="floors-wrapper">
                    <div className="floors-layout">
                      {['1','2','3','4','5'].map(floor => {
                        const floorGroups = groups.filter(g => g.flat_no?.toString()[0] === floor)
                        return (
                          <div key={floor} className="floor-column">
                            <div className="floor-column-header">Floor {floor}</div>
                            {floorGroups.length === 0
                              ? <div className="floor-empty">No entries</div>
                              : floorGroups.map(g => (
                                  <EventFlatCard key={g.flat_no} group={g} isAdmin={isAdmin} numMonths={numMonths}
                                    onApprove={approveEventPayment} onReject={rejectEventPayment}
                                    onAddPayment={isAdmin ? (item) => { setAdminPayForm({ flat_no: item.flat_no, month_number: item.month_number, amount: selectedEvent?.contribution_type === 'fixed' ? String(selectedEvent.fixed_amount || '') : '', payment_mode: 'cash', screenshot: null }); setShowAdminAddPayment(true) } : null}
                                    onSubmitPayment={!isAdmin && g.flat_no === flatData?.flat_no ? (item) => { setPayForm({ amount: '', payment_mode: 'online', screenshot: null, month_number: item.month_number }); setShowSubmitPayment(true) } : null} />
                                ))
                            }
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )
                return (
                  <div className="floor-row">
                    <div className="floor-row-header">
                      Floor {filterFloor}
                      <span className="floor-row-count">{groups.length} flat{groups.length !== 1 ? 's' : ''}</span>
                    </div>
                    <div className="floor-row-cards">
                      {groups.length === 0
                        ? <span className="floor-empty">No entries</span>
                        : groups.map(g => (
                            <EventFlatCard key={g.flat_no} group={g} isAdmin={isAdmin} numMonths={numMonths}
                              onApprove={approveEventPayment} onReject={rejectEventPayment}
                              onAddPayment={isAdmin ? (item) => { setAdminPayForm({ flat_no: item.flat_no, month_number: item.month_number, amount: selectedEvent?.contribution_type === 'fixed' ? String(selectedEvent.fixed_amount || '') : '', payment_mode: 'cash', screenshot: null }); setShowAdminAddPayment(true) } : null}
                              onSubmitPayment={!isAdmin && g.flat_no === flatData?.flat_no ? (item) => { setPayForm({ amount: '', payment_mode: 'online', screenshot: null, month_number: item.month_number }); setShowSubmitPayment(true) } : null} />
                          ))
                      }
                    </div>
                  </div>
                )
              })()}

              {/* Event expenses */}
              {eventExpenses.length > 0 && (
                <>
                  <div className="section-header" style={{ marginTop: '20px' }}><h3>Event Expenses</h3></div>
                  <div className="expenses-list">
                    {eventExpenses.map(exp => (
                      <div key={exp.id} className="expense-item">
                        <div className="expense-info">
                          <strong>{exp.description}</strong>
                          <span>{new Date(exp.expense_date).toLocaleDateString('en-IN')}</span>
                        </div>
                        <span className="expense-amount">₹{Number(exp.amount).toLocaleString('en-IN')}</span>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </>
          )}
        </>
      )}

      {/* Create event modal */}
      {showCreateEvent && (
        <div className="modal-overlay" onClick={() => setShowCreateEvent(false)}>
          <div className="modal modal-lg" onClick={e => e.stopPropagation()}>
            <h3>Create New Event</h3>
            <form onSubmit={createEvent} className="form">
              <div className="field"><label>Event Name *</label><input value={eventForm.name} onChange={e => setEventForm({ ...eventForm, name: e.target.value })} placeholder="e.g. Vinayaka Festival" /></div>
              <div className="field"><label>Description</label><textarea value={eventForm.description} onChange={e => setEventForm({ ...eventForm, description: e.target.value })} placeholder="Optional details..." rows={2} /></div>
              <div className="field">
                <label>Contribution Type *</label>
                <div className="radio-group">
                  {['fixed', 'individual'].map(t => (
                    <label key={t} className={`radio-option ${eventForm.contribution_type === t ? 'selected' : ''}`}>
                      <input type="radio" value={t} checked={eventForm.contribution_type === t} onChange={() => setEventForm({ ...eventForm, contribution_type: t })} />
                      {t === 'fixed' ? '💰 Fixed amount per flat' : '🤝 Individual (each flat decides)'}
                    </label>
                  ))}
                </div>
              </div>
              {eventForm.contribution_type === 'fixed' && (
                <div className="field"><label>Fixed Amount per Flat (₹) *</label><input type="number" value={eventForm.fixed_amount} onChange={e => setEventForm({ ...eventForm, fixed_amount: e.target.value })} placeholder="e.g. 500" /></div>
              )}
              <div className="fields-row">
                <div className="field"><label>Number of Months</label><input type="number" min={1} max={24} value={eventForm.num_months} onChange={e => setEventForm({ ...eventForm, num_months: e.target.value })} /></div>
                <div className="field"><label>Start Month *</label><input type="month" value={eventForm.start_month?.slice(0, 7)} onChange={e => setEventForm({ ...eventForm, start_month: e.target.value + '-01' })} /></div>
              </div>
              <div className="field"><label>Opening Balance (₹)</label><input type="number" value={eventForm.opening_balance} onChange={e => setEventForm({ ...eventForm, opening_balance: e.target.value })} placeholder="0" /></div>
              <div className="form-actions">
                <button type="button" className="btn-outline" onClick={() => setShowCreateEvent(false)}>Cancel</button>
                <button type="submit" className="btn-primary">Create Event</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Owner: Submit payment modal */}
      {showSubmitPayment && (
        <div className="modal-overlay" onClick={() => setShowSubmitPayment(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <h3>Submit Payment — {selectedEvent?.name}</h3>
            <form onSubmit={submitEventPayment} className="form">
              {numMonths > 1 && (
                <div className="field"><label>Month</label>
                  <select value={payForm.month_number} onChange={e => setPayForm({ ...payForm, month_number: e.target.value })}>
                    {Array.from({ length: numMonths }, (_, i) => i + 1).map(mn => (
                      <option key={mn} value={mn}>Month {mn}{selectedEvent.start_month ? ` — ${getMonthLabel(selectedEvent.start_month, mn)}` : ''}</option>
                    ))}
                  </select>
                </div>
              )}
              <div className="field">
                <label>Amount (₹) *</label>
                <input type="number" value={payForm.amount} onChange={e => setPayForm({ ...payForm, amount: e.target.value })} placeholder={selectedEvent?.contribution_type === 'fixed' ? selectedEvent.fixed_amount : 'Enter amount'} />
              </div>
              <div className="field">
                <label>Payment Mode *</label>
                <div className="radio-group">
                  {['cash', 'online'].map(mode => (
                    <label key={mode} className={`radio-option ${payForm.payment_mode === mode ? 'selected' : ''}`}>
                      <input type="radio" value={mode} checked={payForm.payment_mode === mode} onChange={() => setPayForm({ ...payForm, payment_mode: mode })} />
                      {mode === 'cash' ? '💵 Cash' : '📱 Online'}
                    </label>
                  ))}
                </div>
              </div>
              <div className="field"><label>Screenshot <span className="optional">(Optional)</span></label><input type="file" accept="image/*" onChange={e => setPayForm({ ...payForm, screenshot: e.target.files[0] })} /></div>
              <div className="form-actions">
                <button type="button" className="btn-outline" onClick={() => setShowSubmitPayment(false)}>Cancel</button>
                <button type="submit" className="btn-primary">Submit</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Admin: Add payment modal */}
      {showAdminAddPayment && (
        <div className="modal-overlay" onClick={() => setShowAdminAddPayment(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <h3>Add Payment — {selectedEvent?.name}</h3>
            <form onSubmit={handleAdminAddPayment} className="form">
              <div className="field">
                <label>Flat *</label>
                <select value={adminPayForm.flat_no} onChange={e => setAdminPayForm({ ...adminPayForm, flat_no: e.target.value })}>
                  <option value="">Select flat...</option>
                  {flats.map(f => (
                    <option key={f.flat_no} value={f.flat_no}>{f.flat_no}{f.resident_name ? ` — ${f.resident_name}` : ''}</option>
                  ))}
                </select>
              </div>
              {numMonths > 1 && (
                <div className="field">
                  <label>Month *</label>
                  <select value={adminPayForm.month_number} onChange={e => setAdminPayForm({ ...adminPayForm, month_number: e.target.value })}>
                    {Array.from({ length: numMonths }, (_, i) => i + 1).map(mn => (
                      <option key={mn} value={mn}>Month {mn}{selectedEvent.start_month ? ` — ${getMonthLabel(selectedEvent.start_month, mn)}` : ''}</option>
                    ))}
                  </select>
                </div>
              )}
              <div className="field">
                <label>Amount (₹) *</label>
                <input type="number" value={adminPayForm.amount} onChange={e => setAdminPayForm({ ...adminPayForm, amount: e.target.value })} placeholder={selectedEvent?.contribution_type === 'fixed' ? String(selectedEvent.fixed_amount || '0') : '0'} />
              </div>
              <div className="field">
                <label>Payment Mode *</label>
                <div className="radio-group">
                  {['cash', 'online'].map(mode => (
                    <label key={mode} className={`radio-option ${adminPayForm.payment_mode === mode ? 'selected' : ''}`}>
                      <input type="radio" value={mode} checked={adminPayForm.payment_mode === mode} onChange={() => setAdminPayForm({ ...adminPayForm, payment_mode: mode })} />
                      {mode === 'cash' ? '💵 Cash' : '📱 Online'}
                    </label>
                  ))}
                </div>
              </div>
              <div className="field">
                <label>Screenshot <span className="optional">(Optional)</span></label>
                <input type="file" accept="image/*" onChange={e => setAdminPayForm({ ...adminPayForm, screenshot: e.target.files[0] })} ref={adminFileRef} />
                {adminPayForm.screenshot && <span className="file-name">📎 {adminPayForm.screenshot.name}</span>}
              </div>
              <div className="form-actions">
                <button type="button" className="btn-outline" onClick={() => setShowAdminAddPayment(false)}>Cancel</button>
                <button type="submit" className="btn-primary" disabled={adminUploading}>{adminUploading ? 'Saving...' : 'Add & Approve'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add expense modal */}
      {showAddExpense && (
        <div className="modal-overlay" onClick={() => setShowAddExpense(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <h3>Add Event Expense</h3>
            <form onSubmit={addEventExpense} className="form">
              <div className="field"><label>Description *</label><input value={expForm.description} onChange={e => setExpForm({ ...expForm, description: e.target.value })} placeholder="e.g. Decorations" /></div>
              <div className="field"><label>Amount (₹) *</label><input type="number" value={expForm.amount} onChange={e => setExpForm({ ...expForm, amount: e.target.value })} /></div>
              <div className="field"><label>Date *</label><input type="date" value={expForm.expense_date} onChange={e => setExpForm({ ...expForm, expense_date: e.target.value })} /></div>
              <div className="form-actions">
                <button type="button" className="btn-outline" onClick={() => setShowAddExpense(false)}>Cancel</button>
                <button type="submit" className="btn-primary">Add</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

function getOverallStatus(items) {
  if (items.every(i => i.status === 'approved')) return 'approved'
  if (items.some(i => i.status === 'approved') && items.some(i => i.status !== 'approved')) return 'partial_paid'
  if (items.some(i => i.status === 'pending')) return 'pending'
  if (items.some(i => i.status === 'not_submitted')) return 'not_submitted'
  return 'rejected'
}

async function openScreenshot(path) {
  if (!path) return
  const { data, error } = await supabase.storage.from('screenshots').createSignedUrl(path, 120)
  if (error || !data?.signedUrl) { toast.error('Could not load screenshot'); return }
  window.open(data.signedUrl, '_blank')
}

function MonthTile({ item, isAdmin, onApprove, onReject, onAddPayment, onSubmitPayment }) {
  const [showRejectForm, setShowRejectForm] = useState(false)
  const [reason, setReason] = useState('')
  const isNotSubmitted = item.status === 'not_submitted'
  const isPending = item.status === 'pending'
  const tileClass = { approved: 'month-tile-paid', pending: 'month-tile-pending', not_submitted: 'month-tile-unpaid', rejected: 'month-tile-rejected' }[item.status] || 'month-tile-unpaid'
  const statusLabel = item.status === 'approved' ? '✅ Paid' : isPending ? '⏳ Pending' : item.status === 'rejected' ? '❌ Rejected' : 'Not Paid'

  return (
    <div className={`month-tile ${tileClass}`}>
      <div className="month-tile-label">{item._monthLabel}</div>
      <div className="month-tile-status">{statusLabel}</div>
      {!isNotSubmitted && (
        <>
          <div className="month-tile-amount">₹{Number(item.amount).toLocaleString('en-IN')} · {item.payment_mode}</div>
          {item.submitted_at && <div className="month-tile-date">{new Date(item.submitted_at).toLocaleDateString('en-IN')}</div>}
          {item.screenshot_path && <button className="btn-link" style={{ fontSize:'11px', border:'none', background:'none', padding:0, cursor:'pointer' }} onClick={() => openScreenshot(item.screenshot_path)}>📎 Screenshot</button>}
          {item.rejection_reason && <div style={{ color:'var(--danger)', fontSize:'11px' }}>Reason: {item.rejection_reason}</div>}
        </>
      )}
      {isNotSubmitted && isAdmin && onAddPayment && (
        <button className="btn-success btn-sm" style={{ marginTop:'6px', width:'100%' }} onClick={e => { e.stopPropagation(); onAddPayment(item) }}>+ Add Payment</button>
      )}
      {isNotSubmitted && !isAdmin && onSubmitPayment && (
        <button className="btn-primary btn-sm" style={{ marginTop:'6px', width:'100%' }} onClick={e => { e.stopPropagation(); onSubmitPayment(item) }}>Submit</button>
      )}
      {isAdmin && isPending && !showRejectForm && (
        <div className="admin-actions" style={{ marginTop:'6px' }}>
          <button className="btn-success btn-sm" onClick={() => onApprove(item)}>✓</button>
          <button className="btn-danger btn-sm" onClick={() => setShowRejectForm(true)}>✗</button>
        </div>
      )}
      {showRejectForm && (
        <div style={{ display:'flex', flexDirection:'column', gap:'4px', marginTop:'6px' }}>
          <input style={{ padding:'3px 6px', border:'1px solid var(--gray-300)', borderRadius:'var(--radius)', fontSize:'11px' }}
            value={reason} onChange={e => setReason(e.target.value)} placeholder="Reason (optional)" />
          <div className="admin-actions">
            <button className="btn-danger btn-sm" onClick={() => { onReject(item, reason); setShowRejectForm(false) }}>Confirm</button>
            <button className="btn-outline btn-sm" onClick={() => setShowRejectForm(false)}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  )
}

function EventFlatCard({ group, isAdmin, numMonths, onApprove, onReject, onAddPayment, onSubmitPayment }) {
  const [showDetail, setShowDetail] = useState(false)
  const overallStatus = getOverallStatus(group.items)
  const statusLabel = { approved:'✅ Paid', pending:'⏳ Pending', not_submitted:'Not Paid', rejected:'❌ Rejected', partial_paid:'⚡ Partial' }[overallStatus]
  const statusClass = { approved:'status-approved', pending:'status-pending', not_submitted:'status-not-submitted', rejected:'status-rejected', partial_paid:'status-partial' }[overallStatus]

  const singleItem = group.items[0]
  const singleIsNotSubmitted = singleItem?.status === 'not_submitted'
  const singleIsPending = singleItem?.status === 'pending'
  const [showRejectForm, setShowRejectForm] = useState(false)
  const [reason, setReason] = useState('')

  return (
    <>
      <div className={`event-flat-tile ${overallStatus}`} onClick={() => setShowDetail(true)}>
        <div className="event-tile-header">
          <span className="flat-number">Flat No: {group.flat_no}</span>
          <span className={`status-badge ${statusClass}`}>{statusLabel}</span>
        </div>
        <div className="flat-resident-name">{group.resident_name}</div>
      </div>

      {showDetail && (
        <div className="modal-overlay" onClick={() => { setShowDetail(false); setShowRejectForm(false) }}>
          <div className="modal modal-lg" onClick={e => e.stopPropagation()}>
            <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:'14px' }}>
              <div>
                <h3>Flat {group.flat_no} — {group.resident_name}</h3>
                <span className={`status-badge ${statusClass}`} style={{ marginTop:'4px', display:'inline-block' }}>{statusLabel}</span>
              </div>
              <button className="btn-outline btn-sm" onClick={() => setShowDetail(false)}>✕</button>
            </div>

            {numMonths > 1 ? (
              <div className="month-tiles-grid">
                {[...group.items].sort((a, b) => (a.month_number || 0) - (b.month_number || 0)).map(item => (
                  <MonthTile key={`${item.flat_no}-${item.month_number}`} item={item} isAdmin={isAdmin}
                    onApprove={(i) => { onApprove(i); setShowDetail(false) }} onReject={onReject}
                    onAddPayment={onAddPayment ? (i) => { setShowDetail(false); onAddPayment(i) } : null}
                    onSubmitPayment={onSubmitPayment ? (i) => { setShowDetail(false); onSubmitPayment(i) } : null} />
                ))}
              </div>
            ) : (
              <div style={{ display:'flex', flexDirection:'column', gap:'8px', fontSize:'13px' }}>
                <div><span style={{ color:'var(--gray-500)' }}>Status:</span> <span className={`status-badge ${statusClass}`}>{statusLabel}</span></div>
                {!singleIsNotSubmitted && singleItem && (
                  <>
                    <div><span style={{ color:'var(--gray-500)' }}>Amount:</span> <strong>₹{Number(singleItem.amount).toLocaleString('en-IN')}</strong></div>
                    <div><span style={{ color:'var(--gray-500)' }}>Mode:</span> {singleItem.payment_mode}</div>
                    {singleItem.submitted_at && <div><span style={{ color:'var(--gray-500)' }}>Submitted:</span> {new Date(singleItem.submitted_at).toLocaleDateString('en-IN')}</div>}
                    {singleItem.screenshot_path && <div><button className="btn-link" style={{ border:'none', background:'none', padding:0, cursor:'pointer' }} onClick={() => openScreenshot(singleItem.screenshot_path)}>📎 View Screenshot</button></div>}
                    {singleItem.rejection_reason && <div style={{ color:'var(--danger)', fontSize:'12px' }}>Reason: {singleItem.rejection_reason}</div>}
                  </>
                )}
                {singleIsNotSubmitted && <div style={{ color:'var(--gray-400)', fontSize:'12px' }}>No payment submitted yet.</div>}
                {singleIsNotSubmitted && isAdmin && onAddPayment && (
                  <button className="btn-success btn-sm" style={{ marginTop:'6px' }} onClick={() => { setShowDetail(false); onAddPayment(singleItem) }}>+ Add Payment</button>
                )}
                {singleIsNotSubmitted && !isAdmin && onSubmitPayment && group.flat_no === singleItem?.flat_no && (
                  <button className="btn-primary btn-sm" style={{ marginTop:'6px' }} onClick={() => { setShowDetail(false); onSubmitPayment(singleItem) }}>Submit Payment</button>
                )}
                {isAdmin && singleIsPending && !showRejectForm && (
                  <div className="admin-actions" style={{ marginTop:'10px' }}>
                    <button className="btn-success" onClick={() => { onApprove(singleItem); setShowDetail(false) }}>✓ Approve</button>
                    <button className="btn-danger" onClick={() => setShowRejectForm(true)}>✗ Reject</button>
                  </div>
                )}
                {showRejectForm && (
                  <div className="reject-form">
                    <input value={reason} onChange={e => setReason(e.target.value)} placeholder="Reason (optional)" />
                    <button className="btn-danger" onClick={() => { onReject(singleItem, reason); setShowDetail(false); setShowRejectForm(false) }}>Confirm</button>
                    <button className="btn-outline" onClick={() => setShowRejectForm(false)}>Cancel</button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  )
}
