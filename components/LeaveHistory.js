'use client'
import { useState, useEffect } from 'react'
import { createClient } from '../lib/supabase'

// Staff profile → Overview: every leave / unavailability request this employee has filed.
// Read live from leave_requests, the same table the Staff Portal form saves to and the
// Leave Requests page approves, so status changes show here the next time the profile opens.

// Types the Staff Portal's Leave form saves, plus the older ones the Leave Requests page lists.
const LEAVE_TYPES = {
  unavailable:     { label: 'Unavailable',             icon: '🚫', group: 'Unavailable' },
  vacation_paid:   { label: 'Vacation Leave (Paid)',   icon: '🌴', group: 'Vacation' },
  vacation_unpaid: { label: 'Vacation Leave (Unpaid)', icon: '🌴', group: 'Vacation' },
  emergency_paid:  { label: 'Emergency Leave (Paid)',  icon: '🚨', group: 'Vacation' },
  sick_paid:       { label: 'Sick Leave (Paid)',       icon: '🤒', group: 'Sick' },
  sick_unpaid:     { label: 'Sick Leave (Unpaid)',     icon: '🤒', group: 'Sick' },
  sick:            { label: 'Sick Leave',              icon: '🤒', group: 'Sick' },
  vacation:        { label: 'Vacation Leave',          icon: '🌴', group: 'Vacation' },
  emergency:       { label: 'Emergency Leave',         icon: '🚨', group: 'Other' },
  personal:        { label: 'Personal Leave',          icon: '🧘', group: 'Other' },
  maternity:       { label: 'Maternity Leave',         icon: '🤰', group: 'Other' },
  paternity:       { label: 'Paternity Leave',         icon: '👶', group: 'Other' },
  bereavement:     { label: 'Bereavement Leave',       icon: '🕊️', group: 'Other' },
}
const typeOf = t => LEAVE_TYPES[t] || { label: t ? t.replace(/_/g, ' ') : 'Leave', icon: '📋', group: 'Other' }
const STATUS = {
  pending:  { label: 'Pending',  color: '#a06000', bg: '#fef3e2' },
  approved: { label: 'Approved', color: '#4a7a1e', bg: '#eef7e4' },
  rejected: { label: 'Rejected', color: '#c0392b', bg: '#fdeaea' },
}
const approverName = a => a === 'alex' ? 'Alex' : a === 'cj' ? 'CJ' : a
const fmtD = d => d ? new Date(d.slice(0, 10) + 'T00:00:00').toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : '—'
const fmtStamp = d => d ? new Date(d).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : '—'
const thisYear = () => String(new Date().getFullYear())

// Every calendar date from–to, as YYYY-MM-DD (UTC maths so timezones can't shift a day)
function datesIn(from, to) {
  const out = []
  if (!from) return out
  const end = Date.parse((to || from) + 'T00:00:00Z')
  for (let t = Date.parse(from + 'T00:00:00Z'); t <= end; t += 86400000) out.push(new Date(t).toISOString().slice(0, 10))
  return out
}
// Which shifts it covers; blank when it is the whole day
function shiftText(shifts) {
  if (!Array.isArray(shifts) || !shifts.length || shifts.includes('all')) return ''
  if (['am', 'mid', 'pm'].every(s => shifts.includes(s))) return ''
  return shifts.map(s => s.toUpperCase()).join(' + ') + ' only'
}

