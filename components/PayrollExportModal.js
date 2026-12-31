'use client'
// Payroll Export panel (opened from the "📤 Export" button on the Payroll page).
//
// Exports SAVED payroll (payroll_runs) for any range of cutoffs, for all companies or just one:
//   • Excel (.xlsx) — a Summary sheet (totals per cutoff and per company), an "All Staff" sheet,
//     and one sheet per company, each with a TOTAL row.
//   • All payslips in one PDF — one page per payslip, same layout as "Download PDF".
//
// Net Pay always comes from payroll_runs.net_pay — the canonical figure the Staff Portal shows
// and the one that gets paid (see claude/staff-portal-payslip-net-pay-mismatch.md).
// Unsaved payroll (timesheet uploaded but not yet saved) is NOT included — save it first.
//
// ExcelJS loads from CDN on first use (same approach as jsPDF in lib/payslipPdf.js),
// so no npm install / package.json change is needed.

import React, { useState, useEffect, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { createClient } from '../lib/supabase'
import { CUTOFF_PERIODS } from '../lib/payroll'
import { buildPayslipRun, generatePayslipsBundlePDF } from '../lib/payslipPdf'

const COMPANIES = ['OH HEY THERE Corp.', 'OHT Cafe', 'OHT Advertising Services']
const NO_COMPANY = 'No company set'
// Never exported: system/shared logins (same as the 13th Month tab) and the owners, whose ₱0
// payslips are placeholders, not staff pay (Alex, 2026-12-08). Matched on first + last name.
const EXCLUDED_FROM_EXPORT = new Set(['test account', 'hr team', 'agnes alexsandria lalog', 'christine joie magalit'])
const isExcluded = st => EXCLUDED_FROM_EXPORT.has(`${st?.first_name || ''} ${st?.last_name || ''}`.trim().replace(/\s+/g, ' ').toLowerCase())
const SORTED_CUTOFFS = [...CUTOFF_PERIODS].sort((a, b) => a.start.localeCompare(b.start))
const peso = n => '₱' + (n || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const num = v => parseFloat(v) || 0
const r2 = n => Math.round((n + Number.EPSILON) * 100) / 100
const monthOf = c => c.end.slice(0, 7)   // a cutoff belongs to the month it ENDS in (Mar 31 – Apr 14 → April)
const MONTH_NAMES = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']
const monthLabel = ym => `${MONTH_NAMES[parseInt(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`

let _excelPromise = null
function loadExcelJS() {
  if (window.ExcelJS) return Promise.resolve(window.ExcelJS)
  if (_excelPromise) return _excelPromise
  _excelPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js'
    s.onload = () => resolve(window.ExcelJS)
    s.onerror = () => { _excelPromise = null; reject(new Error('Failed to load Excel library')) }
    document.head.appendChild(s)
  })
  return _excelPromise
}

// Role / type as they were during that cutoff (Employment History), like the Payroll page does.
function staffForCutoff(s, cutoff, empHistory) {
  if (!s) return {}
  const rows = (empHistory || []).filter(h => h.staff_id === s.id && h.start_date <= cutoff.end && (!h.end_date || h.end_date >= cutoff.start))
  if (!rows.length) return s
  const h = rows.sort((a, b) => b.start_date.localeCompare(a.start_date))[0]
  return { ...s, role: h.role || s.role, employment_type: h.employment_type || s.employment_type }
}

