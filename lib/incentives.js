// Ceremony commission maths, used by components/IncentivesTab.js
const num = v => parseFloat(v) || 0
const r2 = n => Math.round((n + Number.EPSILON) * 100) / 100

// Commission for `qty` pieces. x needs price, commission_type ('fixed' | 'percent'), commission_value.
export function commissionFor(x, qty) {
  const each = x.commission_type === 'percent' ? num(x.price) * num(x.commission_value) / 100 : num(x.commission_value)
  return r2(each * num(qty))
}

// Split a payslip's Incentives into the part this calculator put there and everything else.
export function splitIncentives(run) {
  const total = num(run?.incentives)
  const applied = Math.min(num(run?.commission), total)
  return { total, applied, other: r2(total - applied) }
}

// New payslip values once `commission` replaces whatever was applied before.
export function applyCommission(run, commission) {
  const { total, other } = splitIncentives(run)
  const incentives = r2(other + commission)
  return { commission: r2(commission), incentives, net_pay: r2(Math.max(0, num(run.net_pay) - total + incentives)) }
}
