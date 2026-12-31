// ─── Oh Hey There Payroll Engine ───────────────────────────────────────────

// Round to the nearest centavo (2 decimal places) instead of the nearest whole peso —
// used everywhere money is computed so payslips show real cents, not just whole pesos.
export const round2 = n => Math.round((n + Number.EPSILON) * 100) / 100

export const EMPLOYMENT_TYPES = ['Full-time', 'Part-time', 'Freelancer', 'Contract']

// "Contract" staff (an older OHT arrangement) are paid by the hour for the hours they actually
// worked (paid hours = clocked time minus the 1-hour break, max 8/shift). No late deduction —
// arriving late already means fewer paid hours. Per-person rate can come from Employment History.
export const CONTRACT_HOURLY_RATE = 70

// Cutoffs ending on/before this date were run before the Scheduling module was used, so there's
// no published roster to count "required days" from. Full-time pay for those cutoffs uses the
// standard FULL_TIME_SHIFTS_PER_CUTOFF instead of paying ₱0 for "no published schedule".
export const PRE_SCHEDULE_CUTOFF_END = '2026-05-30'   // first published roster is 2026-06-01

// Base rates by employment type + role (fallback defaults)
// These are overridden by rates saved in Settings → Payroll → Rate Cards
export const RATES = {
  'Full-time': {
    'Senior Barista':                { monthly: 17000 },
    'R&D Specialist':                { monthly: 23000 },
    'Executive Chef':                { monthly: 17000 },
    'Junior Barista - Milk Station': { monthly: 14000 },
    'Junior Barista - Cashier':      { monthly: 14000 },
    'Sous Chef':                     { monthly: 15000 },
  },
  'Part-time': {
    'Senior Barista':                { daily: 850 },
    'R&D Specialist':                { daily: 1150 },
    'Executive Chef':                { daily: 850 },
    'Junior Barista - Milk Station': { daily: 700 },
    'Junior Barista - Cashier':      { daily: 700 },
    'Sous Chef':                     { daily: 700 },
    'Kitchen Staff':                 { daily: 700 },
  },
  'Freelancer': {
    'Cafe Supervisor':               { daily: 1150 },
    'Cafe Operations Support':       { daily: 700  },
    'R&D Specialist':                { daily: 1150 },                                      
    'Senior Barista':                { daily: 850  },
    'Executive Chef':                { daily: 850  },
    'Junior Barista - Milk Station': { daily: 700  },
    'Junior Barista - Cashier':      { daily: 700  },
    'Sous Chef':                     { daily: 700  },
    'Kitchen Staff':                 { daily: 700  },
  },
}

// Payroll cutoff periods for the year
export const CUTOFF_PERIODS = [
  // Jan–Mar 2026 cutoffs (added 2026-11-30 so pre-April payroll can be uploaded).
  // Ids 101–106 so they never clash with the existing ids 1–18 already saved in payroll_runs.
  { id: 101, label: 'Dec 31 – Jan 14', start: '2025-12-31', end: '2026-01-14' },
  { id: 102, label: 'Jan 15 – Jan 30', start: '2026-01-15', end: '2026-01-30' },
  { id: 103, label: 'Jan 31 – Feb 14', start: '2026-01-31', end: '2026-02-14' },
  { id: 104, label: 'Feb 15 – Feb 28', start: '2026-02-15', end: '2026-02-28' },
  { id: 105, label: 'Mar 1 – Mar 14',  start: '2026-03-01', end: '2026-03-14' },
  { id: 106, label: 'Mar 15 – Mar 30', start: '2026-03-15', end: '2026-03-30' },
  { id: 1,  label: 'Mar 31 – Apr 14', start: '2026-03-31', end: '2026-04-14' },
  { id: 2,  label: 'Apr 15 – Apr 30', start: '2026-04-15', end: '2026-04-30' },
  { id: 3,  label: 'May 1 – May 14',  start: '2026-05-01', end: '2026-05-14' },
  { id: 4,  label: 'May 15 – May 30', start: '2026-05-15', end: '2026-05-30' },
  { id: 5,  label: 'May 31 – Jun 14', start: '2026-05-31', end: '2026-06-14' },
  { id: 6,  label: 'Jun 15 – Jun 29', start: '2026-06-15', end: '2026-06-29' },
  { id: 7,  label: 'Jun 30 – Jul 14', start: '2026-06-30', end: '2026-07-14' },
  { id: 8,  label: 'Jul 15 – Jul 30', start: '2026-07-15', end: '2026-07-30' },
  { id: 9,  label: 'Jul 31 – Aug 14', start: '2026-07-31', end: '2026-08-14' },
  { id: 10, label: 'Aug 15 – Aug 30', start: '2026-08-15', end: '2026-08-30' },
  { id: 11, label: 'Aug 31 – Sep 14', start: '2026-08-31', end: '2026-09-14' },
  { id: 12, label: 'Sep 15 – Sep 29', start: '2026-09-15', end: '2026-09-29' },
  { id: 13, label: 'Sep 30 – Oct 14', start: '2026-09-30', end: '2026-10-14' },
  { id: 14, label: 'Oct 15 – Oct 30', start: '2026-10-15', end: '2026-10-30' },
  { id: 15, label: 'Oct 31 – Nov 14', start: '2026-10-31', end: '2026-11-14' },
  { id: 16, label: 'Nov 15 – Nov 29', start: '2026-11-15', end: '2026-11-29' },
  { id: 17, label: 'Nov 30 – Dec 14', start: '2026-11-30', end: '2026-12-14' },
  { id: 18, label: 'Dec 15 – Dec 30', start: '2026-12-15', end: '2026-12-30' },
  // 2027 cutoffs (same pattern as 2026). Ids continue from 18: the Staff Portal finds the previous cutoff with id - 1.
  { id: 19, label: 'Dec 31, 2026 – Jan 14, 2027', start: '2026-12-31', end: '2027-01-14' },
  { id: 20, label: 'Jan 15 – Jan 30, 2027', start: '2027-01-15', end: '2027-01-30' },
  { id: 21, label: 'Jan 31 – Feb 14, 2027', start: '2027-01-31', end: '2027-02-14' },
  { id: 22, label: 'Feb 15 – Feb 28, 2027', start: '2027-02-15', end: '2027-02-28' },
  { id: 23, label: 'Mar 1 – Mar 14, 2027', start: '2027-03-01', end: '2027-03-14' },
  { id: 24, label: 'Mar 15 – Mar 30, 2027', start: '2027-03-15', end: '2027-03-30' },
  { id: 25, label: 'Mar 31 – Apr 14, 2027', start: '2027-03-31', end: '2027-04-14' },
  { id: 26, label: 'Apr 15 – Apr 30, 2027', start: '2027-04-15', end: '2027-04-30' },
  { id: 27, label: 'May 1 – May 14, 2027', start: '2027-05-01', end: '2027-05-14' },
  { id: 28, label: 'May 15 – May 30, 2027', start: '2027-05-15', end: '2027-05-30' },
  { id: 29, label: 'May 31 – Jun 14, 2027', start: '2027-05-31', end: '2027-06-14' },
  { id: 30, label: 'Jun 15 – Jun 29, 2027', start: '2027-06-15', end: '2027-06-29' },
  { id: 31, label: 'Jun 30 – Jul 14, 2027', start: '2027-06-30', end: '2027-07-14' },
  { id: 32, label: 'Jul 15 – Jul 30, 2027', start: '2027-07-15', end: '2027-07-30' },
  { id: 33, label: 'Jul 31 – Aug 14, 2027', start: '2027-07-31', end: '2027-08-14' },
  { id: 34, label: 'Aug 15 – Aug 30, 2027', start: '2027-08-15', end: '2027-08-30' },
  { id: 35, label: 'Aug 31 – Sep 14, 2027', start: '2027-08-31', end: '2027-09-14' },
  { id: 36, label: 'Sep 15 – Sep 29, 2027', start: '2027-09-15', end: '2027-09-29' },
  { id: 37, label: 'Sep 30 – Oct 14, 2027', start: '2027-09-30', end: '2027-10-14' },
  { id: 38, label: 'Oct 15 – Oct 30, 2027', start: '2027-10-15', end: '2027-10-30' },
  { id: 39, label: 'Oct 31 – Nov 14, 2027', start: '2027-10-31', end: '2027-11-14' },
  { id: 40, label: 'Nov 15 – Nov 29, 2027', start: '2027-11-15', end: '2027-11-29' },
  { id: 41, label: 'Nov 30 – Dec 14, 2027', start: '2027-11-30', end: '2027-12-14' },
  { id: 42, label: 'Dec 15 – Dec 30, 2027', start: '2027-12-15', end: '2027-12-30' },
]

