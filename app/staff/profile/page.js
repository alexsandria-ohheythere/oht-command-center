'use client'
export const dynamic = 'force-dynamic'

const HR_EMAIL = 'hr.ohtgroup@gmail.com'
// ─────────────────────────────────────────────
// OHT Admin — Staff Profile
// Place at: app/staff/profile/page.js
// ─────────────────────────────────────────────
import { useState, useEffect } from 'react'
import AuthShell from '../../../components/AuthShell'
import { createClient } from '../../../lib/supabase'
import { getDailyRate } from '../../../lib/payroll'
import { generatePayslipPDF, buildPayslipRun } from '../../../lib/payslipPdf'
import EmploymentHistory from '../../../components/EmploymentHistory'

const ROLE_COLORS = {
  'Cafe Supervisor':'#b06af5','Cafe Operations Support':'#4a90c4',
  'Senior Barista':'#7ab648','Junior Barista - Milk Station':'#d4a843',
  'Junior Barista - Cashier':'#e8845a','Executive Chef':'#c0392b',
  'Sous Chef':'#2d7a6a','Kitchen Staff':'#5c3d1e',
}
const getRoleColor = r => ROLE_COLORS[r] || '#7a6a50'
const initials = (f,l) => ((f||'')[0]||'').toUpperCase()+((l||'')[0]||'').toUpperCase()
const fmtDate = d => d ? new Date(d).toLocaleDateString('en-PH',{month:'long',day:'numeric',year:'numeric'}) : '—'
const fmtPeso = n => n != null ? `₱ ${Number(n).toLocaleString('en-PH',{minimumFractionDigits:2})}` : '—'
// For pre-filling a native <input type="date"> from whatever format `birthday` is stored in.
const toDateInputValue = d => { if (!d) return ''; const dt = new Date(d); return isNaN(dt) ? '' : dt.toISOString().slice(0,10) }

function Section({ title, children, action }) {
  return (
    <div style={{ background:'var(--white)', border:'1px solid var(--border)', borderRadius:13, overflow:'hidden', marginBottom:16 }}>
      <div style={{ padding:'12px 18px', borderBottom:'1px solid var(--border)', background:'var(--surface)', display:'flex', alignItems:'center', justifyContent:'space-between', gap:10 }}>
        <p style={{ fontSize:11, fontWeight:700, letterSpacing:1.5, textTransform:'uppercase', color:'var(--text-muted)', margin:0 }}>{title}</p>
        {action}
      </div>
      <div style={{ padding:'16px 18px' }}>{children}</div>
    </div>
  )
}

function Field({ label, value }) {
  return (
    <div style={{ marginBottom:12 }}>
      <p style={{ fontSize:10, fontWeight:700, letterSpacing:1, textTransform:'uppercase', color:'var(--text-muted)', margin:'0 0 3px' }}>{label}</p>
      <p style={{ fontSize:13, color:'var(--text-primary)', margin:0, fontWeight:500 }}>{value || '—'}</p>
    </div>
  )
}

// Same slot as Field, but an editable input — swapped in for Field while a section is in edit mode.
function EditField({ label, value, onChange, type='text' }) {
  return (
    <div style={{ marginBottom:12 }}>
      <p style={{ fontSize:10, fontWeight:700, letterSpacing:1, textTransform:'uppercase', color:'var(--text-muted)', margin:'0 0 3px' }}>{label}</p>
      <input type={type} value={value ?? ''} onChange={onChange}
        style={{ width:'100%', boxSizing:'border-box', fontSize:13, padding:'6px 9px', border:'1px solid var(--border)', borderRadius:7, background:'var(--surface)', fontFamily:"'DM Sans',sans-serif", color:'var(--text-primary)', outline:'none' }} />
    </div>
  )
}

// Dropdown version of EditField (role, employment type, company).
function EditSelect({ label, value, onChange, options, blank }) {
  const opts = value && !options.includes(value) ? [value, ...options] : options
  return (
    <div style={{ marginBottom:12 }}>
      <p style={{ fontSize:10, fontWeight:700, letterSpacing:1, textTransform:'uppercase', color:'var(--text-muted)', margin:'0 0 3px' }}>{label}</p>
      <select value={value ?? ''} onChange={onChange}
        style={{ width:'100%', boxSizing:'border-box', fontSize:13, padding:'6px 9px', border:'1px solid var(--border)', borderRadius:7, background:'var(--surface)', fontFamily:"'DM Sans',sans-serif", color:'var(--text-primary)', outline:'none' }}>
        {blank !== undefined && <option value="">{blank}</option>}
        {opts.map(o => <option key={o} value={o}>{o}</option>)}
      </select>
    </div>
  )
}

// Same lists as the Staff Directory (app/staff/page.js)
const ROLES = ['Managing Director','CEO','Cafe Supervisor','Cafe Operations Support','Senior Barista','Junior Barista - Milk Station','Junior Barista - Cashier','Executive Chef','Sous Chef','Kitchen Staff','R&D Specialist']
const EMPLOYMENT_TYPES = ['Full-time','Part-time','Freelancer']
const COMPANIES = ['OH HEY THERE Corp.','OHT Cafe','OHT Advertising Services']
const intOrNull = v => (v === '' || v == null) ? null : (parseInt(v, 10) || 0)

// Small Edit/Save/Cancel button cluster, used as a Section's `action`.
function EditActions({ editing, saving, onStart, onSave, onCancel, label='Edit' }) {
  if (!editing) {
    return (
      <button onClick={onStart}
        style={{ padding:'4px 10px', background:'transparent', color:'#4a90c4', border:'1px solid #4a90c444', borderRadius:6, fontSize:11, fontWeight:600, cursor:'pointer', whiteSpace:'nowrap' }}>
        ✎ {label}
      </button>
    )
  }
  return (
    <div style={{ display:'flex', gap:6 }}>
      <button onClick={onSave} disabled={saving}
        style={{ padding:'4px 10px', background:'var(--matcha)', color:'white', border:'none', borderRadius:6, fontSize:11, fontWeight:700, cursor:'pointer' }}>
        {saving ? '…' : 'Save'}
      </button>
      <button onClick={onCancel} disabled={saving}
        style={{ padding:'4px 10px', background:'transparent', color:'var(--text-muted)', border:'1px solid var(--border)', borderRadius:6, fontSize:11, cursor:'pointer' }}>
        Cancel
      </button>
    </div>
  )
}

