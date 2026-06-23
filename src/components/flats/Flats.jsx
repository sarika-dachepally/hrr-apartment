import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import toast from 'react-hot-toast'

const FLOORS = [1,2,3,4,5]
const emptyFlat = { resident_name:'', mobile:'', whatsapp:'', email:'', role:'owner', owner_name:'', owner_contact:'', move_in_date:'', flat_status:'occupied', num_members:1 }

function FlatCard({ flat, onEdit }) {
  return (
    <div className={`flat-card ${flat.flat_status}`}>
      <div className="flat-card-header">
        <div className="flat-number">Flat No: {flat.flat_no}</div>
        <span className="flat-mobile">{flat.mobile}</span>
      </div>
      <div className="flat-card-footer">
        <div className="flat-resident-name">{flat.resident_name}</div>
        <button className="btn-link" style={{ fontSize: '12px', padding: '0', flexShrink: 0 }} onClick={() => onEdit(flat)}>✏️</button>
      </div>
    </div>
  )
}

export default function Flats() {
  const { flatData: myFlat } = useAuth()
  const [flats, setFlats] = useState([])
  const [search, setSearch] = useState('')
  const [filterFloor, setFilterFloor] = useState('all')
  const [filterStatus, setFilterStatus] = useState('all')
  const [editFlat, setEditFlat] = useState(null)
  const [form, setForm] = useState(emptyFlat)
  const [loading, setLoading] = useState(true)

  useEffect(() => { loadFlats() }, [])

  async function loadFlats() {
    const { data } = await supabase.from('flats').select('*').order('flat_no')
    setFlats(data || [])
    setLoading(false)
  }

  function openEdit(flat) {
    setEditFlat(flat)
    setForm({ resident_name: flat.resident_name, mobile: flat.mobile, whatsapp: flat.whatsapp||'', email: flat.email||'', role: flat.role, owner_name: flat.owner_name||'', owner_contact: flat.owner_contact||'', move_in_date: flat.move_in_date||'', flat_status: flat.flat_status, num_members: flat.num_members||1 })
  }

  async function saveFlat(e) {
    e.preventDefault()
    if (!form.resident_name || !form.mobile) return toast.error('Name and mobile are required')
    const { error } = await supabase.from('flats').update({ ...form, updated_at: new Date().toISOString() }).eq('id', editFlat.id)
    if (error) return toast.error(error.message)
    toast.success(`Flat ${editFlat.flat_no} updated`)
    setEditFlat(null)
    await loadFlats()
  }

  const filtered = flats.filter(f => {
    const floor = f.flat_no?.toString()[0]
    const matchFloor = filterFloor === 'all' || floor === filterFloor
    const matchStatus = filterStatus === 'all' || f.flat_status === filterStatus
    const matchSearch = !search || f.flat_no?.includes(search) || f.resident_name?.toLowerCase().includes(search.toLowerCase()) || f.mobile?.includes(search)
    return matchFloor && matchStatus && matchSearch
  })

  if (loading) return <div className="page-loader">Loading...</div>

  return (
    <div className="page">
      <div className="page-header">
        <h2>🏢 Flats & Residents</h2>
        <div className="header-stats">
          <span className="badge-count green">{flats.filter(f=>f.flat_status==='occupied').length} Occupied</span>
          <span className="badge-count amber">{flats.filter(f=>f.flat_status==='vacant').length} Vacant</span>
        </div>
      </div>

      <div className="event-filters-bar">
        <input className="search-input" placeholder="🔍 Search flat, name, mobile..." value={search} onChange={e => setSearch(e.target.value)} />
        <div className="event-filters-sep" />
        <div className="filter-group">
          {['all','occupied','vacant'].map(s => (
            <button key={s} className={`filter-tab ${filterStatus === s ? 'active' : ''}`} onClick={() => setFilterStatus(s)}>
              {s === 'all' ? 'All Status' : s === 'occupied' ? '🏠 Occupied' : '🔓 Vacant'}
            </button>
          ))}
        </div>
        <div className="event-filters-sep" />
        <div className="filter-group">
          {['all','1','2','3','4','5'].map(f => (
            <button key={f} className={`filter-tab ${filterFloor === f ? 'active' : ''}`} onClick={() => setFilterFloor(f)}>
              {f === 'all' ? 'All Floors' : `Floor ${f}`}
            </button>
          ))}
        </div>
      </div>

      {filterFloor === 'all' ? (
        <div className="floors-wrapper">
          <div className="floors-layout">
            {FLOORS.map(floor => {
              const floorFlats = filtered.filter(f => f.flat_no?.toString()[0] === floor.toString())
              return (
                <div key={floor} className="floor-column">
                  <div className="floor-column-header">Floor {floor}</div>
                  {floorFlats.length === 0
                    ? <div className="floor-empty">No flats match</div>
                    : floorFlats.map(flat => <FlatCard key={flat.id} flat={flat} onEdit={openEdit} />)
                  }
                </div>
              )
            })}
          </div>
        </div>
      ) : (
        <div className="floor-row">
          <div className="floor-row-header">
            Floor {filterFloor}
            <span className="floor-row-count">{filtered.length} flat{filtered.length !== 1 ? 's' : ''}</span>
          </div>
          <div className="floor-row-cards">
            {filtered.length === 0
              ? <span className="floor-empty">No flats match</span>
              : filtered.map(flat => <FlatCard key={flat.id} flat={flat} onEdit={openEdit} />)
            }
          </div>
        </div>
      )}

      {/* Edit modal */}
      {editFlat && (
        <div className="modal-overlay" onClick={() => setEditFlat(null)}>
          <div className="modal modal-lg" onClick={e => e.stopPropagation()}>
            <h3>Edit Flat {editFlat.flat_no}</h3>
            <form onSubmit={saveFlat} className="form">
              <div className="fields-row">
                <div className="field"><label>Resident Name *</label><input value={form.resident_name} onChange={e => setForm({...form, resident_name: e.target.value})} /></div>
                <div className="field"><label>Mobile *</label><input value={form.mobile} onChange={e => setForm({...form, mobile: e.target.value})} /></div>
              </div>
              <div className="fields-row">
                <div className="field"><label>WhatsApp</label><input value={form.whatsapp} onChange={e => setForm({...form, whatsapp: e.target.value})} /></div>
                <div className="field"><label>Email</label><input type="email" value={form.email} onChange={e => setForm({...form, email: e.target.value})} /></div>
              </div>
              <div className="fields-row">
                <div className="field">
                  <label>Role</label>
                  <select value={form.role} onChange={e => setForm({...form, role: e.target.value})}>
                    <option value="owner">Owner</option>
                    <option value="tenant">Tenant</option>
                  </select>
                </div>
                <div className="field">
                  <label>Flat Status</label>
                  <select value={form.flat_status} onChange={e => setForm({...form, flat_status: e.target.value})}>
                    <option value="occupied">Occupied</option>
                    <option value="vacant">Vacant</option>
                  </select>
                </div>
              </div>
              {form.role === 'tenant' && (
                <div className="fields-row">
                  <div className="field"><label>Owner Name</label><input value={form.owner_name} onChange={e => setForm({...form, owner_name: e.target.value})} /></div>
                  <div className="field"><label>Owner Contact</label><input value={form.owner_contact} onChange={e => setForm({...form, owner_contact: e.target.value})} /></div>
                </div>
              )}
              <div className="fields-row">
                <div className="field"><label>Move-in Date</label><input type="date" value={form.move_in_date} onChange={e => setForm({...form, move_in_date: e.target.value})} /></div>
                <div className="field"><label>No. of Members</label><input type="number" min={1} value={form.num_members} onChange={e => setForm({...form, num_members: e.target.value})} /></div>
              </div>
              <div className="form-actions">
                <button type="button" className="btn-outline" onClick={() => setEditFlat(null)}>Cancel</button>
                <button type="submit" className="btn-primary">Save Changes</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