export function getCurrentCutoff() {
  const today = new Date().toISOString().split('T')[0]
  return CUTOFF_PERIODS.find(p => today >= p.start && today <= p.end) || CUTOFF_PERIODS.find(p => p.id === 4)
}

// Max paid hours per shift (8 paid + 1 unpaid break = 9 total, cap at 8 paid)
export const MAX_PAID_HOURS_PER_SHIFT = 8
export const SHIFT_START = '06:30' // earliest shift start

// Full-time Basic pay is capped at 10 shifts per cutoff (20/month across two cutoffs).
// Any shifts worked beyond that in the same cutoff are still paid — at the same per-day
// rate — but broken out as "Additional Payment" on the payslip instead of being folded
// into Basic, so overtime/extra-shift pay for full-timers is always visible as its own line.
export const FULL_TIME_SHIFTS_PER_CUTOFF = 10

// ── 2026 PHILIPPINE HOLIDAYS (Proclamation No. 1006, s. 2025) ──────────────
// type: 'regular'         → Regular Holiday
//       'special'         → Special (Non-Working) Day
//       'special_working' → Special Working Day (paid like an ordinary day — listed for reference only)
// Eid'l Fitr / Eid'l Adha dates are set by separate proclamations each year — the dates below are
// the expected ones. To add a 2027 list (or a surprise holiday declared by Malacañang), just add
// rows here in the same format.
export const PH_HOLIDAYS = [
  { date: '2026-01-01', name: "New Year's Day",                          type: 'regular' },
  { date: '2026-02-17', name: 'Chinese New Year',                        type: 'special' },
  { date: '2026-02-25', name: 'EDSA People Power Revolution Anniversary', type: 'special_working' },
  { date: '2026-03-20', name: "Eid'l Fitr",                              type: 'regular' },
  { date: '2026-04-02', name: 'Maundy Thursday',                         type: 'regular' },
  { date: '2026-04-03', name: 'Good Friday',                             type: 'regular' },
  { date: '2026-04-04', name: 'Black Saturday',                          type: 'special' },
  { date: '2026-04-09', name: 'Araw ng Kagitingan',                      type: 'regular' },
  { date: '2026-05-01', name: 'Labor Day',                               type: 'regular' },
  { date: '2026-05-27', name: "Eid'l Adha",                              type: 'regular' },
  { date: '2026-06-12', name: 'Independence Day',                        type: 'regular' },
  { date: '2026-08-21', name: 'Ninoy Aquino Day',                        type: 'special' },
  { date: '2026-08-31', name: 'National Heroes Day',                     type: 'regular' },
  { date: '2026-11-01', name: "All Saints' Day",                         type: 'special' },
  { date: '2026-11-02', name: "All Souls' Day",                          type: 'special' },
  { date: '2026-11-30', name: 'Bonifacio Day',                           type: 'regular' },
  { date: '2026-12-08', name: 'Feast of the Immaculate Conception',      type: 'special' },
  { date: '2026-12-24', name: 'Christmas Eve',                           type: 'special' },
  { date: '2026-12-25', name: 'Christmas Day',                           type: 'regular' },
  { date: '2026-12-30', name: 'Rizal Day',                               type: 'regular' },
  { date: '2026-12-31', name: 'Last Day of the Year',                    type: 'special' },
]

// Holiday pay only applies to holidays on/after this date — starts with the Oct 31 – Nov 14, 2026
// cutoff so All Saints' Day (Nov 1) and All Souls' Day (Nov 2) are covered. Earlier cutoffs
// are left exactly as they were.
export const HOLIDAY_PAY_EFFECTIVE_FROM = '2026-10-31'

// DOLE holiday pay rules for FULL-TIME staff (multipliers of the daily rate):
//   Regular Holiday, not worked → 100% (fills 1 of the 10 Basic shifts for the cutoff)
//   Regular Holiday, worked     → 200% = 100% Basic for the shift + 100% Holiday Pay premium
//   Special Day, not worked     → no work, no pay
//   Special Day, worked         → 130% = 100% Basic for the shift + 30% Holiday Pay premium
//   Special Working Day         → ordinary day, no premium
export const HOLIDAY_PREMIUM = { regular: 1.0, special: 0.30 }

// Holidays (that count for pay) falling inside a cutoff, honoring HOLIDAY_PAY_EFFECTIVE_FROM.
// ── Live holiday list ──
// PH_HOLIDAYS above is only the FALLBACK. The payroll page loads the `holidays` table
// (managed in the Holidays module at /holidays) and calls setHolidayList() so adding or
// editing a holiday there flows into holiday pay and holiday OT rates automatically.
// 'company' (OHT Event / Closure) rows never affect pay.
let ACTIVE_HOLIDAYS = PH_HOLIDAYS
export function setHolidayList(list) {
  ACTIVE_HOLIDAYS = (Array.isArray(list) && list.length)
    ? list.map(h => ({ date: String(h.date).slice(0, 10), name: h.name, type: h.type }))
    : PH_HOLIDAYS
}
export function getHolidayList() { return ACTIVE_HOLIDAYS }

export function getHolidaysInCutoff(cutoff) {
  if (!cutoff || !cutoff.start || !cutoff.end) return []
  const from = cutoff.start > HOLIDAY_PAY_EFFECTIVE_FROM ? cutoff.start : HOLIDAY_PAY_EFFECTIVE_FROM
  return ACTIVE_HOLIDAYS.filter(h => h.date >= from && h.date <= cutoff.end && (h.type === 'regular' || h.type === 'special'))
}

export function getHoliday(isoDate) {
  return ACTIVE_HOLIDAYS.find(h => h.date === isoDate && h.type !== 'company') || null
}

