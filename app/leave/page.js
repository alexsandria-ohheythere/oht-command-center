'use client'
export const dynamic = 'force-dynamic'
import { useState, useEffect } from 'react'
import AuthShell from '../../components/AuthShell'
import { createClient } from '../../lib/supabase'
import { notifyOne } from '../../lib/notify'
import { LEAVE_ENTITLEMENT } from '../../lib/payroll'
import { PAID_LEAVE_TYPES, leaveCreditsUsed } from '../../lib/leavePay'

const fmtDate = d => d ? new Date(d+'T00:00:00').toLocaleDateString('en-PH',{month:'short',day:'numeric',year:'numeric'}) : '—'
const fmtDT   = d => d ? new Date(d).toLocaleString('en-PH',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'}) : '—'

const LEAVE_TYPES = [
  // What the Staff Portal's Leave form saves (keep in sync with app/portal/leave/page.js there)
  { id:'unavailable',     label:'Unavailable',             icon:'🚫', color:'#7a6a50', bg:'#f0ede8', portal:true },
  { id:'vacation_paid',   label:'Vacation Leave (Paid)',   icon:'🌴', color:'#4a7a1e', bg:'#eef7e4', portal:true },
  { id:'vacation_unpaid', label:'Vacation Leave (Unpaid)', icon:'🌴', color:'#2d5a8a', bg:'#e8f0fb', portal:true },
  { id:'emergency_paid',  label:'Emergency Leave (Paid)',  icon:'🚨', color:'#c0392b', bg:'#fdeaea', portal:true },
  { id:'sick_paid',       label:'Sick Leave (Paid)',       icon:'🤒', color:'#a06000', bg:'#fef3e2', portal:true },
  { id:'sick_unpaid',     label:'Sick Leave (Unpaid)',     icon:'🤒', color:'#8e44ad', bg:'#f5eeff', portal:true },
  // Older types, kept so past requests still show properly
  { id:'sick',       label:'Sick Leave',         icon:'🤒', color:'#c0392b', bg:'#fdeaea' },
  { id:'vacation',   label:'Vacation Leave',      icon:'🌴', color:'#2d7a6a', bg:'#e4f4f0' },
  { id:'emergency',  label:'Emergency Leave',     icon:'🚨', color:'#a06000', bg:'#fef3e2' },
  { id:'personal',   label:'Personal Leave',      icon:'🧘', color:'#7a3a8a', bg:'#f5eeff' },
  { id:'maternity',  label:'Maternity Leave',     icon:'🤰', color:'#4a90c4', bg:'#e8f0fb' },
  { id:'paternity',  label:'Paternity Leave',     icon:'👨‍👶', color:'#4a90c4', bg:'#e8f0fb' },
  { id:'bereavement',label:'Bereavement Leave',   icon:'🕊️', color:'#7a6a50', bg:'#f0ede8' },
  { id:'other',      label:'Other',               icon:'📋', color:'#7a6a50', bg:'#f0ede8' },
]
const leaveTypeOf = id => LEAVE_TYPES.find(x=>x.id===id) || LEAVE_TYPES[LEAVE_TYPES.length-1]
// Every calendar date from–to (UTC maths so timezones can't shift a day)
function datesIn(from, to) {
  const out = []
  if (!from) return out
  const end = Date.parse((to||from)+'T00:00:00Z')
  for (let t=Date.parse(from+'T00:00:00Z'); t<=end; t+=86400000) out.push(new Date(t).toISOString().slice(0,10))
  return out
}
const ROLE_COLORS = {'Cafe Supervisor':'#b06af5','Cafe Operations Support':'#4a90c4','Senior Barista':'#7ab648','Junior Barista - Milk Station':'#d4a843','Junior Barista - Cashier':'#e8845a','Executive Chef':'#c0392b','Sous Chef':'#2d7a6a','Kitchen Staff':'#5c3d1e'}
const getRoleColor = r => ROLE_COLORS[r]||'#7a6a50'
const initials = (f,l) => ((f||'')[0]||'').toUpperCase()+((l||'')[0]||'').toUpperCase()

export default function LeavePage() {
  const supabase = createClient()
  const [requests, setRequests] = useState([])
  const [staff, setStaff]       = useState([])
  const [loading, setLoading]   = useState(true)
  const [toast, setToast]       = useState(null)
  const [filter, setFilter]     = useState('pending')
  const [typeFilter, setTypeFilter] = useState('all')
  const [view, setView]         = useState('requests')   // 'requests' | 'employee'
  const [empFilter, setEmpFilter] = useState('all')      // staff id
  const [openEmp, setOpenEmp]   = useState({})           // staff id -> expanded

  useEffect(() => { fetchAll() }, [])

  async function fetchAll() {
    setLoading(true)
    const [{ data:r },{ data:s }] = await Promise.all([
      supabase.from('leave_requests').select('*, staff(first_name,last_name,role,nickname,status)').order('created_at',{ascending:false}),
      supabase.from('staff').select('id,first_name,last_name,role,status,employment_type').order('last_name'),
    ])
    setRequests(r||[]); setStaff(s||[])
    setLoading(false)
  }

  function showToast(icon,msg){setToast({icon,msg});setTimeout(()=>setToast(null),3500)}

  async function updateStatus(id, status, approver) {
    const { error } = await supabase.from('leave_requests').update({ status, approved_by:approver, approved_at:new Date().toISOString() }).eq('id',id)
    if (error) { showToast('❌',error.message); return }
    const req = requests.find(r=>r.id===id)
    setRequests(prev=>prev.map(r=>r.id===id?{...r,status,approved_by:approver}:r))

    // Approving leave doesn't automatically clear existing shift assignments that fall
    // within the leave window — without this, Scheduling and Daily Check-In keep showing
    // someone who's actually on approved leave/unavailable for those dates.
    let removedCount = 0
    if (status === 'approved' && req?.staff_id && req?.date_from && req?.date_to) {
      try {
        const shiftTypes = Array.isArray(req.shifts) && req.shifts.length > 0 ? req.shifts : ['am','mid','pm','ops']
        const { data: removed, error: schedErr } = await supabase
          .from('schedules')
          .delete()
          .eq('staff_id', req.staff_id)
          .gte('shift_date', req.date_from)
          .lte('shift_date', req.date_to)
          .in('shift_type', shiftTypes)
          .select('id')
        if (schedErr) console.error('Schedule cleanup error:', schedErr.message)
        else removedCount = removed?.length || 0
      } catch(e) { console.error('Schedule cleanup failed:', e) }
    }

    if (req?.staff_id) {
      const lt = leaveTypeOf(req.leave_type)
      const approverName = approver==='alex'?'Alex':'CJ'
      const dateRange = `${fmtDate(req.date_from)}${req.date_from!==req.date_to?' – '+fmtDate(req.date_to):''}`
      const staffMember = staff.find(s=>s.id===req.staff_id)
      const staffName = staffMember ? `${staffMember.first_name} ${staffMember.last_name}` : 'Staff'
      // In-app notification
      await notifyOne(req.staff_id, {
        type: status==='approved'?'leave_approved':'leave_rejected',
        title: status==='approved' ? `${lt?.icon} Leave Approved ✅` : `${lt?.icon} Leave Request Rejected`,
        message: status==='approved'
          ? `Your ${lt?.label} (${dateRange}) has been approved by ${approverName}.`
          : `Your ${lt?.label} request has been rejected by ${approverName}. Please speak to your manager.`,
      })
      // Messenger to staff member
      const staffMsg = status==='approved'
        ? `✅ Leave Approved\n\n${lt?.label}\n${dateRange}\n\nApproved by ${approverName}.`
        : `❌ Leave Request Rejected\n\n${lt?.label}\n${dateRange}\n\nRejected by ${approverName}. Please speak to your manager.`
      await fetch('/api/messenger/send', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body: JSON.stringify({ staffId: req.staff_id, message: staffMsg })
      }).catch(()=>{})
      // Messenger to Richelle (HR)
      const hrMsg = status==='approved'
        ? `✅ Leave Approved\n\n${staffName} — ${lt?.label}\n${dateRange}\n\nApproved by ${approverName}.`
        : `❌ Leave Rejected\n\n${staffName} — ${lt?.label}\n${dateRange}\n\nRejected by ${approverName}.`
      await fetch('/api/messenger/send-by-emails', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body: JSON.stringify({ emails:['hr.ohtgroup@gmail.com'], message: hrMsg })
      }).catch(()=>{})
    }
    showToast(status==='approved'?'✅':'❌',`Request ${status} — staff notified${removedCount ? ` · ${removedCount} conflicting shift${removedCount!==1?'s':''} removed` : ''}`)
  }

  async function revertStatus(id) {
    if (!confirm('Revert this request back to Pending? This will undo the approval/rejection.')) return
    const { error } = await supabase.from('leave_requests').update({ status:'pending', approved_by:null, approved_at:null }).eq('id',id)
    if (error) { showToast('❌',error.message); return }
    setRequests(prev=>prev.map(r=>r.id===id?{...r,status:'pending',approved_by:null,approved_at:null}:r))
    showToast('↩️','Request reverted to pending')
  }

  async function deleteRequest(id) {
    if (!confirm('Delete this leave request permanently? This cannot be undone.')) return
    const { error } = await supabase.from('leave_requests').delete().eq('id',id)
    if (error) { showToast('❌',error.message); return }
    setRequests(prev=>prev.filter(r=>r.id!==id))
    showToast('🗑️','Request deleted')
  }

  const filtered = requests.filter(r => {
    if (filter!=='all' && r.status!==filter) return false
    if (typeFilter!=='all' && r.leave_type!==typeFilter) return false
    if (empFilter!=='all' && r.staff_id!==empFilter) return false
    return true
  })
  const typeOptions = LEAVE_TYPES.filter(lt => lt.portal || requests.some(r=>r.leave_type===lt.id))
  const isFormer = s => (s?.status||'').toLowerCase()==='former'

  // By Employee: one group per person, honouring the status / type / employee filters above
  const year = String(new Date().getFullYear())
  const groups = Object.values(filtered.reduce((acc,r) => {
    const key = r.staff_id || 'unknown'
    if (!acc[key]) acc[key] = { id:key, staff:r.staff, items:[] }
    acc[key].items.push(r)
    return acc
  }, {})).map(g => ({
    ...g,
    items: [...g.items].sort((a,b)=>(b.date_from||'').localeCompare(a.date_from||'')),
    pending:  g.items.filter(r=>r.status==='pending').length,
    approved: g.items.filter(r=>r.status==='approved').length,
    rejected: g.items.filter(r=>r.status==='rejected').length,
    days: new Set(g.items.filter(r=>r.status==='approved').flatMap(r=>datesIn(r.date_from,r.date_to)).filter(d=>d.startsWith(year))).size,
  })).sort((a,b)=>(a.staff?.first_name||'~').localeCompare(b.staff?.first_name||'~'))

  function switchView(v) {
    setView(v)
    // By Employee is for seeing everything someone filed, so start from all statuses
    setFilter(v==='employee' ? 'all' : 'pending')
  }

  const inScope = requests.filter(r => empFilter==='all' || r.staff_id===empFilter)
  const totals = { pending:requests.filter(r=>r.status==='pending').length, approved:requests.filter(r=>r.status==='approved').length, rejected:requests.filter(r=>r.status==='rejected').length }
  const counts = { pending:inScope.filter(r=>r.status==='pending').length, approved:inScope.filter(r=>r.status==='approved').length, rejected:inScope.filter(r=>r.status==='rejected').length }

  // Paid leave credits used so far (approved VL + EL share 5, SL has 5). Full-time only.
  const approvedAll = requests.filter(r => r.status==='approved')
  const isFullTime = id => (staff.find(s=>s.id===id)?.employment_type||'Full-time')==='Full-time'
  function creditNote(r) {
    const t = PAID_LEAVE_TYPES[r.leave_type]
    if (!t || r.status!=='pending') return null
    if (!isFullTime(r.staff_id)) return 'Not full-time: this leave will not be paid'
    const y = (r.date_from||'').slice(0,4)
    const used = leaveCreditsUsed(r.staff_id, approvedAll, y)[t.credit]
    const left = LEAVE_ENTITLEMENT[t.credit]-used
    const asked = datesIn(r.date_from, r.date_to).length
    return `${t.credit==='sick'?'SL':'VL/EL'} credits in ${y}: ${left} of ${LEAVE_ENTITLEMENT[t.credit]} left${asked>left?` · this request is ${asked} day${asked===1?'':'s'}, so ${asked-Math.max(0,left)} would be unpaid`:''}`
  }

  function renderRequest(r, hideName=false) {
    const lt = leaveTypeOf(r.leave_type)
    const s  = r.staff
    const dateRange = `${fmtDate(r.date_from)}${r.date_from!==r.date_to?' – '+fmtDate(r.date_to):''}`
    return (
      <div key={r.id} style={{background:'var(--white)',border:'1px solid var(--border)',borderRadius:13,padding:'16px 18px',borderLeft:`4px solid ${lt.color}`}}>
        <div style={{display:'flex',alignItems:'flex-start',gap:14,flexWrap:'wrap'}}>
          {s && !hideName && (
            <div style={{display:'flex',alignItems:'center',gap:9,minWidth:180}}>
              <div style={{width:36,height:36,borderRadius:'50%',background:getRoleColor(s.role),display:'flex',alignItems:'center',justifyContent:'center',fontSize:12,fontWeight:700,color:'white',flexShrink:0}}>{initials(s.first_name,s.last_name)}</div>
              <div>
                <div style={{fontWeight:700,fontSize:13}}>{s.first_name} {s.last_name}</div>
                <div style={{fontSize:10,color:'var(--text-muted)'}}>{s.role}</div>
              </div>
            </div>
          )}
          <div style={{flex:1,minWidth:200}}>
            <div style={{display:'flex',alignItems:'center',gap:8,marginBottom:4,flexWrap:'wrap'}}>
              <span style={{fontSize:16}}>{lt.icon}</span>
              <span style={{fontSize:13,fontWeight:700}}>{lt.label}</span>
              <span style={{fontSize:10,fontWeight:700,padding:'2px 8px',borderRadius:6,
                background:r.status==='approved'?'#eef7e4':r.status==='rejected'?'#fdeaea':'#fef3e2',
                color:r.status==='approved'?'#4a7a1e':r.status==='rejected'?'#c0392b':'#a06000'}}>
                {r.status?.toUpperCase()}
              </span>
            </div>
            <div style={{fontSize:12,color:'var(--text-muted)',marginBottom:4}}>📅 {dateRange}</div>
            {creditNote(r) && <div style={{fontSize:11,fontWeight:600,color:'#a06000',marginBottom:4}}>{creditNote(r)}</div>}
            {r.reason && <div style={{fontSize:12,color:'var(--text-primary)',fontStyle:'italic'}}>"{r.reason}"</div>}
            {r.approved_by && <div style={{fontSize:10,color:'var(--text-muted)',marginTop:4}}>
              {r.status==='approved'?'✅':'❌'} {r.status} by {r.approved_by==='alex'?'Alex':'CJ'} · {fmtDT(r.approved_at)}
            </div>}
          </div>
          {r.status==='pending' ? (
            <div style={{display:'flex',flexDirection:'column',gap:7,minWidth:180}}>
              <div style={{fontSize:10,fontWeight:700,color:'var(--text-muted)',letterSpacing:1,textTransform:'uppercase',marginBottom:2}}>Approve as:</div>
              <div style={{display:'flex',gap:6}}>
                {[['alex','Alex'],['cj','CJ']].map(([val,name])=>(
                  <div key={val} style={{flex:1}}>
                    <div style={{fontSize:9,fontWeight:700,color:'var(--text-muted)',textAlign:'center',marginBottom:3}}>{name}</div>
                    <div style={{display:'flex',flexDirection:'column',gap:4}}>
                      <button onClick={()=>updateStatus(r.id,'approved',val)}
                        style={{background:'#eef7e4',color:'#4a7a1e',border:'1px solid #7ab648',borderRadius:7,padding:'5px',fontSize:10,fontWeight:700,cursor:'pointer',fontFamily:"'DM Sans',sans-serif"}}>✅ Approve</button>
                      <button onClick={()=>updateStatus(r.id,'rejected',val)}
                        style={{background:'#fdeaea',color:'#c0392b',border:'1px solid #f5c6c6',borderRadius:7,padding:'5px',fontSize:10,fontWeight:700,cursor:'pointer',fontFamily:"'DM Sans',sans-serif"}}>❌ Reject</button>
                    </div>
                  </div>
                ))}
              </div>
              <button onClick={()=>deleteRequest(r.id)}
                style={{marginTop:2,background:'transparent',color:'var(--text-muted)',border:'1px solid var(--border)',borderRadius:7,padding:'5px',fontSize:10,fontWeight:700,cursor:'pointer',fontFamily:"'DM Sans',sans-serif"}}>🗑️ Delete</button>
            </div>
          ) : (
            <div style={{display:'flex',flexDirection:'column',gap:6,minWidth:130}}>
              <button onClick={()=>revertStatus(r.id)}
                style={{background:'#fef3e2',color:'#a06000',border:'1px solid #f0d9a8',borderRadius:7,padding:'6px',fontSize:10,fontWeight:700,cursor:'pointer',fontFamily:"'DM Sans',sans-serif"}}>↩️ Disapprove / Revert</button>
              <button onClick={()=>deleteRequest(r.id)}
                style={{background:'transparent',color:'var(--text-muted)',border:'1px solid var(--border)',borderRadius:7,padding:'6px',fontSize:10,fontWeight:700,cursor:'pointer',fontFamily:"'DM Sans',sans-serif"}}>🗑️ Delete</button>
            </div>
          )}
        </div>
      </div>
    )
  }

  return (
    <AuthShell>
      <div className="topbar">
        <div>
          <div className="topbar-title">Leave Requests</div>
          <div className="topbar-sub">{totals.pending} pending · {totals.approved} approved · {totals.rejected} rejected</div>
        </div>
      </div>

      <div className="page-content">
        <div style={{display:'inline-flex',gap:3,padding:3,marginBottom:12,background:'var(--surface)',border:'1px solid var(--border)',borderRadius:9}}>
          {[['requests','🗓️ All Requests'],['employee','👤 By Employee']].map(([val,label])=>(
            <button key={val} onClick={()=>switchView(val)}
              style={{padding:'6px 14px',borderRadius:7,border:'none',background:view===val?'var(--espresso)':'transparent',color:view===val?'var(--cream)':'var(--text-muted)',fontSize:11,fontWeight:700,cursor:'pointer',fontFamily:"'DM Sans',sans-serif",whiteSpace:'nowrap'}}>
              {label}
            </button>
          ))}
        </div>
        <div style={{display:'flex',gap:8,marginBottom:14,flexWrap:'wrap',alignItems:'center'}}>
          <select aria-label="Employee" value={empFilter} onChange={e=>setEmpFilter(e.target.value)}
            style={{background:'var(--surface)',border:'1px solid var(--border)',borderRadius:8,padding:'6px 10px',fontSize:11,fontFamily:"'DM Sans',sans-serif",color:'var(--text-primary)',outline:'none',maxWidth:'100%'}}>
            <option value="all">All Employees</option>
            {[['Current staff',staff.filter(s=>!isFormer(s))],['Former employees',staff.filter(isFormer)]].filter(([,list])=>list.length>0).map(([label,list])=>(
              <optgroup key={label} label={label}>
                {[...list].sort((a,b)=>(a.first_name||'').localeCompare(b.first_name||'')).map(s=><option key={s.id} value={s.id}>{s.first_name} {s.last_name}</option>)}
              </optgroup>
            ))}
          </select>
          <div style={{display:'flex',gap:5}}>
            {[['all','All'],['pending','Pending'],['approved','Approved'],['rejected','Rejected']].map(([val,label])=>(
              <button key={val} onClick={()=>setFilter(val)}
                style={{padding:'5px 12px',borderRadius:7,border:`1px solid ${filter===val?'var(--espresso)':'var(--border)'}`,background:filter===val?'var(--espresso)':'transparent',color:filter===val?'var(--cream)':'var(--text-muted)',fontSize:10,fontWeight:600,cursor:'pointer',fontFamily:"'DM Sans',sans-serif",whiteSpace:'nowrap'}}>
                {label}{val!=='all'?` (${counts[val]||0})`:''}
              </button>
            ))}
          </div>
          <select value={typeFilter} onChange={e=>setTypeFilter(e.target.value)}
            style={{background:'var(--surface)',border:'1px solid var(--border)',borderRadius:8,padding:'6px 10px',fontSize:11,fontFamily:"'DM Sans',sans-serif",color:'var(--text-primary)',outline:'none'}}>
            <option value="all">All Types</option>
            {typeOptions.map(lt=><option key={lt.id} value={lt.id}>{lt.icon} {lt.label}</option>)}
          </select>
        </div>

        {loading ? (
          <div style={{textAlign:'center',padding:'60px',color:'var(--text-muted)'}}>Loading…</div>
        ) : filtered.length===0 ? (
          <div style={{textAlign:'center',padding:'60px',background:'var(--white)',border:'1px solid var(--border)',borderRadius:13}}>
            <div style={{fontSize:40,marginBottom:12}}>🗓️</div>
            <div style={{fontFamily:"'Montserrat',sans-serif",fontSize:15,fontWeight:700}}>No leave requests</div>
            {(empFilter!=='all'||filter!=='all'||typeFilter!=='all') && <div style={{fontSize:11,color:'var(--text-muted)',marginTop:5}}>Nothing matches the filters you picked.</div>}
          </div>
        ) : view==='employee' ? (
          <div style={{display:'flex',flexDirection:'column',gap:10}}>
            {groups.map(g => {
              const open = empFilter!=='all' || !!openEmp[g.id]
              const s = g.staff
              return (
                <div key={g.id} style={{background:'var(--white)',border:'1px solid var(--border)',borderRadius:13,overflow:'hidden'}}>
                  <button onClick={()=>setOpenEmp(p=>({...p,[g.id]:!p[g.id]}))} disabled={empFilter!=='all'} aria-expanded={open}
                    style={{width:'100%',display:'flex',alignItems:'center',gap:12,flexWrap:'wrap',padding:'14px 18px',background:'transparent',border:'none',cursor:empFilter!=='all'?'default':'pointer',textAlign:'left',fontFamily:"'DM Sans',sans-serif",color:'var(--text-primary)'}}>
                    <div style={{width:36,height:36,borderRadius:'50%',background:getRoleColor(s?.role),display:'flex',alignItems:'center',justifyContent:'center',fontSize:12,fontWeight:700,color:'white',flexShrink:0}}>{initials(s?.first_name,s?.last_name)||'?'}</div>
                    <div style={{flex:1,minWidth:150}}>
                      <div style={{fontWeight:700,fontSize:13}}>{s?`${s.first_name} ${s.last_name}`:'Employee record not found'}{isFormer(s)&&<span style={{fontSize:9,fontWeight:700,marginLeft:7,padding:'2px 7px',borderRadius:6,background:'#f0ede8',color:'#7a6a50'}}>Former</span>}</div>
                      <div style={{fontSize:10,color:'var(--text-muted)'}}>{s?.role}</div>
                    </div>
                    <div style={{display:'flex',gap:6,flexWrap:'wrap',alignItems:'center'}}>
                      <span style={{fontSize:11,fontWeight:700,marginRight:4}}>{g.items.length} request{g.items.length===1?'':'s'}</span>
                      {[[g.pending,'pending','#fef3e2','#a06000'],[g.approved,'approved','#eef7e4','#4a7a1e'],[g.rejected,'rejected','#fdeaea','#c0392b']].filter(([n])=>n>0).map(([n,label,bg,color])=>(
                        <span key={label} style={{fontSize:10,fontWeight:700,padding:'2px 8px',borderRadius:6,background:bg,color}}>{n} {label}</span>
                      ))}
                      <span style={{fontSize:10,color:'var(--text-muted)'}}>{g.days} approved day{g.days===1?'':'s'} in {year}</span>
                      {s && isFullTime(g.id) && (()=>{ const u=leaveCreditsUsed(g.id, approvedAll, year); return <span style={{fontSize:10,fontWeight:700,color:'#4a7a1e'}}>VL/EL {u.vacation}/{LEAVE_ENTITLEMENT.vacation} · SL {u.sick}/{LEAVE_ENTITLEMENT.sick} used</span> })()}
                      {empFilter==='all' && <span style={{fontSize:11,color:'var(--text-muted)',marginLeft:4}}>{open?'▲':'▼'}</span>}
                    </div>
                  </button>
                  {open && (
                    <div style={{display:'flex',flexDirection:'column',gap:10,padding:'12px 18px 16px',borderTop:'1px solid var(--border)',background:'var(--surface)'}}>
                      {g.items.map(r => renderRequest(r, true))}
                      {s && <a href={`/staff/profile?id=${g.id}`} style={{fontSize:11,fontWeight:700,color:'#4a90c4',textDecoration:'none'}}>Open {s.first_name}&apos;s profile →</a>}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        ) : (
          <div style={{display:'flex',flexDirection:'column',gap:10}}>
            {filtered.map(r => renderRequest(r))}
          </div>
        )}
      </div>

      {toast&&<div style={{position:'fixed',bottom:22,right:22,background:'var(--espresso)',color:'var(--cream)',border:'1px solid #3d3020',borderRadius:12,padding:'12px 16px',fontSize:12,fontWeight:500,display:'flex',alignItems:'center',gap:9,boxShadow:'0 8px 28px rgba(0,0,0,.2)',zIndex:1000}}><span>{toast.icon}</span><span>{toast.msg}</span></div>}
    </AuthShell>
  )
}
