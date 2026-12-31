// ─── Paid leave (VL / EL / SL) ─────────────────────────────────────────────
// Rules (Alex, 2026-12-31):
//   • Full-time only. 5 VL and 5 SL credits per calendar year.
//   • Emergency Leave (EL) uses the VL credits.
//   • Only approved VL (Paid), EL (Paid) and SL (Paid) are paid. Unavailable and the
//     unpaid leave types never are.
//   • Each paid leave day adds one day's pay ON TOP of Basic, even when the person already
//     has 10 paid shifts in the cutoff.
// Credits are used in date order. A date is counted once even if two requests cover it, and
// regular holidays inside a leave are skipped (already paid 100% as a holiday).
import { LEAVE_ENTITLEMENT, getHoliday, round2 } from './payroll'

// Paid leave is computed for cutoffs starting on/after this date (first November 2026 cutoff).
export const LEAVE_PAY_EFFECTIVE_FROM = '2026-10-31'

// leave_type saved by the Leave form -> short label + which credits it uses
export const PAID_LEAVE_TYPES = {
  vacation_paid:  { short: 'VL', credit: 'vacation' },
  emergency_paid: { short: 'EL', credit: 'vacation' },
  sick_paid:      { short: 'SL', credit: 'sick' },
}

function datesBetween(from, to) {
  const out = []
  if (!from) return out
  const end = Date.parse((to || from) + 'T00:00:00Z')
  for (let t = Date.parse(from + 'T00:00:00Z'); t <= end; t += 86400000) out.push(new Date(t).toISOString().slice(0, 10))
  return out
}

// Every approved paid-leave day for one person, in date order, marked covered (within the
// year's credits) or not. `workedDates` (Set of ISO dates) are skipped: a day they worked is
// already paid as a shift and doesn't use a credit.
export function leaveDaysFor(staffId, approvedLeaves, workedDates = new Set()) {
  const byDate = {}
  ;(approvedLeaves || []).forEach(l => {
    if (l.staff_id !== staffId || !PAID_LEAVE_TYPES[l.leave_type]) return
    datesBetween(l.date_from, l.date_to).forEach(d => {
      if (byDate[d] || workedDates.has(d) || getHoliday(d)?.type === 'regular') return
      byDate[d] = l.leave_type
    })
  })
  const used = {}
  return Object.keys(byDate).sort().map(date => {
    const { short, credit } = PAID_LEAVE_TYPES[byDate[date]]
    const key = `${date.slice(0, 4)}-${credit}`
    const covered = (used[key] || 0) < LEAVE_ENTITLEMENT[credit]
    if (covered) used[key] = (used[key] || 0) + 1
    return { date, type: short, credit, covered }
  })
}

// Credits used in a year: { vacation: n, sick: n } (never above the entitlement)
export function leaveCreditsUsed(staffId, approvedLeaves, year) {
  const days = leaveDaysFor(staffId, approvedLeaves).filter(d => d.covered && d.date.startsWith(String(year)))
  return { vacation: days.filter(d => d.credit === 'vacation').length, sick: days.filter(d => d.credit === 'sick').length }
}

// Paid leave for one person in one cutoff: { pay, details: [{date,type,amount}], over: [{date,type}] }
export function computeLeavePay(staff, approvedLeaves, cutoff, workedDates, dailyRate) {
  const none = { pay: 0, details: [], over: [] }
  if ((staff.employment_type || 'Full-time') !== 'Full-time' || !cutoff || cutoff.start < LEAVE_PAY_EFFECTIVE_FROM) return none
  const inCutoff = leaveDaysFor(staff.id, approvedLeaves, workedDates).filter(d => d.date >= cutoff.start && d.date <= cutoff.end)
  const amount = round2(dailyRate || 0)
  const details = amount > 0 ? inCutoff.filter(d => d.covered).map(d => ({ date: d.date, type: d.type, amount })) : []
  return { pay: round2(amount * details.length), details, over: inCutoff.filter(d => !d.covered).map(d => ({ date: d.date, type: d.type })) }
}

// "VL Dec 6, Dec 13"
export function leaveSummary(details) {
  const groups = {}
  ;(details || []).forEach(d => { (groups[d.type] = groups[d.type] || []).push(new Date(d.date + 'T00:00:00').toLocaleDateString('en-PH', { month: 'short', day: 'numeric' })) })
  return Object.entries(groups).map(([t, ds]) => `${t} ${ds.join(', ')}`).join(' · ')
}