// Overtime worked ON a holiday (DOLE Labor Advisory No. 18, s. 2026 — and the same rule every year):
//   Special Day:     hourly rate × 130% × 130% = 169% per OT hour
//   Regular Holiday: hourly rate × 200% × 130% = 260% per OT hour
// Ordinary days return 1 (OHT's existing overtime rate is left unchanged).
// Rest-day holiday rates (150% / 260% base) aren't applied — the engine doesn't track rest days.
export const HOLIDAY_OT_MULTIPLIER = { regular: 2.0 * 1.3, special: 1.3 * 1.3 }
export function getHolidayOvertimeMultiplier(isoDate) {
  if (!isoDate || isoDate < HOLIDAY_PAY_EFFECTIVE_FROM) return 1
  const h = getHoliday(isoDate)
  return (h && HOLIDAY_OT_MULTIPLIER[h.type]) || 1
}

// Cap raw hours to 8 paid (remove 1hr unpaid break, cap overnight errors at 9hrs)
export function capShiftHours(rawHours) {
  if (rawHours > 9) return MAX_PAID_HOURS_PER_SHIFT // overnight/error — cap at 8
  if (rawHours <= 0) return 0
  return Math.max(0, rawHours - 1) // subtract 1hr unpaid break
}

export function getBaseRate(employment_type, role, overrideRates = null) {
  const source = overrideRates || RATES
  let entry = source[employment_type]?.[role]
  // Older records just say "Junior Barista" — both Junior Barista stations share one rate
  if (!entry && role === 'Junior Barista') entry = source[employment_type]?.['Junior Barista - Milk Station'] || source[employment_type]?.['Junior Barista - Cashier']
  if (!entry) return null
  // Settings saves as { type:'monthly'|'daily', amount:N } — normalize to legacy shape
  if (entry.type === 'monthly') return { monthly: entry.amount }
  if (entry.type === 'daily')   return { daily: entry.amount }
  if (entry.monthly != null) return { monthly: entry.monthly }
  if (entry.daily != null) return { daily: entry.daily }
  // Saved rate is missing its type tag — happens when a role's rate was typed in
  // before that role had a default entry to inherit "monthly" vs "daily" from, so it
  // got saved as bare { amount }. Infer instead of silently paying ₱0: Full-time is
  // always a monthly salary, Part-time/Freelancer are always a daily rate.
  if (entry.amount != null) {
    return employment_type === 'Full-time' ? { monthly: entry.amount } : { daily: entry.amount }
  }
  return entry
}

export function getDailyRate(employment_type, role, overrideRates = null) {
  const rate = getBaseRate(employment_type, role, overrideRates)
  if (!rate) return 0
  if (rate.daily) return rate.daily
  if (rate.monthly) return Math.round(rate.monthly / 20)
  return 0
}

export function getHourlyRate(employment_type, role, overrideRates = null) {
  return getDailyRate(employment_type, role, overrideRates) / MAX_PAID_HOURS_PER_SHIFT
}

export function getMinuteRate(employment_type, role, overrideRates = null) {
  return getHourlyRate(employment_type, role, overrideRates) / 60
}

// Actual shift start times (minutes after midnight), matching the Scheduling module's
// shift definitions (AM 6:30AM–3:30PM, OPS 8:00AM–5:00PM, MID 11AM–8PM, PM 2PM–11PM).
export const SHIFT_TYPE_STARTS = {
  am:  6 * 60 + 30, // 06:30
  ops: 8 * 60,      // 08:00
  mid: 11 * 60,     // 11:00
  pm:  14 * 60,     // 14:00
}

// Late detection.
//
// When the employee's actual scheduled shift for this date is known (pass `shiftType`,
// one of 'am'|'ops'|'mid'|'pm' from the Scheduling module), lateness is computed against
// THAT shift's real start time. This matters for anyone who covers more than one shift
// type across a cutoff — e.g. Cafe Support staff who work both AM (6:30) and OPS (8:00)
// shifts: guessing the shift from the clock-in time alone can't tell an on-time OPS
// arrival at 08:05 apart from someone 95 minutes late for an AM shift. Only the actual
// roster assignment can, so callers with schedule data should always pass it.
//
// Without a shiftType (no published schedule match for that date), fall back to guessing
// the shift from the clock-in time band itself — best-effort only, and the reason a
// mismatched OPS clock-in used to get flagged as wildly late against the AM 06:30 start.
export function getLateMinutes(timeInStr, shiftType = null) {
  if (!timeInStr) return 0
  const parts = timeInStr.trim().split(' ')
  if (parts.length < 3) return 0
  const timePart = parts[2] // HH:MM
  const [h, m] = timePart.split(':').map(Number)
  const totalMins = h * 60 + m

  if (shiftType === 'excused') return 0 // admin excused the lateness for this one shift (shift_type 'excused' on the approved timesheet adjustment)
  if (shiftType && SHIFT_TYPE_STARTS[shiftType] != null) {
    return Math.max(0, totalMins - SHIFT_TYPE_STARTS[shiftType])
  }

  // ── Fallback: guess the shift from the clock-in time band (no schedule match) ──
  const shiftStartMins = SHIFT_TYPE_STARTS.am   // 06:30
  const midShiftStart  = SHIFT_TYPE_STARTS.mid  // 11:00
  const pmShiftStart   = 13 * 60                 // 13:00 — legacy guess boundary, not a real shift start

  // PM shift (13:00+) — not an AM shift, no late vs 06:30
  if (totalMins >= pmShiftStart) return 0
  // MID shift (11:00–13:00) — late vs 11:00
  if (totalMins >= midShiftStart) return Math.max(0, totalMins - midShiftStart)
  // AM shift (06:30–11:00) — late vs 06:30, no cap: deduction = actual minutes late × pay-per-minute
  return Math.max(0, totalMins - shiftStartMins)
}

// Recompute lateMinutes for a staff member's parsed shifts using their ACTUAL scheduled
// shift_type per calendar date (from the Scheduling module's `schedules` rows), when a
// published schedule entry exists for that date. Shifts with no schedule match are left
// exactly as parsed (band-guessed) — this only replaces guesses we can now verify.
export function applyScheduleToLateMinutes(shifts, staffId, schedules) {
  if (!shifts || !shifts.length || !schedules || !schedules.length) return shifts || []
  const shiftTypeByDate = {} // ISO date -> shift_type, for this staff member only
  schedules.forEach(s => {
    if (s.staff_id !== staffId) return
    shiftTypeByDate[s.shift_date] = s.shift_type
  })
  return shifts.map(shift => {
    const [mm, dd, yyyy] = (shift.date || '').split('/')
    if (!mm || !dd || !yyyy) return shift
    const iso = `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`
    const shiftType = shiftTypeByDate[iso]
    if (!shiftType) return shift
    return { ...shift, lateMinutes: getLateMinutes(shift.timeIn, shiftType) }
  })
}

