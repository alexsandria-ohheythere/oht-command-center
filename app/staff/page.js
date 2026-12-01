'use client'
import { useState, useEffect, useRef, useMemo } from 'react'
import AuthShell from '../../components/AuthShell'
import { createClient } from '../../lib/supabase'

const ROLES = ['Managing Director','CEO','Cafe Supervisor','Cafe Operations Support','Senior Barista','Junior Barista - Milk Station','Junior Barista - Cashier','Executive Chef','Sous Chef','Kitchen Staff','R&D Specialist','HR Assistant']
const EMP_TYPES = ['Full-time','Part-time','Freelancer']
const ROLE_COLORS = {'Managing Director':'#1a3a6b','CEO':'#7a1a4a','Cafe Supervisor':'#b06af5','Cafe Operations Support':'#4a90c4','Senior Barista':'#7ab648','Junior Barista - Milk Station':'#d4a843','Junior Barista - Cashier':'#e8845a','Executive Chef':'#c0392b','Sous Chef':'#2d7a6a','Kitchen Staff':'#5c3d1e','R&D Specialist':'#5b5ea6','HR Assistant':'#c76b98'}
const getRoleColor = r => ROLE_COLORS[r] || '#7a6a50'
const initials = (f,l) => ((f||'')[0]||'').toUpperCase()+((l||'')[0]||'').toUpperCase()

const iStyle = {background:'var(--surface)',border:'1px solid var(--border)',borderRadius:7,padding:'6px 10px',fontSize:12,fontFamily:"'DM Sans',sans-serif",color:'var(--text-primary)',outline:'none',width:'100%'}
const EMPTY = {first_name:'',last_name:'',nickname:'',role:'Senior Barista',employment_type:'Full-time',company:'',email:'',phone:'',min_shifts_per_week:0}
// Paying company — also printed at the top of the person's payslip PDF
const COMPANIES = ['OH HEY THERE Corp.','OHT Cafe','OHT Advertising Services']
const COMPANY_STYLE = {'OH HEY THERE Corp.':{bg:'#fdeaf0',fg:'#c2185b',short:'OH HEY THERE Corp.'},'OHT Cafe':{bg:'#eef7e4',fg:'#4a7a1e',short:'OHT Cafe'},'OHT Advertising Services':{bg:'#e8f0fb',fg:'#2f6fb0',short:'OHT Advertising Services'}}
function CompanyBadge({ company }) {
  if (!company) return <span style={{fontSize:10,color:'var(--border)'}}>—</span>
  const st = COMPANY_STYLE[company] || {bg:'var(--surface)',fg:'var(--text-muted)',short:company}
  return <span title={company} style={{fontSize:10,fontWeight:700,padding:'2px 7px',borderRadius:6,background:st.bg,color:st.fg,whiteSpace:'nowrap'}}>{st.short}</span>
}

// Command Center (admin/management) accounts — grouped separately from cafe staff
const ADMIN_EMAILS = ['ohheythere.matcha@gmail.com','ohheythere.group@gmail.com','hr.ohtgroup@gmail.com']
const isAdminAccount = s => ADMIN_EMAILS.includes((s.email||'').trim().toLowerCase())

// Former employees stay in the staff table (status = 'former') so their payslips,
// contracts and 201 files are never lost. They're just hidden from active lists.
const isFormer = s => (s.status||'').toLowerCase() === 'former'
const SEPARATION_REASONS = ['Resigned','End of Contract','Terminated','AWOL','Retired','Other']
const todayISO = () => new Date(Date.now() + 8*3600*1000).toISOString().slice(0,10)
const fmtDay = d => d ? new Date(d+'T00:00:00').toLocaleDateString('en-PH',{month:'short',day:'numeric',year:'numeric'}) : '—'

function SortTh({ label, colKey, sortKey, sortDir, onSort, style }) {
  const active = sortKey === colKey
  return (
    <th onClick={() => onSort(colKey)} style={{padding:'11px 12px',textAlign:'left',fontSize:9,fontWeight:700,letterSpacing:1.5,textTransform:'uppercase',color:active?'white':'var(--matcha-light)',cursor:'pointer',userSelect:'none',whiteSpace:'nowrap',...style}}>
      {label}
      <span style={{marginLeft:5,opacity:active?1:0.4,fontSize:10}}>{active?(sortDir==='asc'?'↑':'↓'):'↕'}</span>
    </th>
  )
}

