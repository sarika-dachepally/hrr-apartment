import { useEffect, useState, useRef } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { supabase } from '../../lib/supabase'
import * as XLSX from 'xlsx'
import toast from 'react-hot-toast'

export default function Maintenance() {
  const { flatData, isAdmin } = useAuth()
  const [months, setMonths] = useState([])
  const [payments, setPayments] = useState([])
  const [flats, setFlats] = useState([])
  const [filter, setFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [showSubmitForm, setShowSubmitForm] = useState(false)
  const [showAdminAddForm, setShowAdminAddForm] = useState(false)
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState({ amount: '', payment_mode: 'online', screenshot: null })
  const [adminForm, setAdminForm] = useState({ flat_no: '', month_id: '', amount: '', payment_mode: 'cash', screenshot: null })
  const [uploading, setUploading] = useState(false)
  const [adminUploading, setAdminUploading] = useState(false)
  const [filterFloor, setFilterFloor] = useState('all')
  const [submitForMonth, setSubmitForMonth] = useState(null)
  const fileRef = useRef()
  const adminFileRef = useRef()

  useEffect(() => { loadData() }, [])

  async function loadData() {
    const [{ data: monthsData }, { data: flatsData }, { data: paymentsData }] = await Promise.all([
      supabase.from('months').select('*').order('month_date', { ascending: true }),
      supabase.from('flats').select('*').order('flat_no'),
      supabase.from('maintenance_payments').select('*')
    ])
    setMonths(monthsData || [])
    setFlats(flatsData || [])
    setPayments(paymentsData || [])
    setLoading(false)
  }

  async function loadAllPayments() {
    const { data } = await supabase.from('maintenance_payments').select('*')
    setPayments(data || [])
  }

  const currentMonth = months.find(m => m.is_current) || months[months.length - 1]

  // Sort order: Not Paid → Pending Approval → Partial → Paid → Rejected
  function getSortOrder(item) {
    if (item.status === 'not_submitted') return 0
    if (item.status === 'pending') return 1
    if (item.status === 'approved') {
      return (maintenanceAmount > 0 && Number(item.amount) < maintenanceAmount) ? 2 : 3
    }
    return 4
  }

  async function loadHistoricalDues() {
    setHistoricalLoading(true)
    const [{ data: allMonths }, { data: allPayments }] = await Promise.all([
      supabase.from('months').select('*').order('month_date', { ascending: true }),
      supabase.from('maintenance_payments').select('*')
    ])
    const paymentMap = new Map()
    allPayments?.forEach(p => paymentMap.set(`${p.flat_no}-${p.month_id}`, p))
    const items = []
    for (const month of (allMonths || [])) {
      for (const flat of flats) {
        const payment = paymentMap.get(`${flat.flat_no}-${month.id}`)
        if (payment) {
          if (payment.status !== 'approved') {
            items.push({ ...payment, resident_name: flat.resident_name, month_label: month.month_label, month_date: month.month_date, month_maintenance_amount: Number(month.maintenance_amount || 0) })
          }
        } else {
          items.push({ flat_no: flat.flat_no, resident_name: flat.resident_name, status: 'not_submitted', _synthetic: true, month_id: month.id, month_label: month.month_label, month_date: month.month_date, month_maintenance_amount: Number(month.maintenance_amount || 0) })
        }
      }
    }
    const STATUS_PRI = { not_submitted: 0, pending: 1, rejected: 2 }
    items.sort((a, b) => {
      if (a.month_date !== b.month_date) return a.month_date.localeCompare(b.month_date)
      const sd = (STATUS_PRI[a.status] ?? 99) - (STATUS_PRI[b.status] ?? 99)
      if (sd !== 0) return sd
      return a.flat_no.localeCompare(b.flat_no)
    })
    setHistoricalItems(items)
    setHistoricalLoading(false)
  }

  function historicalFiltered() {
    if (!historicalSearch.trim()) return historicalItems
    const q = historicalSearch.trim().toLowerCase()
    return historicalItems.filter(p =>
      p.flat_no?.toLowerCase().includes(q) ||
      p.resident_name?.toLowerCase().includes(q)
    )
  }

  function getMergedList() {
    const paymentMap = new Map(payments.map(p => [`${p.flat_no}-${p.month_id}`, p]))
    const items = []
    for (const month of months) {
      for (const flat of flats) {
        const payment = paymentMap.get(`${flat.flat_no}-${month.id}`)
        if (payment) {
          items.push({ ...payment, resident_name: flat.resident_name, month_label: month.month_label, month_date: month.month_date, month_maintenance_amount: Number(month.maintenance_amount || 0) })
        } else {
          items.push({ flat_no: flat.flat_no, resident_name: flat.resident_name, month_id: month.id, month_label: month.month_label, month_date: month.month_date, month_maintenance_amount: Number(month.maintenance_amount || 0), status: 'not_submitted', _synthetic: true })
        }
      }
    }
    return items
  }

  function getGroupedData() {
    let allItems = getMergedList()
    if (filterFloor !== 'all') allItems = allItems.filter(p => p.flat_no?.toString()[0] === filterFloor)
    if (search.trim()) {
      const q = search.trim().toLowerCase()
      allItems = allItems.filter(p => p.flat_no?.toLowerCase().includes(q) || p.resident_name?.toLowerCase().includes(q))
    }
    const byFlat = new Map()
    allItems.forEach(item => {
      if (!byFlat.has(item.flat_no)) byFlat.set(item.flat_no, { flat_no: item.flat_no, resident_name: item.resident_name, items: [] })
      byFlat.get(item.flat_no).items.push(item)
    })
    let groups = Array.from(byFlat.values())
    if (filter === 'pending') groups = groups.filter(g => g.items.some(i => i.status === 'pending'))
    else if (filter === 'paid') groups = groups.filter(g => g.items.every(i => i.status === 'approved'))
    else if (filter === 'not_submitted') groups = groups.filter(g => g.items.some(i => i.status === 'not_submitted'))
    else if (filter === 'partial_paid') groups = groups.filter(g => g.items.some(i => i.status === 'approved') && g.items.some(i => i.status !== 'approved'))
    return groups
  }

  // Owner: Submit payment (pending approval flow)
  async function handleSubmit(e) {
    e.preventDefault()
    if (!form.amount || Number(form.amount) <= 0) return toast.error('Enter a valid amount')
    const activeMonth = submitForMonth || currentMonth
    if (!activeMonth) return toast.error('No active month found')
    setUploading(true)
    try {
      let screenshotUrl = null, screenshotPath = null
      if (form.screenshot) {
        const ext = form.screenshot.name.split('.').pop()
        const path = `maintenance/${activeMonth.id}/${flatData.flat_no}_${Date.now()}.${ext}`
        const { error: upErr } = await supabase.storage.from('screenshots').upload(path, form.screenshot, { contentType: form.screenshot.type })
        if (upErr) throw upErr
        const { data: urlData } = supabase.storage.from('screenshots').getPublicUrl(path)
        screenshotUrl = urlData.publicUrl
        screenshotPath = path
      }
      const existing = payments.find(p => p.flat_no === flatData.flat_no && p.month_id === activeMonth.id)
      if (existing && existing.status === 'pending') return toast.error('You already have a pending submission. Wait for approval.')
      await supabase.from('maintenance_payments').insert({
        month_id: activeMonth.id,
        flat_no: flatData.flat_no,
        amount: Number(form.amount),
        payment_mode: form.payment_mode,
        screenshot_url: screenshotUrl,
        screenshot_path: screenshotPath,
        status: 'pending'
      })
      toast.success('Payment submitted! Awaiting approval.')
      setShowSubmitForm(false)
      setSubmitForMonth(null)
      setForm({ amount: '', payment_mode: 'online', screenshot: null })
      await loadAllPayments()
    } catch (err) {
      toast.error(err.message || 'Failed to submit')
    } finally {
      setUploading(false)
    }
  }

  // Admin: Add payment directly (auto-approved)
  async function handleAdminAdd(e) {
    e.preventDefault()
    if (!adminForm.flat_no) return toast.error('Select a flat')
    if (!adminForm.month_id) return toast.error('Select a month')
    if (!adminForm.amount || Number(adminForm.amount) <= 0) return toast.error('Enter a valid amount')
    const existing = payments.find(p => p.flat_no === adminForm.flat_no && p.month_id === adminForm.month_id)
    if (existing) return toast.error(`Payment already recorded for Flat ${adminForm.flat_no} this month`)

    setAdminUploading(true)
    try {
      let screenshotUrl = null, screenshotPath = null
      if (adminForm.screenshot) {
        const ext = adminForm.screenshot.name.split('.').pop()
        const path = `maintenance/${adminForm.month_id}/${adminForm.flat_no}_${Date.now()}.${ext}`
        const { error: upErr } = await supabase.storage.from('screenshots').upload(path, adminForm.screenshot, { contentType: adminForm.screenshot.type })
        if (upErr) throw upErr
        const { data: urlData } = supabase.storage.from('screenshots').getPublicUrl(path)
        screenshotUrl = urlData.publicUrl
        screenshotPath = path
      }

      const now = new Date().toISOString()
      const trashAt = new Date(Date.now() + 20 * 24 * 60 * 60 * 1000).toISOString()

      const { data: inserted, error } = await supabase.from('maintenance_payments').insert({
        month_id: adminForm.month_id,
        flat_no: adminForm.flat_no,
        amount: Number(adminForm.amount),
        payment_mode: adminForm.payment_mode,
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
          original_path: screenshotPath,
          original_url: screenshotUrl,
          payment_type: 'maintenance',
          payment_id: inserted.id,
          flat_no: adminForm.flat_no,
          trashed_at: now,
          delete_at: trashAt
        })
      }

      toast.success(`Payment for Flat ${adminForm.flat_no} recorded and approved`)
      setShowAdminAddForm(false)
      setAdminForm({ flat_no: '', month_id: '', amount: '', payment_mode: 'cash', screenshot: null })
      await loadAllPayments()
    } catch (err) {
      toast.error(err.message || 'Failed to add payment')
    } finally {
      setAdminUploading(false)
    }
  }

  // Admin: Approve pending payment
  async function approvePayment(payment) {
    await supabase.from('maintenance_payments').update({
      status: 'approved',
      reviewed_at: new Date().toISOString(),
      reviewed_by: flatData?.flat_no,
      trash_scheduled_at: new Date(Date.now() + 20 * 24 * 60 * 60 * 1000).toISOString()
    }).eq('id', payment.id)
    if (payment.screenshot_path) {
      await supabase.from('trashed_screenshots').insert({
        original_path: payment.screenshot_path,
        original_url: payment.screenshot_url,
        payment_type: 'maintenance',
        payment_id: payment.id,
        flat_no: payment.flat_no,
        trashed_at: new Date().toISOString(),
        delete_at: new Date(Date.now() + 20 * 24 * 60 * 60 * 1000).toISOString()
      })
    }
    toast.success(`Flat ${payment.flat_no} approved`)
    await loadAllPayments()
  }

  async function rejectPayment(payment, reason) {
    await supabase.from('maintenance_payments').update({
      status: 'rejected', reviewed_at: new Date().toISOString(),
      reviewed_by: flatData?.flat_no, rejection_reason: reason
    }).eq('id', payment.id)
    toast.success('Payment rejected')
    await loadAllPayments()
  }

  function exportExcel() {
    const rows = getMergedList().map(item => ({
      'Month': item.month_label,
      'Flat No': item.flat_no,
      'Resident Name': item.resident_name,
      'Amount (₹)': item.amount || '',
      'Payment Mode': item.payment_mode || '',
      'Status': item.status === 'not_submitted' ? 'Not Paid' : item.status,
      'Submitted At': item.submitted_at ? new Date(item.submitted_at).toLocaleDateString('en-IN') : ''
    }))
    const ws = XLSX.utils.json_to_sheet(rows)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Maintenance')
    XLSX.writeFile(wb, `Maintenance_All_Months.xlsx`)
  }

  async function handleBulkImport(e) {
    const file = e.target.files[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = async (evt) => {
      try {
        const wb = XLSX.read(evt.target.result, { type: 'binary' })
        const ws = wb.Sheets[wb.SheetNames[0]]
        const rows = XLSX.utils.sheet_to_json(ws)
        let success = 0, errors = 0
        for (const row of rows) {
          const flatNo = row['Flat No']?.toString().trim()
          const amount = Number(row['Amount (₹)'] || row['Amount'] || 0)
          const mode = (row['Payment Mode'] || 'cash').toLowerCase()
          const status = (row['Status'] || 'approved').toLowerCase()
          if (!flatNo || !amount) { errors++; continue }
          const { error } = await supabase.from('maintenance_payments').upsert({
            month_id: currentMonth?.id,
            flat_no: flatNo,
            amount,
            payment_mode: ['cash','online'].includes(mode) ? mode : 'cash',
            status: ['pending','approved','rejected'].includes(status) ? status : 'approved',
            reviewed_at: status === 'approved' ? new Date().toISOString() : null,
            reviewed_by: flatData?.flat_no
          }, { onConflict: 'month_id,flat_no' })
          if (error) errors++
          else success++
        }
        toast.success(`Imported ${success} records${errors > 0 ? `, ${errors} failed` : ''}`)
        await loadAllPayments()
      } catch {
        toast.error('Failed to parse Excel file')
      }
    }
    reader.readAsBinaryString(file)
    e.target.value = ''
  }

  const myCurrentPayment = payments.find(p => p.flat_no === flatData?.flat_no && p.month_id === currentMonth?.id)
  const pendingCount = payments.filter(p => p.status === 'pending').length

  if (loading) return <div className="page-loader">Loading...</div>

  return (
    <div className="page">
      <div className="page-header">
        <h2>💳 Maintenance</h2>
        <div className="header-actions">
          {isAdmin && (
            <>
              <button className="btn-outline" onClick={exportExcel}>⬇ Export Excel</button>
              <label className="btn-outline" style={{cursor:'pointer'}}>
                ⬆ Import Excel
                <input type="file" accept=".xlsx,.xls,.csv" style={{display:'none'}} onChange={handleBulkImport} />
              </label>
              <button className="btn-primary" onClick={() => { setAdminForm({ flat_no: '', month_id: currentMonth?.id || '', amount: '', payment_mode: 'cash', screenshot: null }); setShowAdminAddForm(true) }}>+ Add Payment</button>
            </>
          )}
          {!isAdmin && !myCurrentPayment && currentMonth && (
            <button className="btn-primary" onClick={() => setShowSubmitForm(true)}>+ Submit Payment</button>
          )}
        </div>
      </div>

      {/* Pending approval banner */}
      {isAdmin && pendingCount > 0 && (
        <button className="pending-banner" onClick={() => setFilter('pending')}>
          ⏳ {pendingCount} payment{pendingCount > 1 ? 's' : ''} pending approval — click to review
        </button>
      )}

      {/* Filters + search */}
      <div className="event-filters-bar">
        <input type="text" className="search-input" placeholder="🔍 Search flat or name..."
          value={search} onChange={e => setSearch(e.target.value)} />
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

      {/* Owner: Submit payment modal */}
      {showSubmitForm && (
        <div className="modal-overlay" onClick={() => { setShowSubmitForm(false); setSubmitForMonth(null) }}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <h3>Submit Payment — {(submitForMonth || currentMonth)?.month_label}</h3>
            <form onSubmit={handleSubmit} className="form">
              <div className="field">
                <label>Amount (₹) *</label>
                <input type="number" value={form.amount} onChange={e => setForm({...form, amount: e.target.value})} placeholder={(submitForMonth || currentMonth)?.maintenance_amount || '0'} />
              </div>
              <div className="field">
                <label>Payment Mode *</label>
                <div className="radio-group">
                  {['cash','online'].map(mode => (
                    <label key={mode} className={`radio-option ${form.payment_mode === mode ? 'selected' : ''}`}>
                      <input type="radio" value={mode} checked={form.payment_mode === mode} onChange={() => setForm({...form, payment_mode: mode})} />
                      {mode === 'cash' ? '💵 Cash' : '📱 Online'}
                    </label>
                  ))}
                </div>
              </div>
              <div className="field">
                <label>Payment Screenshot <span className="optional">(Optional)</span></label>
                <input type="file" accept="image/*" onChange={e => setForm({...form, screenshot: e.target.files[0]})} ref={fileRef} />
                {form.screenshot && <span className="file-name">📎 {form.screenshot.name}</span>}
              </div>
              <div className="form-actions">
                <button type="button" className="btn-outline" onClick={() => setShowSubmitForm(false)}>Cancel</button>
                <button type="submit" className="btn-primary" disabled={uploading}>{uploading ? 'Submitting...' : 'Submit Payment'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Admin: Add payment modal */}
      {showAdminAddForm && (
        <div className="modal-overlay" onClick={() => setShowAdminAddForm(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <h3>Add Payment</h3>
            <form onSubmit={handleAdminAdd} className="form">
              <div className="field">
                <label>Month *</label>
                <select value={adminForm.month_id} onChange={e => setAdminForm({...adminForm, month_id: e.target.value})}>
                  <option value="">Select month...</option>
                  {months.map(m => <option key={m.id} value={m.id}>{m.month_label}{m.is_current ? ' (Current)' : ''}</option>)}
                </select>
              </div>
              <div className="field">
                <label>Flat *</label>
                <select value={adminForm.flat_no} onChange={e => setAdminForm({...adminForm, flat_no: e.target.value})}>
                  <option value="">Select flat...</option>
                  {flats.map(f => <option key={f.flat_no} value={f.flat_no}>{f.flat_no}{f.resident_name ? ` — ${f.resident_name}` : ''}</option>)}
                </select>
              </div>
              <div className="field">
                <label>Amount (₹) *</label>
                <input type="number" value={adminForm.amount} onChange={e => setAdminForm({...adminForm, amount: e.target.value})} />
              </div>
              <div className="field">
                <label>Payment Mode *</label>
                <div className="radio-group">
                  {['cash','online'].map(mode => (
                    <label key={mode} className={`radio-option ${adminForm.payment_mode === mode ? 'selected' : ''}`}>
                      <input type="radio" value={mode} checked={adminForm.payment_mode === mode} onChange={() => setAdminForm({...adminForm, payment_mode: mode})} />
                      {mode === 'cash' ? '💵 Cash' : '📱 Online'}
                    </label>
                  ))}
                </div>
              </div>
              <div className="field">
                <label>Screenshot <span className="optional">(Optional)</span></label>
                <input type="file" accept="image/*" onChange={e => setAdminForm({...adminForm, screenshot: e.target.files[0]})} ref={adminFileRef} />
                {adminForm.screenshot && <span className="file-name">📎 {adminForm.screenshot.name}</span>}
              </div>
              <div className="form-actions">
                <button type="button" className="btn-outline" onClick={() => setShowAdminAddForm(false)}>Cancel</button>
                <button type="submit" className="btn-primary" disabled={adminUploading}>{adminUploading ? 'Saving...' : 'Add & Approve'}</button>
              </div>
            </form>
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
                          <PaymentCard key={g.flat_no} group={g} isAdmin={isAdmin}
                            onApprove={approvePayment} onReject={rejectPayment}
                            onAddPayment={isAdmin ? (item) => { setAdminForm({ flat_no: item.flat_no, month_id: item.month_id, amount: String(item.month_maintenance_amount || ''), payment_mode: 'cash', screenshot: null }); setShowAdminAddForm(true) } : null}
                            onSubmitPayment={!isAdmin && g.flat_no === flatData?.flat_no ? (item) => { setSubmitForMonth(months.find(m => m.id === item.month_id) || null); setShowSubmitForm(true) } : null} />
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
                    <PaymentCard key={g.flat_no} group={g} isAdmin={isAdmin}
                      onApprove={approvePayment} onReject={rejectPayment}
                      onAddPayment={isAdmin ? (item) => { setAdminForm({ flat_no: item.flat_no, month_id: item.month_id, amount: String(item.month_maintenance_amount || ''), payment_mode: 'cash', screenshot: null }); setShowAdminAddForm(true) } : null}
                      onSubmitPayment={!isAdmin ? (item) => { setSubmitForMonth(months.find(m => m.id === item.month_id) || null); setShowSubmitForm(true) } : null} />
                  ))
              }
            </div>
          </div>
        )
      })()}
    </div>
  )
}