// StoreHub has exported timesheet times in two formats:
//   legacy: "10/15/2026 Thursday 6:27"   (MM/DD/YYYY Weekday H:MM)
//   newer:  "2026-10-15 06:27"           (YYYY-MM-DD HH:MM)  — seen from Oct 2026
// Everything downstream (cutoff filtering, late detection, absences, saved uploads)
// expects the legacy shape, so normalize the newer one into it at parse time.
export function normalizeStoreHubDateTime(str) {
  if (!str) return str
  const m = str.trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})/)
  if (!m) return str.trim()
  const [, yyyy, mo, dd, hh, mi] = m
  const date = `${mo.padStart(2, '0')}/${dd.padStart(2, '0')}/${yyyy}`
  return `${date} ${getWeekdayName(date)} ${parseInt(hh, 10)}:${mi}`
}

// ── UTAK (old POS, used before StoreHub) timesheet support ───────────────────
// UTAK "Staff Details" export columns:
//   Staff, In Date, In Time, Out Date, Out time, Total Duration Hours, Total Duration Mins,
//   Break In Date, Break In Time, Break Out Date, Break Out time, Total Break Duration Hours/Mins
// e.g.  Andrea,2026-01-10,6:38 AM,2026-01-10,3:42 PM,9,4,,,,,,
// UTAK only gives ONE name per person (usually their nickname), so rows are matched to staff
// afterwards with resolveUtakNames(). Shifts are converted into the exact same shape StoreHub
// rows produce, so everything downstream (cutoffs, lates, capping, absences) works unchanged.
function splitCSVLine(line) {
  const out = []; let cur = '', q = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"') { if (q && line[i + 1] === '"') { cur += '"'; i++ } else q = !q }
    else if (ch === ',' && !q) { out.push(cur); cur = '' }
    else cur += ch
  }
  out.push(cur)
  return out.map(c => c.trim())
}

export function isUtakTimesheet(csvText) {
  const first = (csvText || '').replace(/^\uFEFF/, '').split('\n')[0] || ''
  const h = splitCSVLine(first).map(x => x.toLowerCase())
  return h.includes('staff') && h.includes('in date') && h.includes('in time')
}

// "2026-01-10" + "1:37 PM"  ->  "01/10/2026 Saturday 13:37"  (the StoreHub legacy shape)
function utakToLegacyDateTime(isoDate, time12) {
  const d = (isoDate || '').trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/) || (isoDate || '').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
  const t = (time12 || '').trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp][Mm])?$/)
  if (!d || !t) return null
  let yyyy, mo, dd
  if (d[1].length === 4) { [, yyyy, mo, dd] = d } else { [, mo, dd, yyyy] = d }
  let hh = parseInt(t[1], 10)
  const ap = (t[3] || '').toUpperCase()
  if (ap === 'PM' && hh < 12) hh += 12
  if (ap === 'AM' && hh === 12) hh = 0
  const date = `${String(mo).padStart(2, '0')}/${String(dd).padStart(2, '0')}/${yyyy}`
  return `${date} ${getWeekdayName(date)} ${hh}:${t[2]}`
}

export function parseUtakTimesheetCSV(csvText) {
  const lines = csvText.replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim())
  const header = splitCSVLine(lines[0] || '').map(h => h.toLowerCase())
  const col = name => header.indexOf(name)
  const C = {
    staff: col('staff'), inDate: col('in date'), inTime: col('in time'),
    outDate: col('out date'), outTime: col('out time'),
    durH: col('total duration hours'), durM: col('total duration mins'),
    late: col('late'),   // UTAK's own late figure, in HOURS (e.g. 0.42) — used instead of guessing the shift
  }
  const employees = {}
  const seen = new Set()   // exact duplicate rows (same person, same in/out) are counted once
  for (let i = 1; i < lines.length; i++) {
    const c = splitCSVLine(lines[i])
    const name = (c[C.staff] || '').trim()
    if (!name) continue
    const key = `utak_${name.toLowerCase()}`
    if (!employees[key]) employees[key] = { lastName: '', firstName: name, email: '', utakName: name, source: 'utak', totalHours: 0, shifts: [], utakNotes: [] }
    const sig = [name.toLowerCase(), c[C.inDate], c[C.inTime], c[C.outDate], c[C.outTime]].join('|')
    if (c[C.inDate] && seen.has(sig)) continue
    seen.add(sig)
    const timeIn = utakToLegacyDateTime(c[C.inDate], c[C.inTime])
    const timeOut = utakToLegacyDateTime(c[C.outDate] || c[C.inDate], c[C.outTime])
    if (timeIn && !timeOut) {   // clocked in but never clocked out — can't compute hours
      employees[key].utakNotes.push({ date: c[C.inDate], reason: `clock-in ${c[C.inTime]} has no clock-out — skipped` })
      continue
    }
    if (!timeIn || !timeOut) continue   // name-only row = no shifts in this export
    let hours = (parseFloat(c[C.durH]) || 0) + (parseFloat(c[C.durM]) || 0) / 60
    if (!hours) {
      // Duration missing — work it out from the clock times (handles overnight)
      const toMin = s => { const [h, m] = s.split(' ')[2].split(':').map(Number); return h * 60 + m }
      let diff = toMin(timeOut) - toMin(timeIn); if (diff < 0) diff += 24 * 60
      hours = diff / 60
    }
    hours = Math.round(hours * 100) / 100
    if (hours < 0.25) {   // stray tap: in and out within 15 minutes — not a real shift
      employees[key].utakNotes.push({ date: c[C.inDate], reason: `${c[C.inTime]}–${c[C.outTime]} (${Math.round(hours * 60)} min) looks like a stray punch — skipped` })
      continue
    }
    employees[key].totalHours = Math.round((employees[key].totalHours + hours) * 100) / 100
    // UTAK knew each person's assigned shift, so its Late column is the truth for these old
    // cutoffs (there's no published schedule to check against). Blank = not recorded → guess as before.
    const lateRaw = C.late >= 0 ? (c[C.late] || '').trim() : ''
    const utakLateMinutes = lateRaw !== '' && !isNaN(parseFloat(lateRaw)) ? Math.round(parseFloat(lateRaw) * 60) : null
    employees[key].shifts.push({ timeIn, timeOut, rawHoursReported: hours, date: timeIn.split(' ')[0], utakLateMinutes })
  }
  for (const key of Object.keys(employees)) employees[key].shifts = mergeShiftsByDate(employees[key].shifts)
  return employees
}

// One shift per calendar day (see the long note inside parseTimesheetCSV). Accepts raw punch
// rows ({rawHoursReported}) or already-merged shifts ({rawHours}).
export function mergeShiftsByDate(rows) {
  const byDate = {}
  for (const row of rows || []) { (byDate[row.date] = byDate[row.date] || []).push(row) }
  const toMin = s => { const t = (s || '').split(' ')[2] || '0:00'; const [h, m] = t.split(':').map(Number); return h * 60 + m }
  return Object.keys(byDate).map(date => {
    const r = byDate[date].sort((a, b) => toMin(a.timeIn) - toMin(b.timeIn))
    const raw = r.reduce((sum, x) => sum + (x.rawHoursReported ?? x.rawHours ?? 0), 0)
    return {
      timeIn: r[0].timeIn, timeOut: r[r.length - 1].timeOut,
      rawHours: Math.round(raw * 100) / 100,
      paidHours: capShiftHours(raw),
      lateMinutes: r[0].utakLateMinutes != null ? r[0].utakLateMinutes : getLateMinutes(r[0].timeIn),
      ...(r[0].utakLateMinutes != null ? { utakLateMinutes: r[0].utakLateMinutes } : {}),
      date,
    }
  })
}