// One flat, export-ready row per payroll_runs record.
function toRow(run, empHistory) {
  const cutoff = CUTOFF_PERIODS.find(c => c.id === run.cutoff_id) || { id: run.cutoff_id, label: run.cutoff_label || String(run.cutoff_id), start: run.cutoff_start || '', end: run.cutoff_end || '' }
  const staff = staffForCutoff(run.staff || {}, cutoff, empHistory)
  const company = run.company || staff.company || NO_COMPANY
  const basic = num(run.gross), additional = num(run.additional_payment), holiday = num(run.holiday_pay), leave = num(run.leave_pay)
  const allowance = num(run.allowance), incentives = num(run.incentives), overtime = num(run.overtime)
  const refund = num(run.refund), thirteenth = num(run.thirteenth_month), serviceCharge = num(run.service_charge)
  const grossPay = r2(basic + additional + holiday + leave + allowance + incentives + overtime + refund + thirteenth + serviceCharge)
  const sss = num(run.sss), philhealth = num(run.philhealth), pagibig = num(run.pagibig), tax = num(run.tax)
  const late = num(run.late_deduction), undertime = num(run.undertime)
  const govDeductions = r2(sss + philhealth + pagibig + tax)
  const totalDeductions = r2(govDeductions + late + undertime)
  return {
    run, cutoff, staff, company,
    lastName: staff.last_name || '', firstName: staff.first_name || '',
    role: staff.role || '', type: staff.employment_type || 'Full-time',
    days: run.days_worked || 0, hours: num(run.paid_hours), lateMins: run.total_late_mins || 0,
    basic, additional, holiday, leave, allowance, incentives, overtime, refund, thirteenth, serviceCharge, grossPay,
    sss, philhealth, pagibig, tax, late, undertime, govDeductions, totalDeductions,
    netPay: run.net_pay != null ? num(run.net_pay) : r2(grossPay - totalDeductions),
    paid: !!run.paid,
  }
}

// ── Excel columns: [header, key, width, kind]  kind: 'money' | 'num' | 'text'
const COLUMNS = [
  ['Cutoff', 'cutoffLabel', 18, 'text'], ['Period Start', 'start', 12, 'text'], ['Period End', 'end', 12, 'text'],
  ['Last Name', 'lastName', 16, 'text'], ['First Name', 'firstName', 16, 'text'], ['Role', 'role', 24, 'text'],
  ['Type', 'type', 11, 'text'], ['Company', 'company', 24, 'text'],
  ['Days Worked', 'days', 8, 'num'], ['Paid Hours', 'hours', 8, 'num'], ['Late (mins)', 'lateMins', 8, 'num'],
  ['Basic', 'basic', 13, 'money'], ['Additional Payment (Extra Shifts)', 'additional', 13, 'money'], ['Holiday Pay', 'holiday', 12, 'money'], ['Paid Leave', 'leave', 12, 'money'],
  ['Allowance', 'allowance', 12, 'money'], ['Incentives', 'incentives', 12, 'money'], ['Overtime', 'overtime', 12, 'money'],
  ['Refund', 'refund', 12, 'money'], ['13th Month', 'thirteenth', 12, 'money'], ['Service Charge', 'serviceCharge', 12, 'money'],
  ['Gross Pay', 'grossPay', 14, 'money'],
  ['SSS', 'sss', 11, 'money'], ['PhilHealth', 'philhealth', 11, 'money'], ['Pag-IBIG', 'pagibig', 11, 'money'], ['Tax', 'tax', 11, 'money'],
  ['Late Deduction', 'late', 12, 'money'], ['Undertime', 'undertime', 12, 'money'], ['Total Deductions', 'totalDeductions', 14, 'money'],
  ['Net Pay', 'netPay', 14, 'money'], ['Paid?', 'paidLabel', 7, 'text'],
]
const MONEY_FMT = '"₱"#,##0.00'
const MATCHA = 'FF5B7F3A', CREAM = 'FFF6F1E7', ESPRESSO = 'FF3B2A1E'

function colLetter(i) { let s = ''; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26) } return s }

function styleHeader(row) {
  row.font = { bold: true, color: { argb: 'FFFFFFFF' } }
  row.alignment = { vertical: 'middle', wrapText: true }
  row.height = 32
  row.eachCell(c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: MATCHA } } })
}