function getMaintOverallStatus(items) {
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

function MaintMonthTile({ item, isAdmin, onApprove, onReject, onAddPayment, onSubmitPayment }) {
  const [showRejectForm, setShowRejectForm] = useState(false)
  const [reason, setReason] = useState('')
  const isNotSubmitted = item.status === 'not_submitted'
  const isPending = item.status === 'pending'
  const isPartial = item.status === 'approved' && item.month_maintenance_amount > 0 && Number(item.amount) < item.month_maintenance_amount
  const shortfall = isPartial ? item.month_maintenance_amount - Number(item.amount) : 0
  const tileClass = isPartial ? 'month-tile-partial' : { approved:'month-tile-paid', pending:'month-tile-pending', not_submitted:'month-tile-unpaid', rejected:'month-tile-rejected' }[item.status] || 'month-tile-unpaid'
  const statusLabel = isNotSubmitted ? 'Not Paid' : isPartial ? '⚠ Partial' : item.status === 'approved' ? '✅ Paid' : isPending ? '⏳ Pending' : '❌ Rejected'

  return (
    <div className={`month-tile ${tileClass}`}>
      <div className="month-tile-label">{item.month_label}</div>
      <div className="month-tile-status">{statusLabel}</div>
      {!isNotSubmitted && (
        <>
          <div className="month-tile-amount">₹{Number(item.amount).toLocaleString('en-IN')} · {item.payment_mode}</div>
          {isPartial && <div style={{ fontSize:'10px', color:'var(--warning)' }}>₹{shortfall.toLocaleString('en-IN')} short</div>}
          {item.submitted_at && <div className="month-tile-date">{new Date(item.submitted_at).toLocaleDateString('en-IN')}</div>}
          {item.screenshot_path && <button className="btn-link" style={{ fontSize:'11px', border:'none', background:'none', padding:0, cursor:'pointer' }} onClick={() => openScreenshot(item.screenshot_path)}>📎 Screenshot</button>}
          {item.rejection_reason && <div style={{ color:'var(--danger)', fontSize:'11px' }}>Reason: {item.rejection_reason}</div>}
        </>
      )}
      {isNotSubmitted && item.month_maintenance_amount > 0 && <div style={{ color:'var(--danger)', fontSize:'11px' }}>Due: ₹{item.month_maintenance_amount.toLocaleString('en-IN')}</div>}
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

function PaymentCard({ group, isAdmin, onApprove, onReject, onAddPayment, onSubmitPayment }) {
  const [showDetail, setShowDetail] = useState(false)
  const overallStatus = getMaintOverallStatus(group.items)
  const badgeClass = { approved:'status-approved', pending:'status-pending', not_submitted:'status-not-submitted', rejected:'status-rejected', partial_paid:'status-partial' }[overallStatus]
  const badgeLabel = { approved:'✅ Paid', pending:'⏳ Pending', not_submitted:'Not Paid', rejected:'❌ Rejected', partial_paid:'⚡ Partial' }[overallStatus]

  return (
    <>
      <div className={`event-flat-tile ${overallStatus}`} onClick={() => setShowDetail(true)}>
        <div className="event-tile-header">
          <span className="flat-number">Flat No: {group.flat_no}</span>
          <span className={`status-badge ${badgeClass}`}>{badgeLabel}</span>
        </div>
        <div className="flat-resident-name">{group.resident_name}</div>
      </div>

      {showDetail && (
        <div className="modal-overlay" onClick={() => setShowDetail(false)}>
          <div className="modal modal-lg" onClick={e => e.stopPropagation()}>
            <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:'14px' }}>
              <div>
                <h3>Flat {group.flat_no} — {group.resident_name}</h3>
                <span className={`status-badge ${badgeClass}`} style={{ marginTop:'4px', display:'inline-block' }}>{badgeLabel}</span>
              </div>
              <button className="btn-outline btn-sm" onClick={() => setShowDetail(false)}>✕</button>
            </div>
            <div className="month-tiles-grid">
              {[...group.items].sort((a, b) => (a.month_date || '').localeCompare(b.month_date || '')).map((item, i) => (
                <MaintMonthTile key={item.id || `${item.flat_no}-${item.month_id}`} item={item} isAdmin={isAdmin}
                  onApprove={(p) => { onApprove(p); setShowDetail(false) }} onReject={onReject}
                  onAddPayment={onAddPayment ? (i) => { setShowDetail(false); onAddPayment(i) } : null}
                  onSubmitPayment={onSubmitPayment ? (i) => { setShowDetail(false); onSubmitPayment(i) } : null} />
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
