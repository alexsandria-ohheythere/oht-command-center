'use client'
import React, { useState, useEffect, useMemo } from 'react'

// 13th Month tab (Payroll page)
// 1) Past Payslips — type in payslips from BEFORE the app's payroll (saved in past_payslips table).
// 2) Calculator — adds up past payslips + payroll saved in the app for the chosen year,
//    using whichever pay components you tick, ÷ 12. Then "Apply" puts the amount on the
//    selected cutoff's 🎁 13th Month Pay row (same as typing it by hand on the payslip).

const r2 = n => Math.round((Number(n) || 0) * 100) / 100
const num = v => parseFloat(v) || 0

// Pay components that can be counted. `past` = past_payslips column, `run` = payroll_runs column.
const ADD_COMPONENTS = [
  { key: 'basic',      label: 'Basic Pay',                      past: 'basic_pay',          run: 'gross' },
  { key: 'additional', label: 'Additional Payment (extra shifts)', past: 'additional_payment', run: 'additional_payment' },
  { key: 'holiday',    label: 'Holiday Pay',                    past: 'holiday_pay',        run: 'holiday_pay' },
  { key: 'overtime',   label: 'Overtime',                       past: 'overtime',           run: 'overtime' },
  { key: 'incentives', label: 'Incentives',                     past: 'incentives',         run: 'incentives' },
  { key: 'sc',         label: 'Service Charge',                 past: 'service_charge',     run: 'service_charge' },
]
const LESS_COMPONENTS = [
  { key: 'late',      label: 'Late Deduction', past: 'late_deduction', run: 'late_deduction' },
  { key: 'undertime', label: 'Undertime',      past: 'undertime',      run: 'undertime' },
]
const MONEY_FIELDS = [
  ['basic_pay', 'Basic Pay *'], ['additional_payment', 'Additional Payment'], ['holiday_pay', 'Holiday Pay'],
  ['overtime', 'Overtime'], ['incentives', 'Incentives'], ['service_charge', 'Service Charge'],
  ['late_deduction', 'Late Deduction'], ['undertime', 'Undertime'], ['net_pay', 'Net Pay (for reference)'],
]
const EMPTY_FORM = { id: null, staff_id: '', period_label: '', period_start: '', period_end: '', basic_pay: '', additional_payment: '', holiday_pay: '', overtime: '', incentives: '', service_charge: '', late_deduction: '', undertime: '', net_pay: '', notes: '' }