// Combine several parsed uploads (e.g. two UTAK exports covering Jan 1–9 and Jan 10–14).
export function mergeParsedTimesheets(list) {
  const out = {}
  for (const parsed of list) {
    for (const [key, e] of Object.entries(parsed || {})) {
      if (!out[key]) { out[key] = { ...e, shifts: [...(e.shifts || [])] }; continue }
      // Same shift in two overlapping files → keep it once
      const have = new Set(out[key].shifts.map(x => `${x.timeIn}|${x.timeOut}`))
      const fresh = (e.shifts || []).filter(x => !have.has(`${x.timeIn}|${x.timeOut}`))
      out[key].shifts = mergeShiftsByDate([...out[key].shifts, ...fresh])
      out[key].totalHours = Math.round(out[key].shifts.reduce((t, x) => t + (x.rawHours || 0), 0) * 100) / 100
      out[key].utakNotes = [...(out[key].utakNotes || []), ...(e.utakNotes || [])]
    }
  }
  return out
}

// Staff members a UTAK name could belong to. Exact nickname / first name beats a first-name
// word, which beats a 4+ letter prefix. Anyone who had already left before these shifts is out.
export function utakCandidates(utakName, staffList, earliestISO = null) {
  const norm = v => (v || '').toLowerCase().replace(/\./g, '').trim()
  const n = norm(utakName)
  if (!n) return []
  const scored = (staffList || []).map(s => {
    const nick = norm(s.nickname), fn = norm(s.first_name)
    const words = fn.split(/\s+/).filter(Boolean)
    const pre = (a, b) => a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a))
    let score = 0
    if ((nick && nick === n) || fn === n) score = 3
    else if (words.includes(n)) score = 2
    else if ((nick && pre(nick, n)) || words.some(w => pre(w, n))) score = 1
    return { s, score }
  }).filter(x => x.score > 0)
    .filter(x => !(earliestISO && x.s.separation_date && x.s.separation_date < earliestISO))
  const best = Math.max(0, ...scored.map(x => x.score))
  return scored.filter(x => x.score === best).map(x => x.s)
}

const mmddToISO = d => { const [mm, dd, yyyy] = (d || '').split('/'); return yyyy ? `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}` : null }

// Give each UTAK entry a real staff member's name so every existing matchStaff() lookup works.
//   nameMap: { 'dani': '<staff id>' } — remembered choices from earlier uploads (settings.utak_name_map)
// Returns { employees, pending } — pending = UTAK names that need a manual pick (ambiguous / not found).
export function resolveUtakNames(employees, staffList, nameMap = {}) {
  const out = {}, pending = []
  const put = (e, s) => {
    const key = `${(s.last_name || '').toLowerCase()}_${(s.first_name || '').toLowerCase()}`
    if (out[key]) {
      out[key].shifts = mergeShiftsByDate([...out[key].shifts, ...e.shifts])
      out[key].utakName = [out[key].utakName, e.utakName].filter(Boolean).join(' + ')
      out[key].totalHours = Math.round(((out[key].totalHours || 0) + (e.totalHours || 0)) * 100) / 100
      out[key].utakNotes = [...(out[key].utakNotes || []), ...(e.utakNotes || [])]
    } else {
      out[key] = { ...e, lastName: s.last_name || '', firstName: s.first_name || '', email: s.email || '', staffId: s.id }
    }
  }
  for (const [key, e] of Object.entries(employees || {})) {
    if (e.source !== 'utak') { out[key] = e; continue }
    if (!e.shifts || !e.shifts.length) continue          // listed in UTAK but no shifts in this export
    const mapped = nameMap[(e.utakName || '').toLowerCase()] && (staffList || []).find(s => s.id === nameMap[(e.utakName || '').toLowerCase()])
    if (mapped) { put(e, mapped); continue }
    const isoDates = e.shifts.map(x => mmddToISO(x.date)).filter(Boolean).sort()
    const cands = utakCandidates(e.utakName, staffList, isoDates[0])
    if (cands.length === 1) { put(e, cands[0]); continue }
    out[key] = e
    pending.push({ key, utakName: e.utakName, shiftCount: e.shifts.length, from: isoDates[0], to: isoDates[isoDates.length - 1], candidateIds: cands.map(c => c.id) })
  }
  return { employees: out, pending }
}

// Move one unresolved UTAK entry onto a chosen staff member (manual pick).
export function assignUtakEntry(employees, key, staffMember) {
  const e = employees[key]; if (!e) return employees
  const out = { ...employees }; delete out[key]
  const sKey = `${(staffMember.last_name || '').toLowerCase()}_${(staffMember.first_name || '').toLowerCase()}`
  if (out[sKey]) {
    out[sKey] = { ...out[sKey], shifts: mergeShiftsByDate([...out[sKey].shifts, ...e.shifts]),
      utakNotes: [...(out[sKey].utakNotes || []), ...(e.utakNotes || [])],
      utakName: [out[sKey].utakName, e.utakName].filter(Boolean).join(' + '),
      totalHours: Math.round(((out[sKey].totalHours || 0) + (e.totalHours || 0)) * 100) / 100 }
  } else {
    out[sKey] = { ...e, lastName: staffMember.last_name || '', firstName: staffMember.first_name || '', email: staffMember.email || '', staffId: staffMember.id }
  }
  return out
}

// Parse a timesheet CSV into per-employee attendance records.
// Handles StoreHub exports (below) and, automatically, old UTAK exports (see above).
export function parseTimesheetCSV(csvText) {
  if (isUtakTimesheet(csvText)) return parseUtakTimesheetCSV(csvText)
  const lines = csvText.replace(/^\uFEFF/, '').split('\n').map(l => l.trim()).filter(Boolean)
  const employees = {}
  let currentEmployee = null

  // Map columns by header name — StoreHub inserted a "Day" column before "Time In"
  // in Nov 2026 exports, which shifted every position after Email. Falls back to the
  // original fixed positions if a header isn't found.
  const header = (lines[0] || '').split(',').map(h => h.replace(/^"|"$/g, '').trim().toLowerCase())
  const idx = (name, fallback) => { const i = header.indexOf(name); return i === -1 ? fallback : i }
  const C = {
    lastName:   idx('last name', 0),
    firstName:  idx('first name', 1),
    email:      idx('email', 2),
    timeIn:     idx('time in', 3),
    timeOut:    idx('time out', 4),
    totalHours: idx('total hours', 5),
  }

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',').map(c => c.replace(/^"|"$/g, '').trim())
    const lastName = cols[C.lastName], firstName = cols[C.firstName], email = cols[C.email]
    const rawTimeIn = cols[C.timeIn], rawTimeOut = cols[C.timeOut], totalHours = cols[C.totalHours]
    const timeIn = normalizeStoreHubDateTime(rawTimeIn)
    const timeOut = normalizeStoreHubDateTime(rawTimeOut)

    if (lastName && firstName && email) {
      // New employee row
      const key = `${lastName.toLowerCase()}_${firstName.toLowerCase()}`
      currentEmployee = key
      employees[key] = {
        lastName, firstName, email,
        totalHours: parseFloat(totalHours) || 0,
        shifts: []
      }
    } else if (currentEmployee && timeIn && timeOut) {
      // Raw punch row — merged per calendar day below before capping/late calc.
      employees[currentEmployee].shifts.push({
        timeIn, timeOut,
        rawHoursReported: parseFloat(totalHours) || 0,
        date: timeIn.split(' ')[0] // MM/DD/YYYY
      })
    }
  }

  // Merge same-date punches into a single shift per employee per calendar day.
  // StoreHub sometimes splits one real workday into two punches (e.g. a lunch-break
  // clock-out/in, or a forgotten clock-out that gets closed out days later). Capping
  // and late-detection must run ONCE per day, not once per punch — otherwise a lunch
  // split subtracts the 1hr break twice (underpays), and a multi-day forgotten
  // clock-out can look like a second full day of pay on top of a legitimate shift
  // that already happened that same date (overpays).
  for (const key of Object.keys(employees)) {
    const byDate = {}
    for (const row of employees[key].shifts) {
      byDate[row.date] = byDate[row.date] || []
      byDate[row.date].push(row)
    }
    const merged = []
    for (const date of Object.keys(byDate)) {
      const rows = byDate[date].sort((a, b) => a.timeIn.localeCompare(b.timeIn))
      const timeIn = rows[0].timeIn
      const timeOut = rows[rows.length - 1].timeOut
      const raw = rows.reduce((sum, r) => sum + (r.rawHoursReported || 0), 0)
      merged.push({
        timeIn, timeOut,
        rawHours: Math.round(raw * 100) / 100,
        paidHours: capShiftHours(raw),
        lateMinutes: getLateMinutes(timeIn),
        date,
      })
    }
    employees[key].shifts = merged
  }

  return employees
}

