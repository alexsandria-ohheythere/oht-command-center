'use client'
import React, { useState, useEffect, useMemo } from 'react'
import { createClient } from '../lib/supabase'
import { findTimesheetKey } from '../lib/payroll'

// Attendance (Staff profile → Overview)
// Computed live from the same sources Payroll uses, instead of the old staff columns
// (late_minutes / absent_days / late_count_this_month / violation_count) that nothing updated:
//  • Lates      → saved payslips (payroll_runs.late_count, total_late_mins)
//  • Absences   → published schedule vs. the saved timesheet for that cutoff, minus approved
//                 leave / day-offs (same no-show rule as Payroll → Timesheets)
//  • Violations → sanctions in the last 12 months (handbook's rolling period), except Lifted

const mmddToISO = d => { const [m, dd, y] = (d || '').split('/'); return m && dd && y ? `${y}-${m.padStart(2, '0')}-${dd.padStart(2, '0')}` : '' }
const fmtD = d => d ? new Date(d + 'T00:00:00').toLocaleDateString('en-PH', { month: 'short', day: 'numeric' }) : ''
const localToday = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10) }

export default function AttendanceSummary({ staff, payroll }) {
  const [period, setPeriod]       = useState('year')    // 'month' | 'year'
  const [uploads, setUploads]     = useState({})        // cutoff_id -> employees blob
  const [schedules, setSchedules] = useState([])
  const [leaves, setLeaves]       = useState([])
  const [dayOffs, setDayOffs]     = useState([])
  const [sanctions, setSanctions] = useState([])
  const [loading, setLoading]     = useState(true)
  const [showDetail, setShowDetail] = useState(false)

  const today = localToday()
  const year = today.slice(0, 4), month = today.slice(0, 7)
  const yearRuns = useMemo(() => (payroll || []).filter(r => (r.cutoff_end || '').slice(0, 4) === year), [payroll, year])

  useEffect(() => { load() }, [staff.id, yearRuns.length])

  async function load() {
    const supabase = createClient()
    const ids = [...new Set(yearRuns.map(r => r.cutoff_id).filter(Boolean))]
    const yearAgo = new Date(Date.now() - 365 * 86400000).toISOString()
    const [tsRes, schRes, lvRes, doRes, sanRes] = await Promise.allSettled([
      ids.length ? supabase.from('timesheet_uploads').select('cutoff_id,employees').in('cutoff_id', ids) : Promise.resolve({ data: [] }),
      supabase.from('schedules').select('shift_date,published').eq('staff_id', staff.id).eq('published', true).gte('shift_date', `${year}-01-01`).lte('shift_date', today),
      supabase.from('leave_requests').select('date_from,date_to').eq('staff_id', staff.id).eq('status', 'approved'),
      supabase.from('day_offs').select('date_from,date_to').eq('staff_id', staff.id),
      supabase.from('sanctions').select('id,status,created_at,violation_code,violation_title,severity').eq('staff_id', staff.id).gte('created_at', yearAgo),
    ])
    const val = r => (r.status === 'fulfilled' && !r.value?.error ? r.value.data || [] : [])
    setUploads(Object.fromEntries(val(tsRes).map(u => [String(u.cutoff_id), u.employees || {}])))
    setSchedules(val(schRes))
    setLeaves(val(lvRes))
    setDayOffs(val(doRes))
    setSanctions(val(sanRes).filter(s => s.status !== 'Lifted'))
    setLoading(false)
  }

  // Per saved cutoff: lates from the payslip, no-shows from schedule vs. timesheet
  const perCutoff = useMemo(() => {
    const isExcused = d => leaves.some(l => d >= l.date_from && d <= l.date_to) || dayOffs.some(o => d >= o.date_from && d <= o.date_to)
    return yearRuns.map(r => {
      const emp = uploads[String(r.cutoff_id)]
      let entry = null
      if (emp) {
        entry = Object.values(emp).find(e => e.staffId === staff.id)
          || Object.values(emp).find(e => e.email && staff.email && e.email.toLowerCase() === staff.email.toLowerCase())
        if (!entry) { const k = findTimesheetKey(emp, staff); entry = k ? emp[k] : null }
      }
      const worked = new Set((entry?.shifts || []).map(s => mmddToISO(s.date)).filter(Boolean))
      const scheduled = [...new Set(schedules.filter(s => s.shift_date >= r.cutoff_start && s.shift_date <= r.cutoff_end && (!staff.start_date || s.shift_date >= staff.start_date)).map(s => s.shift_date))]
      const missed = entry ? scheduled.filter(d => !worked.has(d)) : []
      const noShow = missed.filter(d => !isExcused(d)).sort()
      const excused = missed.filter(d => isExcused(d)).length
      return {
        id: r.id, label: r.cutoff_label, start: r.cutoff_start, end: r.cutoff_end,
        days: Number(r.days_worked) || 0, lateCount: Number(r.late_count) || 0, lateMins: Number(r.total_late_mins) || 0,
        noShow, excused, hasTimesheet: !!entry,
      }
    }).sort((a, b) => (b.start || '').localeCompare(a.start || ''))
  }, [yearRuns, uploads, schedules, leaves, dayOffs, staff])

  const rows = period === 'month' ? perCutoff.filter(c => (c.end || '').slice(0, 7) === month) : perCutoff
  const sum = k => rows.reduce((s, c) => s + c[k], 0)
  const absences = rows.reduce((s, c) => s + c.noShow.length, 0)
  const noTimesheet = rows.filter(c => !c.hasTimesheet).length
  const periodLabel = period === 'month' ? new Date(today + 'T00:00:00').toLocaleDateString('en-PH', { month: 'long', year: 'numeric' }) : year

  const card = (label, value, sub, red) => (
    <div style={{ background: 'var(--surface)', borderRadius: 10, padding: 12, border: `1px solid ${red ? '#f5c6c6' : 'var(--border)'}` }}>
      <p style={{ fontSize: 9, fontWeight: 700, letterSpacing: 1, textTransform: 'uppercase', color: red ? '#c0392b' : 'var(--text-muted)', margin: '0 0 4px' }}>{label}</p>
      <p style={{ fontSize: 18, fontWeight: 700, color: red ? '#c0392b' : 'var(--text-primary)', margin: 0, fontFamily: "'Montserrat',sans-serif" }}>{value}</p>
      {sub && <p style={{ fontSize: 10, color: 'var(--text-muted)', margin: '3px 0 0' }}>{sub}</p>}
    </div>
  )
  const tab = active => ({ padding: '3px 10px', fontSize: 11, fontWeight: 700, borderRadius: 6, cursor: 'pointer', border: '1px solid var(--border)', background: active ? 'var(--espresso)' : 'transparent', color: active ? 'white' : 'var(--text-muted)', fontFamily: "'DM Sans',sans-serif" })
  const th = { padding: '6px 8px', textAlign: 'left', fontSize: 9, fontWeight: 700, letterSpacing: 1, textTransform: 'uppercase', color: 'var(--text-muted)', borderBottom: '1px solid var(--border)' }
  const td = { padding: '6px 8px', fontSize: 11, borderBottom: '1px solid var(--border)' }

  return (
    <div style={{ background: 'var(--white)', border: '1px solid var(--border)', borderRadius: 13, overflow: 'hidden', marginBottom: 16 }}>
      <div style={{ padding: '12px 18px', borderBottom: '1px solid var(--border)', background: 'var(--surface)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <p style={{ fontSize: 11, fontWeight: 700, letterSpacing: 1.5, textTransform: 'uppercase', color: 'var(--text-muted)', margin: 0 }}>Attendance</p>
        <div style={{ display: 'flex', gap: 4 }}>
          <button style={tab(period === 'month')} onClick={() => setPeriod('month')}>This month</button>
          <button style={tab(period === 'year')} onClick={() => setPeriod('year')}>{year}</button>
        </div>
      </div>
      <div style={{ padding: '16px 18px' }}>
        {loading ? <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Loading…</div> : (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2,1fr)', gap: 10 }}>
              {card('Late minutes', sum('lateMins') ? `${sum('lateMins')}m` : '0', periodLabel, sum('lateMins') > 0)}
              {card('Late count', sum('lateCount'), `${rows.length} cutoff(s)`, sum('lateCount') > 0)}
              {card('Absent days', absences, 'scheduled, no clock-in, not excused', absences > 0)}
              {card('Violations', sanctions.length, 'last 12 months (not lifted)', sanctions.length > 0)}
            </div>
            <p style={{ fontSize: 10, color: 'var(--text-muted)', margin: '10px 0 0' }}>
              From saved payroll cutoffs (cutoff end in {periodLabel}). The cutoff in progress shows up once payroll is saved.
              {noTimesheet > 0 && ` ${noTimesheet} cutoff(s) have no stored timesheet, so absences there can't be checked.`}
            </p>
            {(rows.length > 0 || sanctions.length > 0) && (
              <button onClick={() => setShowDetail(v => !v)} style={{ marginTop: 10, padding: 0, background: 'none', border: 'none', color: '#4a90c4', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>
                {showDetail ? '▼ Hide breakdown' : '▶ Show breakdown'}
              </button>
            )}
            {showDetail && (
              <div style={{ marginTop: 8, overflowX: 'auto' }}>
                {rows.length > 0 && (
                  <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead><tr><th style={th}>Cutoff</th><th style={th}>Days</th><th style={th}>Lates</th><th style={th}>Late mins</th><th style={th}>Absent</th></tr></thead>
                    <tbody>
                      {rows.map(c => (
                        <tr key={c.id}>
                          <td style={td}>{c.label}</td>
                          <td style={td}>{c.days}</td>
                          <td style={{ ...td, color: c.lateCount ? '#c0392b' : 'var(--text-muted)' }}>{c.lateCount || '—'}</td>
                          <td style={{ ...td, color: c.lateMins ? '#c0392b' : 'var(--text-muted)' }}>{c.lateMins ? `${c.lateMins}m` : '—'}</td>
                          <td style={{ ...td, color: c.noShow.length ? '#c0392b' : 'var(--text-muted)' }}>
                            {!c.hasTimesheet ? <span style={{ fontStyle: 'italic' }}>no timesheet</span> : c.noShow.length ? `${c.noShow.length} (${c.noShow.map(fmtD).join(', ')})` : '—'}
                            {c.excused ? <span style={{ color: 'var(--text-muted)' }}> +{c.excused} excused</span> : null}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                {sanctions.length > 0 && (
                  <div style={{ marginTop: 10, fontSize: 11 }}>
                    <div style={{ fontWeight: 700, color: 'var(--text-muted)', marginBottom: 4 }}>Violations (12 months)</div>
                    {sanctions.map(s => (
                      <div key={s.id} style={{ marginBottom: 3 }}>
                        {new Date(s.created_at).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' })} · <b>{s.violation_code}</b> {s.violation_title}{s.severity ? ` · ${s.severity}` : ''} · {s.status}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
