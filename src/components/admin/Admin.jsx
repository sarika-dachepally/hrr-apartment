import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import toast from 'react-hot-toast'

const MONTH_NAMES = ['January','February','March','April','May','June','July','August','September','October','November','December']

export default function Admin() {
  const { flatData, userRole } = useAuth()
  const [tab, setTab] = useState('months')
  const [months, setMonths] = useState([])
  const [flats, setFlats] = useState([])
  const [trashed, setTrashed] = useState([])
  const [excelConfig, setExcelConfig] = useState(null)
  const [showAddMonth, setShowAddMonth] = useState(false)
  const [showResetPwd, setShowResetPwd] = useState(null)
  const [newPwd, setNewPwd] = useState('')
  const _now = new Date()
  const _defaultMonthLabel = MONTH_NAMES[_now.getMonth()] + ' ' + _now.getFullYear()
  const _defaultMonthDate = _now.getFullYear() + '-' + String(_now.getMonth() + 1).padStart(2, '0') + '-01'
  const [monthForm, setMonthForm] = useState({ month_label: _defaultMonthLabel, month_date: _defaultMonthDate, maintenance_amount: '', opening_balance: '', is_current: false })
  const [loading, setLoading] = useState(true)
  const [searchPwd, setSearchPwd] = useState('')
  const [filterFloorPwd, setFilterFloorPwd] = useState('all')
  const [editingMaintMonth, setEditingMaintMonth] = useState(null)
  const [maintAmountVal, setMaintAmountVal] = useState('')
  const [roles, setRoles] = useState({ president: null, treasurer: null })
  const [allFlats, setAllFlats] = useState([])
  const [transferRole, setTransferRole] = useState(null)
  const [transferFlat, setTransferFlat] = useState('')
  const [confirmTransfer, setConfirmTransfer] = useState(null)

  useEffect(() => { loadAll() }, [tab])

  async function loadAll() {
    setLoading(true)
    if (tab === 'months') {
      const { data } = await supabase.from('months').select('*').order('month_date', { ascending: true })
      setMonths(data || [])
    }
    if (tab === 'passwords') {
      const { data } = await supabase.from('flats').select('flat_no, resident_name, login_username').order('flat_no')
      setFlats(data || [])
    }
    if (tab === 'trash') {
      const { data } = await supabase.from('trashed_screenshots').select('*').eq('restored', false).order('trashed_at', { ascending: false })
      setTrashed(data || [])
    }
    if (tab === 'excel') {
      const { data } = await supabase.from('excel_column_configs').select('*').eq('name', 'default').single()
      setExcelConfig(data)
    }
    if (tab === 'roles') {
      const [{ data: rolesData }, { data: allFlatsData }] = await Promise.all([
        supabase.from('user_roles').select('*').in('role', ['president', 'treasurer']),
        supabase.from('flats').select('flat_no, resident_name').order('flat_no')
      ])
      const presRow = rolesData?.find(r => r.role === 'president')
      const treaRow = rolesData?.find(r => r.role === 'treasurer')
      setRoles({
        president: presRow ? { flat_no: presRow.flat_no, resident_name: allFlatsData?.find(f => f.flat_no === presRow.flat_no)?.resident_name } : null,
        treasurer: treaRow ? { flat_no: treaRow.flat_no, resident_name: allFlatsData?.find(f => f.flat_no === treaRow.flat_no)?.resident_name } : null
      })
      setAllFlats(allFlatsData || [])
    }
    setLoading(false)
  }

  async function executeTransfer() {
    const { role, flat_no } = confirmTransfer
    const { error } = await supabase.from('user_roles').update({ flat_no }).eq('role', role)
    if (error) return toast.error(error.message)

    const isSelfTransfer = role === 'president' && flatData?.flat_no === roles.president?.flat_no
    if (isSelfTransfer) {
      toast.success('Your President role has been transferred. Logging you out...')
      await supabase.auth.signOut()
      return
    }

    toast.success(`${role === 'president' ? 'President' : 'Treasurer'} role transferred to Flat ${flat_no}`)
    setConfirmTransfer(null)
    setTransferRole(null)
    setTransferFlat('')
    loadAll()
  }

  // Months
  async function saveMonth(e) {
    e.preventDefault()
    if (!monthForm.month_label || !monthForm.month_date) return toast.error('Fill month details')
    if (monthForm.is_current) {
      await supabase.from('months').update({ is_current: false }).neq('id', 'none')
    }
    const { error } = await supabase.from('months').insert({ ...monthForm, maintenance_amount: Number(monthForm.maintenance_amount)||0, opening_balance: Number(monthForm.opening_balance)||0 })
    if (error) return toast.error(error.message)
    toast.success('Month added')
    setShowAddMonth(false)
    setMonthForm({ month_label: _defaultMonthLabel, month_date: _defaultMonthDate, maintenance_amount:'', opening_balance:'', is_current:false })
    loadAll()
  }

  async function setCurrentMonth(id) {
    await supabase.from('months').update({ is_current: false }).neq('id', 'none')
    await supabase.from('months').update({ is_current: true }).eq('id', id)
    toast.success('Current month updated')
    loadAll()
  }

  async function saveMaintAmount(month) {
    const val = Number(maintAmountVal)
    if (isNaN(val) || val < 0) return toast.error('Enter a valid amount')
    const { error } = await supabase.from('months').update({ maintenance_amount: val }).eq('id', month.id)
    if (error) return toast.error(error.message)
    toast.success('Maintenance amount updated')
    setEditingMaintMonth(null)
    loadAll()
  }

  async function deleteMonth(id) {
    if (!confirm('Delete this month and all its payment records?')) return
    await supabase.from('months').delete().eq('id', id)
    toast.success('Month deleted')
    loadAll()
  }

  // Password reset (admin sets password for a flat)
  async function resetPassword(flat) {
    if (!newPwd || newPwd.length < 6) return toast.error('Password must be at least 6 characters')
    // In production: call a Supabase Edge Function that uses admin API to update user password
    // For now we show instruction
    toast.success(`Password reset initiated for ${flat.login_username}. In production this calls the admin API.`)
    setShowResetPwd(null)
    setNewPwd('')
  }

  // Trash management
  async function restoreScreenshot(item) {
    await supabase.from('trashed_screenshots').update({ restored: true }).eq('id', item.id)
    toast.success('Screenshot marked as restored')
    loadAll()
  }

  async function permanentDelete(item) {
    if (!confirm('Permanently delete this screenshot?')) return
    if (item.original_path) {
      await supabase.storage.from('screenshots').remove([item.original_path])
    }
    await supabase.from('trashed_screenshots').delete().eq('id', item.id)
    toast.success('Permanently deleted')
    loadAll()
  }

  async function viewTrashScreenshot(path) {
    if (!path) return
    const { data, error } = await supabase.storage.from('screenshots').createSignedUrl(path, 120)
    if (error || !data?.signedUrl) { toast.error('Could not load screenshot'); return }
    window.open(data.signedUrl, '_blank')
  }

  // Excel column config
  async function saveExcelConfig(cols) {
    await supabase.from('excel_column_configs').update({ columns: cols, updated_at: new Date().toISOString() }).eq('name', 'default')
    toast.success('Excel template saved')
  }

  const daysLeft = (deleteAt) => {
    const diff = new Date(deleteAt) - new Date()
    return Math.max(0, Math.ceil(diff / (1000 * 60 * 60 * 24)))
  }

  if (loading) return <div className="page-loader">Loading...</div>

  return (
    <div className="page">
      <div className="page-header"><h2>⚙️ Admin Panel</h2></div>

      <div className="admin-tabs">
        {['months','passwords','excel','trash', ...(userRole === 'president' ? ['roles'] : [])].map(t => (
          <button key={t} className={`admin-tab ${tab === t ? 'active' : ''}`} onClick={() => setTab(t)}>
            {t === 'months' ? '📅 Months' : t === 'passwords' ? '🔑 Passwords' : t === 'excel' ? '📊 Excel Format' : t === 'trash' ? '🗑 Trash' : '👥 Roles'}
          </button>
        ))}
      </div>

      {/* MONTHS TAB */}
      {tab === 'months' && (
        <div>
          <div className="section-header" style={{ marginBottom:'10px' }}>
            <h3>All Months <span style={{ fontWeight:400, color:'var(--gray-500)', fontSize:'12px' }}>({months.length})</span></h3>
            <button className="btn-primary" onClick={() => setShowAddMonth(true)}>+ Add Month</button>
          </div>
          <div className="admin-months-grid">
            {months.slice().sort((a, b) => new Date(a.month_date) - new Date(b.month_date)).map(m => (
              <div key={m.id} className={`month-card ${m.is_current ? 'current' : ''}`}>
                <div className="month-card-header">
                  <span className="month-card-label">{m.month_label}</span>
                  {m.is_current && <span className="current-badge">Current</span>}
                </div>
                {editingMaintMonth === m.id ? (
                  <div className="inline-edit-group" style={{ marginTop:'2px' }}>
                    <input type="number" className="inline-input" style={{ width:'80px' }} value={maintAmountVal} onChange={e => setMaintAmountVal(e.target.value)} autoFocus />
                    <button className="btn-success btn-sm" onClick={() => saveMaintAmount(m)}>✓</button>
                    <button className="btn-outline btn-sm" onClick={() => setEditingMaintMonth(null)}>✕</button>
                  </div>
                ) : (
                  <div className="month-card-amount">
                    ₹{Number(m.maintenance_amount).toLocaleString('en-IN')}<span style={{ color:'var(--gray-400)' }}>/flat</span>
                    <button className="btn-link" style={{ fontSize:'11px', padding:'0', marginLeft:'2px' }} onClick={() => { setMaintAmountVal(String(m.maintenance_amount)); setEditingMaintMonth(m.id) }}>✏️</button>
                  </div>
                )}
                <div className="month-card-balance">Opening: ₹{Number(m.opening_balance).toLocaleString('en-IN')}</div>
                <div className="month-card-actions">
                  {!m.is_current && <button className="btn-outline btn-sm" onClick={() => setCurrentMonth(m.id)}>Set Current</button>}
                  <button className="btn-danger-sm" style={{ marginLeft:'auto' }} onClick={() => deleteMonth(m.id)}>🗑</button>
                </div>
              </div>
            ))}
          </div>

          {showAddMonth && (
            <div className="modal-overlay" onClick={() => setShowAddMonth(false)}>
              <div className="modal" onClick={e => e.stopPropagation()}>
                <h3>Add Month</h3>
                <form onSubmit={saveMonth} className="form">
                  <div className="fields-row">
                    <div className="field">
                      <label>Month</label>
                      <select value={monthForm.month_label.split(' ')[0]} onChange={e => {
                          const mon = e.target.value
                          const yr = monthForm.month_label.split(' ')[1] || new Date().getFullYear()
                          setMonthForm({...monthForm, month_label: mon + ' ' + yr, month_date: yr + '-' + String(MONTH_NAMES.indexOf(mon) + 1).padStart(2, '0') + '-01'})
                        }}>
                        {MONTH_NAMES.map(m => <option key={m}>{m}</option>)}
                      </select>
                    </div>
                    <div className="field">
                      <label>Year</label>
                      <input type="number" value={monthForm.month_label.split(' ')[1] || new Date().getFullYear()} onChange={e => {
                          const yr = e.target.value
                          const mon = monthForm.month_label.split(' ')[0] || MONTH_NAMES[new Date().getMonth()]
                          setMonthForm({...monthForm, month_label: mon + ' ' + yr, month_date: yr + '-' + String(MONTH_NAMES.indexOf(mon) + 1).padStart(2, '0') + '-01'})
                        }} min={2020} max={2030} />
                    </div>
                  </div>
                  <div className="field"><label>Maintenance Amount (₹ per flat)</label><input type="number" value={monthForm.maintenance_amount} onChange={e => setMonthForm({...monthForm, maintenance_amount: e.target.value})} /></div>
                  <div className="field"><label>Opening Balance (₹)</label><input type="number" value={monthForm.opening_balance} onChange={e => setMonthForm({...monthForm, opening_balance: e.target.value})} /></div>
                  <div className="field">
                    <label className="checkbox-label">
                      <input type="checkbox" checked={monthForm.is_current} onChange={e => setMonthForm({...monthForm, is_current: e.target.checked})} />
                      Set as current month
                    </label>
                  </div>
                  <div className="form-actions">
                    <button type="button" className="btn-outline" onClick={() => setShowAddMonth(false)}>Cancel</button>
                    <button type="submit" className="btn-primary">Add Month</button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      )}

      {/* PASSWORDS TAB */}
      {tab === 'passwords' && (
        <div>
          <div className="event-filters-bar">
            <input className="search-input" placeholder="🔍 Search flat, name, username..." value={searchPwd} onChange={e => setSearchPwd(e.target.value)} />
            <div className="event-filters-sep" />
            <div className="filter-group">
              {['all','1','2','3','4','5'].map(f => (
                <button key={f} className={`filter-tab ${filterFloorPwd === f ? 'active' : ''}`} onClick={() => setFilterFloorPwd(f)}>
                  {f === 'all' ? 'All Floors' : `Floor ${f}`}
                </button>
              ))}
            </div>
          </div>

          {(() => {
            const filtered = flats.filter(f => {
              const matchFloor = filterFloorPwd === 'all' || f.flat_no?.toString()[0] === filterFloorPwd
              const q = searchPwd.trim().toLowerCase()
              const matchSearch = !q || f.flat_no?.toLowerCase().includes(q) || f.resident_name?.toLowerCase().includes(q) || f.login_username?.toLowerCase().includes(q)
              return matchFloor && matchSearch
            })
            const PwdCard = ({ flat }) => (
              <div className="flat-card">
                <div className="flat-card-header">
                  <div className="flat-number">Flat No: {flat.flat_no}</div>
                  <span className="username-badge">{flat.login_username}</span>
                </div>
                <div className="flat-card-footer">
                  <div className="flat-resident-name">{flat.resident_name}</div>
                  <button className="btn-link" style={{ fontSize:'12px', padding:'0', flexShrink:0 }} onClick={() => { setShowResetPwd(flat); setNewPwd('') }}>🔑</button>
                </div>
              </div>
            )
            if (filterFloorPwd === 'all') return (
              <div className="floors-wrapper">
                <div className="floors-layout">
                  {['1','2','3','4','5'].map(floor => {
                    const floorFlats = filtered.filter(f => f.flat_no?.toString()[0] === floor)
                    return (
                      <div key={floor} className="floor-column">
                        <div className="floor-column-header">Floor {floor}</div>
                        {floorFlats.length === 0
                          ? <div className="floor-empty">No flats</div>
                          : floorFlats.map(flat => <PwdCard key={flat.flat_no} flat={flat} />)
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
                  Floor {filterFloorPwd}
                  <span className="floor-row-count">{filtered.length} flat{filtered.length !== 1 ? 's' : ''}</span>
                </div>
                <div className="floor-row-cards">
                  {filtered.length === 0
                    ? <span className="floor-empty">No flats match</span>
                    : filtered.map(flat => <PwdCard key={flat.flat_no} flat={flat} />)
                  }
                </div>
              </div>
            )
          })()}

          {showResetPwd && (
            <div className="modal-overlay" onClick={() => setShowResetPwd(null)}>
              <div className="modal" onClick={e => e.stopPropagation()}>
                <h3>Reset Password — {showResetPwd.login_username}</h3>
                <div className="form">
                  <div className="field">
                    <label>New Password (min 6 characters)</label>
                    <input type="password" value={newPwd} onChange={e => setNewPwd(e.target.value)} placeholder="Enter new password" autoFocus />
                  </div>
                  <div className="form-actions">
                    <button className="btn-outline" onClick={() => setShowResetPwd(null)}>Cancel</button>
                    <button className="btn-primary" onClick={() => resetPassword(showResetPwd)}>Reset Password</button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* EXCEL FORMAT TAB */}
      {tab === 'excel' && excelConfig && (
        <ExcelFormatBuilder config={excelConfig} onSave={saveExcelConfig} />
      )}

      {/* TRASH TAB */}
      {tab === 'trash' && (
        <div>
          <p className="section-desc">Screenshots are kept for 20 days after approval. After that they are permanently deleted.</p>
          {trashed.length === 0 ? (
            <div className="empty-state">Trash is empty 🧹</div>
          ) : (
            <div className="trash-list">
              {trashed.map(item => (
                <div key={item.id} className="trash-item">
                  <div className="trash-info">
                    <strong>Flat {item.flat_no}</strong>
                    <span>{item.payment_type} payment</span>
                    <span className={`days-left ${daysLeft(item.delete_at) <= 3 ? 'urgent' : ''}`}>
                      {daysLeft(item.delete_at)} days left
                    </span>
                  </div>
                  <div className="trash-actions">
                    {item.original_path && <button className="btn-link" style={{ border:'none', background:'none', padding:0, cursor:'pointer' }} onClick={() => viewTrashScreenshot(item.original_path)}>👁 View</button>}
                    <button className="btn-outline btn-sm" onClick={() => restoreScreenshot(item)}>↩ Restore</button>
                    <button className="btn-danger-sm" onClick={() => permanentDelete(item)}>🗑 Delete Now</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ROLES TAB — president only */}
      {tab === 'roles' && (
        <div>
          <p className="section-desc role-note">
            Only the President can transfer roles. The outgoing role holder will be logged out immediately.
          </p>
          <div className="roles-grid">
            {['president','treasurer'].map(role => {
              const holder = roles[role]
              return (
                <div key={role} className="role-card">
                  <div className="role-card-header">
                    <span className="role-card-title">{role === 'president' ? '🏛 President' : '💼 Treasurer'}</span>
                  </div>
                  {holder ? (
                    <div className="role-card-info">
                      <strong>Flat {holder.flat_no}</strong>
                      <span>{holder.resident_name || '—'}</span>
                    </div>
                  ) : (
                    <div className="role-card-info"><span>No holder assigned</span></div>
                  )}
                  <button className="btn-outline btn-sm" style={{marginTop:'12px'}} onClick={() => { setTransferRole(role); setTransferFlat('') }}>
                    Transfer Role
                  </button>
                </div>
              )
            })}
          </div>

          {/* Step 1: Select new flat modal */}
          {transferRole && !confirmTransfer && (
            <div className="modal-overlay" onClick={() => { setTransferRole(null); setTransferFlat('') }}>
              <div className="modal" onClick={e => e.stopPropagation()}>
                <h3>Transfer {transferRole === 'president' ? 'President' : 'Treasurer'} Role</h3>
                <div className="form">
                  <div className="field">
                    <label>New Role Holder</label>
                    <select value={transferFlat} onChange={e => setTransferFlat(e.target.value)}>
                      <option value="">Select flat...</option>
                      {allFlats
                        .filter(f => f.flat_no !== roles.president?.flat_no && f.flat_no !== roles.treasurer?.flat_no)
                        .map(f => (
                          <option key={f.flat_no} value={f.flat_no}>
                            {f.flat_no}{f.resident_name ? ` — ${f.resident_name}` : ''}
                          </option>
                        ))
                      }
                    </select>
                  </div>
                  <div className="form-actions">
                    <button className="btn-outline" onClick={() => { setTransferRole(null); setTransferFlat('') }}>Cancel</button>
                    <button
                      className="btn-primary"
                      disabled={!transferFlat}
                      onClick={() => {
                        const flat = allFlats.find(f => f.flat_no === transferFlat)
                        setConfirmTransfer({ role: transferRole, flat_no: transferFlat, resident_name: flat?.resident_name })
                      }}
                    >
                      Transfer
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Step 2: Confirmation modal */}
          {confirmTransfer && (
            <div className="modal-overlay" onClick={() => setConfirmTransfer(null)}>
              <div className="modal" onClick={e => e.stopPropagation()}>
                <h3>Confirm Role Transfer</h3>
                <p className="section-desc" style={{marginBottom:'8px'}}>
                  Are you sure you want to transfer the <strong>{confirmTransfer.role === 'president' ? 'President' : 'Treasurer'}</strong> role to{' '}
                  <strong>Flat {confirmTransfer.flat_no}{confirmTransfer.resident_name ? ` — ${confirmTransfer.resident_name}` : ''}</strong>?
                  {confirmTransfer.role === 'president' && flatData?.flat_no === roles.president?.flat_no
                    ? ' You will be logged out immediately.'
                    : ' The current holder will be logged out immediately.'
                  }
                </p>
                {confirmTransfer.role === 'treasurer' && (
                  <p className="section-desc" style={{color:'var(--gray-500)',fontSize:'12px',marginBottom:'16px'}}>
                    Note: The outgoing Treasurer will see changes on their next login.
                  </p>
                )}
                <div className="form-actions">
                  <button className="btn-outline" onClick={() => setConfirmTransfer(null)}>Cancel</button>
                  <button className="btn-danger" onClick={executeTransfer}>Confirm Transfer</button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function ExcelFormatBuilder({ config, onSave }) {
  const [columns, setColumns] = useState(config.columns || [])
  const [newColLabel, setNewColLabel] = useState('')

  function addColumn() {
    if (!newColLabel.trim()) return toast.error('Enter column name')
    const key = newColLabel.toLowerCase().replace(/\s+/g, '_')
    setColumns([...columns, { key, label: newColLabel, required: false, editable: true, custom: true }])
    setNewColLabel('')
  }

  function removeColumn(idx) {
    const col = columns[idx]
    if (col.required) return toast.error('Required columns cannot be removed')
    setColumns(columns.filter((_, i) => i !== idx))
  }

  function updateLabel(idx, newLabel) {
    const updated = [...columns]
    updated[idx] = { ...updated[idx], label: newLabel }
    setColumns(updated)
  }

  return (
    <div>
      <p className="section-desc">Customize the Excel upload template. Required columns cannot be renamed or removed. Add custom columns to capture extra data.</p>
      <div className="excel-cols-list">
        {columns.map((col, idx) => (
          <div key={col.key} className="excel-col-item">
            <span className="col-order">{idx + 1}</span>
            <input value={col.label} onChange={e => updateLabel(idx, e.target.value)} disabled={col.required} className={col.required ? 'col-required' : ''} />
            {col.required && <span className="required-badge">required</span>}
            {!col.required && <button className="btn-danger-sm" onClick={() => removeColumn(idx)}>✕</button>}
          </div>
        ))}
      </div>
      <div className="add-col-row">
        <input value={newColLabel} onChange={e => setNewColLabel(e.target.value)} placeholder="New column name..." onKeyDown={e => e.key === 'Enter' && addColumn()} />
        <button className="btn-outline" onClick={addColumn}>+ Add Column</button>
      </div>
      <button className="btn-primary" style={{marginTop:'16px'}} onClick={() => onSave(columns)}>💾 Save Template</button>

      <div className="excel-preview">
        <h4>Preview — Excel Header Row</h4>
        <div className="excel-header-preview">
          {columns.map((col, i) => (
            <div key={i} className={`excel-cell ${col.required ? 'required-cell' : ''}`}>{col.label}</div>
          ))}
        </div>
      </div>
    </div>
  )
}