// Filter shifts within a cutoff period
export function filterShiftsByPeriod(shifts, startDate, endDate) {
  return shifts.filter(s => {
    if (!s.date) return false
    // Convert MM/DD/YYYY to YYYY-MM-DD (zero-padded so string comparison is correct)
    const [mm, dd, yyyy] = s.date.split('/')
    if (!mm || !dd || !yyyy) return false
    const d = `${yyyy}-${String(mm).padStart(2,'0')}-${String(dd).padStart(2,'0')}`
    return d >= startDate && d <= endDate
  })
}

// Match timesheet employee to staff record by last name
export function matchStaff(staffList, tsLastName, tsFirstName) {
  const ln = (tsLastName || '').toLowerCase().trim()
  const fn = (tsFirstName || '').toLowerCase().trim()
  if (!ln) return undefined   // unresolved UTAK row (nickname only) — never guess by blank last name
  return staffList.find(s => {
    const sln = (s.last_name||'').toLowerCase().trim()
    const sfn = (s.first_name||'').toLowerCase().trim()
    // Match by last name + first few chars of first name
    return sln === ln && (sfn.startsWith(fn.slice(0,4)) || fn.startsWith(sfn.slice(0,4)))
  }) || staffList.find(s => (s.last_name||'').toLowerCase().trim() === ln)
}

// ── GOV'T DEDUCTIONS (2024 PH rates) ──────────────────────────────────────
export function calcSSS(monthly) {
  if (monthly < 4250)  return 180
  if (monthly < 4750)  return 202.50
  if (monthly < 5250)  return 225
  if (monthly < 5750)  return 247.50
  if (monthly < 6250)  return 270
  if (monthly < 6750)  return 292.50
  if (monthly < 7250)  return 315
  if (monthly < 7750)  return 337.50
  if (monthly < 8250)  return 360
  if (monthly < 8750)  return 382.50
  if (monthly < 9250)  return 405
  if (monthly < 9750)  return 427.50
  if (monthly < 10250) return 450
  if (monthly < 10750) return 472.50
  if (monthly < 11250) return 495
  if (monthly < 11750) return 517.50
  if (monthly < 12250) return 540
  if (monthly < 12750) return 562.50
  if (monthly < 13250) return 585
  if (monthly < 13750) return 607.50
  if (monthly < 14250) return 630
  if (monthly < 14750) return 652.50
  if (monthly < 15250) return 675
  if (monthly < 15750) return 697.50
  if (monthly < 16250) return 720
  if (monthly < 16750) return 742.50
  if (monthly < 17250) return 765
  if (monthly < 17750) return 787.50
  if (monthly < 18250) return 810
  if (monthly < 18750) return 832.50
  if (monthly < 19250) return 855
  if (monthly < 19750) return 877.50
  return 900
}

export function calcPhilHealth(monthly) {
  return Math.min(Math.max(monthly * 0.05 / 2, 250), 2500)
}

export function calcPagIBIG(monthly) {
  return Math.min(monthly * 0.02, 200)
}

// ── EMPLOYER-SIDE GOV'T CONTRIBUTIONS ─────────────────────────────────────
// PhilHealth and Pag-IBIG are split evenly between employer and employee in this
// model, so the employer share simply mirrors the employee share above.
// SSS is not an even split — approximated here using the official EE:ER
// contribution ratio (4.5% employee : 9.5% employer). This is an approximation
// against the existing simplified EE bracket table above, not an exact SSS
// employer table — verify against the official SSS schedule if this needs to
// be audit-exact.
export function calcSSSEmployer(monthly) {
  return round2(calcSSS(monthly) * (9.5 / 4.5))
}

export function calcWithholdingTax(monthly) {
  const annual = monthly * 12
  if (annual <= 250000)  return 0
  if (annual <= 400000)  return round2((annual - 250000) * 0.15 / 12)
  if (annual <= 800000)  return round2((22500 + (annual - 400000) * 0.20) / 12)
  if (annual <= 2000000) return round2((102500 + (annual - 800000) * 0.25) / 12)
  if (annual <= 8000000) return round2((402500 + (annual - 2000000) * 0.30) / 12)
  return round2((2202500 + (annual - 8000000) * 0.35) / 12)
}

export const LEAVE_ENTITLEMENT = { vacation: 5, sick: 5 }

// Service Charge eligibility policy (OHT Employee Handbook amendment, effective 2026-09-01):
// a staff member is disqualified for the month if ANY of the following hold —
//   1. Punctuality: at least 3 instances of lateness that month, OR at least 2 instances of
//      lateness of 60+ minutes each (bigLateInstances — see computeCutoffPayroll's bigLateCount,
//      summed across the month's cutoffs).
//   2. Compliance: any recorded violation of company rules/policy that month.
//   3. Advance notice: any unapproved absence — a scheduled shift with no clock-in and no
//      approved leave/day-off on file for that date (see computeMonthNoShowCount in
//      app/payroll/page.js). Advance notice of ≥3 days is expected, except for critical
//      hospitalization, an accident, or the death of an immediate family member — those
//      exceptions are judged by whoever approves the leave/day-off record, not by this function;
//      it only checks whether the absence is *approved*, however it was cleared.
// lateCount < 3 (not ≤3) is a deliberate tightening from the pre-2026-09-01 rule.
export function isServiceChargeEligible(lateCount = 0, violations = 0, unapprovedAbsences = 0, bigLateInstances = 0) {
  return lateCount < 3 && bigLateInstances < 2 && violations === 0 && unapprovedAbsences === 0
}