export default function LeaveHistory({ staff }) {
  const [requests, setRequests] = useState([])
  const [loading, setLoading]   = useState(true)
  const [error, setError]       = useState(null)
  const [showAll, setShowAll]   = useState(false)
  const year = thisYear()

  useEffect(() => {
    let live = true
    setLoading(true); setError(null); setRequests([])
    createClient().from('leave_requests').select('*').eq('staff_id', staff.id).order('date_from', { ascending: false })
      .then(({ data, error: err }) => {
        if (!live) return
        if (err) setError(err.message)
        setRequests(data || [])
        setLoading(false)
      })
    return () => { live = false }
  }, [staff.id])

  // Approved calendar days this year. A date covered by two requests of the same kind counts once.
  const daysOf = group => new Set(
    requests.filter(r => r.status === 'approved' && typeOf(r.leave_type).group === group)
      .flatMap(r => datesIn(r.date_from, r.date_to)).filter(d => d.startsWith(year))
  ).size
  const pending = requests.filter(r => (r.status || 'pending') === 'pending').length
  const otherDays = daysOf('Other')
  const cards = [
    ['Pending', pending, pending > 0],
    ['Vacation days', daysOf('Vacation')],
    ['Sick days', daysOf('Sick')],
    ['Unavailable days', daysOf('Unavailable')],
    ...(otherDays ? [['Other leave days', otherDays]] : []),
  ]
  const shown = showAll ? requests : requests.slice(0, 5)

  return (
    <div style={{ background: 'var(--white)', border: '1px solid var(--border)', borderRadius: 13, overflow: 'hidden', marginBottom: 16 }}>
      <div style={{ padding: '12px 18px', borderBottom: '1px solid var(--border)', background: 'var(--surface)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: 1.5, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Leave & Unavailability</span>
        <a href="/leave" style={{ fontSize: 11, fontWeight: 600, color: '#4a90c4', textDecoration: 'none' }}>Open Leave Requests →</a>
      </div>
      <div style={{ padding: '16px 18px' }}>
        {loading ? <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Loading…</div>
        : error ? <div style={{ fontSize: 12, color: '#c0392b' }}>Couldn&apos;t load leave requests: {error}</div>
        : requests.length === 0 ? <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>No leave requests filed yet.</div>
        : (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(120px,1fr))', gap: 10 }}>
              {cards.map(([label, value, alert]) => (
                <div key={label} style={{ background: alert ? '#fef3e2' : 'var(--surface)', border: `1px solid ${alert ? '#f0d9a8' : 'var(--border)'}`, borderRadius: 10, padding: '10px 12px' }}>
                  <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: 1, textTransform: 'uppercase', color: alert ? '#a06000' : 'var(--text-muted)' }}>{label}</div>
                  <div style={{ fontFamily: "'Montserrat',sans-serif", fontSize: 18, fontWeight: 700, color: alert ? '#a06000' : 'var(--text-primary)', marginTop: 3 }}>{value}</div>
                </div>
              ))}
            </div>
            <div style={{ fontSize: 10, color: 'var(--text-muted)', margin: '8px 0 6px' }}>Day counts are approved calendar days in {year}.</div>
            {shown.map(r => {
              const t = typeOf(r.leave_type)
              const s = STATUS[r.status] || STATUS.pending
              const n = datesIn(r.date_from, r.date_to).length
              const sh = shiftText(r.shifts)
              return (
                <div key={r.id} style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, padding: '10px 0', borderTop: '1px solid var(--border)' }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>{t.icon} {t.label}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-primary)', marginTop: 2 }}>
                      {fmtD(r.date_from)}{r.date_to && r.date_to !== r.date_from ? ` – ${fmtD(r.date_to)}` : ''} · {n} day{n === 1 ? '' : 's'}{sh ? ` · ${sh}` : ''}
                    </div>
                    {r.reason && <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2, overflowWrap: 'anywhere' }}>{r.reason}</div>}
                    <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2 }}>
                      Filed {fmtStamp(r.created_at)}
                      {r.approved_by && (r.status === 'approved' || r.status === 'rejected') ? ` · ${s.label} by ${approverName(r.approved_by)}${r.approved_at ? ` on ${fmtStamp(r.approved_at)}` : ''}` : ''}
                    </div>
                  </div>
                  <span style={{ fontSize: 10, fontWeight: 700, padding: '3px 9px', borderRadius: 8, background: s.bg, color: s.color, flexShrink: 0 }}>{s.label}</span>
                </div>
              )
            })}
            {requests.length > 5 && (
              <button onClick={() => setShowAll(v => !v)} style={{ marginTop: 6, padding: 0, background: 'none', border: 'none', color: '#4a90c4', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>
                {showAll ? 'Show fewer' : `Show all ${requests.length} requests`}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  )
}