export default function ThirteenthMonthTab({ supabase, staff, selectedCutoff, savedRuns, setAdjustments, saveThirteenthMonth, showToast, peso, iStyle }) {
  const [pastSlips, setPastSlips]   = useState([])
  const [yearRuns, setYearRuns]     = useState([])
  const [loading, setLoading]       = useState(true)
  const [form, setForm]             = useState(EMPTY_FORM)
  const [savingSlip, setSavingSlip] = useState(false)
  const [filterStaff, setFilterStaff] = useState('')
  const [year, setYear]             = useState(selectedCutoff.end.slice(0, 4))
  const [include, setInclude]       = useState({ basic: true, additional: false, holiday: false, overtime: false, incentives: false, sc: false, late: true, undertime: true })
  const [applying, setApplying]     = useState(null)

  useEffect(() => { fetchPastSlips() }, [])
  useEffect(() => { fetchYearRuns() }, [year])

  async function fetchPastSlips() {
    const { data, error } = await supabase.from('past_payslips').select('*').order('period_start', { ascending: false })
    if (error) { console.error('past_payslips', error); showToast('❌', 'Past payslips: ' + error.message) }
    setPastSlips(data || [])
    setLoading(false)
  }

  async function fetchYearRuns() {
    const { data, error } = await supabase.from('payroll_runs').select('*').gte('cutoff_end', `${year}-01-01`).lte('cutoff_end', `${year}-12-31`)
    if (error) console.error('payroll_runs year', error)
    setYearRuns(data || [])
  }

  const staffById = useMemo(() => Object.fromEntries((staff || []).map(s => [s.id, s])), [staff])
  const staffName = id => { const s = staffById[id]; return s ? `${s.last_name}, ${s.first_name}${s.nickname ? ` (${s.nickname})` : ''}` : 'Unknown staff' }
  const sortedStaff = useMemo(() => [...(staff || [])].sort((a, b) => (a.last_name || '').localeCompare(b.last_name || '')), [staff])

  // ── Past payslip form ──────────────────────────────────────────────
  const setF = (k, v) => setForm(prev => ({ ...prev, [k]: v }))

  async function saveSlip() {
    if (!form.staff_id) { showToast('⚠️', 'Pick a staff member'); return }
    if (!form.period_start || !form.period_end) { showToast('⚠️', 'Enter the period start and end dates'); return }
    if (form.period_end < form.period_start) { showToast('⚠️', 'Period end is before period start'); return }
    if (form.basic_pay === '') { showToast('⚠️', 'Enter the Basic Pay'); return }
    setSavingSlip(true)
    const row = {
      staff_id: form.staff_id,
      period_label: form.period_label.trim() || `${form.period_start} – ${form.period_end}`,
      period_start: form.period_start,
      period_end: form.period_end,
      notes: form.notes.trim() || null,
      updated_at: new Date().toISOString(),
    }
    MONEY_FIELDS.forEach(([k]) => { row[k] = r2(num(form[k])) })
    const { error } = form.id
      ? await supabase.from('past_payslips').update(row).eq('id', form.id)
      : await supabase.from('past_payslips').insert(row)
    setSavingSlip(false)
    if (error) { showToast('❌', error.message); return }
    showToast('✅', form.id ? 'Past payslip updated' : `Past payslip added for ${staffName(form.staff_id)}`)
    // Keep staff + next period handy for fast entry of the next one
    setForm(form.id ? EMPTY_FORM : { ...EMPTY_FORM, staff_id: form.staff_id })
    fetchPastSlips()
  }

  function editSlip(p) {
    const f = { ...EMPTY_FORM, id: p.id, staff_id: p.staff_id, period_label: p.period_label || '', period_start: p.period_start || '', period_end: p.period_end || '', notes: p.notes || '' }
    MONEY_FIELDS.forEach(([k]) => { f[k] = num(p[k]) ? String(p[k]) : '' })
    setForm(f)
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function deleteSlip(p) {
    if (!confirm(`Delete past payslip "${p.period_label}" for ${staffName(p.staff_id)}?`)) return
    const { error } = await supabase.from('past_payslips').delete().eq('id', p.id)
    if (error) { showToast('❌', error.message); return }
    if (form.id === p.id) setForm(EMPTY_FORM)
    showToast('🗑', 'Past payslip deleted')
    fetchPastSlips()
  }

  // ── Calculator ─────────────────────────────────────────────────────
  const amountOf = (row, src) => {
    let total = 0
    ADD_COMPONENTS.forEach(c => { if (include[c.key]) total += num(row[c[src]]) })
    LESS_COMPONENTS.forEach(c => { if (include[c.key]) total -= num(row[c[src]]) })
    return total
  }

  const calcRows = useMemo(() => {
    const map = {}
    const ensure = id => (map[id] = map[id] || { staff_id: id, pastTotal: 0, pastCount: 0, appTotal: 0, appCount: 0, alreadyPaid: 0 })
    pastSlips.filter(p => (p.period_end || '').slice(0, 4) === year).forEach(p => {
      const m = ensure(p.staff_id); m.pastTotal += amountOf(p, 'past'); m.pastCount++
    })
    yearRuns.forEach(run => {
      const m = ensure(run.staff_id); m.appTotal += amountOf(run, 'run'); m.appCount++
      // 13th month already put on OTHER cutoffs this year (e.g. an advance) — subtracted from the balance
      if (String(run.cutoff_id) !== String(selectedCutoff.id)) m.alreadyPaid += num(run.thirteenth_month)
    })
    return Object.values(map).map(m => {
      const basis = Math.max(0, r2(m.pastTotal + m.appTotal))
      const full = r2(basis / 12)
      const balance = Math.max(0, r2(full - m.alreadyPaid))
      return { ...m, pastTotal: r2(m.pastTotal), appTotal: r2(m.appTotal), alreadyPaid: r2(m.alreadyPaid), basis, full, balance }
    }).filter(m => staffById[m.staff_id]).sort((a, b) => staffName(a.staff_id).localeCompare(staffName(b.staff_id)))
  }, [pastSlips, yearRuns, include, year, selectedCutoff.id, staffById])

  const totals = calcRows.reduce((t, m) => ({ basis: t.basis + m.basis, full: t.full + m.full, balance: t.balance + m.balance }), { basis: 0, full: 0, balance: 0 })

  async function applyOne(m) {
    const savedRun = savedRuns.find(x => x.staff_id === m.staff_id)
    if (savedRun) {
      setApplying(m.staff_id)
      await saveThirteenthMonth(savedRun, m.balance)
      setApplying(null)
    } else {
      setAdjustments(prev => ({ ...prev, [m.staff_id]: { ...(prev[m.staff_id] || {}), thirteenth_month: String(m.balance) } }))
      showToast('🎁', `${peso(m.balance)} set on ${staffName(m.staff_id)}'s payslip — Save Payroll to keep it`)
    }
  }

  async function applyAll() {
    const list = calcRows.filter(m => m.balance > 0)
    if (!list.length) { showToast('⚠️', 'Nothing to apply'); return }
    if (!confirm(`Put the 13th Month amount on ${list.length} staff payslip(s) for ${selectedCutoff.label}?\n\nTotal: ${peso(list.reduce((s, m) => s + m.balance, 0))}`)) return
    setApplying('all')
    for (const m of list) {
      const savedRun = savedRuns.find(x => x.staff_id === m.staff_id)
      if (savedRun) await saveThirteenthMonth(savedRun, m.balance)
      else setAdjustments(prev => ({ ...prev, [m.staff_id]: { ...(prev[m.staff_id] || {}), thirteenth_month: String(m.balance) } }))
    }
    setApplying(null)
    showToast('🎁', `13th Month applied to ${list.length} payslip(s) for ${selectedCutoff.label}`)
  }

  // ── UI ─────────────────────────────────────────────────────────────
  const card = { background: 'var(--white)', border: '1px solid var(--border)', borderRadius: 13, padding: 20, marginBottom: 16 }
  const lbl = { fontSize: 9, fontWeight: 700, letterSpacing: 1.2, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 4, display: 'block' }
  const inp = { ...iStyle, cursor: 'text', width: '100%', boxSizing: 'border-box' }
  const mono = { fontFamily: "'DM Mono',monospace" }
  const th = { padding: '10px 12px', textAlign: 'left', fontSize: 9, fontWeight: 700, letterSpacing: 1.5, textTransform: 'uppercase', color: 'var(--matcha-light)', whiteSpace: 'nowrap' }
  const td = { padding: '9px 12px', fontSize: 12, borderBottom: '1px solid var(--border)', color: 'var(--text-primary)' }
  const years = Array.from(new Set([String(new Date().getFullYear()), selectedCutoff.end.slice(0, 4), ...pastSlips.map(p => (p.period_end || '').slice(0, 4)).filter(Boolean)])).sort().reverse()
  const listed = pastSlips.filter(p => !filterStaff || p.staff_id === filterStaff)

  return (
    <div>
      {/* ── Calculator ── */}
      <div style={card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap', marginBottom: 14 }}>
          <div>
            <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--text-primary)' }}>🎁 13th Month Calculator</div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2, maxWidth: 620 }}>
              Adds up every <b>past payslip</b> (typed in below) + every <b>payroll saved in the app</b> for the year, using the components you tick, then ÷ 12.
              "Apply" puts the amount on the 🎁 13th Month Pay row for <b>{selectedCutoff.label}</b> (change the cutoff at the top of the page).
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={lbl}>Year</span>
            <select style={iStyle} value={year} onChange={e => setYear(e.target.value)}>
              {years.map(y => <option key={y} value={y}>{y}</option>)}
            </select>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10, padding: '12px 14px', marginBottom: 14 }}>
          <div>
            <span style={lbl}>Count (add)</span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 14px' }}>
              {ADD_COMPONENTS.map(c => (
                <label key={c.key} style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
                  <input type="checkbox" checked={!!include[c.key]} onChange={e => setInclude(p => ({ ...p, [c.key]: e.target.checked }))} /> {c.label}
                </label>
              ))}
            </div>
          </div>
          <div>
            <span style={lbl}>Subtract</span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 14px' }}>
              {LESS_COMPONENTS.map(c => (
                <label key={c.key} style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
                  <input type="checkbox" checked={!!include[c.key]} onChange={e => setInclude(p => ({ ...p, [c.key]: e.target.checked }))} /> {c.label}
                </label>
              ))}
            </div>
          </div>
          <div style={{ fontSize: 10, color: 'var(--text-muted)', alignSelf: 'center', maxWidth: 260 }}>
            💡 PH law (DOLE) minimum: <b>Basic Pay</b> minus Late and Undertime, ÷ 12. Ticking more is more generous.
          </div>
        </div>

        {calcRows.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '30px 0', color: 'var(--text-muted)', fontSize: 12 }}>No payslips found for {year} yet.</div>
        ) : (
          <>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead style={{ background: 'var(--espresso)' }}>
                  <tr>
                    <th style={th}>Staff</th>
                    <th style={{ ...th, textAlign: 'right' }}>Past Payslips</th>
                    <th style={{ ...th, textAlign: 'right' }}>App Payroll</th>
                    <th style={{ ...th, textAlign: 'right' }}>Total Counted</th>
                    <th style={{ ...th, textAlign: 'right' }}>÷ 12</th>
                    <th style={{ ...th, textAlign: 'right' }}>Already Paid</th>
                    <th style={{ ...th, textAlign: 'right' }}>To Pay</th>
                    <th style={th}></th>
                  </tr>
                </thead>
                <tbody>
                  {calcRows.map(m => {
                    const savedRun = savedRuns.find(x => x.staff_id === m.staff_id)
                    const onSlip = savedRun ? num(savedRun.thirteenth_month) : null
                    const done = onSlip !== null && r2(onSlip) === m.balance && m.balance > 0
                    const s = staffById[m.staff_id]
                    return (
                      <tr key={m.staff_id}>
                        <td style={td}>
                          <div style={{ fontWeight: 600 }}>{staffName(m.staff_id)}</div>
                          <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>{s?.role || '—'} · {s?.employment_type || 'Full-time'}</div>
                        </td>
                        <td style={{ ...td, ...mono, textAlign: 'right' }}>{peso(m.pastTotal)}<div style={{ fontSize: 9, color: 'var(--text-muted)' }}>{m.pastCount} slip(s)</div></td>
                        <td style={{ ...td, ...mono, textAlign: 'right' }}>{peso(m.appTotal)}<div style={{ fontSize: 9, color: 'var(--text-muted)' }}>{m.appCount} cutoff(s)</div></td>
                        <td style={{ ...td, ...mono, textAlign: 'right' }}>{peso(m.basis)}</td>
                        <td style={{ ...td, ...mono, textAlign: 'right' }}>{peso(m.full)}</td>
                        <td style={{ ...td, ...mono, textAlign: 'right', color: m.alreadyPaid ? '#a06000' : 'var(--text-muted)' }}>{m.alreadyPaid ? '− ' + peso(m.alreadyPaid) : '—'}</td>
                        <td style={{ ...td, ...mono, textAlign: 'right', fontWeight: 700, color: 'var(--matcha-dark)' }}>{peso(m.balance)}</td>
                        <td style={{ ...td, whiteSpace: 'nowrap' }}>
                          {done
                            ? <span style={{ fontSize: 11, color: 'var(--matcha-dark)', fontWeight: 700 }}>✓ On payslip</span>
                            : <button disabled={!!applying || m.balance <= 0} onClick={() => applyOne(m)} style={{ background: 'var(--matcha)', border: 'none', color: 'white', borderRadius: 7, padding: '6px 11px', fontSize: 11, fontWeight: 700, cursor: m.balance > 0 ? 'pointer' : 'default', opacity: m.balance > 0 ? 1 : 0.4, fontFamily: "'DM Sans',sans-serif" }}>
                                {applying === m.staff_id ? 'Applying…' : 'Apply'}
                              </button>}
                        </td>
                      </tr>
                    )
                  })}
                  <tr style={{ background: 'var(--surface)' }}>
                    <td style={{ ...td, fontWeight: 700 }}>TOTAL</td>
                    <td style={td}></td><td style={td}></td>
                    <td style={{ ...td, ...mono, textAlign: 'right', fontWeight: 700 }}>{peso(r2(totals.basis))}</td>
                    <td style={{ ...td, ...mono, textAlign: 'right', fontWeight: 700 }}>{peso(r2(totals.full))}</td>
                    <td style={td}></td>
                    <td style={{ ...td, ...mono, textAlign: 'right', fontWeight: 700, color: 'var(--matcha-dark)' }}>{peso(r2(totals.balance))}</td>
                    <td style={td}></td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12, gap: 10, flexWrap: 'wrap' }}>
              <div style={{ fontSize: 10, color: 'var(--text-muted)', maxWidth: 560 }}>
                "Already Paid" = 13th Month already put on other {year} cutoffs (e.g. an advance) — it's taken off "To Pay". Staff with no saved payroll for {selectedCutoff.label} get it as a pending amount — Save Payroll to keep it.
              </div>
              <button onClick={applyAll} disabled={!!applying} style={{ background: 'var(--matcha-dark)', border: 'none', color: 'white', borderRadius: 8, padding: '9px 16px', fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: "'DM Sans',sans-serif" }}>
                {applying === 'all' ? 'Applying…' : `🎁 Apply all to ${selectedCutoff.label}`}
              </button>
            </div>
          </>
        )}
      </div>

      {/* ── Past payslip entry form ── */}
      <div style={card}>
        <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--text-primary)' }}>{form.id ? '✏️ Edit Past Payslip' : '➕ Add Past Payslip'}</div>
        <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2, marginBottom: 14 }}>
          For payslips from before the app's payroll (or any pay not saved in the app). Only Basic Pay is required — leave the rest blank if not on the payslip.
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(170px,1fr))', gap: 12 }}>
          <div style={{ gridColumn: 'span 2' }}>
            <span style={lbl}>Staff *</span>
            <select style={{ ...iStyle, width: '100%' }} value={form.staff_id} onChange={e => setF('staff_id', e.target.value)}>
              <option value="">— Select staff —</option>
              {sortedStaff.map(s => <option key={s.id} value={s.id}>{s.last_name}, {s.first_name}{s.nickname ? ` (${s.nickname})` : ''}</option>)}
            </select>
          </div>
          <div>
            <span style={lbl}>Period Start *</span>
            <input type="date" style={inp} value={form.period_start} onChange={e => setF('period_start', e.target.value)} />
          </div>
          <div>
            <span style={lbl}>Period End *</span>
            <input type="date" style={inp} value={form.period_end} onChange={e => setF('period_end', e.target.value)} />
          </div>
          <div>
            <span style={lbl}>Label (optional)</span>
            <input type="text" style={inp} placeholder="e.g. Jan 1 – 15" value={form.period_label} onChange={e => setF('period_label', e.target.value)} />
          </div>
          {MONEY_FIELDS.map(([k, label]) => (
            <div key={k}>
              <span style={lbl}>{label}</span>
              <input type="number" step="0.01" inputMode="decimal" style={{ ...inp, ...mono, textAlign: 'right' }} placeholder="0.00" value={form[k]} onChange={e => setF(k, e.target.value)} />
            </div>
          ))}
          <div style={{ gridColumn: 'span 2' }}>
            <span style={lbl}>Notes</span>
            <input type="text" style={inp} placeholder="optional" value={form.notes} onChange={e => setF('notes', e.target.value)} />
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
          <button onClick={saveSlip} disabled={savingSlip} style={{ background: 'var(--matcha)', border: 'none', color: 'white', borderRadius: 8, padding: '9px 18px', fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: "'DM Sans',sans-serif" }}>
            {savingSlip ? 'Saving…' : form.id ? '💾 Update Payslip' : '💾 Add Payslip'}
          </button>
          {(form.id || form.staff_id) && <button onClick={() => setForm(EMPTY_FORM)} style={{ background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text-muted)', borderRadius: 8, padding: '9px 14px', fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: "'DM Sans',sans-serif" }}>{form.id ? 'Cancel edit' : 'Clear'}</button>}
        </div>
      </div>

      {/* ── Past payslip list ── */}
      <div style={card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
          <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--text-primary)' }}>📁 Past Payslips ({listed.length})</div>
          <select style={iStyle} value={filterStaff} onChange={e => setFilterStaff(e.target.value)}>
            <option value="">All staff</option>
            {sortedStaff.filter(s => pastSlips.some(p => p.staff_id === s.id)).map(s => <option key={s.id} value={s.id}>{s.last_name}, {s.first_name}</option>)}
          </select>
        </div>
        {loading ? (
          <div style={{ textAlign: 'center', padding: '24px 0', color: 'var(--text-muted)', fontSize: 12 }}>Loading…</div>
        ) : listed.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '24px 0', color: 'var(--text-muted)', fontSize: 12 }}>No past payslips yet — add one above.</div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead style={{ background: 'var(--espresso)' }}>
                <tr>
                  <th style={th}>Staff</th><th style={th}>Period</th>
                  <th style={{ ...th, textAlign: 'right' }}>Basic</th>
                  <th style={{ ...th, textAlign: 'right' }}>Other Earnings</th>
                  <th style={{ ...th, textAlign: 'right' }}>Late / UT</th>
                  <th style={{ ...th, textAlign: 'right' }}>Net Pay</th>
                  <th style={th}></th>
                </tr>
              </thead>
              <tbody>
                {listed.map(p => {
                  const other = num(p.additional_payment) + num(p.holiday_pay) + num(p.overtime) + num(p.incentives) + num(p.service_charge)
                  const less = num(p.late_deduction) + num(p.undertime)
                  return (
                    <tr key={p.id} style={{ background: form.id === p.id ? 'var(--matcha-pale)' : undefined }}>
                      <td style={{ ...td, fontWeight: 600 }}>{staffName(p.staff_id)}</td>
                      <td style={td}>{p.period_label}<div style={{ fontSize: 9, color: 'var(--text-muted)' }}>{p.period_start} → {p.period_end}{p.notes ? ` · ${p.notes}` : ''}</div></td>
                      <td style={{ ...td, ...mono, textAlign: 'right' }}>{peso(num(p.basic_pay))}</td>
                      <td style={{ ...td, ...mono, textAlign: 'right' }}>{other ? peso(other) : '—'}</td>
                      <td style={{ ...td, ...mono, textAlign: 'right' }}>{less ? '− ' + peso(less) : '—'}</td>
                      <td style={{ ...td, ...mono, textAlign: 'right' }}>{num(p.net_pay) ? peso(num(p.net_pay)) : '—'}</td>
                      <td style={{ ...td, whiteSpace: 'nowrap', textAlign: 'right' }}>
                        <button onClick={() => editSlip(p)} style={{ background: 'transparent', border: '1px solid var(--border)', borderRadius: 6, padding: '4px 9px', fontSize: 11, cursor: 'pointer', marginRight: 6 }}>✏️</button>
                        <button onClick={() => deleteSlip(p)} style={{ background: '#fdeaea', border: '1px solid #f5c6c6', color: '#c0392b', borderRadius: 6, padding: '4px 9px', fontSize: 11, cursor: 'pointer' }}>🗑</button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