// ── FULL PAYROLL COMPUTATION PER CUTOFF ──────────────────────────────────
export function computeCutoffPayroll(staff, periodShifts, overrideRates = null, cutoff = null, requiredDays = null) {
  const type = staff.employment_type || 'Full-time'
  const role = staff.role || ''
  const monthly = staff.monthly_pay || getBaseRate(type, role, overrideRates)?.monthly || 0

  // Days and hours from actual shifts
  const daysWorked  = periodShifts.length
  const paidHours   = periodShifts.reduce((sum, s) => sum + (s.paidHours || 0), 0)
  const totalLateMins = periodShifts.reduce((sum, s) => sum + (s.lateMinutes || 0), 0)
  const lateCount   = periodShifts.filter(s => s.lateMinutes > 0).length
  // Instances of lateness of 60+ minutes — Service Charge policy disqualifies at 2 of these
  // in a month regardless of the total lateCount (see isServiceChargeEligible).
  const bigLateCount = periodShifts.filter(s => (s.lateMinutes || 0) >= 60).length

  // ── Rate model ──
  // Basic pay = daily rate × days worked, for ALL employment types (Full-time,
  // Part-time, Freelancer). Actual clocked hours do NOT prorate Basic pay.
  // Full-time: dailyRate is always monthly ÷ 20 — the SAME fixed rate shown in
  //   Settings → Payroll → Rate Cards and on the Staff Profile "Daily rate" field.
  //   It must stay fixed (not diluted/inflated by how many days this particular
  //   cutoff happened to be scheduled for) so the rate printed on every payslip
  //   always matches what's configured in Settings — previously this divided
  //   (monthly ÷ 2) by that cutoff's own scheduled-day count instead, which made
  //   the payslip "Rate" drift cutoff to cutoff and confused staff comparing it
  //   to Settings (e.g. an 11-scheduled-day cutoff showed ₱772.73/day instead of
  //   the configured ₱850/day for a ₱17,000/mo role).
  //   A published schedule is still required before any pay is computed — if
  //   0/unknown scheduled days this cutoff -> no pay (publish roster first).
  // Part-time / Freelancer: dailyRate comes from the role rate card (Settings → Payroll).
  // Undertime and absence are NOT auto-prorated into Basic — undertime is a separate manual
  // line on the payslip (entered by admin when relevant), and an absent day is simply not
  // counted in daysWorked at all. Late minutes are a separate automatic deduction below.
  let dailyRate, hourlyRate, minuteRate, gross, noSchedule = false
  // Basic pay days vs. extra shift days beyond the full-time cap (see FULL_TIME_SHIFTS_PER_CUTOFF).
  // Non-full-time staff have no cap: all days worked count as basic pay days.
  let basicPayDays = daysWorked, extraShiftDays = 0, additionalPayment = 0
  // Holiday pay (full-time only — see HOLIDAY_PREMIUM above for the rules)
  let holidayPay = 0, holidayUnworkedDays = 0
  const holidayDetails = [] // [{ date, name, type, worked, premium }] — shown on the payslip card
  if (type === 'Full-time') {
    const reqd = (requiredDays && requiredDays > 0) ? requiredDays : 0
    if (reqd === 0) {
      noSchedule = true
      dailyRate = 0; hourlyRate = 0; minuteRate = 0; gross = 0
      basicPayDays = 0; extraShiftDays = 0; additionalPayment = 0
    } else {
      dailyRate = monthly / 20
      hourlyRate = dailyRate / MAX_PAID_HOURS_PER_SHIFT
      minuteRate = hourlyRate / 60
      // Cap Basic pay at FULL_TIME_SHIFTS_PER_CUTOFF shifts; anything worked beyond that
      // is still paid (same daily rate) but as a separate Additional Payment line —
      // never silently folded into Basic.
      // Which holidays in this cutoff did they work?
      const workedIso = new Set(periodShifts.map(s => {
        const [mm, dd, yyyy] = (s.date || '').split('/')
        return (mm && dd && yyyy) ? `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}` : ''
      }))
      let premiumDays = 0
      getHolidaysInCutoff(cutoff).forEach(h => {
        const worked = workedIso.has(h.date)
        let premium = 0
        if (worked) { premium = round2(dailyRate * HOLIDAY_PREMIUM[h.type]); premiumDays += HOLIDAY_PREMIUM[h.type] }
        else if (h.type === 'regular') holidayUnworkedDays += 1 // paid 100% as one of the Basic shifts
        holidayDetails.push({ ...h, worked, premium })
      })
      holidayPay = round2(dailyRate * premiumDays)
      // Unworked regular holidays fill Basic shift slots first-come like a worked day, so the
      // Basic line still tops out at FULL_TIME_SHIFTS_PER_CUTOFF; any worked shifts past that
      // still get paid as Additional Payment.
      const paidDays = daysWorked + holidayUnworkedDays
      basicPayDays = Math.min(paidDays, FULL_TIME_SHIFTS_PER_CUTOFF)
      extraShiftDays = Math.max(0, paidDays - FULL_TIME_SHIFTS_PER_CUTOFF)
      gross = round2(dailyRate * basicPayDays)
      additionalPayment = round2(dailyRate * extraShiftDays)
    }
  } else if (type === 'Contract') {
    hourlyRate = Number(staff.contract_hourly_rate) || CONTRACT_HOURLY_RATE
    dailyRate = hourlyRate * MAX_PAID_HOURS_PER_SHIFT
    minuteRate = 0   // paid by actual hours — lateness already reduces pay
    gross = round2(hourlyRate * paidHours)
  } else {
    dailyRate = getDailyRate(type, role, overrideRates)
    hourlyRate = getHourlyRate(type, role, overrideRates)
    minuteRate = getMinuteRate(type, role, overrideRates)
    gross = round2(dailyRate * daysWorked)
  }

  // Late/undertime deductions (minute-based) still apply
  const lateDeduction = round2(totalLateMins * minuteRate)

  // Gov't deductions — full monthly amount, charged on the FIRST cutoff of the month only.
  // "First cutoff" = the period whose END date falls on/before the 15th (handles month-spanning cutoffs).
  // If no cutoff is provided, default to charging (back-compat) so totals are never silently dropped.
  const isFirstCutoffOfMonth = cutoff && cutoff.end
    ? parseInt(String(cutoff.end).split('-')[2], 10) <= 15
    : true
  let sss = 0, philhealth = 0, pagibig = 0, tax = 0
  let sssEmployer = 0, philhealthEmployer = 0, pagibigEmployer = 0
  if (type === 'Full-time' && monthly > 0 && isFirstCutoffOfMonth && !noSchedule) {
    sss        = round2(calcSSS(monthly))
    philhealth = round2(calcPhilHealth(monthly))
    pagibig    = round2(calcPagIBIG(monthly))
    sssEmployer        = calcSSSEmployer(monthly)
    philhealthEmployer = philhealth
    pagibigEmployer    = pagibig
    const taxableMonthly = monthly - calcSSS(monthly) - calcPhilHealth(monthly) - calcPagIBIG(monthly)
    tax = round2(calcWithholdingTax(taxableMonthly))
  }

  const totalDeductions = lateDeduction + sss + philhealth + pagibig + tax
  // Additional Payment (extra shifts beyond the full-time cap) is real money owed —
  // it's added to Basic (gross) before deductions, same as any other earnings line.
  const netPay = Math.max(0, gross + additionalPayment + holidayPay - totalDeductions)

  return {
    daysWorked, paidHours: Math.round(paidHours * 100) / 100,
    totalLateMins, lateCount, bigLateCount, gross,
    basicPayDays, extraShiftDays, additionalPayment,
    holidayPay, holidayUnworkedDays, holidayDetails,
    lateDeduction, sss, philhealth, pagibig, tax,
    sssEmployer, philhealthEmployer, pagibigEmployer,
    totalDeductions, netPay, dailyRate: round2(dailyRate), hourlyRate: round2(hourlyRate),
    requiredDays: requiredDays || 0, noSchedule,
    // Informational only for this single cutoff — doesn't factor in absences (month-wide) or
    // reflect a manual override; the authoritative monthly check lives in the Service Charge tab.
    eligible: isServiceChargeEligible(lateCount, staff.violation_count || 0, 0, bigLateCount),
  }
}

