'use client'
import { useState, useEffect } from 'react'
import { createClient } from '../lib/supabase'

// Employment History (Staff profile → Overview)
// One row per position held at OHT, stored in `staff_employment_history`.
// end_date = null means it's their CURRENT position.
// "Record promotion / change" closes the current position the day before the effective date,
// opens the new one, and updates the staff record (role, type, company, monthly pay) to match.

const ROLES = ['Managing Director','CEO','Cafe Supervisor','Cafe Operations Support','Senior Barista','Junior Barista - Milk Station','Junior Barista - Cashier','Executive Chef','Sous Chef','Kitchen Staff','R&D Specialist','HR Assistant']
const TYPES = ['Full-time','Part-time','Freelancer','Contract']
const COMPANIES = ['OH HEY THERE Corp.','OHT Cafe','OHT Advertising Services']
const CHANGE_TYPES = ['Hired','Promotion','Change of status','Transfer','Salary adjustment','Re-hired','Other']
const CHANGE_COLORS = { 'Hired':'#4a90c4', 'Promotion':'#7ab648', 'Change of status':'#b06af5', 'Transfer':'#d4a843', 'Salary adjustment':'#2d7a6a', 'Re-hired':'#4a90c4', 'Other':'#7a6a50' }

const fmtD = d => d ? new Date(d + 'T00:00:00').toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : ''
const addDays = (iso, n) => { const d = new Date(iso + 'T00:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10) }
const todayISO = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10) }
function duration(start, end) {
  if (!start) return ''
  const days = (new Date((end || todayISO()) + 'T00:00:00') - new Date(start + 'T00:00:00')) / 86400000 + 1
  const months = Math.round(days / 30.4375)
  if (months < 1) return 'less than a month'
  const y = Math.floor(months / 12), m = months % 12
  return [y ? `${y} yr${y > 1 ? 's' : ''}` : '', m ? `${m} mo${m > 1 ? 's' : ''}` : ''].filter(Boolean).join(' ')
}
const peso = n => '₱' + Number(n).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const rateLabel = (rate, type) => rate ? `${peso(rate)}${type === 'Full-time' ? '/mo' : type === 'Contract' ? '/hr' : '/day'}` : ''

const lbl = { fontSize: 10, fontWeight: 700, letterSpacing: 1, textTransform: 'uppercase', color: 'var(--text-muted)', margin: '0 0 3px', display: 'block' }
const inp = { width: '100%', boxSizing: 'border-box', fontSize: 13, padding: '6px 9px', border: '1px solid var(--border)', borderRadius: 7, background: 'var(--surface)', fontFamily: "'DM Sans',sans-serif", color: 'var(--text-primary)', outline: 'none' }
const btn = (bg, color, border) => ({ padding: '5px 11px', background: bg, color, border: border || 'none', borderRadius: 7, fontSize: 11, fontWeight: 700, cursor: 'pointer', fontFamily: "'DM Sans',sans-serif", whiteSpace: 'nowrap' })

function Sel({ label, value, onChange, options, blank }) {
  const opts = value && !options.includes(value) ? [value, ...options] : options
  return (
    <div>
      <span style={lbl}>{label}</span>
      <select style={inp} value={value || ''} onChange={e => onChange(e.target.value)}>
        {blank !== undefined && <option value="">{blank}</option>}
        {opts.map(o => <option key={o} value={o}>{o}</option>)}
      </select>
    </div>
  )
}
function Inp({ label, value, onChange, type = 'text', placeholder }) {
  return (
    <div>
      <span style={lbl}>{label}</span>
      <input style={inp} type={type} value={value ?? ''} placeholder={placeholder} onChange={e => onChange(e.target.value)} />
    </div>
  )
}

