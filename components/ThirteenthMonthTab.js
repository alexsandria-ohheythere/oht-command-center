'use client'
import React, { useState, useEffect, useMemo } from 'react'
import { RATES, getBaseRate, FULL_TIME_SHIFTS_PER_CUTOFF, CUTOFF_PERIODS } from '../lib/payroll'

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
const CONTRACT_TYPES = ['Full-time', 'Part-time', 'Freelancer']
const PAY_COMPANIES = ['OH HEY THERE Corp.', 'OHT Cafe', 'OHT Advertising Services']
const ALL_ROLES = ['Cafe Supervisor', 'Cafe Operations Support', 'Senior Barista', 'Junior Barista - Milk Station', 'Junior Barista - Cashier', 'Executive Chef', 'Sous Chef', 'Kitchen Staff', 'R&D Specialist', 'HR Assistant']
// Contract salary is free text ("PHP 17,000", "₱850/day") — pull out the number
const parseSalary = v => { const m = String(v || '').replace(/,/g, '').match(/\d+(\.\d+)?/); return m ? parseFloat(m[0]) : 0 }
// Starting date (staff.start_date) — only pay on/after it counts toward 13th Month.
// A payslip counts when its period END is on/after the starting date.
const countsFrom = (startDate, periodEnd) => !startDate || !periodEnd || periodEnd >= startDate
// Months of service within the year (start → today / year-end / last day), for display only.
function monthsInYear(startDate, separationDate, year) {
  const yStart = `${year}-01-01`, yEnd = `${year}-12-31`
  const today = new Date().toISOString().slice(0, 10)
  const from = startDate && startDate > yStart ? startDate : yStart
  let to = today < yEnd ? today : yEnd
  if (separationDate && separationDate < to) to = separationDate
  if (to < from) return 0
  const days = (new Date(to) - new Date(from)) / 86400000 + 1
  return Math.round((days / 30.4375) * 10) / 10
}
const fmtStart = d => d ? new Date(d + 'T00:00:00').toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : ''
const TYPE_SHORT = { 'Full-time': 'FT', 'Part-time': 'PT', 'Freelancer': 'Freelance', 'Contract': 'Contract' }
// Employment window from the profile's Employment History (staff_employment_history).
// Start = earliest of the first history row and the profile Starting Date; end = last row's
// end date when every row has ended (otherwise still employed), else the separation date.
function tenureOf(s, rows) {
  const hist = (rows || []).slice().sort((a, b) => (a.start_date || '').localeCompare(b.start_date || ''))
  const starts = [hist[0]?.start_date, s?.start_date].filter(Boolean).sort()
  const start = starts[0] || null
  let end = s?.separation_date || null
  if (hist.length) end = hist.some(h => !h.end_date) ? null : hist.map(h => h.end_date).sort().pop()
  return { start, end, hist }
}

// 13th Month memo (OH HEY THERE Corp., 2026):
//  • Regular / Full-time: total basic salary earned in the year ÷ 12
//  • Part-time (hourly):  compensable hours × basic hourly rate ÷ 12
//  • Freelance:           approved service hours × agreed hourly rate ÷ 12 (company-granted benefit)
//  Only ACTIVE employees are eligible — former staff are listed for reference only.
//  Full-time is paid FLAT (Alex, Dec 1 2026): monthly salary × full-time months in the year ÷ 12
//  (a full year = one month's salary). Part-time / freelance periods use what they earned.

// System / shared logins that are not people — never get a 13th Month.
const NOT_STAFF = new Set(['test account', 'hr team'])

const EMPTY_FORM = { id: null, staff_id: '', position: '', employment_type: 'Full-time', company: '', contract_id: '', rate: '', days_worked: '', basic_manual: false, period_label: '', period_start: '', period_end: '', basic_pay: '', additional_payment: '', holiday_pay: '', overtime: '', incentives: '', service_charge: '', late_deduction: '', undertime: '', net_pay: '', notes: '' }