export default function StaffPage() {
  const supabase = createClient()
  const [staff, setStaff]             = useState([])
  const [authUsers, setAuthUsers]     = useState(new Set())
  const [loading, setLoading]         = useState(true)
  const [saving, setSaving]           = useState(false)
  const [editingId, setEditingId]     = useState(null)
  const [editForm, setEditForm]       = useState({})
  const [showAdd, setShowAdd]         = useState(false)
  const [addForm, setAddForm]         = useState(EMPTY)
  const [search, setSearch]           = useState('')
  const [toast, setToast]             = useState(null)
  const [showOnboard, setShowOnboard] = useState(null)
  const [onboardPass, setOnboardPass] = useState('')
  const [onboarding, setOnboarding]   = useState(false)
  const [sortKey, setSortKey]         = useState('last_name')
  const [sortDir, setSortDir]         = useState('asc')
  const [statusFilter, setStatusFilter] = useState('all')
  const [view, setView]               = useState('current')   // 'current' | 'former'
  const [payslipCounts, setPayslipCounts] = useState({})
  const [offboard, setOffboard]       = useState(null)       // staff being marked as former
  const [offForm, setOffForm]         = useState({ separation_date:'', separation_reason:'Resigned', note:'' })
  const fileRef = useRef()

  useEffect(() => { fetchAll() }, [])

  async function fetchAll() {
    setLoading(true)
    const { data: staffData } = await supabase.from('staff').select('*')
    setStaff(staffData || [])
    fetchPayslipCounts()

    // Check which emails have auth accounts (portal access)
    const emails = (staffData || []).map(s => s.email).filter(Boolean)
    if (emails.length > 0) {
      const checks = await Promise.allSettled(
        emails.map(email =>
          supabase.from('staff').select('id,email').eq('email', email).single()
            .then(() => null) // we already have staff, we need auth check
        )
      )
      // Use a simpler approach: check last_sign_in or created_at via auth metadata
      // Since we can't query auth.users directly client-side, we'll track via onboard action
    }
    setLoading(false)
  }

  async function fetchStaff() {
    setLoading(true)
    const { data } = await supabase.from('staff').select('*')
    setStaff(data || [])
    setLoading(false)
  }

  // How many saved payslips each staff member has (payroll_runs + pre-app past_payslips)
  async function fetchPayslipCounts() {
    const [runs, past] = await Promise.allSettled([
      supabase.from('payroll_runs').select('staff_id'),
      supabase.from('past_payslips').select('staff_id'),
    ])
    const counts = {}
    ;[runs, past].forEach(r => {
      const rows = r.status === 'fulfilled' ? (r.value.data || []) : []
      rows.forEach(x => { if (x.staff_id) counts[x.staff_id] = (counts[x.staff_id] || 0) + 1 })
    })
    setPayslipCounts(counts)
  }

  function openOffboard(s) {
    setOffboard(s)
    setOffForm({ separation_date: todayISO(), separation_reason: 'Resigned', note: '' })
  }

  async function confirmOffboard() {
    if (!offboard) return
    if (!offForm.separation_date) { showToast('⚠️','Please set their last working day'); return }
    setSaving(true)
    const reason = offForm.note.trim() ? `${offForm.separation_reason} — ${offForm.note.trim()}` : offForm.separation_reason
    const patch = { status:'former', separation_date: offForm.separation_date, separation_reason: reason }
    const { error } = await supabase.from('staff').update(patch).eq('id', offboard.id)
    setSaving(false)
    if (error) { showToast('❌', error.message); return }
    setStaff(prev => prev.map(s => s.id===offboard.id ? {...s, ...patch} : s))
    showToast('📁', `${offboard.first_name} moved to Former Employees — payslips kept`)
    setOffboard(null)
  }

  // Edit a former employee's employment dates (used by Payroll to decide which cutoffs they appear in)
  const [datesEdit, setDatesEdit] = useState(null)   // { id, start_date, separation_date }
  async function saveDates() {
    if (!datesEdit) return
    if (!datesEdit.separation_date) { showToast('⚠️','Last day is required'); return }
    if (datesEdit.start_date && datesEdit.start_date > datesEdit.separation_date) { showToast('⚠️','Start date is after the last day'); return }
    const patch = { start_date: datesEdit.start_date || null, separation_date: datesEdit.separation_date }
    const { error } = await supabase.from('staff').update(patch).eq('id', datesEdit.id)
    if (error) { showToast('❌', error.message); return }
    setStaff(prev => prev.map(x => x.id===datesEdit.id ? {...x, ...patch} : x))
    setDatesEdit(null)
    showToast('📅','Employment dates updated')
  }

  async function reinstate(s) {
    if (!confirm(`Reinstate ${s.first_name} ${s.last_name} as current staff?`)) return
    const patch = { status:'active', separation_date:null, separation_reason:null }
    const { error } = await supabase.from('staff').update(patch).eq('id', s.id)
    if (error) { showToast('❌', error.message); return }
    setStaff(prev => prev.map(x => x.id===s.id ? {...x, ...patch} : x))
    showToast('↩️', `${s.first_name} is back on the current staff list`)
  }

  function showToast(icon, msg) { setToast({icon,msg}); setTimeout(()=>setToast(null),3500) }
  function handleSort(key) {
    if (sortKey === key) setSortDir(d => d==='asc'?'desc':'asc')
    else { setSortKey(key); setSortDir('asc') }
  }

  function startEdit(s) {
    setEditingId(s.id)
    setEditForm({ first_name:s.first_name||'', last_name:s.last_name||'', nickname:s.nickname||'', role:s.role||'Senior Barista', employment_type:s.employment_type||'Full-time', company:s.company||'', email:s.email||'', phone:s.phone||'', min_shifts_per_week:s.min_shifts_per_week||0 })
  }

  async function saveEdit(id) {
    setSaving(true)
    const { error } = await supabase.from('staff').update(editForm).eq('id', id)
    if (error) { showToast('❌', error.message); setSaving(false); return }
    setStaff(prev => prev.map(s => s.id===id ? {...s,...editForm} : s))
    setEditingId(null)
    showToast('✅', 'Staff profile updated')
    setSaving(false)
  }

  function cancelEdit() { setEditingId(null); setEditForm({}) }

  async function deleteStaff(id, name) {
    // Never hard-delete someone who has payslips on file — offboard them instead
    const [runs, past] = await Promise.all([
      supabase.from('payroll_runs').select('id', { count:'exact', head:true }).eq('staff_id', id),
      supabase.from('past_payslips').select('id', { count:'exact', head:true }).eq('staff_id', id),
    ])
    const slips = (runs.count || 0) + (past.count || 0)
    if (slips > 0) {
      alert(`${name} has ${slips} saved payslip${slips===1?'':'s'}, so they can't be deleted.\n\nUse "📤 Offboard" instead — it moves them to Former Employees and keeps all their payslips, contracts and files.`)
      return
    }
    if (!confirm(`Delete ${name}? This cannot be undone.`)) return
    const { error } = await supabase.from('staff').delete().eq('id', id)
    if (error) { showToast('❌', error.message); return }
    setStaff(prev => prev.filter(s => s.id !== id))
    showToast('🗑️', `${name} removed`)
  }

  async function addStaff() {
    if (!addForm.first_name || !addForm.last_name) { showToast('⚠️','First and last name required'); return }
    setSaving(true)
    const { data, error } = await supabase.from('staff').insert([addForm]).select().single()
    if (error) { showToast('❌', error.message); setSaving(false); return }
    setStaff(prev => [...prev, data])
    setShowAdd(false); setAddForm(EMPTY)
    showToast('✅', `${addForm.first_name} ${addForm.last_name} added`)
    setSaving(false)
  }

  async function onboardStaff() {
    if (!showOnboard?.email) { showToast('⚠️','Staff must have an email address'); return }
    if (!onboardPass || onboardPass.length < 6) { showToast('⚠️','Password must be at least 6 characters'); return }
    setOnboarding(true)
    const { error } = await supabase.auth.signUp({
      email: showOnboard.email, password: onboardPass,
      options: { emailRedirectTo: null }
    })
    if (error && !error.message.includes('already registered')) {
      showToast('❌', error.message); setOnboarding(false); return
    }
    // Mark staff as onboarded
    await supabase.from('staff').update({ onboarded: true }).eq('id', showOnboard.id)
    setStaff(prev => prev.map(s => s.id===showOnboard.id ? {...s, onboarded:true} : s))
    showToast('✅', `Account created for ${showOnboard.first_name}! Share ${showOnboard.email} + password with them.`)
    setShowOnboard(null); setOnboardPass(''); setOnboarding(false)
  }

  function handleCSV(e) {
    const file = e.target.files[0]; if(!file) return
    const reader = new FileReader()
    reader.onload = async ev => {
      const lines = ev.target.result.split('\n').filter(l=>l.trim())
      const headers = lines[0].split(',').map(h=>h.trim().toLowerCase().replace(/\s+/g,'_'))
      const rows = []
      for (let i=1;i<lines.length;i++) {
        const vals = lines[i].split(',').map(v=>v.trim().replace(/^"|"$/g,''))
        const obj={}; headers.forEach((h,idx)=>{obj[h]=vals[idx]||''})
        if (!obj.first_name && !obj.last_name) continue
        rows.push({ first_name:obj.first_name||'', last_name:obj.last_name||'', nickname:obj.nickname||'', role:obj.role||'Senior Barista', employment_type:obj.employment_type||'Full-time', company:COMPANIES.find(c=>c.toLowerCase()===(obj.company||'').toLowerCase())||'', email:obj.email||'', phone:obj.phone||'' })
      }
      if (!rows.length) { showToast('⚠️','No valid rows found'); return }
      const { error } = await supabase.from('staff').insert(rows)
      if (error) { showToast('❌', error.message); return }
      await fetchStaff()
      showToast('✅', `${rows.length} staff imported`)
    }
    reader.readAsText(file); e.target.value=''
  }

  const filtered = useMemo(() => {
    const q = search.toLowerCase()
    let results = staff.filter(s =>
      !isFormer(s) &&
      `${s.first_name} ${s.last_name} ${s.nickname||''} ${s.role}`.toLowerCase().includes(q)
    )
    if (statusFilter === 'onboarded')       results = results.filter(s => s.onboarded)
    if (statusFilter === 'not_onboarded')   results = results.filter(s => !s.onboarded)
    if (statusFilter === 'messenger')       results = results.filter(s => s.messenger_opted_in)
    if (statusFilter === 'no_messenger')    results = results.filter(s => !s.messenger_opted_in)
    return [...results].sort((a,b) => {
      let av, bv
      if (sortKey==='name') { av=`${a.last_name} ${a.first_name}`.toLowerCase(); bv=`${b.last_name} ${b.first_name}`.toLowerCase() }
      else if (sortKey==='min_shifts_per_week') { av=a.min_shifts_per_week||0; bv=b.min_shifts_per_week||0 }
      else { av=(a[sortKey]||'').toLowerCase(); bv=(b[sortKey]||'').toLowerCase() }
      const cmp = typeof av==='number' ? av-bv : av.localeCompare(bv)
      return sortDir==='asc' ? cmp : -cmp
    })
  }, [staff, search, sortKey, sortDir, statusFilter])

  const formerRows = useMemo(() => {
    const q = search.toLowerCase()
    return staff
      .filter(s => isFormer(s) && `${s.first_name} ${s.last_name} ${s.nickname||''} ${s.role}`.toLowerCase().includes(q))
      .sort((a,b) => (b.separation_date||'').localeCompare(a.separation_date||'') || (a.last_name||'').localeCompare(b.last_name||''))
  }, [staff, search])

  const adminRows = useMemo(() => filtered.filter(isAdminAccount), [filtered])
  const staffRows = useMemo(() => filtered.filter(s => !isAdminAccount(s)), [filtered])

  const ef = k => e => setEditForm(p=>({...p,[k]:e.target.value}))
  const af = k => e => setAddForm(p=>({...p,[k]:e.target.value}))
  const thBase = {padding:'11px 12px',textAlign:'left',fontSize:9,fontWeight:700,letterSpacing:1.5,textTransform:'uppercase',color:'var(--matcha-light)'}

  const currentStaff    = staff.filter(s=>!isFormer(s))
  const formerCount     = staff.length - currentStaff.length
  const totalOnboarded  = currentStaff.filter(s=>s.onboarded).length
  const totalMessenger  = currentStaff.filter(s=>s.messenger_opted_in).length

  return (
    <AuthShell>
      <div className="topbar">
        <div>
          <div className="topbar-title">Staff Directory</div>
          <div className="topbar-sub">{currentStaff.length} team members · {totalOnboarded} on portal · {totalMessenger} on Messenger{formerCount>0?` · ${formerCount} former`:''}</div>
        </div>
        <div style={{display:'flex',gap:9,alignItems:'center'}}>
          <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search staff…"
            style={{...iStyle,width:200,padding:'7px 12px'}}/>
          <label style={{display:'flex',alignItems:'center',gap:6,background:'var(--sky-pale)',border:'1px solid var(--sky)',borderRadius:8,padding:'7px 14px',fontSize:11,fontWeight:700,color:'var(--sky)',cursor:'pointer'}}>
            📂 Import CSV <input type="file" accept=".csv" ref={fileRef} style={{display:'none'}} onChange={handleCSV}/>
          </label>
          <button className="btn btn-primary" onClick={()=>setShowAdd(!showAdd)}>+ Add Staff</button>
        </div>
      </div>

      <div className="page-content">

        {/* Current / Former toggle */}
        <div style={{display:'flex',gap:0,marginBottom:14,background:'var(--surface)',border:'1px solid var(--border)',borderRadius:10,padding:3,width:'fit-content'}}>
          {[['current',`👥 Current Staff (${currentStaff.length})`],['former',`📁 Former Employees (${formerCount})`]].map(([v,label]) => (
            <button key={v} onClick={()=>{setView(v);setEditingId(null)}}
              style={{padding:'7px 16px',borderRadius:8,border:'none',background:view===v?'var(--espresso)':'transparent',color:view===v?'var(--cream)':'var(--text-muted)',fontSize:11,fontWeight:700,cursor:'pointer',fontFamily:"'DM Sans',sans-serif"}}>
              {label}
            </button>
          ))}
        </div>

        {view === 'former' && (
          <div>
            <div style={{background:'#f3efe6',border:'1px solid var(--border)',borderRadius:10,padding:'10px 14px',marginBottom:14,fontSize:12,color:'var(--text-muted)',lineHeight:1.6}}>
              📁 Former employees are kept on file — their payslips, contracts and 201 files stay saved. Open a profile to view or download their payslips. They no longer appear in scheduling, announcements or new payroll cutoffs.
            </div>
            {loading ? <div style={{textAlign:'center',padding:'60px',color:'var(--text-muted)'}}>Loading…</div> : formerRows.length === 0 ? (
              <div style={{background:'var(--white)',border:'1px solid var(--border)',borderRadius:13,padding:'40px',textAlign:'center',color:'var(--text-muted)',fontSize:13}}>
                No former employees yet. Use <strong>📤 Offboard</strong> on a current staff member to move them here.
              </div>
            ) : (
              <div style={{background:'var(--white)',border:'1px solid var(--border)',borderRadius:13,overflow:'hidden'}}>
                <table style={{width:'100%',borderCollapse:'collapse',fontSize:12}}>
                  <thead>
                    <tr style={{background:'var(--espresso)'}}>
                      <th style={{...thBase,width:36}}></th>
                      {['Name','Role','Type','Company','Employed','Reason','Payslips','Actions'].map(h=><th key={h} style={thBase}>{h}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {formerRows.map((s,i) => {
                      const slips = payslipCounts[s.id] || 0
                      return (
                        <tr key={s.id} style={{borderBottom:'1px solid var(--border)',background:i%2===0?'var(--white)':'var(--surface)'}}>
                          <td style={{padding:'8px 12px',width:36}}>
                            <div style={{width:32,height:32,borderRadius:'50%',background:'#b8ad98',display:'flex',alignItems:'center',justifyContent:'center',fontSize:11,fontWeight:700,color:'white'}}>
                              {initials(s.first_name,s.last_name)}
                            </div>
                          </td>
                          <td style={{padding:'8px 12px'}}>
                            <a href={`/staff/profile?id=${s.id}`} style={{textDecoration:'none',color:'inherit'}}>
                              <div style={{fontWeight:600,color:'var(--text-primary)'}}>{s.last_name}, {s.first_name}</div>
                              {s.nickname && <div style={{fontSize:10,color:'var(--text-muted)'}}>"{s.nickname}"</div>}
                            </a>
                          </td>
                          <td style={{padding:'8px 12px'}}><span style={{fontSize:10,fontWeight:700,padding:'2px 7px',borderRadius:6,background:'var(--surface)',color:'var(--text-muted)',border:'1px solid var(--border)'}}>{s.role}</span></td>
                          <td style={{padding:'8px 12px'}}><span style={{fontSize:11,color:'var(--text-muted)'}}>{s.employment_type||'Full-time'}</span></td>
                          <td style={{padding:'8px 12px'}}><CompanyBadge company={s.company}/></td>
                          <td style={{padding:'8px 12px',whiteSpace:'nowrap'}}>
                            {datesEdit?.id===s.id ? (
                              <div style={{display:'flex',flexDirection:'column',gap:4}}>
                                <label style={{fontSize:9,color:'var(--text-muted)'}}>Start <input type="date" value={datesEdit.start_date||''} onChange={e=>setDatesEdit(d=>({...d,start_date:e.target.value}))} style={{...iStyle,width:130,padding:'3px 6px'}}/></label>
                                <label style={{fontSize:9,color:'var(--text-muted)'}}>Last day <input type="date" value={datesEdit.separation_date||''} onChange={e=>setDatesEdit(d=>({...d,separation_date:e.target.value}))} style={{...iStyle,width:130,padding:'3px 6px'}}/></label>
                                <div style={{display:'flex',gap:4}}>
                                  <button onClick={saveDates} style={{background:'var(--matcha)',color:'white',border:'none',borderRadius:5,padding:'3px 8px',fontSize:10,fontWeight:700,cursor:'pointer'}}>Save</button>
                                  <button onClick={()=>setDatesEdit(null)} style={{background:'transparent',color:'var(--text-muted)',border:'1px solid var(--border)',borderRadius:5,padding:'3px 8px',fontSize:10,cursor:'pointer'}}>Cancel</button>
                                </div>
                              </div>
                            ) : (
                              <div onClick={()=>setDatesEdit({id:s.id,start_date:s.start_date||'',separation_date:s.separation_date||''})} title="Click to edit employment dates" style={{cursor:'pointer'}}>
                                <div style={{fontSize:11}}>{s.start_date ? fmtDay(s.start_date) : '—'} →</div>
                                <div style={{fontSize:11,fontWeight:600}}>{fmtDay(s.separation_date)} <span style={{fontSize:10,opacity:.6}}>✏️</span></div>
                              </div>
                            )}
                          </td>
                          <td style={{padding:'8px 12px',fontSize:11,color:'var(--text-muted)',maxWidth:220}}>{s.separation_reason||'—'}</td>
                          <td style={{padding:'8px 12px'}}>
                            <span style={{fontSize:10,fontWeight:700,padding:'2px 8px',borderRadius:6,background:slips?'var(--matcha-pale)':'var(--surface)',color:slips?'var(--matcha-dark)':'var(--text-muted)'}}>
                              🧾 {slips} saved
                            </span>
                          </td>
                          <td style={{padding:'8px 12px'}}>
                            <div style={{display:'flex',gap:6,alignItems:'center'}}>
                              <a href={`/staff/profile?id=${s.id}&tab=payroll`}
                                style={{background:'var(--matcha-pale)',color:'var(--matcha-dark)',border:'1px solid #7ab64844',borderRadius:6,padding:'4px 9px',fontSize:11,textDecoration:'none',fontWeight:600,whiteSpace:'nowrap'}}>
                                🧾 Payslips
                              </a>
                              <button onClick={()=>reinstate(s)}
                                style={{background:'transparent',color:'var(--sky)',border:'1px solid #4a90c444',borderRadius:6,padding:'4px 9px',fontSize:11,cursor:'pointer',fontFamily:"'DM Sans',sans-serif",whiteSpace:'nowrap'}}>
                                ↩ Reinstate
                              </button>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {view === 'current' && (<>
        {/* Status filter pills */}
        <div style={{display:'flex',gap:6,marginBottom:14,flexWrap:'wrap'}}>
          {[
            ['all',          'All Staff',         null],
            ['onboarded',    '🟢 Portal Active',   '#4a7a1e'],
            ['not_onboarded','⚪ Not Onboarded',   '#7a6a50'],
            ['messenger',    '💬 Messenger Linked','#0084ff'],
            ['no_messenger', '💬 Not Linked',      '#7a6a50'],
          ].map(([val, label, color]) => (
            <button key={val} onClick={()=>setStatusFilter(val)}
              style={{padding:'5px 12px',borderRadius:20,border:`1.5px solid ${statusFilter===val?(color||'var(--espresso)'):'var(--border)'}`,background:statusFilter===val?(color||'var(--espresso)')+'18':'transparent',color:statusFilter===val?(color||'var(--espresso)'):'var(--text-muted)',fontSize:10,fontWeight:700,cursor:'pointer',fontFamily:"'DM Sans',sans-serif",transition:'all .15s'}}>
              {label}
            </button>
          ))}
        </div>

        {/* Add form */}
        {showAdd && (
          <div style={{background:'var(--white)',border:'1px solid var(--border)',borderRadius:13,padding:'18px 20px',marginBottom:16}}>
            <div style={{fontFamily:"'Montserrat',sans-serif",fontSize:14,fontWeight:700,marginBottom:14}}>Add New Staff Member</div>
            <div style={{display:'grid',gridTemplateColumns:'repeat(4,1fr)',gap:10,marginBottom:10}}>
              <div><label style={{fontSize:9,fontWeight:700,letterSpacing:1,textTransform:'uppercase',color:'var(--text-muted)',display:'block',marginBottom:4}}>First Name *</label><input style={iStyle} value={addForm.first_name} onChange={af('first_name')} placeholder="First name"/></div>
              <div><label style={{fontSize:9,fontWeight:700,letterSpacing:1,textTransform:'uppercase',color:'var(--text-muted)',display:'block',marginBottom:4}}>Last Name *</label><input style={iStyle} value={addForm.last_name} onChange={af('last_name')} placeholder="Last name"/></div>
              <div><label style={{fontSize:9,fontWeight:700,letterSpacing:1,textTransform:'uppercase',color:'var(--text-muted)',display:'block',marginBottom:4}}>Nickname</label><input style={iStyle} value={addForm.nickname} onChange={af('nickname')} placeholder="Nickname"/></div>
              <div><label style={{fontSize:9,fontWeight:700,letterSpacing:1,textTransform:'uppercase',color:'var(--text-muted)',display:'block',marginBottom:4}}>Email</label><input style={iStyle} value={addForm.email} onChange={af('email')} placeholder="email@example.com"/></div>
              <div><label style={{fontSize:9,fontWeight:700,letterSpacing:1,textTransform:'uppercase',color:'var(--text-muted)',display:'block',marginBottom:4}}>Role</label>
                <select style={iStyle} value={addForm.role} onChange={af('role')}>{ROLES.map(r=><option key={r}>{r}</option>)}</select></div>
              <div><label style={{fontSize:9,fontWeight:700,letterSpacing:1,textTransform:'uppercase',color:'var(--text-muted)',display:'block',marginBottom:4}}>Type</label>
                <select style={iStyle} value={addForm.employment_type} onChange={af('employment_type')}>{EMP_TYPES.map(t=><option key={t}>{t}</option>)}</select></div>
              <div><label style={{fontSize:9,fontWeight:700,letterSpacing:1,textTransform:'uppercase',color:'var(--text-muted)',display:'block',marginBottom:4}}>Company</label>
                <select style={iStyle} value={addForm.company} onChange={af('company')}><option value="">Select…</option>{COMPANIES.map(c=><option key={c}>{c}</option>)}</select></div>
              <div><label style={{fontSize:9,fontWeight:700,letterSpacing:1,textTransform:'uppercase',color:'var(--text-muted)',display:'block',marginBottom:4}}>Phone</label><input style={iStyle} value={addForm.phone} onChange={af('phone')} placeholder="09xx"/></div>
              <div style={{display:'flex',flexDirection:'column',justifyContent:'center'}}>
                <label style={{fontSize:9,fontWeight:700,letterSpacing:1,textTransform:'uppercase',color:'var(--text-muted)',display:'block',marginBottom:6}}>Min. Shifts / Week</label>
                <div style={{display:'flex',alignItems:'center',gap:10}}>
                  <div onClick={()=>setAddForm(p=>({...p,min_shifts_per_week:p.min_shifts_per_week===5?0:5}))}
                    style={{width:40,height:22,borderRadius:11,background:addForm.min_shifts_per_week===5?'var(--matcha)':'var(--border)',cursor:'pointer',transition:'background .2s',position:'relative',flexShrink:0}}>
                    <div style={{width:16,height:16,borderRadius:'50%',background:'white',position:'absolute',top:3,left:addForm.min_shifts_per_week===5?21:3,transition:'left .2s',boxShadow:'0 1px 3px rgba(0,0,0,.2)'}}/>
                  </div>
                  <span style={{fontSize:11,color:addForm.min_shifts_per_week===5?'var(--matcha-dark)':'var(--text-muted)',fontWeight:600}}>
                    {addForm.min_shifts_per_week===5?'5 shifts required':'Not required'}
                  </span>
                </div>
              </div>
            </div>
            <div style={{display:'flex',gap:9}}>
              <button className="btn btn-secondary" onClick={()=>setShowAdd(false)}>Cancel</button>
              <button className="btn btn-primary" onClick={addStaff} disabled={saving}>{saving?'Adding…':'✓ Add Staff'}</button>
            </div>
          </div>
        )}

        {/* Table */}
        {loading ? <div style={{textAlign:'center',padding:'60px',color:'var(--text-muted)'}}>Loading…</div> : (
          <div style={{background:'var(--white)',border:'1px solid var(--border)',borderRadius:13,overflow:'hidden'}}>
            <table style={{width:'100%',borderCollapse:'collapse',fontSize:12}}>
              <thead>
                <tr style={{background:'var(--espresso)'}}>
                  <th style={{...thBase,width:36}}></th>
                  <SortTh label="Name"       colKey="name"               sortKey={sortKey} sortDir={sortDir} onSort={handleSort}/>
                  <SortTh label="Role"       colKey="role"               sortKey={sortKey} sortDir={sortDir} onSort={handleSort}/>
                  <SortTh label="Type"       colKey="employment_type"    sortKey={sortKey} sortDir={sortDir} onSort={handleSort}/>
                  <SortTh label="Company"    colKey="company"            sortKey={sortKey} sortDir={sortDir} onSort={handleSort}/>
                  <th style={thBase}>Email</th>
                  <th style={thBase}>Phone</th>
                  <SortTh label="Min Shifts" colKey="min_shifts_per_week" sortKey={sortKey} sortDir={sortDir} onSort={handleSort}/>
                  <th style={thBase}>Status</th>
                  <th style={thBase}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {(() => {
                  const renderRow = (s, i) => {
                  const isEditing = editingId === s.id
                  const isOnboarded = !!s.onboarded
                  const hasMessenger = !!s.messenger_opted_in
                  return (
                    <tr key={s.id} style={{borderBottom:'1px solid var(--border)',background:i%2===0?'var(--white)':'var(--surface)'}}>
                      {/* Avatar */}
                      <td style={{padding:'8px 12px',width:36}}>
                        <div style={{width:32,height:32,borderRadius:'50%',background:getRoleColor(s.role),display:'flex',alignItems:'center',justifyContent:'center',fontSize:11,fontWeight:700,color:'white'}}>
                          {initials(s.first_name,s.last_name)}
                        </div>
                      </td>

                      {/* Name */}
                      <td style={{padding:'8px 12px'}}>
                        {isEditing ? (
                          <div style={{display:'flex',gap:5}}>
                            <input style={{...iStyle,width:90}} value={editForm.first_name} onChange={ef('first_name')} placeholder="First"/>
                            <input style={{...iStyle,width:90}} value={editForm.last_name} onChange={ef('last_name')} placeholder="Last"/>
                            <input style={{...iStyle,width:70}} value={editForm.nickname} onChange={ef('nickname')} placeholder="Nickname"/>
                          </div>
                        ) : (
                          <a href={`/staff/profile?id=${s.id}`} style={{textDecoration:'none',color:'inherit'}}>
                            <div style={{fontWeight:600,color:'var(--text-primary)'}}>{s.last_name}, {s.first_name}</div>
                            {s.nickname && <div style={{fontSize:10,color:'var(--text-muted)'}}>"{s.nickname}"</div>}
                          </a>
                        )}
                      </td>

                      {/* Role */}
                      <td style={{padding:'8px 12px'}}>
                        {isEditing ? (
                          <select style={iStyle} value={editForm.role} onChange={ef('role')}>{ROLES.map(r=><option key={r}>{r}</option>)}</select>
                        ) : (
                          <span style={{fontSize:10,fontWeight:700,padding:'2px 7px',borderRadius:6,background:getRoleColor(s.role)+'22',color:getRoleColor(s.role)}}>{s.role}</span>
                        )}
                      </td>

                      {/* Type */}
                      <td style={{padding:'8px 12px'}}>
                        {isEditing ? (
                          <select style={iStyle} value={editForm.employment_type} onChange={ef('employment_type')}>{EMP_TYPES.map(t=><option key={t}>{t}</option>)}</select>
                        ) : (
                          <span style={{fontSize:11,color:'var(--text-muted)'}}>{s.employment_type||'Full-time'}</span>
                        )}
                      </td>

                      {/* Company */}
                      <td style={{padding:'8px 12px'}}>
                        {isEditing ? (
                          <select style={iStyle} value={editForm.company} onChange={ef('company')}><option value="">—</option>{COMPANIES.map(c=><option key={c}>{c}</option>)}</select>
                        ) : (
                          <CompanyBadge company={s.company}/>
                        )}
                      </td>

                      {/* Email */}
                      <td style={{padding:'8px 12px'}}>
                        {isEditing ? (
                          <input style={iStyle} value={editForm.email} onChange={ef('email')} placeholder="email@example.com"/>
                        ) : (
                          <span style={{fontSize:11,color:'var(--text-muted)'}}>{s.email||'—'}</span>
                        )}
                      </td>

                      {/* Phone */}
                      <td style={{padding:'8px 12px'}}>
                        {isEditing ? (
                          <input style={iStyle} value={editForm.phone} onChange={ef('phone')} placeholder="09xx"/>
                        ) : (
                          <span style={{fontSize:11,color:'var(--text-muted)'}}>{s.phone||'—'}</span>
                        )}
                      </td>

                      {/* Min Shifts */}
                      <td style={{padding:'8px 12px'}}>
                        {isEditing ? (
                          <div style={{display:'flex',alignItems:'center',gap:8}}>
                            <div onClick={()=>setEditForm(p=>({...p,min_shifts_per_week:p.min_shifts_per_week===5?0:5}))}
                              style={{width:36,height:20,borderRadius:10,background:editForm.min_shifts_per_week===5?'var(--matcha)':'var(--border)',cursor:'pointer',transition:'background .2s',position:'relative',flexShrink:0}}>
                              <div style={{width:14,height:14,borderRadius:'50%',background:'white',position:'absolute',top:3,left:editForm.min_shifts_per_week===5?19:3,transition:'left .2s',boxShadow:'0 1px 3px rgba(0,0,0,.2)'}}/>
                            </div>
                            <span style={{fontSize:10,color:editForm.min_shifts_per_week===5?'var(--matcha-dark)':'var(--text-muted)',fontWeight:600,whiteSpace:'nowrap'}}>
                              {editForm.min_shifts_per_week===5?'5 req.':'Off'}
                            </span>
                          </div>
                        ) : (
                          s.min_shifts_per_week===5
                            ? <span style={{fontSize:10,fontWeight:700,padding:'2px 7px',borderRadius:6,background:'var(--matcha-pale)',color:'var(--matcha-dark)'}}>5 / wk</span>
                            : <span style={{fontSize:10,color:'var(--border)'}}>—</span>
                        )}
                      </td>

                      {/* ── STATUS BADGES ── */}
                      <td style={{padding:'8px 12px'}}>
                        <div style={{display:'flex',flexDirection:'column',gap:4}}>
                          {/* Portal / Onboarded */}
                          <span style={{fontSize:9,fontWeight:700,padding:'2px 7px',borderRadius:5,whiteSpace:'nowrap',
                            background:isOnboarded?'#eef7e4':'var(--surface)',
                            color:isOnboarded?'#4a7a1e':'var(--text-muted)',
                            border:`1px solid ${isOnboarded?'#7ab648':'var(--border)'}`}}>
                            {isOnboarded ? '🟢 Portal Active' : '⚪ Not Onboarded'}
                          </span>
                          {/* Messenger */}
                          <span style={{fontSize:9,fontWeight:700,padding:'2px 7px',borderRadius:5,whiteSpace:'nowrap',
                            background:hasMessenger?'#e8f4ff':'var(--surface)',
                            color:hasMessenger?'#0084ff':'var(--text-muted)',
                            border:`1px solid ${hasMessenger?'#0084ff44':'var(--border)'}`}}>
                            {hasMessenger ? '💬 Messenger ✓' : '💬 Not Linked'}
                          </span>
                        </div>
                      </td>

                      {/* Actions */}
                      <td style={{padding:'8px 12px'}}>
                        {isEditing ? (
                          <div style={{display:'flex',gap:6}}>
                            <button onClick={()=>saveEdit(s.id)} disabled={saving}
                              style={{background:'var(--matcha)',color:'white',border:'none',borderRadius:6,padding:'5px 10px',fontSize:11,fontWeight:700,cursor:'pointer',fontFamily:"'DM Sans',sans-serif"}}>
                              {saving?'…':'Save'}
                            </button>
                            <button onClick={cancelEdit}
                              style={{background:'transparent',color:'var(--text-muted)',border:'1px solid var(--border)',borderRadius:6,padding:'5px 9px',fontSize:11,cursor:'pointer',fontFamily:"'DM Sans',sans-serif"}}>
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div style={{display:'flex',gap:6,alignItems:'center'}}>
                            <button onClick={()=>startEdit(s)}
                              style={{background:'transparent',color:'var(--sky)',border:'1px solid #4a90c444',borderRadius:6,padding:'4px 9px',fontSize:11,cursor:'pointer',fontFamily:"'DM Sans',sans-serif"}}>
                              ✏️ Edit
                            </button>
                            <button onClick={()=>{setShowOnboard(s);setOnboardPass('')}}
                              style={{background:'var(--matcha-pale)',color:'var(--matcha-dark)',border:'1px solid #7ab64844',borderRadius:6,padding:'4px 9px',fontSize:11,cursor:'pointer',fontFamily:"'DM Sans',sans-serif"}}>
                              🔑 Onboard
                            </button>
                            <button onClick={()=>openOffboard(s)} title="Move to Former Employees (keeps payslips)"
                              style={{background:'transparent',color:'#a06000',border:'1px solid #d4a84366',borderRadius:6,padding:'4px 9px',fontSize:11,cursor:'pointer',fontFamily:"'DM Sans',sans-serif",whiteSpace:'nowrap'}}>
                              📤 Offboard
                            </button>
                            <button onClick={()=>deleteStaff(s.id, `${s.first_name} ${s.last_name}`)}
                              style={{background:'transparent',color:'var(--border)',border:'none',fontSize:14,cursor:'pointer',padding:'4px'}}
                              onMouseEnter={e=>e.target.style.color='#c0392b'} onMouseLeave={e=>e.target.style.color='var(--border)'}>
                              🗑
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  )
                  }

                  const sectionHeader = (label, count, color) => (
                    <tr key={`hdr-${label}`}>
                      <td colSpan={10} style={{padding:'9px 14px',background:'var(--surface)',borderTop:'1px solid var(--border)',borderBottom:'1px solid var(--border)'}}>
                        <span style={{fontSize:9,fontWeight:800,letterSpacing:1.5,textTransform:'uppercase',color:color}}>{label}</span>
                        <span style={{fontSize:9,fontWeight:700,color:'var(--text-muted)',marginLeft:8}}>({count})</span>
                      </td>
                    </tr>
                  )

                  const out = []
                  if (adminRows.length > 0) {
                    out.push(sectionHeader('Admin / Management — Command Center', adminRows.length, '#b06af5'))
                    adminRows.forEach((s,i) => out.push(renderRow(s, i)))
                  }
                  if (staffRows.length > 0) {
                    out.push(sectionHeader('Cafe Staff', staffRows.length, 'var(--matcha-dark)'))
                    staffRows.forEach((s,i) => out.push(renderRow(s, i)))
                  }
                  return out
                })()}
              </tbody>
            </table>
          </div>
        )}
        </>)}
      </div>

      {/* OFFBOARD MODAL */}
      {offboard && (
        <div onClick={e=>e.target===e.currentTarget&&setOffboard(null)}
          style={{position:'fixed',inset:0,background:'rgba(26,18,8,.6)',backdropFilter:'blur(4px)',zIndex:500,display:'flex',alignItems:'center',justifyContent:'center'}}>
          <div style={{background:'var(--white)',borderRadius:18,padding:28,width:440,boxShadow:'0 20px 60px rgba(0,0,0,.2)'}}>
            <div style={{fontFamily:"'Montserrat',sans-serif",fontSize:17,fontWeight:700,marginBottom:4}}>📤 Offboard Staff</div>
            <div style={{fontSize:12,color:'var(--text-muted)',marginBottom:18,lineHeight:1.6}}>
              Move <strong>{offboard.first_name} {offboard.last_name}</strong> to Former Employees. Their payslips{payslipCounts[offboard.id]?` (${payslipCounts[offboard.id]} on file)`:''}, contracts and files stay saved. You can reinstate them anytime.
            </div>
            <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:10,marginBottom:10}}>
              <div>
                <label style={{fontSize:9,fontWeight:700,letterSpacing:1.2,textTransform:'uppercase',color:'var(--text-muted)',display:'block',marginBottom:6}}>Last Working Day</label>
                <input type="date" value={offForm.separation_date} onChange={e=>setOffForm(f=>({...f,separation_date:e.target.value}))} style={{...iStyle,padding:'8px 10px'}}/>
              </div>
              <div>
                <label style={{fontSize:9,fontWeight:700,letterSpacing:1.2,textTransform:'uppercase',color:'var(--text-muted)',display:'block',marginBottom:6}}>Reason</label>
                <select value={offForm.separation_reason} onChange={e=>setOffForm(f=>({...f,separation_reason:e.target.value}))} style={{...iStyle,padding:'8px 10px'}}>
                  {SEPARATION_REASONS.map(r=><option key={r}>{r}</option>)}
                </select>
              </div>
            </div>
            <div style={{marginBottom:12}}>
              <label style={{fontSize:9,fontWeight:700,letterSpacing:1.2,textTransform:'uppercase',color:'var(--text-muted)',display:'block',marginBottom:6}}>Note (optional)</label>
              <input value={offForm.note} onChange={e=>setOffForm(f=>({...f,note:e.target.value}))} placeholder="e.g. Final pay released Dec 15" style={{...iStyle,padding:'8px 10px'}}/>
            </div>
            <div style={{background:'#fef3e2',border:'1px solid #d4a84366',borderRadius:9,padding:'9px 12px',marginBottom:16,fontSize:11,color:'#a06000',lineHeight:1.5}}>
              💡 They'll still appear in payroll for any cutoff that includes their last day, so you can run their final pay.
            </div>
            <div style={{display:'flex',gap:9}}>
              <button onClick={()=>setOffboard(null)}
                style={{background:'transparent',color:'var(--text-muted)',border:'1px solid var(--border)',borderRadius:9,padding:'10px 16px',fontSize:12,cursor:'pointer',fontFamily:"'DM Sans',sans-serif"}}>
                Cancel
              </button>
              <button onClick={confirmOffboard} disabled={saving}
                style={{flex:1,background:'var(--espresso)',color:'var(--cream)',border:'none',borderRadius:9,padding:10,fontSize:12,fontWeight:700,cursor:'pointer',fontFamily:"'DM Sans',sans-serif"}}>
                {saving?'Saving…':'📁 Move to Former Employees'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ONBOARD MODAL */}
      {showOnboard && (
        <div onClick={e=>e.target===e.currentTarget&&setShowOnboard(null)}
          style={{position:'fixed',inset:0,background:'rgba(26,18,8,.6)',backdropFilter:'blur(4px)',zIndex:500,display:'flex',alignItems:'center',justifyContent:'center'}}>
          <div style={{background:'var(--white)',borderRadius:18,padding:28,width:420,boxShadow:'0 20px 60px rgba(0,0,0,.2)'}}>
            <div style={{fontFamily:"'Montserrat',sans-serif",fontSize:17,fontWeight:700,marginBottom:4}}>🔑 Onboard Staff</div>
            <div style={{fontSize:12,color:'var(--text-muted)',marginBottom:20,lineHeight:1.6}}>
              Create a staff portal account for <strong>{showOnboard.first_name} {showOnboard.last_name}</strong>.<br/>
              They'll use <strong>{showOnboard.email||'(no email set)'}</strong> to log in.
            </div>
            {!showOnboard.email && (
              <div style={{background:'#fef3e2',border:'1px solid #d4a84366',borderRadius:9,padding:'10px 14px',marginBottom:16,fontSize:12,color:'#a06000'}}>
                ⚠️ This staff member has no email. Edit their profile first to add one.
              </div>
            )}
            <div style={{marginBottom:16}}>
              <label style={{fontSize:9,fontWeight:700,letterSpacing:1.2,textTransform:'uppercase',color:'var(--text-muted)',display:'block',marginBottom:6}}>Temporary Password</label>
              <input type="text" value={onboardPass} onChange={e=>setOnboardPass(e.target.value)}
                placeholder="Set a temporary password (min. 6 chars)"
                style={{...iStyle,fontSize:13,padding:'10px 12px'}}/>
              <div style={{fontSize:10,color:'var(--text-muted)',marginTop:5}}>Share this password with the staff member. They can change it later.</div>
            </div>
            <div style={{display:'flex',gap:9}}>
              <button onClick={()=>setShowOnboard(null)}
                style={{background:'transparent',color:'var(--text-muted)',border:'1px solid var(--border)',borderRadius:9,padding:'10px 16px',fontSize:12,cursor:'pointer',fontFamily:"'DM Sans',sans-serif"}}>
                Cancel
              </button>
              <button onClick={onboardStaff} disabled={onboarding||!showOnboard.email}
                style={{flex:1,background:showOnboard.email?'var(--matcha)':'var(--border)',color:'white',border:'none',borderRadius:9,padding:10,fontSize:12,fontWeight:700,cursor:'pointer',fontFamily:"'DM Sans',sans-serif"}}>
                {onboarding?'Creating account…':'✓ Create Portal Account'}
              </button>
            </div>
          </div>
        </div>
      )}

      {toast&&(
        <div style={{position:'fixed',bottom:22,right:22,background:'var(--espresso)',color:'var(--cream)',border:'1px solid #3d3020',borderRadius:12,padding:'12px 16px',fontSize:12,fontWeight:500,display:'flex',alignItems:'center',gap:9,boxShadow:'0 8px 28px rgba(0,0,0,.2)',zIndex:1000}}>
          <span>{toast.icon}</span><span>{toast.msg}</span>
        </div>
      )}
    </AuthShell>
  )
}