export default function EmploymentHistory({ staff, isHR, onStaffUpdated }) {
  const [rows, setRows]       = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError]     = useState('')
  const [mode, setMode]       = useState(null)   // null | 'add' | 'edit' | 'promote'
  const [form, setForm]       = useState({})
  const [saving, setSaving]   = useState(false)
  const [msg, setMsg]         = useState(null)

  useEffect(() => { load() }, [staff.id])

  async function load() {
    const supabase = createClient()
    const { data, error } = await supabase.from('staff_employment_history').select('*').eq('staff_id', staff.id).order('start_date', { ascending: false })
    if (error) setError(error.message)
    setRows(data || [])
    setLoading(false)
  }

  const set = k => v => setForm(f => ({ ...f, [k]: v }))
  const open = rows.find(r => !r.end_date)
  const lastEnded = rows.filter(r => r.end_date).sort((a, b) => b.end_date.localeCompare(a.end_date))[0]
  // Current position: the open history row if there is one, otherwise the staff record itself.
  const currentSince = open?.start_date || (lastEnded ? addDays(lastEnded.end_date, 1) : staff.start_date) || null
  const current = open || { id: null, role: staff.role, employment_type: staff.employment_type, company: staff.company, start_date: currentSince, end_date: null, rate: staff.employment_type === 'Full-time' ? staff.monthly_pay : null, change_type: null, notes: null, derived: true }
  const former = (staff.status || '').toLowerCase() === 'former'
  const past = rows.filter(r => r.end_date)

  function startAdd() {
    setMsg(null); setMode('add')
    setForm({ change_type: rows.length ? 'Other' : 'Hired', role: staff.role || '', employment_type: 'Part-time', company: staff.company || '', start_date: '', end_date: '', rate: '', allowance: '', notes: '' })
  }
  function startEdit(r) {
    setMsg(null); setMode('edit')
    setForm({ id: r.id, change_type: r.change_type || '', role: r.role || '', employment_type: r.employment_type || 'Full-time', company: r.company || '', start_date: r.start_date || '', end_date: r.end_date || '', rate: r.rate ?? '', allowance: r.allowance ?? '', notes: r.notes || '' })
  }
  function startPromote() {
    setMsg(null); setMode('promote')
    setForm({ change_type: 'Promotion', role: staff.role || '', employment_type: staff.employment_type || 'Full-time', company: staff.company || '', start_date: todayISO(), rate: '', allowance: open?.allowance ?? '', notes: '' })
  }

  async function save() {
    if (!form.role) { setMsg({ ok: false, text: 'Pick a position' }); return }
    if (!form.start_date) { setMsg({ ok: false, text: 'Enter the start date' }); return }
    if (form.end_date && form.end_date < form.start_date) { setMsg({ ok: false, text: 'End date is before the start date' }); return }
    setSaving(true)
    const supabase = createClient()
    const row = {
      staff_id: staff.id, role: form.role, employment_type: form.employment_type || null, company: form.company || null,
      start_date: form.start_date, end_date: form.end_date || null, rate: form.rate === '' ? null : (parseFloat(form.rate) || null),
      allowance: parseFloat(form.allowance) || 0,
      change_type: form.change_type || null, notes: (form.notes || '').trim() || null, updated_at: new Date().toISOString(),
    }
    const { error } = mode === 'edit'
      ? await supabase.from('staff_employment_history').update(row).eq('id', form.id)
      : await supabase.from('staff_employment_history').insert(row)
    setSaving(false)
    if (error) { setMsg({ ok: false, text: error.message }); return }
    setMode(null); setMsg({ ok: true, text: mode === 'edit' ? '✓ Updated' : '✓ Added to history' })
    load()
  }

  async function savePromotion() {
    const eff = form.start_date
    if (!eff) { setMsg({ ok: false, text: 'Enter the effective date' }); return }
    if (!form.role) { setMsg({ ok: false, text: 'Pick the new position' }); return }
    if (currentSince && eff <= currentSince) { setMsg({ ok: false, text: `Effective date must be after ${fmtD(currentSince)} (start of current position)` }); return }
    setSaving(true)
    const supabase = createClient()
    const now = new Date().toISOString()
    const dayBefore = addDays(eff, -1)
    // 1) Close the current position
    let res
    if (open) {
      res = await supabase.from('staff_employment_history').update({ end_date: dayBefore, updated_at: now }).eq('id', open.id)
    } else {
      res = await supabase.from('staff_employment_history').insert({
        staff_id: staff.id, role: staff.role, employment_type: staff.employment_type || null, company: staff.company || null,
        start_date: currentSince || eff, end_date: dayBefore, rate: staff.employment_type === 'Full-time' ? (staff.monthly_pay || null) : null,
        change_type: past.length ? null : 'Hired', updated_at: now,
      })
    }
    if (res.error) { setSaving(false); setMsg({ ok: false, text: res.error.message }); return }
    // 2) Open the new position
    const rate = form.rate === '' ? null : (parseFloat(form.rate) || null)
    res = await supabase.from('staff_employment_history').insert({
      staff_id: staff.id, role: form.role, employment_type: form.employment_type || null, company: form.company || null,
      start_date: eff, end_date: null, rate, allowance: parseFloat(form.allowance) || 0, change_type: form.change_type || 'Promotion', notes: (form.notes || '').trim() || null, updated_at: now,
    })
    if (res.error) { setSaving(false); setMsg({ ok: false, text: res.error.message }); return }
    // 3) Update the staff record to the new position (monthly pay only for Full-time, and only if entered)
    const patch = { role: form.role, employment_type: form.employment_type || 'Full-time', company: form.company || null }
    if (!isHR && form.employment_type === 'Full-time' && rate) patch.monthly_pay = Math.round(rate)
    res = await supabase.from('staff').update(patch).eq('id', staff.id)
    setSaving(false)
    if (res.error) { setMsg({ ok: false, text: 'History saved, but updating the profile failed: ' + res.error.message }); load(); return }
    onStaffUpdated && onStaffUpdated(patch)
    setMode(null); setMsg({ ok: true, text: `✓ ${form.change_type || 'Change'} recorded — profile now shows ${form.role} (${form.employment_type})` })
    load()
  }

  async function remove(r) {
    if (!confirm(`Remove "${r.role} · ${fmtD(r.start_date)}${r.end_date ? ' – ' + fmtD(r.end_date) : ''}" from ${staff.first_name}'s history?\n\nThis only removes the history entry — it doesn't change payslips or the profile.`)) return
    const supabase = createClient()
    const { error } = await supabase.from('staff_employment_history').delete().eq('id', r.id)
    if (error) { setMsg({ ok: false, text: error.message }); return }
    setMsg({ ok: true, text: '🗑 Removed' })
    load()
  }

  const Entry = ({ r, isCurrent }) => {
    const color = CHANGE_COLORS[r.change_type] || '#7a6a50'
    return (
      <div style={{ display: 'flex', gap: 14, position: 'relative', paddingBottom: 16 }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', flexShrink: 0, width: 14 }}>
          <div style={{ width: 12, height: 12, borderRadius: '50%', background: isCurrent ? '#EF4576' : 'var(--white)', border: `2px solid ${isCurrent ? '#EF4576' : 'var(--border)'}`, marginTop: 3 }} />
          <div style={{ flex: 1, width: 2, background: 'var(--border)', marginTop: 2 }} />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)' }}>{r.role}</span>
            {r.employment_type && <span style={{ fontSize: 10, color: 'var(--text-muted)', background: 'var(--surface)', padding: '2px 8px', borderRadius: 6, border: '1px solid var(--border)' }}>{r.employment_type}</span>}
            {isCurrent && <span style={{ fontSize: 10, fontWeight: 700, color: '#EF4576', background: '#fde8ef', padding: '2px 8px', borderRadius: 6 }}>{former ? 'Last position' : 'Current'}</span>}
            {r.change_type && <span style={{ fontSize: 10, fontWeight: 700, color, background: color + '1f', padding: '2px 8px', borderRadius: 6 }}>{r.change_type}</span>}
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 3 }}>
            {r.start_date ? fmtD(r.start_date) : 'Start date not set'} – {r.end_date ? fmtD(r.end_date) : (former && staff.separation_date ? fmtD(staff.separation_date) : 'Present')}
            {r.start_date && <> · {duration(r.start_date, r.end_date || (former ? staff.separation_date : null))}</>}
            {r.company && <> · {r.company}</>}
            {!isHR && r.rate ? <> · {rateLabel(r.rate, r.employment_type)}</> : null}
            {!isHR && Number(r.allowance) > 0 ? <> · + {peso(r.allowance)} allowance/cutoff</> : null}
          </div>
          {r.notes && <div style={{ fontSize: 12, color: 'var(--text-primary)', marginTop: 4 }}>{r.notes}</div>}
          {r.derived && <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 3, fontStyle: 'italic' }}>From the profile — use "Record promotion / change" when this changes.</div>}
        </div>
        {r.id && (
          <div style={{ display: 'flex', gap: 6, alignSelf: 'flex-start' }}>
            <button onClick={() => startEdit(r)} style={btn('transparent', '#4a90c4', '1px solid #4a90c444')}>✎</button>
            <button onClick={() => remove(r)} style={btn('transparent', '#c0392b', '1px solid #f5c6c6')}>🗑</button>
          </div>
        )}
      </div>
    )
  }

  const formGrid = { display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(180px,1fr))', gap: 12, marginBottom: 12 }

  return (
    <div style={{ background: 'var(--white)', border: '1px solid var(--border)', borderRadius: 13, overflow: 'hidden', marginBottom: 16 }}>
      <div style={{ padding: '12px 18px', borderBottom: '1px solid var(--border)', background: 'var(--surface)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
        <p style={{ fontSize: 11, fontWeight: 700, letterSpacing: 1.5, textTransform: 'uppercase', color: 'var(--text-muted)', margin: 0 }}>📈 Employment History</p>
        {!mode && (
          <div style={{ display: 'flex', gap: 6 }}>
            {!former && <button onClick={startPromote} style={btn('var(--matcha)', 'white')}>↗ Record promotion / change</button>}
            <button onClick={startAdd} style={btn('transparent', '#4a90c4', '1px solid #4a90c444')}>＋ Add past position</button>
          </div>
        )}
      </div>
      <div style={{ padding: '16px 18px' }}>
        {msg && <p style={{ fontSize: 12, color: msg.ok ? '#4a7a1e' : '#c0392b', margin: '0 0 12px' }}>{msg.text}</p>}
        {error && <p style={{ fontSize: 12, color: '#c0392b', margin: '0 0 12px' }}>⚠️ {error}</p>}

        {mode && (
          <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10, padding: 14, marginBottom: 16 }}>
            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 4 }}>
              {mode === 'promote' ? '↗ Record promotion / change' : mode === 'edit' ? '✎ Edit history entry' : '＋ Add past position'}
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 12 }}>
              {mode === 'promote'
                ? `Closes "${current.role}${current.employment_type ? ' · ' + current.employment_type : ''}" the day before the effective date, starts the new position, and updates ${staff.first_name}'s profile.`
                : 'Leave End date blank only for their current position.'}
            </div>
            <div style={formGrid}>
              <Sel label="Type of change" value={form.change_type} onChange={set('change_type')} options={CHANGE_TYPES} blank="—" />
              <Sel label={mode === 'promote' ? 'New position' : 'Position'} value={form.role} onChange={set('role')} options={ROLES} />
              <Sel label="Employment type" value={form.employment_type} onChange={set('employment_type')} options={TYPES} />
              <Sel label="Company" value={form.company} onChange={set('company')} options={COMPANIES} blank="—" />
              <Inp label={mode === 'promote' ? 'Effective date' : 'Start date'} type="date" value={form.start_date} onChange={set('start_date')} />
              {mode !== 'promote' && <Inp label="End date" type="date" value={form.end_date} onChange={set('end_date')} />}
              {!isHR && <Inp label={form.employment_type === 'Full-time' ? 'Monthly salary (optional)' : form.employment_type === 'Contract' ? 'Hourly rate (default ₱70)' : 'Daily rate (optional)'} type="number" value={form.rate} onChange={set('rate')} placeholder="0.00" />}
              {!isHR && <Inp label="Allowance per cutoff (optional)" type="number" value={form.allowance} onChange={set('allowance')} placeholder="0.00" />}
              <div style={{ gridColumn: '1 / -1' }}>
                <Inp label="Notes (optional)" value={form.notes} onChange={set('notes')} placeholder="e.g. Passed 6-month evaluation" />
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button disabled={saving} onClick={mode === 'promote' ? savePromotion : save} style={btn('var(--matcha)', 'white')}>{saving ? 'Saving…' : 'Save'}</button>
              <button disabled={saving} onClick={() => setMode(null)} style={btn('transparent', 'var(--text-muted)', '1px solid var(--border)')}>Cancel</button>
            </div>
          </div>
        )}

        {loading ? <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Loading…</div> : (
          <div>
            <Entry r={current} isCurrent />
            {past.map(r => <Entry key={r.id} r={r} />)}
            {past.length === 0 && (
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginLeft: 28 }}>No earlier positions recorded. Use "Add past position" for roles they held before this one.</div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