function addDetailSheet(wb, name, rows) {
  const ws = wb.addWorksheet(name.slice(0, 31), { views: [{ state: 'frozen', ySplit: 1, xSplit: 5 }] })
  ws.columns = COLUMNS.map(([header, key, width]) => ({ header, key, width }))
  styleHeader(ws.getRow(1))
  rows.forEach(r => ws.addRow({ ...r, cutoffLabel: r.cutoff.label, start: r.cutoff.start, end: r.cutoff.end, paidLabel: r.paid ? 'Yes' : 'No' }))
  const first = 2, last = rows.length + 1
  const total = ws.addRow({ lastName: `TOTAL (${rows.length} payslip${rows.length === 1 ? '' : 's'})` })
  COLUMNS.forEach(([, key, , kind], i) => {
    if (kind === 'text') return
    const L = colLetter(i)
    const result = r2(rows.reduce((a, r) => a + (r[key] || 0), 0))
    total.getCell(i + 1).value = rows.length ? { formula: `SUM(${L}${first}:${L}${last})`, result } : 0
  })
  total.font = { bold: true }
  total.eachCell({ includeEmpty: true }, c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: CREAM } }; c.border = { top: { style: 'medium', color: { argb: ESPRESSO } } } })
  COLUMNS.forEach(([, , , kind], i) => { if (kind === 'money') ws.getColumn(i + 1).numFmt = MONEY_FMT })
  if (rows.length) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: last, column: COLUMNS.length } }
  return ws
}

function addSummarySheet(wb, rows, cutoffs, companies, title) {
  const ws = wb.addWorksheet('Summary')
  ws.getColumn(1).width = 26
  for (let i = 2; i <= 8; i++) ws.getColumn(i).width = 16
  ws.addRow(['OH HEY THERE — Payroll Export']).font = { bold: true, size: 14, color: { argb: ESPRESSO } }
  ws.addRow([title]).font = { italic: true, color: { argb: 'FF777777' } }
  ws.addRow([`Exported ${new Date().toLocaleString('en-PH')} · Net Pay = saved payroll (what staff see in their portal)`]).font = { size: 9, color: { argb: 'FF777777' } }
  ws.addRow([])

  const block = (heading, groups) => {
    if (!groups.length) return
    ws.addRow([heading]).font = { bold: true, size: 12, color: { argb: MATCHA } }
    const hdr = ws.addRow(['', 'Payslips', 'Gross Pay', "Gov't Deductions", 'Late + Undertime', 'Net Pay', 'Paid', 'Unpaid'])
    styleHeader(hdr); hdr.height = 20
    const startRow = hdr.number + 1
    groups.forEach(([label, list]) => {
      const sum = k => r2(list.reduce((a, r) => a + r[k], 0))
      const paid = r2(list.filter(r => r.paid).reduce((a, r) => a + r.netPay, 0))
      ws.addRow([label, list.length, sum('grossPay'), sum('govDeductions'), r2(sum('late') + sum('undertime')), sum('netPay'), paid, r2(sum('netPay') - paid)])
    })
    const endRow = ws.lastRow.number
    const all = groups.flatMap(([, l]) => l)
    const s = k => r2(all.reduce((a, r) => a + r[k], 0))
    const paidAll = r2(all.filter(r => r.paid).reduce((a, r) => a + r.netPay, 0))
    const results = [all.length, s('grossPay'), s('govDeductions'), r2(s('late') + s('undertime')), s('netPay'), paidAll, r2(s('netPay') - paidAll)]
    const t = ws.addRow(['TOTAL'])
    ;['B','C','D','E','F','G','H'].forEach((L, i) => {
      t.getCell(i + 2).value = { formula: `SUM(${L}${startRow}:${L}${endRow})`, result: results[i] }
    })
    t.font = { bold: true }
    t.eachCell({ includeEmpty: true }, c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: CREAM } } })
    for (let r = startRow; r <= t.number; r++) for (let c = 3; c <= 8; c++) ws.getRow(r).getCell(c).numFmt = MONEY_FMT
    ws.addRow([])
  }

  block('By cutoff', cutoffs.map(c => [`${c.label} (${c.start.slice(0, 4)})`, rows.filter(r => r.cutoff.id === c.id)]).filter(([, l]) => l.length))
  if (companies.length > 1) block('By company', companies.map(co => [co, rows.filter(r => r.company === co)]))
  return ws
}