function Grid({ children, cols=2 }) {
  return (
    <div style={{ display:'grid', gridTemplateColumns:`repeat(${cols},1fr)`, gap:'0 24px' }}>
      {children}
    </div>
  )
}

// ── Messenger Status Section ─────────────────────────────────────────────────
function MessengerSection({ staff, onUnlink }) {
  const [code, setCode]       = useState(null)
  const [expires, setExpires] = useState(null)
  const [loading, setLoading] = useState(false)
  const [unlinking, setUnlinking] = useState(false)
  const [copied, setCopied]   = useState(false)
  const [timeLeft, setTimeLeft] = useState(null)
  const [confirmed, setConfirmed] = useState(false)

  useEffect(() => {
    if (!expires) return
    const interval = setInterval(() => {
      const secs = Math.round((new Date(expires) - Date.now()) / 1000)
      if (secs <= 0) { setCode(null); setExpires(null); setTimeLeft(null); clearInterval(interval) }
      else setTimeLeft(secs)
    }, 1000)
    return () => clearInterval(interval)
  }, [expires])

  async function generateCode() {
    setLoading(true)
    try {
      const supabase = createClient()
      // v2: generate code directly via supabase, no API route
      const array = new Uint8Array(4)
      crypto.getRandomValues(array)
      const code = Array.from(array).map(b => b.toString(16).padStart(2,'0')).join('').toUpperCase()
      const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString()
      const { error } = await supabase
        .from('staff')
        .update({ messenger_link_code: code, messenger_link_expires_at: expiresAt })
        .eq('id', staff.id)
      if (error) { console.error('[generateCode]', error); setLoading(false); return }
      setCode(code)
      setExpires(expiresAt)
    } catch(e) { console.error(e) }
    setLoading(false)
  }

  async function unlinkMessenger() {
    if (!confirmed) { setConfirmed(true); return }
    setUnlinking(true)
    const supabase = createClient()
    await supabase.from('staff').update({
      messenger_psid: null,
      messenger_opted_in: false,
      messenger_link_code: null,
      messenger_link_expires_at: null,
    }).eq('id', staff.id)
    setUnlinking(false)
    setConfirmed(false)
    onUnlink()
  }

  function copyCode() {
    navigator.clipboard.writeText(`LINK-${code}`)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const isLinked = staff.messenger_opted_in && staff.messenger_psid

  return (
    <Section title="💬 Messenger Notifications">
      {isLinked ? (
        <div>
          {/* Linked state */}
          <div style={{ display:'flex', alignItems:'center', gap:12, padding:'12px 14px', background:'#eef7e4', borderRadius:10, border:'1px solid #7ab648', marginBottom:14 }}>
            <span style={{ fontSize:20 }}>✅</span>
            <div>
              <p style={{ fontSize:13, fontWeight:700, color:'#4a7a1e', margin:0 }}>Messenger Linked</p>
              <p style={{ fontSize:11, color:'#4a7a1e', margin:'2px 0 0', opacity:.8 }}>
                {staff.first_name} will receive notifications directly in Messenger.
              </p>
            </div>
          </div>
          <p style={{ fontSize:11, color:'var(--text-muted)', margin:'0 0 10px' }}>
            PSID: <code style={{ fontSize:11, background:'var(--surface)', padding:'1px 6px', borderRadius:4 }}>{staff.messenger_psid}</code>
          </p>
          {/* Unlink button */}
          {confirmed ? (
            <div style={{ display:'flex', gap:8 }}>
              <p style={{ fontSize:12, color:'#c0392b', margin:0, alignSelf:'center' }}>Are you sure?</p>
              <button onClick={unlinkMessenger} disabled={unlinking}
                style={{ padding:'7px 14px', background:'#c0392b', color:'white', border:'none', borderRadius:7, fontSize:12, fontWeight:700, cursor:'pointer' }}>
                {unlinking ? 'Unlinking…' : 'Yes, unlink'}
              </button>
              <button onClick={() => setConfirmed(false)}
                style={{ padding:'7px 14px', background:'var(--surface)', color:'var(--text-muted)', border:'1px solid var(--border)', borderRadius:7, fontSize:12, cursor:'pointer' }}>
                Cancel
              </button>
            </div>
          ) : (
            <button onClick={unlinkMessenger}
              style={{ padding:'7px 14px', background:'var(--surface)', color:'#c0392b', border:'1px solid #f5c6c6', borderRadius:7, fontSize:12, fontWeight:600, cursor:'pointer' }}>
              🔓 Unlink Messenger
            </button>
          )}
        </div>
      ) : (
        <div>
          {/* Not linked state */}
          <div style={{ display:'flex', alignItems:'center', gap:12, padding:'12px 14px', background:'var(--surface)', borderRadius:10, border:'1px solid var(--border)', marginBottom:14 }}>
            <span style={{ fontSize:20 }}>💬</span>
            <div>
              <p style={{ fontSize:13, fontWeight:600, color:'var(--text-primary)', margin:0 }}>Not linked yet</p>
              <p style={{ fontSize:11, color:'var(--text-muted)', margin:'2px 0 0' }}>
                Generate a code for {staff.first_name} to link their Messenger account.
              </p>
            </div>
          </div>

          {!code ? (
            <button onClick={generateCode} disabled={loading}
              style={{ padding:'9px 16px', background:'#0084ff', color:'white', border:'none', borderRadius:8, fontSize:13, fontWeight:700, cursor:'pointer', opacity: loading ? 0.7 : 1 }}>
              {loading ? 'Generating…' : '🔗 Generate Link Code for ' + staff.first_name}
            </button>
          ) : (
            <div>
              <p style={{ fontSize:12, color:'var(--text-muted)', margin:'0 0 8px' }}>
                Share this code with <strong>{staff.first_name}</strong>. They must send it to the <strong>Oh Hey There Matcha</strong> Facebook Page on Messenger:
              </p>
              <div style={{ background:'var(--surface)', border:'1px solid var(--border)', borderRadius:8, padding:'12px 14px', marginBottom:10, display:'flex', alignItems:'center', justifyContent:'space-between', gap:10 }}>
                <code style={{ fontFamily:'monospace', fontSize:18, fontWeight:700, letterSpacing:2, color:'var(--text-primary)' }}>LINK-{code}</code>
                <button onClick={copyCode}
                  style={{ padding:'6px 14px', background: copied ? '#7ab648' : '#1a1208', color:'white', border:'none', borderRadius:6, fontSize:11, fontWeight:700, cursor:'pointer', whiteSpace:'nowrap', transition:'background .2s' }}>
                  {copied ? '✓ Copied!' : 'Copy'}
                </button>
              </div>
              <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between' }}>
                <p style={{ fontSize:11, color: timeLeft < 60 ? '#c0392b' : 'var(--text-muted)', margin:0 }}>
                  ⏱ Expires in {timeLeft >= 60 ? `${Math.floor(timeLeft/60)}m ${timeLeft%60}s` : `${timeLeft}s`}
                </p>
                <button onClick={generateCode}
                  style={{ background:'none', border:'none', color:'#0084ff', fontSize:11, cursor:'pointer', fontWeight:600 }}>
                  Regenerate
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </Section>
  )
}

export default function StaffProfilePage() {
  const [id, setId]               = useState(null)
  const [staff, setStaff]         = useState(null)
  const [contracts, setContracts] = useState([])
  const [files, setFiles]         = useState([])
  const [payroll, setPayroll]     = useState([])
  const [schedules, setSchedules] = useState([])
  const [rateOverrides, setRateOverrides] = useState(null)
  const [loading, setLoading]     = useState(true)
  const [activeTab, setActiveTab] = useState('overview')
  const [pastSlips, setPastSlips] = useState([])
  const [pdfBusy, setPdfBusy]     = useState(null)

  async function downloadRunPDF(run) {
    setPdfBusy(run.id)
    try {
      // Same as the Staff Portal: absences are already reflected in saved gross, so absenceDays = 0
      const built = buildPayslipRun({ saved: run, dailyRate: 0, absenceDays: 0, periodLabel: run.cutoff_label || '' })
      await generatePayslipPDF({ staff, run: built, periodStart: run.cutoff_start, periodEnd: run.cutoff_end, company: run.company })
    } catch(e) { alert('PDF failed: ' + e.message) }
    setPdfBusy(null)
  }
  const [userEmail, setUserEmail]   = useState(null)

  // Government IDs (Overview tab) — inline edit
  const [govEditing, setGovEditing] = useState(false)
  const [govForm, setGovForm]       = useState({})
  const [govSaving, setGovSaving]   = useState(false)
  const [govMsg, setGovMsg]         = useState(null)

  // Employment + Compensation (Overview tab) — inline edit
  const [empEditing, setEmpEditing] = useState(false)
  const [empForm, setEmpForm]       = useState({})
  const [empSaving, setEmpSaving]   = useState(false)
  const [empMsg, setEmpMsg]         = useState(null)
  const [compEditing, setCompEditing] = useState(false)
  const [compForm, setCompForm]       = useState({})
  const [compSaving, setCompSaving]   = useState(false)
  const [compMsg, setCompMsg]         = useState(null)

  // Personal tab (basic info / contact / address / family / emergency contact) — inline edit
  const [persEditing, setPersEditing] = useState(false)
  const [persForm, setPersForm]       = useState({})
  const [persSaving, setPersSaving]   = useState(false)
  const [persMsg, setPersMsg]         = useState(null)

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const staffId = params.get('id')
    setId(staffId)
    const tabParam = params.get('tab')
    if (['overview','personal','payroll','contracts','schedule'].includes(tabParam)) setActiveTab(tabParam)
    if (staffId) fetchAll(staffId)
    else setLoading(false)
  }, [])

  async function fetchAll(staffId) {
    const supabase = createClient()
    try {
      const { data: { session } } = await supabase.auth.getSession()
      setUserEmail(session?.user?.email?.toLowerCase() || '')
      const [
        { data: s },
        { data: c },
        { data: f },
        { data: p },
        { data: sc },
        { data: pp },
      ] = await Promise.all([
        supabase.from('staff').select('*').eq('id', staffId).single(),
        supabase.from('contracts').select('*').eq('staff_id', staffId).order('created_at', { ascending:false }),
        supabase.from('staff_files').select('*').eq('staff_id', staffId).order('created_at', { ascending:false }),
        supabase.from('payroll_runs').select('*').eq('staff_id', staffId).order('cutoff_start', { ascending:false }),
        supabase.from('schedules').select('*').eq('staff_id', staffId).order('shift_date', { ascending:false }).limit(30),
        supabase.from('past_payslips').select('*').eq('staff_id', staffId).order('period_start', { ascending:false }),
      ])
      setStaff(s)
      setContracts(c || [])
      setFiles(f || [])
      setPayroll(p || [])
      setPastSlips(pp || [])
      setSchedules(sc || [])

      const { data: rateRow } = await supabase.from('settings').select('value').eq('key', 'payroll_rates').single()
      if (rateRow?.value) { try { setRateOverrides(JSON.parse(rateRow.value)) } catch(e) {} }
    } catch(e) { console.error(e) }
    setLoading(false)
  }

  async function refreshStaff() {
    if (!id) return
    const supabase = createClient()
    const { data: s } = await supabase.from('staff').select('*').eq('id', id).single()
    if (s) setStaff(s)
  }

  function startGovEdit() {
    setGovMsg(null)
    setGovForm({ sss: staff.sss || '', philhealth: staff.philhealth || '', pagibig: staff.pagibig || '', tin: staff.tin || '' })
    setGovEditing(true)
  }
  const gf = k => e => setGovForm(p => ({ ...p, [k]: e.target.value }))

  async function saveGovIds() {
    setGovSaving(true)
    const supabase = createClient()
    const { error } = await supabase.from('staff').update(govForm).eq('id', staff.id)
    setGovSaving(false)
    if (error) { setGovMsg({ ok:false, text: error.message }); return }
    setStaff(prev => ({ ...prev, ...govForm }))
    setGovEditing(false)
    setGovMsg({ ok:true, text: '✓ Government IDs updated' })
  }

  function startEmpEdit() {
    setEmpMsg(null)
    setEmpForm({ role: staff.role || '', employment_type: staff.employment_type || 'Full-time', company: staff.company || '', start_date: staff.start_date || '', min_shifts_per_week: staff.min_shifts_per_week ?? '', hours_assigned: staff.hours_assigned ?? '' })
    setEmpEditing(true)
  }
  const ef = k => e => setEmpForm(p => ({ ...p, [k]: e.target.value }))

  async function saveEmployment() {
    if (!empForm.role) { setEmpMsg({ ok:false, text:'Role is required' }); return }
    if (empForm.start_date && staff.separation_date && empForm.start_date > staff.separation_date) { setEmpMsg({ ok:false, text:'Starting date is after their last day' }); return }
    setEmpSaving(true)
    const supabase = createClient()
    const payload = { role: empForm.role, employment_type: empForm.employment_type || 'Full-time', company: empForm.company || null, start_date: empForm.start_date || null, min_shifts_per_week: intOrNull(empForm.min_shifts_per_week) ?? 0, hours_assigned: intOrNull(empForm.hours_assigned) }
    const { error } = await supabase.from('staff').update(payload).eq('id', staff.id)
    setEmpSaving(false)
    if (error) { setEmpMsg({ ok:false, text: error.message }); return }
    setStaff(prev => ({ ...prev, ...payload }))
    setEmpEditing(false)
    setEmpMsg({ ok:true, text: '✓ Employment updated' })
  }

  function startCompEdit() {
    setCompMsg(null)
    setCompForm({ monthly_pay: staff.monthly_pay ?? '' })
    setCompEditing(true)
  }

  async function saveCompensation() {
    setCompSaving(true)
    const supabase = createClient()
    // Blank = no personal salary; payroll then falls back to the Settings rate card for their role.
    const payload = { monthly_pay: intOrNull(compForm.monthly_pay) || null }
    const { error } = await supabase.from('staff').update(payload).eq('id', staff.id)
    setCompSaving(false)
    if (error) { setCompMsg({ ok:false, text: error.message }); return }
    setStaff(prev => ({ ...prev, ...payload }))
    setCompEditing(false)
    setCompMsg({ ok:true, text: '✓ Compensation updated — applies to payroll from the next Save Payroll' })
  }

  function startPersonalEdit() {
    setPersMsg(null)
    setPersForm({
      first_name: staff.first_name || '', last_name: staff.last_name || '', middle_name: staff.middle_name || '',
      nickname: staff.nickname || '', birthday: toDateInputValue(staff.birthday), age: staff.age ?? '', birthplace: staff.birthplace || '',
      email: staff.email || '', phone: staff.phone || '', mobile: staff.mobile || '',
      house_no: staff.house_no || '', street: staff.street || '', village: staff.village || '', barangay: staff.barangay || '', city: staff.city || '', zipcode: staff.zipcode || '',
      father_last: staff.father_last || '', father_first: staff.father_first || '', father_middle: staff.father_middle || '',
      mother_maiden: staff.mother_maiden || '', mother_first: staff.mother_first || '', mother_middle: staff.mother_middle || '',
      emergency_name: staff.emergency_name || '', emergency_contact: staff.emergency_contact || '', emergency_relationship: staff.emergency_relationship || '',
    })
    setPersEditing(true)
  }
  const pf = k => e => setPersForm(p => ({ ...p, [k]: e.target.value }))

  async function savePersonal() {
    if (!persForm.first_name || !persForm.last_name) { setPersMsg({ ok:false, text:'First and last name are required' }); return }
    setPersSaving(true)
    const supabase = createClient()
    const payload = { ...persForm, age: persForm.age === '' ? null : (parseInt(persForm.age) || null), birthday: persForm.birthday || null }
    const { error } = await supabase.from('staff').update(payload).eq('id', staff.id)
    setPersSaving(false)
    if (error) { setPersMsg({ ok:false, text: error.message }); return }
    setStaff(prev => ({ ...prev, ...payload }))
    setPersEditing(false)
    setPersMsg({ ok:true, text: '✓ Personal info updated' })
  }

  const isHR = userEmail === HR_EMAIL
  const TABS = ['overview','personal','payroll','contracts','files','schedule'].filter(t => !(isHR && t === 'files'))

  if (loading) return (
    <AuthShell>
      <div style={{ padding:40, textAlign:'center', color:'var(--text-muted)' }}>Loading…</div>
    </AuthShell>
  )

  if (!staff) return (
    <AuthShell>
      <div style={{ padding:40, textAlign:'center', color:'var(--text-muted)' }}>Staff member not found.</div>
    </AuthShell>
  )

  const roleColor = getRoleColor(staff.role)
  const shiftsThisMonth = schedules.filter(s => {
    const d = new Date(s.shift_date)
    const now = new Date()
    return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear()
  }).length
  const latestPayroll = payroll[0]
  const pendingContracts = contracts.filter(c => c.status === 'pending_signature').length

  return (
    <AuthShell>
      <div className="topbar">
        <div style={{ display:'flex', alignItems:'center', gap:12 }}>
          <a href="/staff" style={{ color:'var(--text-muted)', fontSize:13, textDecoration:'none' }}>← Staff</a>
          <span style={{ color:'var(--border)' }}>/</span>
          <span style={{ fontSize:13, fontWeight:600 }}>{staff.first_name} {staff.last_name}</span>
        </div>
      </div>

      <div style={{ flex:1, overflowY:'auto', padding:'24px' }}>

        {(staff.status||'').toLowerCase() === 'former' && (
          <div style={{ background:'#f3efe6', border:'1px solid #b8ad98', borderRadius:12, padding:'12px 16px', marginBottom:16, fontSize:12, color:'#5c4a30', display:'flex', gap:10, alignItems:'center', flexWrap:'wrap' }}>
            <span style={{ fontSize:16 }}>📁</span>
            <span><strong>Former employee</strong>{staff.separation_date ? ` · Last day ${fmtDate(staff.separation_date)}` : ''}{staff.separation_reason ? ` · ${staff.separation_reason}` : ''}</span>
            <span style={{ color:'var(--text-muted)' }}>— payslips, contracts and files are kept on file. Reinstate from Staff Directory → Former Employees.</span>
          </div>
        )}

        {/* Profile header */}
        <div style={{ background:'var(--white)', border:'1px solid var(--border)', borderRadius:16, padding:'24px', marginBottom:20, display:'flex', alignItems:'flex-start', gap:20, flexWrap:'wrap' }}>
          <div style={{ width:72, height:72, borderRadius:'50%', background:roleColor, display:'flex', alignItems:'center', justifyContent:'center', fontSize:24, fontWeight:700, color:'white', flexShrink:0 }}>
            {initials(staff.first_name, staff.last_name)}
          </div>
          <div style={{ flex:1, minWidth:200 }}>
            <div style={{ display:'flex', alignItems:'center', gap:10, flexWrap:'wrap' }}>
              <h1 style={{ fontFamily:"'Montserrat',sans-serif", fontSize:22, fontWeight:800, margin:0, color:'var(--text-primary)' }}>
                {staff.first_name} {staff.last_name}
              </h1>
              {staff.nickname && <span style={{ fontSize:12, color:'var(--text-muted)' }}>"{staff.nickname}"</span>}
            </div>
            <div style={{ display:'flex', alignItems:'center', gap:10, marginTop:8, flexWrap:'wrap' }}>
              <span style={{ fontSize:11, fontWeight:700, padding:'3px 10px', borderRadius:8, background:roleColor+'22', color:roleColor }}>{staff.role}</span>
              <span style={{ fontSize:11, color:'var(--text-muted)', background:'var(--surface)', padding:'3px 10px', borderRadius:8, border:'1px solid var(--border)' }}>{staff.employment_type || 'Full-time'}</span>
              {staff.status && <span style={{ fontSize:11, padding:'3px 10px', borderRadius:8, background: staff.status==='active'?'#eef7e4':'#fff0f0', color: staff.status==='active'?'#4a7a1e':'#c0392b', fontWeight:600 }}>{staff.status}</span>}
              {/* Messenger badge in header */}
              {staff.messenger_opted_in
                ? <span style={{ fontSize:11, padding:'3px 10px', borderRadius:8, background:'#e8f4ff', color:'#0084ff', fontWeight:600 }}>💬 Messenger ✓</span>
                : <span style={{ fontSize:11, padding:'3px 10px', borderRadius:8, background:'var(--surface)', color:'var(--text-muted)', border:'1px solid var(--border)' }}>💬 Not linked</span>
              }
            </div>
            <button onClick={() => { setActiveTab('overview'); startEmpEdit(); startGovEdit() }}
              style={{ marginTop:12, padding:'6px 12px', background:'transparent', color:'#4a90c4', border:'1px solid #4a90c444', borderRadius:7, fontSize:12, fontWeight:600, cursor:'pointer' }}>
              ✎ Edit profile
            </button>
            <div style={{ display:'flex', gap:16, marginTop:12, flexWrap:'wrap' }}>
              {staff.email && <span style={{ fontSize:12, color:'var(--text-muted)' }}>✉ {staff.email}</span>}
              {staff.phone && <span style={{ fontSize:12, color:'var(--text-muted)' }}>📱 {staff.phone}</span>}
            </div>
          </div>
          <div style={{ display:'grid', gridTemplateColumns:'repeat(3,1fr)', gap:12, minWidth:300 }}>
            {[
              { label:'Shifts this month', value: shiftsThisMonth },
              { label:'Pending contracts', value: pendingContracts, alert: pendingContracts > 0 },
              { label:'Latest net pay', value: latestPayroll ? fmtPeso(latestPayroll.net_pay) : '—' },
            ].map(s => (
              <div key={s.label} style={{ background:'var(--surface)', borderRadius:10, padding:'12px', border:`1px solid ${s.alert?'#f5c6c6':'var(--border)'}` }}>
                <p style={{ fontSize:9, fontWeight:700, letterSpacing:1, textTransform:'uppercase', color: s.alert?'#c0392b':'var(--text-muted)', margin:'0 0 4px' }}>{s.label}</p>
                <p style={{ fontSize:18, fontWeight:700, color: s.alert?'#c0392b':'var(--text-primary)', margin:0, fontFamily:"'Montserrat',sans-serif" }}>{s.value}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Tabs */}
        <div style={{ display:'flex', gap:4, marginBottom:16, borderBottom:'1px solid var(--border)' }}>
          {TABS.map(tab => (
            <button key={tab} onClick={() => setActiveTab(tab)}
              style={{ padding:'8px 16px', fontSize:12, fontWeight: activeTab===tab?700:400, border:'none', background:'transparent', cursor:'pointer', color: activeTab===tab?'var(--text-primary)':'var(--text-muted)', borderBottom: activeTab===tab?'2px solid #EF4576':'2px solid transparent', fontFamily:"'DM Sans',sans-serif", textTransform:'capitalize', marginBottom:-1 }}>
              {tab}
            </button>
          ))}
        </div>

        {/* OVERVIEW */}
        {activeTab === 'overview' && (
          <div>
            {/* Messenger section — hidden from HR */}
            {!isHR && (
              <MessengerSection staff={staff} onUnlink={refreshStaff} />
            )}
            <Grid>
              <Section title="Employment" action={
                <EditActions editing={empEditing} saving={empSaving} onStart={startEmpEdit} onSave={saveEmployment} onCancel={()=>setEmpEditing(false)} />
              }>
                {empEditing ? (
                  <>
                    <EditSelect label="Role" value={empForm.role} onChange={ef('role')} options={ROLES} />
                    <EditSelect label="Employment type" value={empForm.employment_type} onChange={ef('employment_type')} options={EMPLOYMENT_TYPES} />
                    <EditSelect label="Company" value={empForm.company} onChange={ef('company')} options={COMPANIES} blank="—" />
                    <EditField label="Starting date" type="date" value={empForm.start_date} onChange={ef('start_date')} />
                    <Field label="Status" value={staff.status} />
                    <EditField label="Min shifts / week" type="number" value={empForm.min_shifts_per_week} onChange={ef('min_shifts_per_week')} />
                    <EditField label="Hours assigned" type="number" value={empForm.hours_assigned} onChange={ef('hours_assigned')} />
                    <p style={{ fontSize:10, color:'var(--text-muted)', margin:'0' }}>Status changes (offboard / reinstate) are done from Staff Directory → Former Employees.</p>
                  </>
                ) : (
                  <>
                    <Field label="Role" value={staff.role} />
                    <Field label="Employment type" value={staff.employment_type} />
                    <Field label="Company" value={staff.company} />
                    <Field label="Starting date" value={staff.start_date ? fmtDate(staff.start_date + 'T00:00:00') : '—'} />
                    <Field label="Status" value={staff.status} />
                    <Field label="Min shifts / week" value={staff.min_shifts_per_week} />
                    <Field label="Hours assigned" value={staff.hours_assigned} />
                  </>
                )}
                {empMsg && <p style={{ fontSize:11, color: empMsg.ok?'#4a7a1e':'#c0392b', margin:'8px 0 0' }}>{empMsg.text}</p>}
              </Section>
              <Section title="Compensation" action={
                !isHR && staff.employment_type !== 'Part-time' && staff.employment_type !== 'Freelancer'
                  ? <EditActions editing={compEditing} saving={compSaving} onStart={startCompEdit} onSave={saveCompensation} onCancel={()=>setCompEditing(false)} />
                  : null
              }>
                {compEditing ? (
                  <>
                    <EditField label="Monthly pay (₱)" type="number" value={compForm.monthly_pay} onChange={e => setCompForm({ monthly_pay: e.target.value })} />
                    <p style={{ fontSize:10, color:'var(--text-muted)', margin:'-6px 0 12px' }}>Leave blank to use the Settings rate card for {staff.role || 'their role'}.</p>
                  </>
                ) : (staff.employment_type === 'Part-time' || staff.employment_type === 'Freelancer') ? (
                  <Field label="Daily rate" value={fmtPeso(getDailyRate(staff.employment_type, staff.role, rateOverrides))} />
                ) : (
                  <Field label="Monthly pay" value={
                    staff.monthly_pay
                      ? fmtPeso(staff.monthly_pay)
                      : (() => { const r = rateOverrides?.[staff.employment_type]?.[staff.role]; return r?.type === 'monthly' && r.amount ? fmtPeso(r.amount) : '—' })()
                  } />
                )}
                <Field label="Service charge eligible" value={staff.service_charge_eligible ? 'Yes' : 'No'} />
                {(staff.employment_type === 'Part-time' || staff.employment_type === 'Freelancer') && !isHR && (
                  <p style={{ fontSize:10, color:'var(--text-muted)', margin:'0' }}>Daily rates come from Settings → Payroll Rates.</p>
                )}
                {compMsg && <p style={{ fontSize:11, color: compMsg.ok?'#4a7a1e':'#c0392b', margin:'8px 0 0' }}>{compMsg.text}</p>}
              </Section>
            </Grid>
            <Grid>
              <Section title="Government IDs" action={
                <EditActions editing={govEditing} saving={govSaving} onStart={startGovEdit} onSave={saveGovIds} onCancel={()=>setGovEditing(false)} />
              }>
                {govEditing ? (
                  <>
                    <EditField label="SSS" value={govForm.sss} onChange={gf('sss')} />
                    <EditField label="PhilHealth" value={govForm.philhealth} onChange={gf('philhealth')} />
                    <EditField label="Pag-IBIG" value={govForm.pagibig} onChange={gf('pagibig')} />
                    <EditField label="TIN" value={govForm.tin} onChange={gf('tin')} />
                  </>
                ) : (
                  <>
                    <Field label="SSS" value={staff.sss} />
                    <Field label="PhilHealth" value={staff.philhealth} />
                    <Field label="Pag-IBIG" value={staff.pagibig} />
                    <Field label="TIN" value={staff.tin} />
                  </>
                )}
                {govMsg && <p style={{ fontSize:11, color: govMsg.ok?'#4a7a1e':'#c0392b', margin:'8px 0 0' }}>{govMsg.text}</p>}
              </Section>
              <Section title="Attendance">
                <Field label="Late minutes" value={staff.late_minutes} />
                <Field label="Absent days" value={staff.absent_days} />
                <Field label="Late count this month" value={staff.late_count_this_month} />
                <Field label="Violation count" value={staff.violation_count} />
              </Section>
            </Grid>
            <EmploymentHistory staff={staff} isHR={isHR} onStaffUpdated={patch => setStaff(prev => ({ ...prev, ...patch }))} />
          </div>
        )}

        {/* PERSONAL */}
        {activeTab === 'personal' && (
          <div>
            <div style={{ display:'flex', alignItems:'center', justifyContent:'flex-end', gap:10, marginBottom:10 }}>
              {persMsg && <p style={{ fontSize:12, color: persMsg.ok?'#4a7a1e':'#c0392b', margin:0 }}>{persMsg.text}</p>}
              <EditActions editing={persEditing} saving={persSaving} onStart={startPersonalEdit} onSave={savePersonal} onCancel={()=>setPersEditing(false)} label="Edit personal info" />
            </div>
            <Grid>
              <Section title="Basic info">
                {persEditing ? (
                  <>
                    <EditField label="First name" value={persForm.first_name} onChange={pf('first_name')} />
                    <EditField label="Last name" value={persForm.last_name} onChange={pf('last_name')} />
                    <EditField label="Middle name" value={persForm.middle_name} onChange={pf('middle_name')} />
                    <EditField label="Nickname" value={persForm.nickname} onChange={pf('nickname')} />
                    <EditField label="Birthday" type="date" value={persForm.birthday} onChange={pf('birthday')} />
                    <EditField label="Age" type="number" value={persForm.age} onChange={pf('age')} />
                    <EditField label="Birthplace" value={persForm.birthplace} onChange={pf('birthplace')} />
                  </>
                ) : (
                  <>
                    <Field label="First name" value={staff.first_name} />
                    <Field label="Last name" value={staff.last_name} />
                    <Field label="Middle name" value={staff.middle_name} />
                    <Field label="Nickname" value={staff.nickname} />
                    <Field label="Birthday" value={fmtDate(staff.birthday)} />
                    <Field label="Age" value={staff.age} />
                    <Field label="Birthplace" value={staff.birthplace} />
                  </>
                )}
              </Section>
              <Section title="Contact">
                {persEditing ? (
                  <>
                    <EditField label="Email" value={persForm.email} onChange={pf('email')} />
                    <EditField label="Phone" value={persForm.phone} onChange={pf('phone')} />
                    <EditField label="Mobile" value={persForm.mobile} onChange={pf('mobile')} />
                  </>
                ) : (
                  <>
                    <Field label="Email" value={staff.email} />
                    <Field label="Phone" value={staff.phone} />
                    <Field label="Mobile" value={staff.mobile} />
                  </>
                )}
              </Section>
            </Grid>
            <Section title="Address">
              <Grid cols={3}>
                {persEditing ? (
                  <>
                    <EditField label="House no." value={persForm.house_no} onChange={pf('house_no')} />
                    <EditField label="Street" value={persForm.street} onChange={pf('street')} />
                    <EditField label="Village" value={persForm.village} onChange={pf('village')} />
                    <EditField label="Barangay" value={persForm.barangay} onChange={pf('barangay')} />
                    <EditField label="City" value={persForm.city} onChange={pf('city')} />
                    <EditField label="ZIP code" value={persForm.zipcode} onChange={pf('zipcode')} />
                  </>
                ) : (
                  <>
                    <Field label="House no." value={staff.house_no} />
                    <Field label="Street" value={staff.street} />
                    <Field label="Village" value={staff.village} />
                    <Field label="Barangay" value={staff.barangay} />
                    <Field label="City" value={staff.city} />
                    <Field label="ZIP code" value={staff.zipcode} />
                  </>
                )}
              </Grid>
            </Section>
            <Grid>
              <Section title="Father">
                {persEditing ? (
                  <>
                    <EditField label="Last name" value={persForm.father_last} onChange={pf('father_last')} />
                    <EditField label="First name" value={persForm.father_first} onChange={pf('father_first')} />
                    <EditField label="Middle name" value={persForm.father_middle} onChange={pf('father_middle')} />
                  </>
                ) : (
                  <>
                    <Field label="Last name" value={staff.father_last} />
                    <Field label="First name" value={staff.father_first} />
                    <Field label="Middle name" value={staff.father_middle} />
                  </>
                )}
              </Section>
              <Section title="Mother">
                {persEditing ? (
                  <>
                    <EditField label="Maiden name" value={persForm.mother_maiden} onChange={pf('mother_maiden')} />
                    <EditField label="First name" value={persForm.mother_first} onChange={pf('mother_first')} />
                    <EditField label="Middle name" value={persForm.mother_middle} onChange={pf('mother_middle')} />
                  </>
                ) : (
                  <>
                    <Field label="Maiden name" value={staff.mother_maiden} />
                    <Field label="First name" value={staff.mother_first} />
                    <Field label="Middle name" value={staff.mother_middle} />
                  </>
                )}
              </Section>
            </Grid>
            <Section title="Emergency contact">
              <Grid cols={3}>
                {persEditing ? (
                  <>
                    <EditField label="Name" value={persForm.emergency_name} onChange={pf('emergency_name')} />
                    <EditField label="Contact no." value={persForm.emergency_contact} onChange={pf('emergency_contact')} />
                    <EditField label="Relationship" value={persForm.emergency_relationship} onChange={pf('emergency_relationship')} />
                  </>
                ) : (
                  <>
                    <Field label="Name" value={staff.emergency_name} />
                    <Field label="Contact no." value={staff.emergency_contact} />
                    <Field label="Relationship" value={staff.emergency_relationship} />
                  </>
                )}
              </Grid>
            </Section>
          </div>
        )}

        {/* PAYROLL */}
        {activeTab === 'payroll' && (
          <Section title={`Payslips (${payroll.length + pastSlips.length})`}>
            {payroll.length === 0 && pastSlips.length === 0 ? (
              <p style={{ color:'var(--text-muted)', fontSize:13, textAlign:'center', padding:'24px 0' }}>No payslips on file yet.</p>
            ) : (
              <table style={{ width:'100%', borderCollapse:'collapse', fontSize:13 }}>
                <thead>
                  <tr style={{ borderBottom:'1px solid var(--border)' }}>
                    {['Period','Company','Gross','Deductions','Net Pay','Status',''].map(h => (
                      <th key={h} style={{ textAlign:'left', padding:'8px 12px', fontSize:11, fontWeight:700, color:'var(--text-muted)', letterSpacing:1, textTransform:'uppercase' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {payroll.map((p, i) => (
                    <tr key={p.id} style={{ borderBottom:'1px solid var(--border)', background: i%2===0?'var(--surface)':'var(--white)' }}>
                      <td style={{ padding:'10px 12px', fontWeight:500 }}>
                        {p.cutoff_label || `${fmtDate(p.cutoff_start)} – ${fmtDate(p.cutoff_end)}`}
                        {p.cutoff_start && <div style={{ fontSize:10, color:'var(--text-muted)' }}>{p.cutoff_start.slice(0,4)}</div>}
                      </td>
                      <td style={{ padding:'10px 12px', fontSize:11, color:'var(--text-muted)' }}>{p.company || staff.company || '—'}</td>
                      <td style={{ padding:'10px 12px' }}>{fmtPeso(p.gross)}</td>
                      <td style={{ padding:'10px 12px', color:'#c0392b' }}>{fmtPeso(p.total_deductions)}</td>
                      <td style={{ padding:'10px 12px', fontWeight:700 }}>{fmtPeso(p.net_pay)}</td>
                      <td style={{ padding:'10px 12px' }}>
                        <span style={{ fontSize:10, fontWeight:700, padding:'2px 8px', borderRadius:6, background: p.paid?'#eef7e4':'#fef3e2', color: p.paid?'#4a7a1e':'#a06000' }}>
                          {p.paid ? 'paid' : 'unpaid'}
                        </span>
                      </td>
                      <td style={{ padding:'10px 12px', textAlign:'right' }}>
                        <button onClick={() => downloadRunPDF(p)} disabled={pdfBusy===p.id}
                          style={{ background:'var(--matcha-pale)', color:'var(--matcha-dark)', border:'1px solid #7ab64844', borderRadius:6, padding:'4px 10px', fontSize:11, fontWeight:600, cursor:'pointer', fontFamily:"'DM Sans',sans-serif", whiteSpace:'nowrap' }}>
                          {pdfBusy===p.id ? '…' : '⬇ PDF'}
                        </button>
                      </td>
                    </tr>
                  ))}
                  {pastSlips.map((p, i) => (
                    <tr key={`past-${p.id}`} style={{ borderBottom:'1px solid var(--border)', background: (payroll.length+i)%2===0?'var(--surface)':'var(--white)' }}>
                      <td style={{ padding:'10px 12px', fontWeight:500 }}>
                        {p.period_label || `${fmtDate(p.period_start)} – ${fmtDate(p.period_end)}`}
                        <div style={{ fontSize:10, color:'var(--text-muted)' }}>Pre-app payslip</div>
                      </td>
                      <td style={{ padding:'10px 12px', fontSize:11, color:'var(--text-muted)' }}>{p.company || staff.company || '—'}</td>
                      <td style={{ padding:'10px 12px' }}>{fmtPeso(p.basic_pay)}</td>
                      <td style={{ padding:'10px 12px', color:'#c0392b' }}>{fmtPeso((parseFloat(p.late_deduction)||0) + (parseFloat(p.undertime)||0))}</td>
                      <td style={{ padding:'10px 12px', fontWeight:700 }}>{fmtPeso(p.net_pay)}</td>
                      <td style={{ padding:'10px 12px' }}>
                        <span style={{ fontSize:10, fontWeight:700, padding:'2px 8px', borderRadius:6, background:'var(--surface)', color:'var(--text-muted)', border:'1px solid var(--border)' }}>record</span>
                      </td>
                      <td></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Section>
        )}

        {/* CONTRACTS */}
        {activeTab === 'contracts' && (
          <Section title="Contracts">
            {contracts.length === 0 ? (
              <p style={{ color:'var(--text-muted)', fontSize:13, textAlign:'center', padding:'24px 0' }}>No contracts yet.</p>
            ) : (
              <div style={{ display:'flex', flexDirection:'column', gap:10 }}>
                {contracts.map(c => (
                  <div key={c.id} style={{ display:'flex', alignItems:'center', gap:14, padding:'12px 14px', border:'1px solid var(--border)', borderRadius:10, background:'var(--surface)' }}>
                    <span style={{ fontSize:24 }}>📄</span>
                    <div style={{ flex:1 }}>
                      <p style={{ fontSize:13, fontWeight:600, margin:0 }}>{c.title || 'Contract'}</p>
                      <p style={{ fontSize:11, color:'var(--text-muted)', margin:'2px 0 0' }}>Created {fmtDate(c.created_at)}</p>
                    </div>
                    <span style={{ fontSize:10, fontWeight:700, padding:'3px 10px', borderRadius:6,
                      background: c.status==='active'?'#eef7e4':c.status==='pending_signature'?'#fef3e2':'var(--surface)',
                      color: c.status==='active'?'#4a7a1e':c.status==='pending_signature'?'#a06000':'var(--text-muted)' }}>
                      {c.status || 'draft'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Section>
        )}

        {/* FILES */}
        {activeTab === 'files' && !isHR && (
          <Section title="Files · 201">
            {files.length === 0 ? (
              <p style={{ color:'var(--text-muted)', fontSize:13, textAlign:'center', padding:'24px 0' }}>No files uploaded yet.</p>
            ) : (
              <div style={{ display:'flex', flexDirection:'column', gap:8 }}>
                {files.map(f => (
                  <div key={f.id} style={{ display:'flex', alignItems:'center', gap:12, padding:'10px 14px', border:'1px solid var(--border)', borderRadius:10, background:'var(--surface)' }}>
                    <span style={{ fontSize:20 }}>📎</span>
                    <div style={{ flex:1 }}>
                      <p style={{ fontSize:13, fontWeight:500, margin:0 }}>{f.file_name || f.name || 'File'}</p>
                      <p style={{ fontSize:11, color:'var(--text-muted)', margin:'2px 0 0' }}>{fmtDate(f.created_at)}</p>
                    </div>
                    {f.file_url && (
                      <a href={f.file_url} target="_blank" rel="noreferrer"
                        style={{ fontSize:11, color:'#4a90c4', fontWeight:600, textDecoration:'none' }}>View →</a>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Section>
        )}

        {/* SCHEDULE */}
        {activeTab === 'schedule' && (
          <Section title="Recent shifts">
            {schedules.length === 0 ? (
              <p style={{ color:'var(--text-muted)', fontSize:13, textAlign:'center', padding:'24px 0' }}>No scheduled shifts yet.</p>
            ) : (
              <table style={{ width:'100%', borderCollapse:'collapse', fontSize:13 }}>
                <thead>
                  <tr style={{ borderBottom:'1px solid var(--border)' }}>
                    {['Date','Shift','Published'].map(h => (
                      <th key={h} style={{ textAlign:'left', padding:'8px 12px', fontSize:11, fontWeight:700, color:'var(--text-muted)', letterSpacing:1, textTransform:'uppercase' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {schedules.map((s, i) => {
                    const SHIFT_COLORS = { am:'#4a7a1e', ops:'#7a3a8a', mid:'#a06000', pm:'#2d5a8a' }
                    const color = SHIFT_COLORS[s.shift_type] || '#7a6a50'
                    return (
                      <tr key={s.id} style={{ borderBottom:'1px solid var(--border)', background: i%2===0?'var(--surface)':'var(--white)' }}>
                        <td style={{ padding:'10px 12px', fontWeight:500 }}>{fmtDate(s.shift_date)}</td>
                        <td style={{ padding:'10px 12px' }}>
                          <span style={{ fontSize:11, fontWeight:700, padding:'2px 8px', borderRadius:6, background:color+'22', color }}>{s.shift_type?.toUpperCase()}</span>
                        </td>
                        <td style={{ padding:'10px 12px' }}>
                          <span style={{ fontSize:11, color: s.published?'#4a7a1e':'var(--text-muted)', fontWeight: s.published?600:400 }}>
                            {s.published ? '✓ Published' : 'Draft'}
                          </span>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </Section>
        )}
      </div>
    </AuthShell>
  )
}