export default function ThirteenthMonthTab({ supabase, staff, selectedCutoff, savedRuns, setAdjustments, saveThirteenthMonth, showToast, peso, iStyle, rateOverrides }) {
  const [pastSlips, setPastSlips]   = useState([])
  const [yearRuns, setYearRuns]     = useState([])
  const [loading, setLoading]       = useState(true)
  const [form, setForm]             = useState(EMPTY_FORM)
  const [savingSlip, setSavingSlip] = useState(false)
  const [filterStaff, setFilterStaff] = useState('')
  const [year, setYear]             = useState(selectedCutoff.end.slice(0, 4))
  const [include, setInclude]       = useState({ basic: true, additional: false, holiday: false, overtime: false, incentives: false, sc: false, late: true, undertime: true })
  const [applying, setApplying]     = useState(null)
  const [contracts, setContracts]   = useState([])
  const [empHistory, setEmpHistory] = useState([])

  useEffect(() => { fetchPastSlips(); fetchContracts(); fetchIncludeSetting(); fetchHistory() }, [])

  async function fetchHistory() {
    const { data } = await supabase.from('staff_employment_history').select('staff_id,role,employment_type,start_date,end_date,rate').order('start_date')
    setEmpHistory(data || [])
  }

  // The ticked components are saved to Settings so the Staff Portal's "My 13th Month"
  // page computes it exactly the same way you do here.
  async function fetchIncludeSetting() {
    const { data } = await supabase.from('settings').select('value').eq('key', 'thirteenth_month_components').maybeSingle()
    if (data?.value) { try { const v = JSON.parse(data.value); if (v && typeof v === 'object') setInclude(prev => ({ ...prev, ...v })) } catch (e) {} }
  }
  async function toggleInclude(key, checked) {
    const next = { ...include, [key]: checked }
    setInclude(next)
    const { error } = await supabase.from('settings').upsert({ key: 'thirteenth_month_components', value: JSON.stringify(next) }, { onConflict: 'key' })
    if (error) showToast('⚠️', 'Couldn\'t save component choice: ' + error.message)
  }

  async function fetchContracts() {
    const { data, error } = await supabase.from('contracts').select('id,title,staff_id,status,employment_type,salary,start_date,expires_at').order('start_date', { ascending: false })
    if (error) console.error('contracts', error)
    setContracts(data || [])
  }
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
  const tenureById = useMemo(() => {
    const byStaff = {}
    empHistory.forEach(h => { (byStaff[h.staff_id] = byStaff[h.staff_id] || []).push(h) })
    return Object.fromEntries((staff || []).map(s => [s.id, tenureOf(s, byStaff[s.id])]))
  }, [staff, empHistory])
  const staffName = id => { const s = staffById[id]; return s ? `${s.last_name}, ${s.first_name}${s.nickname ? ` (${s.nickname})` : ''}` : 'Unknown staff' }
  const sortedStaff = useMemo(() => [...(staff || [])].sort((a, b) => (a.last_name || '').localeCompare(b.last_name || '')), [staff])

  // ── Past payslip form ──────────────────────────────────────────────
  const isFTType = t => (t || 'Full-time') === 'Full-time'
  // Daily rate the app uses: Full-time = monthly ÷ 20 (10 shifts per cutoff = half the monthly);
  // Part-time / Freelancer = the daily rate itself.
  const dailyFrom = f => isFTType(f.employment_type) ? num(f.rate) / 20 : num(f.rate)
  const computedBasic = f => (num(f.rate) && num(f.days_worked)) ? r2(dailyFrom(f) * num(f.days_worked)) : 0
  const withBasic = f => f.basic_manual ? f : { ...f, basic_pay: computedBasic(f) ? String(computedBasic(f)) : '' }

  // Default rate: chosen contract's salary → staff's own monthly pay (Full-time) → Settings rate card
  function defaultRate(f) {
    const c = contracts.find(x => x.id === f.contract_id)
    if (c && parseSalary(c.salary)) return parseSalary(c.salary)
    const s = staffById[f.staff_id]
    const ft = isFTType(f.employment_type)
    if (ft && s?.monthly_pay && (!f.position || f.position === s.role)) return num(s.monthly_pay)
    const base = getBaseRate(f.employment_type || 'Full-time', f.position, rateOverrides) || getBaseRate(f.employment_type || 'Full-time', f.position)
    if (!base) return 0
    return ft ? (base.monthly || (base.daily ? base.daily * 20 : 0)) : (base.daily || (base.monthly ? r2(base.monthly / 20) : 0))
  }
  const withRate = f => { const rt = defaultRate(f); return withBasic({ ...f, rate: rt ? String(rt) : '' }) }

  const setF = (k, v) => setForm(prev => {
    let f = { ...prev, [k]: v }
    if (k === 'basic_pay') return { ...f, basic_manual: true }
    if (k === 'staff_id') {
      const s = staffById[v]
      const mine = contracts.filter(c => c.staff_id === v)
      const c = mine.find(x => x.status === 'signed' || x.status === 'active') || mine[0]
      f = { ...f, company: s?.company || f.company || '', position: s?.role || '', employment_type: c?.employment_type && CONTRACT_TYPES.includes(c.employment_type) ? c.employment_type : (s?.employment_type || 'Full-time'), contract_id: c?.id || '', basic_manual: false }
      if (isFTType(f.employment_type) && !f.days_worked) f.days_worked = String(FULL_TIME_SHIFTS_PER_CUTOFF)
      return withRate(f)
    }
    if (k === 'contract_id') {
      const c = contracts.find(x => x.id === v)
      if (c?.employment_type && CONTRACT_TYPES.includes(c.employment_type)) f.employment_type = c.employment_type
      return withRate({ ...f, basic_manual: false })
    }
    if (k === 'position' || k === 'employment_type') {
      if (k === 'employment_type' && isFTType(v) && !f.days_worked) f.days_worked = String(FULL_TIME_SHIFTS_PER_CUTOFF)
      return withRate({ ...f, basic_manual: false })
    }
    if (k === 'rate' || k === 'days_worked') return withBasic(f)
    return f
  })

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
      position: form.position || null,
      employment_type: form.employment_type || null,
      company: form.company || null,
      contract_id: form.contract_id || null,
      rate: r2(num(form.rate)),
      days_worked: num(form.days_worked),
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
    // Keep staff / position / contract / rate for fast entry of their next payslip
    setForm(form.id ? EMPTY_FORM : withBasic({ ...EMPTY_FORM, staff_id: form.staff_id, position: form.position, employment_type: form.employment_type, company: form.company, contract_id: form.contract_id, rate: form.rate, days_worked: isFTType(form.employment_type) ? String(FULL_TIME_SHIFTS_PER_CUTOFF) : '' }))
    fetchPastSlips()
  }

  function editSlip(p) {
    const f = { ...EMPTY_FORM, id: p.id, staff_id: p.staff_id, position: p.position || staffById[p.staff_id]?.role || '', employment_type: p.employment_type || staffById[p.staff_id]?.employment_type || 'Full-time', company: p.company || staffById[p.staff_id]?.company || '', contract_id: p.contract_id || '', rate: num(p.rate) ? String(p.rate) : '', days_worked: num(p.days_worked) ? String(p.days_worked) : '', basic_manual: true, period_label: p.period_label || '', period_start: p.period_start || '', period_end: p.period_end || '', notes: p.notes || '' }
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

  // Employment type / monthly salary on a given date — from Employment History, else the profile.
  const histAt = (id, date) => (tenureById[id]?.hist || []).filter(h => (h.start_date || '') <= date && (!h.end_date || h.end_date >= date)).sort((a, b) => b.start_date.localeCompare(a.start_date))[0]
  const typeAt = (id, date) => histAt(id, date)?.employment_type || staffById[id]?.employment_type || 'Full-time'
  // Full-time monthly salary on a date: history rate → profile monthly pay → Settings rate card for the role.
  const monthlyAt = (id, date) => {
    const h = histAt(id, date), s = staffById[id]
    if ((h ? h.employment_type : (s?.employment_type || 'Full-time')) !== 'Full-time') return 0
    if (h && num(h.rate) > 0) return num(h.rate)
    if (num(s?.monthly_pay) > 0) return num(s.monthly_pay)
    const card = getBaseRate('Full-time', h?.role || s?.role, rateOverrides) || getBaseRate('Full-time', h?.role || s?.role)
    return card?.monthly || (card?.daily ? card.daily * 20 : 0)
  }

  const today = new Date().toISOString().slice(0, 10)
  // Current vs former: the profile status decides (active → current, former → former);
  // with no status set, an Employment History that has ended means former.
  const isFormer = id => {
    const st = (staffById[id]?.status || '').toLowerCase(), t = tenureById[id]
    if (st === 'active') return false
    if (st === 'former') return true
    return !!t?.end && t.end < today
  }

  // Cutoffs of the year that come after the latest saved payroll — projected so the 13th Month covers all of the year.
  const lastSavedEnd = yearRuns.reduce((m, r) => (r.cutoff_end > m ? r.cutoff_end : m), '')
  const remainingCutoffs = CUTOFF_PERIODS.filter(c => c.end.slice(0, 4) === year && c.end > lastSavedEnd)

  // Full-time days of the year (within their tenure) and the flat 13th Month basis for them:
  // monthly salary × 12 ÷ days-in-year per full-time day → a full year = 12 × monthly → ÷ 12 = one month's salary.
  function fullTimeFlat(id) {
    const t = tenureById[id]
    const yStart = `${year}-01-01`, yEnd = `${year}-12-31`
    const from = t?.start && t.start > yStart ? t.start : yStart
    const to = t?.end && t.end < yEnd ? t.end : yEnd
    if (to < from) return { days: 0, basis: 0, monthly: 0 }
    const daysInYear = (Date.UTC(+year + 1, 0, 1) - Date.UTC(+year, 0, 1)) / 86400000
    let days = 0, basis = 0, monthly = 0
    for (let d = new Date(from + 'T00:00:00Z'); d.toISOString().slice(0, 10) <= to; d.setUTCDate(d.getUTCDate() + 1)) {
      const iso = d.toISOString().slice(0, 10)
      if (typeAt(id, iso) !== 'Full-time') continue
      const mo = monthlyAt(id, iso)
      days++; basis += mo * 12 / daysInYear; monthly = mo
    }
    return { days, basis, monthly, months: Math.round((days / daysInYear) * 12 * 100) / 100 }
  }

  const calcRows = useMemo(() => {
    const map = {}
    const ensure = id => (map[id] = map[id] || { staff_id: id, pastTotal: 0, pastCount: 0, appTotal: 0, appCount: 0, ftCount: 0, alreadyPaid: 0, skipped: 0, projTotal: 0, projCount: 0, ftBasis: 0, ftMonths: 0, ftMonthly: 0, recent: [] })
    const startOf = id => tenureById[id]?.start || null
    // Full-time periods are paid flat (one month's salary per year, pro-rated) — their payslips aren't added up.
    pastSlips.filter(p => (p.period_end || '').slice(0, 4) === year).forEach(p => {
      const m = ensure(p.staff_id)
      if (!countsFrom(startOf(p.staff_id), p.period_end)) { m.skipped++; return }
      if (typeAt(p.staff_id, p.period_end) === 'Full-time') { m.ftCount++; return }
      m.pastTotal += amountOf(p, 'past'); m.pastCount++
    })
    yearRuns.slice().sort((a, b) => a.cutoff_end.localeCompare(b.cutoff_end)).forEach(run => {
      const m = ensure(run.staff_id)
      if (!countsFrom(startOf(run.staff_id), run.cutoff_end)) m.skipped++
      else if (typeAt(run.staff_id, run.cutoff_end) === 'Full-time') m.ftCount++
      else {
        const amt = amountOf(run, 'run')
        m.appTotal += amt; m.appCount++
        m.recent.push(amt)
      }
      // 13th month already put on OTHER cutoffs this year (e.g. an advance) — subtracted from the balance
      if (String(run.cutoff_id) !== String(selectedCutoff.id)) m.alreadyPaid += num(run.thirteenth_month)
    })
    Object.values(map).forEach(m => {
      if (!staffById[m.staff_id]) return
      const ft = fullTimeFlat(m.staff_id)
      m.ftBasis = ft.basis; m.ftMonths = ft.months || 0; m.ftMonthly = ft.monthly
      // Part-time / freelance: project the rest of the year at the average of their last 4 cutoffs (active staff only)
      if (isFormer(m.staff_id) || !m.appCount) return
      remainingCutoffs.forEach(c => {
        if (!countsFrom(startOf(m.staff_id), c.end) || typeAt(m.staff_id, c.start) === 'Full-time') return
        const last = m.recent.slice(-4)
        const amt = last.length ? last.reduce((a, b) => a + b, 0) / last.length : 0
        if (amt > 0) { m.projTotal += amt; m.projCount++ }
      })
    })
    return Object.values(map).map(m => {
      const basis = Math.max(0, r2(m.pastTotal + m.appTotal + m.projTotal + m.ftBasis))
      const full = r2(basis / 12)
      const balance = Math.max(0, r2(full - m.alreadyPaid))
      return { ...m, pastTotal: r2(m.pastTotal), appTotal: r2(m.appTotal), projTotal: r2(m.projTotal), ftBasis: r2(m.ftBasis), alreadyPaid: r2(m.alreadyPaid), basis, full, balance }
    }).filter(m => staffById[m.staff_id] && !NOT_STAFF.has(`${staffById[m.staff_id].first_name || ''} ${staffById[m.staff_id].last_name || ''}`.trim().toLowerCase()))
      .sort((a, b) => staffName(a.staff_id).localeCompare(staffName(b.staff_id)))
  }, [pastSlips, yearRuns, include, year, selectedCutoff.id, staffById, tenureById])

  const currentRows = calcRows.filter(m => !isFormer(m.staff_id))
  const formerRows  = calcRows.filter(m => isFormer(m.staff_id))

  const totals = currentRows.reduce((t, m) => ({ basis: t.basis + m.basis, full: t.full + m.full, balance: t.balance + m.balance }), { basis: 0, full: 0, balance: 0 })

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
    const list = currentRows.filter(m => m.balance > 0)   // memo: active employees only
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

  function renderTable(rows, former = false) {
    const sub = rows.reduce((t, m) => ({ basis: t.basis + m.basis, full: t.full + m.full, balance: t.balance + m.balance }), { basis: 0, full: 0, balance: 0 })
    return (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead style={{ background: 'var(--espresso)' }}>
                  <tr>
                    <th style={th}>Staff</th>
                    <th style={{ ...th, textAlign: 'right' }}>Past Payslips</th>
                    <th style={{ ...th, textAlign: 'right' }}>Earned (PT / Freelance)</th>
                    <th style={{ ...th, textAlign: 'right' }}>Projected</th>
                    <th style={{ ...th, textAlign: 'right' }}>Full-time (flat)</th>
                    <th style={{ ...th, textAlign: 'right' }}>Total Counted</th>
                    <th style={{ ...th, textAlign: 'right' }}>÷ 12</th>
                    <th style={{ ...th, textAlign: 'right' }}>Already Paid</th>
                    <th style={{ ...th, textAlign: 'right' }}>To Pay</th>
                    <th style={th}></th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(m => {
                    const savedRun = savedRuns.find(x => x.staff_id === m.staff_id)
                    const onSlip = savedRun ? num(savedRun.thirteenth_month) : null
                    const done = onSlip !== null && r2(onSlip) === m.balance && m.balance > 0
                    const s = staffById[m.staff_id]
                    const ten = tenureById[m.staff_id]
                    return (
                      <tr key={m.staff_id}>
                        <td style={td}>
                          <a href={`/staff/profile?id=${m.staff_id}`} target="_blank" rel="noopener noreferrer" title="Open profile (new tab)" style={{ fontWeight: 600, color: 'inherit', textDecoration: 'underline', textDecorationColor: 'var(--border)', textUnderlineOffset: 3 }}>{staffName(m.staff_id)} ↗</a>
                          <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>{s?.role || '—'} · {s?.employment_type || 'Full-time'}</div>
                          {ten?.start
                            ? <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>{ten.end ? `${fmtStart(ten.start)} – ${fmtStart(ten.end)}` : `Started ${fmtStart(ten.start)}`} · {monthsInYear(ten.start, ten.end, year)} mo. in {year}{m.skipped ? ` · ${m.skipped} slip(s) before start not counted` : ''}</div>
                            : <div style={{ fontSize: 10, color: '#a06000' }}>⚠️ No starting date — set it on their profile</div>}
                          {ten?.hist?.length > 0 && (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 4 }}>
                              {ten.hist.filter(h => !h.end_date || h.end_date >= `${year}-01-01`).filter(h => (h.start_date || '') <= `${year}-12-31`).map((h, i) => (
                                <span key={i} title={`${h.role || ''} · ${h.employment_type || ''}`} style={{ fontSize: 9, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 6, padding: '1px 6px', color: 'var(--text-secondary, var(--text-muted))', whiteSpace: 'nowrap' }}>
                                  {TYPE_SHORT[h.employment_type] || h.employment_type || '—'} {h.role || ''} · {fmtStart(h.start_date)} – {h.end_date ? fmtStart(h.end_date) : 'now'}
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                        <td style={{ ...td, ...mono, textAlign: 'right' }}>{peso(m.pastTotal)}<div style={{ fontSize: 9, color: 'var(--text-muted)' }}>{m.pastCount} slip(s)</div></td>
                        <td style={{ ...td, ...mono, textAlign: 'right', color: m.appCount ? 'var(--text-primary)' : 'var(--text-muted)' }}>{m.appCount ? peso(m.appTotal) : '—'}<div style={{ fontSize: 9, color: 'var(--text-muted)' }}>{m.appCount} cutoff(s){m.ftCount ? ` · ${m.ftCount} full-time not added` : ''}</div></td>
                        <td style={{ ...td, ...mono, textAlign: 'right', color: m.projTotal ? 'var(--text-primary)' : 'var(--text-muted)' }}>{m.projTotal ? peso(m.projTotal) : '—'}{m.projCount > 0 && <div style={{ fontSize: 9, color: 'var(--text-muted)' }}>{m.projCount} cutoff(s) to go</div>}</td>
                        <td style={{ ...td, ...mono, textAlign: 'right', color: m.ftBasis ? 'var(--text-primary)' : 'var(--text-muted)' }}>{m.ftBasis ? peso(m.ftBasis) : '—'}{m.ftBasis > 0 && <div style={{ fontSize: 9, color: 'var(--text-muted)' }}>{peso(m.ftMonthly)} × {m.ftMonths} mo.</div>}</td>
                        <td style={{ ...td, ...mono, textAlign: 'right' }}>{peso(m.basis)}</td>
                        <td style={{ ...td, ...mono, textAlign: 'right' }}>{peso(m.full)}</td>
                        <td style={{ ...td, ...mono, textAlign: 'right', color: m.alreadyPaid ? '#a06000' : 'var(--text-muted)' }}>{m.alreadyPaid ? '− ' + peso(m.alreadyPaid) : '—'}</td>
                        <td style={{ ...td, ...mono, textAlign: 'right', fontWeight: 700, color: 'var(--matcha-dark)' }}>{peso(m.balance)}</td>
                        <td style={{ ...td, whiteSpace: 'nowrap' }}>
                          {former
                            ? <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>Not eligible (former)</span>
                            : done
                            ? <span style={{ fontSize: 11, color: 'var(--matcha-dark)', fontWeight: 700 }}>✓ On payslip</span>
                            : <button disabled={!!applying || m.balance <= 0} onClick={() => applyOne(m)} style={{ background: 'var(--matcha)', border: 'none', color: 'white', borderRadius: 7, padding: '6px 11px', fontSize: 11, fontWeight: 700, cursor: m.balance > 0 ? 'pointer' : 'default', opacity: m.balance > 0 ? 1 : 0.4, fontFamily: "'DM Sans',sans-serif" }}>
                                {applying === m.staff_id ? 'Applying…' : 'Apply'}
                              </button>}
                        </td>
                      </tr>
                    )
                  })}
                  <tr style={{ background: 'var(--surface)' }}>
                    <td style={{ ...td, fontWeight: 700 }}>SUBTOTAL</td>
                    <td style={td}></td><td style={td}></td><td style={td}></td><td style={td}></td>
                    <td style={{ ...td, ...mono, textAlign: 'right', fontWeight: 700 }}>{peso(r2(sub.basis))}</td>
                    <td style={{ ...td, ...mono, textAlign: 'right', fontWeight: 700 }}>{peso(r2(sub.full))}</td>
                    <td style={td}></td>
                    <td style={{ ...td, ...mono, textAlign: 'right', fontWeight: 700, color: 'var(--matcha-dark)' }}>{peso(r2(sub.balance))}</td>
                    <td style={td}></td>
                  </tr>
                </tbody>
              </table>
            </div>
    )
  }

  // ── UI ─────────────────────────────────────────────────────────────
  const card = { background: 'var(--white)', border: '1px solid var(--border)', borderRadius: 13, padding: 20, marginBottom: 16 }
  const lbl = { fontSize: 9, fontWeight: 700, letterSpacing: 1.2, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 4, display: 'block' }
  const inp = { ...iStyle, cursor: 'text', width: '100%', boxSizing: 'border-box' }
  const mono = { fontFamily: "'DM Mono',monospace" }
  const th = { padding: '10px 12px', textAlign: 'left', fontSize: 9, fontWeight: 700, letterSpacing: 1.5, textTransform: 'uppercase', color: 'var(--matcha-light)', whiteSpace: 'nowrap' }
  const td = { padding: '9px 12px', fontSize: 12, borderBottom: '1px solid var(--border)', color: 'var(--text-primary)' }
  const years = Array.from(new Set([String(new Date().getFullYear()), selectedCutoff.end.slice(0, 4), ...pastSlips.map(p => (p.period_end || '').slice(0, 4)).filter(Boolean)])).sort().reverse()
  const roleOptions = Array.from(new Set([...ALL_ROLES, ...Object.values(RATES).flatMap(o => Object.keys(o)), ...Object.values(rateOverrides || {}).flatMap(o => Object.keys(o || {})), ...(staff || []).map(s => s.role).filter(Boolean)])).sort()
  const staffContracts = contracts.filter(c => c.staff_id === form.staff_id)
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
                  <input type="checkbox" checked={!!include[c.key]} onChange={e => toggleInclude(c.key, e.target.checked)} /> {c.label}
                </label>
              ))}
            </div>
          </div>
          <div>
            <span style={lbl}>Subtract</span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 14px' }}>
              {LESS_COMPONENTS.map(c => (
                <label key={c.key} style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
                  <input type="checkbox" checked={!!include[c.key]} onChange={e => toggleInclude(c.key, e.target.checked)} /> {c.label}
                </label>
              ))}
            </div>
          </div>
          <div style={{ fontSize: 10, color: 'var(--text-muted)', alignSelf: 'center', maxWidth: 460 }}>
            📜 <b>Company memo:</b> Full-time — total basic salary earned ÷ 12 · Part-time — compensable hours × basic hourly rate ÷ 12 · Freelance — approved service hours × agreed hourly rate ÷ 12 (company-granted). Active employees only.
            <div style={{ marginTop: 4 }}>💼 <b>Full-time is flat:</b> monthly salary × full-time months in {year} (from Employment History) — a full year = one month's salary. Absences, lates and extra shifts don't change it.</div>
            <div style={{ marginTop: 4 }}>Part-time / freelance: Basic Pay + extra shifts − Late − Undertime for each cutoff. 🔮 <b>Projected</b> = their remaining {year} cutoffs{remainingCutoffs.length ? ` (${remainingCutoffs.map(c => c.label).join(', ')})` : ''} at the average of their last 4, replaced by actual pay once saved.</div>
            <div style={{ marginTop: 4 }}>✓ Your ticks are saved — staff see the same computation in their portal (My 13th Month).</div>
            <div style={{ marginTop: 4 }}>📅 Synced with each profile's <b>Employment History</b>: pay counts from their first position (or Starting Date, whichever is earlier). Staff whose history has ended, or who are marked former, are listed under Former.</div>
          </div>
        </div>

        {calcRows.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '30px 0', color: 'var(--text-muted)', fontSize: 12 }}>No payslips found for {year} yet.</div>
        ) : (
          <>
            {[['🟢 Current employees', currentRows, false], ['📦 Former employees — not eligible (memo: active employees only)', formerRows, true]].map(([title, rows, former]) => rows.length > 0 && (
              <div key={title} style={{ marginBottom: 16 }}>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, margin: '4px 0 8px' }}>
                  <span style={{ fontWeight: 700, fontSize: 13, color: 'var(--text-primary)' }}>{title}</span>
                  <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{rows.length} staff{former ? ' · for reference' : ` · to pay ${peso(r2(rows.reduce((t, m) => t + m.balance, 0)))}`}</span>
                </div>
                {renderTable(rows, former)}
              </div>
            ))}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12, gap: 10, flexWrap: 'wrap' }}>
              <div style={{ fontSize: 10, color: 'var(--text-muted)', maxWidth: 560 }}>
                "Already Paid" = 13th Month already put on other {year} cutoffs (e.g. an advance) — it's taken off "To Pay". Staff with no saved payroll for {selectedCutoff.label} get it as a pending amount — Save Payroll to keep it.
              </div>
              <button onClick={applyAll} disabled={!!applying} style={{ background: 'var(--matcha-dark)', border: 'none', color: 'white', borderRadius: 8, padding: '9px 16px', fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: "'DM Sans',sans-serif" }}>
                {applying === 'all' ? 'Applying…' : `🎁 Apply all (${peso(r2(totals.balance))}) to ${selectedCutoff.label}`}
              </button>
            </div>
          </>
        )}
      </div>

      {/* ── Past payslip entry form ── */}
      <div style={card}>
        <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--text-primary)' }}>{form.id ? '✏️ Edit Past Payslip' : '➕ Add Past Payslip'}</div>
        <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2, marginBottom: 14 }}>
          For payslips from before the app's payroll (or any pay not saved in the app). Pick staff → Position, Contract and salary fill in automatically → enter Days Worked and Basic Pay computes itself (you can still type over it). Leave the rest blank if not on the payslip.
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
            <span style={lbl}>Position</span>
            <select style={{ ...iStyle, width: '100%' }} value={form.position} onChange={e => setF('position', e.target.value)}>
              <option value="">— Select —</option>
              {roleOptions.map(r => <option key={r} value={r}>{r}</option>)}
            </select>
          </div>
          <div>
            <span style={lbl}>Paid Under (Company)</span>
            <select style={{ ...iStyle, width: '100%' }} value={form.company} onChange={e => setF('company', e.target.value)}>
              <option value="">Select…</option>
              {PAY_COMPANIES.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <span style={lbl}>Contract Type</span>
            <select style={{ ...iStyle, width: '100%' }} value={form.employment_type} onChange={e => setF('employment_type', e.target.value)}>
              {CONTRACT_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          <div style={{ gridColumn: 'span 2' }}>
            <span style={lbl}>Contract</span>
            <select style={{ ...iStyle, width: '100%' }} value={form.contract_id} onChange={e => setF('contract_id', e.target.value)} disabled={!form.staff_id}>
              <option value="">{staffContracts.length ? '— No contract (use rate card) —' : (form.staff_id ? 'No contracts on file — using rate card' : 'Pick staff first')}</option>
              {staffContracts.map(c => <option key={c.id} value={c.id}>{c.title || 'Contract'} · {c.employment_type || '—'} · {c.salary || 'no salary'}{c.start_date ? ` · from ${c.start_date}` : ''}</option>)}
            </select>
          </div>
          <div>
            <span style={lbl}>{isFTType(form.employment_type) ? 'Monthly Salary' : 'Daily Rate'}</span>
            <input type="number" step="0.01" inputMode="decimal" style={{ ...inp, ...mono, textAlign: 'right' }} placeholder="0.00" value={form.rate} onChange={e => setF('rate', e.target.value)} />
          </div>
          <div>
            <span style={lbl}>Days Worked</span>
            <input type="number" step="0.5" inputMode="decimal" style={{ ...inp, ...mono, textAlign: 'right' }} placeholder={isFTType(form.employment_type) ? '10' : '0'} value={form.days_worked} onChange={e => setF('days_worked', e.target.value)} />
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
              <input type="number" step="0.01" inputMode="decimal" style={{ ...inp, ...mono, textAlign: 'right', ...(k === 'basic_pay' ? { background: form.basic_manual ? 'var(--gold-pale)' : 'var(--matcha-pale)' } : {}) }} placeholder="0.00" value={form[k]} onChange={e => setF(k, e.target.value)} />
              {k === 'basic_pay' && (
                computedBasic(form) ? (
                  form.basic_manual && r2(num(form.basic_pay)) !== computedBasic(form)
                    ? <div style={{ fontSize: 10, marginTop: 3, color: '#a06000' }}>Edited · <span onClick={() => setForm(prev => withBasic({ ...prev, basic_manual: false }))} style={{ color: 'var(--matcha-dark)', fontWeight: 700, cursor: 'pointer', textDecoration: 'underline' }}>↺ use {peso(computedBasic(form))}</span></div>
                    : <div style={{ fontSize: 10, marginTop: 3, color: 'var(--text-muted)' }}>{peso(r2(dailyFrom(form)))}/day × {num(form.days_worked)} day(s)</div>
                ) : <div style={{ fontSize: 10, marginTop: 3, color: 'var(--text-muted)' }}>Fill rate + days to auto-compute</div>
              )}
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
                      <td style={{ ...td, fontWeight: 600 }}>{staffName(p.staff_id)}<div style={{ fontSize: 9, color: 'var(--text-muted)', fontWeight: 400 }}>{[p.company, p.position, p.employment_type, num(p.days_worked) ? `${num(p.days_worked)} day(s)` : null].filter(Boolean).join(' · ')}</div></td>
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