export default function PayrollExportModal({ open, onClose, selectedCutoff, empHistory, onToast }) {
  const supabase = useMemo(() => createClient(), [])
  const [fromId, setFromId] = useState(selectedCutoff?.id)
  const [toId, setToId] = useState(selectedCutoff?.id)
  const [company, setCompany] = useState('all')
  const [runs, setRuns] = useState([])
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(null)   // 'xlsx' | 'pdf' | null
  const [error, setError] = useState(null)

  // Re-sync to the page's selected cutoff each time the panel opens
  useEffect(() => { if (open && selectedCutoff) { setFromId(selectedCutoff.id); setToId(selectedCutoff.id) } }, [open])

  const fromIdx = SORTED_CUTOFFS.findIndex(c => c.id === fromId)
  const toIdx = SORTED_CUTOFFS.findIndex(c => c.id === toId)
  const rangeCutoffs = useMemo(() => {
    if (fromIdx < 0 || toIdx < 0) return []
    const [a, b] = fromIdx <= toIdx ? [fromIdx, toIdx] : [toIdx, fromIdx]
    return SORTED_CUTOFFS.slice(a, b + 1)
  }, [fromIdx, toIdx])

  useEffect(() => {
    if (!open || !rangeCutoffs.length) return
    let cancelled = false
    ;(async () => {
      setLoading(true); setError(null)
      const { data, error } = await supabase.from('payroll_runs')
        .select('*, staff(*)')
        .in('cutoff_id', rangeCutoffs.map(c => c.id))
        .range(0, 9999)
      if (cancelled) return
      if (error) { setError(error.message); setRuns([]) } else setRuns(data || [])
      setLoading(false)
    })()
    return () => { cancelled = true }
  }, [open, rangeCutoffs])

  const allRows = useMemo(() => runs.filter(r => !isExcluded(r.staff)).map(r => toRow(r, empHistory)), [runs, empHistory])
  const rows = useMemo(() => {
    const order = new Map(SORTED_CUTOFFS.map((c, i) => [c.id, i]))
    return allRows
      .filter(r => company === 'all' || r.company === company)
      .sort((a, b) => (order.get(a.cutoff.id) ?? 0) - (order.get(b.cutoff.id) ?? 0) || a.company.localeCompare(b.company) || a.lastName.localeCompare(b.lastName) || a.firstName.localeCompare(b.firstName))
  }, [allRows, company])
  const companiesInRows = useMemo(() => {
    const present = new Set(rows.map(r => r.company))
    return [...COMPANIES, NO_COMPANY].filter(c => present.has(c)).concat([...present].filter(c => !COMPANIES.includes(c) && c !== NO_COMPANY))
  }, [rows])
  const cutoffsWithData = rangeCutoffs.filter(c => rows.some(r => r.cutoff.id === c.id))
  const totalNet = r2(rows.reduce((a, r) => a + r.netPay, 0))

  const rangeTitle = rangeCutoffs.length === 1
    ? `${rangeCutoffs[0].label} ${rangeCutoffs[0].end.slice(0, 4)}`
    : rangeCutoffs.length ? `${rangeCutoffs[0].label} ${rangeCutoffs[0].start.slice(0, 4)} → ${rangeCutoffs[rangeCutoffs.length - 1].label} ${rangeCutoffs[rangeCutoffs.length - 1].end.slice(0, 4)}` : ''
  const fileBase = () => {
    const a = rangeCutoffs[0], b = rangeCutoffs[rangeCutoffs.length - 1]
    const range = a.id === b.id ? `${a.start}_to_${a.end}` : `${a.start}_to_${b.end}`
    const co = company === 'all' ? 'All-Companies' : company
    return `OHT-Payroll_${range}_${co}`.replace(/[^a-zA-Z0-9_-]+/g, '-')
  }

  function setPreset(kind) {
    const cur = SORTED_CUTOFFS.find(c => c.id === (selectedCutoff?.id ?? fromId)) || SORTED_CUTOFFS[SORTED_CUTOFFS.length - 1]
    if (kind === 'cutoff') { setFromId(cur.id); setToId(cur.id) }
    if (kind === 'month') {
      const m = SORTED_CUTOFFS.filter(c => monthOf(c) === monthOf(cur))
      setFromId(m[0].id); setToId(m[m.length - 1].id)
    }
    if (kind === 'year') {
      const y = SORTED_CUTOFFS.filter(c => c.end.slice(0, 4) === cur.end.slice(0, 4) && c.start <= cur.start)
      setFromId(y[0].id); setToId(cur.id)
    }
  }

  async function downloadExcel() {
    if (!rows.length) return
    setBusy('xlsx')
    try {
      const ExcelJS = await loadExcelJS()
      const wb = new ExcelJS.Workbook()
      wb.creator = 'OHT Command Center'; wb.created = new Date()
      const title = `${rangeTitle} · ${company === 'all' ? 'All companies' : company}`
      addSummarySheet(wb, rows, cutoffsWithData, companiesInRows, title)
      if (companiesInRows.length > 1) addDetailSheet(wb, 'All Staff', rows)
      companiesInRows.forEach(co => addDetailSheet(wb, co.replace(/[\\/?*[\]:]/g, ''), rows.filter(r => r.company === co)))
      const buf = await wb.xlsx.writeBuffer()
      const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a'); a.href = url; a.download = `${fileBase()}.xlsx`; a.click()
      setTimeout(() => URL.revokeObjectURL(url), 2000)
      onToast && onToast('📊', `Excel exported — ${rows.length} payslips`)
    } catch (e) { onToast && onToast('❌', `Excel export failed: ${e.message}`) }
    setBusy(null)
  }

  async function downloadPdf() {
    if (!rows.length) return
    setBusy('pdf')
    try {
      const items = rows.map(r => {
        const run = buildPayslipRun({ saved: r.run, dailyRate: 0, absenceDays: 0, periodLabel: r.cutoff.label })
        run.netPay = r.netPay   // canonical saved Net Pay — matches the Staff Portal and what's paid
        return { staff: r.staff, run, periodStart: r.cutoff.start, periodEnd: r.cutoff.end, company: r.company === NO_COMPANY ? '' : r.company }
      })
      await generatePayslipsBundlePDF(items, `${fileBase()}_Payslips.pdf`)
      onToast && onToast('🧾', `${items.length} payslips saved to one PDF`)
    } catch (e) { onToast && onToast('❌', `PDF export failed: ${e.message}`) }
    setBusy(null)
  }

  if (!open || typeof document === 'undefined') return null

  const sel = { width: '100%', border: '1px solid var(--border)', borderRadius: 8, padding: '8px 10px', fontSize: 12, fontFamily: "'DM Sans',sans-serif", background: 'var(--white)', color: 'var(--text-primary)', outline: 'none' }
  const lbl = { fontSize: 9, fontWeight: 700, letterSpacing: 1.5, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 5, display: 'block' }
  const chip = { background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, padding: '4px 11px', fontSize: 11, fontWeight: 600, cursor: 'pointer', color: 'var(--text-primary)', fontFamily: "'DM Sans',sans-serif" }
  const bigBtn = (primary, disabled) => ({ flex: 1, background: primary ? 'var(--matcha)' : 'var(--white)', color: primary ? 'white' : 'var(--matcha-dark)', border: primary ? 'none' : '1px solid var(--matcha)', borderRadius: 9, padding: '11px 12px', fontSize: 12, fontWeight: 700, cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.5 : 1, fontFamily: "'DM Sans',sans-serif" })
  const cutoffOption = c => <option key={c.id} value={c.id}>{c.label} · {c.end.slice(0, 4)}</option>
  const disabled = loading || !!busy || !rows.length

  return createPortal(
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(30,20,10,0.45)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div onClick={e => e.stopPropagation()} style={{ background: 'var(--white)', borderRadius: 14, width: '100%', maxWidth: 520, maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 20px 60px rgba(0,0,0,0.25)' }}>
        <div style={{ background: 'var(--espresso)', padding: '14px 18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderRadius: '14px 14px 0 0' }}>
          <div>
            <div style={{ color: 'var(--cream)', fontWeight: 700, fontSize: 14 }}>📤 Export Payroll</div>
            <div style={{ color: 'var(--matcha-light)', fontSize: 10, marginTop: 2 }}>Saved payroll only — save a newly uploaded timesheet first</div>
          </div>
          <button onClick={onClose} style={{ background: 'transparent', border: 'none', color: 'var(--cream)', fontSize: 18, cursor: 'pointer' }}>✕</button>
        </div>

        <div style={{ padding: 18 }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
            <button style={chip} onClick={() => setPreset('cutoff')}>This cutoff</button>
            <button style={chip} onClick={() => setPreset('month')}>Whole month</button>
            <button style={chip} onClick={() => setPreset('year')}>Year to date</button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 12 }}>
            <div><span style={lbl}>From cutoff</span>
              <select style={sel} value={fromId} onChange={e => setFromId(parseInt(e.target.value))}>{SORTED_CUTOFFS.map(cutoffOption)}</select></div>
            <div><span style={lbl}>To cutoff</span>
              <select style={sel} value={toId} onChange={e => setToId(parseInt(e.target.value))}>{SORTED_CUTOFFS.map(cutoffOption)}</select></div>
          </div>

          <div style={{ marginBottom: 14 }}><span style={lbl}>Company</span>
            <select style={sel} value={company} onChange={e => setCompany(e.target.value)}>
              <option value="all">All companies (separate sheet for each)</option>
              {COMPANIES.map(c => <option key={c} value={c}>{c}</option>)}
            </select></div>

          <div style={{ background: 'var(--matcha-pale)', border: '1px solid var(--matcha)', borderRadius: 10, padding: '11px 14px', marginBottom: 14, fontSize: 12, color: 'var(--matcha-dark)' }}>
            {loading ? 'Loading saved payroll…'
              : error ? <span style={{ color: '#c0392b' }}>Couldn't load payroll: {error}</span>
              : rows.length === 0 ? <span style={{ color: '#a06000' }}>No saved payroll for this selection.</span>
              : <>
                  <div style={{ fontWeight: 700 }}>{rows.length} payslip{rows.length === 1 ? '' : 's'} · {cutoffsWithData.length} cutoff{cutoffsWithData.length === 1 ? '' : 's'} · Net {peso(totalNet)}</div>
                  {companiesInRows.length > 1 && <div style={{ fontSize: 10, marginTop: 4, color: 'var(--text-muted)' }}>
                    {companiesInRows.map(co => `${co}: ${peso(r2(rows.filter(r => r.company === co).reduce((a, r) => a + r.netPay, 0)))}`).join(' · ')}
                  </div>}
                  {rangeCutoffs.length > cutoffsWithData.length && <div style={{ fontSize: 10, marginTop: 4, color: '#a06000' }}>
                    Not saved yet: {rangeCutoffs.filter(c => !cutoffsWithData.includes(c)).map(c => c.label).join(', ')}
                  </div>}
                </>}
          </div>

          <div style={{ display: 'flex', gap: 10 }}>
            <button style={bigBtn(true, disabled)} disabled={disabled} onClick={downloadExcel}>{busy === 'xlsx' ? 'Building…' : '📊 Download Excel'}</button>
            <button style={bigBtn(false, disabled)} disabled={disabled} onClick={downloadPdf}>{busy === 'pdf' ? `Building ${rows.length} pages…` : '🧾 All Payslips (PDF)'}</button>
          </div>
          <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 10, lineHeight: 1.5 }}>
            Test Account, HR Team, Agnes Alexsandria and Christine Joie are left out.
            Excel has a Summary sheet (by cutoff and by company), plus a sheet per company with a TOTAL row.
            The PDF has one payslip per page, grouped by cutoff, then company, then name.
          </div>
        </div>
      </div>
    </div>,
    document.body
  )
}
