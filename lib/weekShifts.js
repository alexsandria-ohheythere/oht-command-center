// ─── 5-shift week for Full-time staff ──────────────────────────────────────
// Rule (Alex, 2026-12-31): Full-time = 5 shifts a week (Mon–Sun), and VL / SL days are part of
// those 5, not on top. Scheduling warns when shifts + leave go over 5; it never blocks.
//   • EL counts too (it uses the VL credits). Unavailable and day-offs don't.
//   • Paid and unpaid VL / SL both count.
//   • A date counts once, even with a shift and a leave (or two leave requests) on it.
export const FULL_TIME_WEEK_SHIFTS = 5

// leave_type -> short label (includes the older ids still on past requests)
const COUNTED_LEAVE = {
  vacation_paid: 'VL', vacation_unpaid: 'VL', vacation: 'VL',
  sick_paid: 'SL', sick_unpaid: 'SL', sick: 'SL',
  emergency_paid: 'EL', emergency: 'EL',
}

export const isFullTime = m => !!m && (m.employment_type || 'Full-time') === 'Full-time'

// weekIsos: the 7 ISO dates of the week. approvedLeaves: approved requests only.
// Returns { shifts, leave: {VL,SL,EL}, leaveDays, total, over }
export function weekLoad(member, weekIsos, schedules, approvedLeaves) {
  const worked = new Set((schedules || []).filter(s => s.staff_id === member.id && weekIsos.includes(s.shift_date)).map(s => s.shift_date))
  const leave = {}
  let leaveDays = 0
  if (isFullTime(member)) {
    weekIsos.forEach(iso => {
      if (worked.has(iso)) return
      const l = (approvedLeaves || []).find(x => x.staff_id === member.id && COUNTED_LEAVE[x.leave_type] && iso >= x.date_from && iso <= (x.date_to || x.date_from))
      if (!l) return
      const t = COUNTED_LEAVE[l.leave_type]
      leave[t] = (leave[t] || 0) + 1
      leaveDays++
    })
  }
  const total = worked.size + leaveDays
  return { shifts: worked.size, leave, leaveDays, total, over: isFullTime(member) ? Math.max(0, total - FULL_TIME_WEEK_SHIFTS) : 0 }
}

// "4 shifts + 2 VL"
export function weekLoadText(load) {
  return [`${load.shifts} shift${load.shifts !== 1 ? 's' : ''}`, ...Object.entries(load.leave).map(([t, n]) => `${n} ${t}`)].join(' + ')
}