// ── TIMESHEET ADJUSTMENTS ────────────────────────────────────────────────
// Supports the staff-filed "Timesheet Adjustment" flow: a staff member reports
// a missing/incorrect clock-in or clock-out, HR/admin approves it in the
// Command Center, and depending on whether that cutoff's payroll has already
// been saved, the correction either (a) patches the raw timesheet shift data
// automatically before the next compute/save, or (b) is banked as a refund
// applied to the staff member's next payroll run.

export function isoToMMDDYYYY(iso) {
  if (!iso) return ''
  const [y, m, d] = iso.split('-')
  return `${m}/${d}/${y}`
}

export function getWeekdayName(dateMMDDYYYY) {
  const [mm, dd, yyyy] = dateMMDDYYYY.split('/')
  const d = new Date(parseInt(yyyy, 10), parseInt(mm, 10) - 1, parseInt(dd, 10))
  return d.toLocaleDateString('en-US', { weekday: 'long' })
}

// Build a shift record matching the exact shape produced by parseTimesheetCSV,
// from a staff member's claimed time-in/time-out (24hr "HH:MM" strings).
// `shiftType` ('am'|'ops'|'mid'|'pm'), when known, is used for accurate late detection —
// see getLateMinutes.
export function buildCorrectedShift(dateMMDDYYYY, timeInHHMM, timeOutHHMM, shiftType = null) {
  const weekday = getWeekdayName(dateMMDDYYYY)
  const fmt = hhmm => { const [h, m] = hhmm.split(':'); return `${parseInt(h, 10)}:${m}` }
  const timeIn  = `${dateMMDDYYYY} ${weekday} ${fmt(timeInHHMM)}`
  const timeOut = `${dateMMDDYYYY} ${weekday} ${fmt(timeOutHHMM)}`
  const [inH, inM]   = timeInHHMM.split(':').map(Number)
  const [outH, outM] = timeOutHHMM.split(':').map(Number)
  let rawHours = (outH * 60 + outM - (inH * 60 + inM)) / 60
  if (rawHours <= 0) rawHours += 24 // crosses midnight — shouldn't happen for cafe shifts, but don't produce negative hours
  const paidHours   = capShiftHours(rawHours)
  const lateMinutes = getLateMinutes(timeIn, shiftType)
  return { date: dateMMDDYYYY, timeIn, timeOut, rawHours: Math.round(rawHours * 100) / 100, paidHours, lateMinutes }
}

// Merge approved "timesheet_correction" adjustments into a staff member's shift
// list for a cutoff — replaces the shift on that date if one exists, otherwise
// inserts it (covers the "missed_entirely" / never clocked in case). Each adjustment
// carries the staff-reported shift_type ('am'|'ops'|'mid'|'pm'), passed through so the
// corrected shift's late minutes are computed against the shift they actually worked.
export function applyAdjustmentsToShifts(shifts, approvedAdjustments) {
  if (!approvedAdjustments || approvedAdjustments.length === 0) return shifts
  let result = [...(shifts || [])]
  approvedAdjustments.forEach(adj => {
    if (!adj.claimed_time_in || !adj.claimed_time_out) return
    const dateMMDDYYYY = isoToMMDDYYYY(adj.shift_date)
    const corrected = buildCorrectedShift(dateMMDDYYYY, adj.claimed_time_in, adj.claimed_time_out, adj.shift_type || null)
    const idx = result.findIndex(s => s.date === dateMMDDYYYY)
    if (idx >= 0) result[idx] = corrected
    else result.push(corrected)
  })
  return result
}

// Find which key in an archived timesheet_uploads.employees blob belongs to a staff member.
export function findTimesheetKey(employeesObj, staffMember) {
  if (!employeesObj) return null
  return Object.keys(employeesObj).find(k => {
    const e = employeesObj[k]
    return matchStaff([staffMember], e.lastName, e.firstName) !== undefined
  }) || null
}

// Peso amount owed for an approved adjustment on an ALREADY-SAVED cutoff (refund path).
// Only credits a positive difference — extra hours actually worked, or late minutes
// that shouldn't have counted — never claws back pay through this flow.
export function computeAdjustmentRefundAmount({ hourlyRate, minuteRate, originalShift, correctedShift }) {
  const origPaid = originalShift?.paidHours || 0
  const origLate = originalShift?.lateMinutes || 0
  const corrPaid = correctedShift?.paidHours || 0
  const corrLate = correctedShift?.lateMinutes || 0
  const hoursDelta   = Math.max(0, corrPaid - origPaid)
  const lateReversal = Math.max(0, origLate - corrLate)
  return round2(hoursDelta * hourlyRate + lateReversal * minuteRate)
}

// ── SERVICE CHARGE DISTRIBUTION ───────────────────────────────────────────
// The service charge pool for a cutoff is sourced from Finance > Sales entries
// (each sale record can carry a `service_charge` amount) summed across the
// cutoff's date range. That pool is split across service-charge-eligible staff
// (isServiceChargeEligible — see its own doc comment for the full policy: fewer
// than 3 late instances and fewer than 2 of 60+ minutes, zero violations, and
// zero unapproved absences for the month, unless an admin has manually
// overridden that staff member's inclusion for the month), proportional to
// each person's paid hours worked in the cutoff. Ineligible
// staff are simply excluded from both the hours denominator and the payout.
//
// `eligibleHoursByStaffId` should only contain entries for eligible staff —
// build it by filtering payrollRows to r.pay.eligible before calling this.
export function computeServiceChargeShares(totalServiceCharge, eligibleHoursByStaffId) {
  const pool = parseFloat(totalServiceCharge) || 0
  const totalHours = Object.values(eligibleHoursByStaffId || {}).reduce((sum, h) => sum + (parseFloat(h) || 0), 0)
  if (pool <= 0 || totalHours <= 0) return { ratePerHour: 0, totalHours, shares: {} }
  const ratePerHour = pool / totalHours
  const shares = {}
  Object.keys(eligibleHoursByStaffId).forEach(staffId => {
    shares[staffId] = round2(ratePerHour * (parseFloat(eligibleHoursByStaffId[staffId]) || 0))
  })
  return { ratePerHour, totalHours, shares }
}

// v2
