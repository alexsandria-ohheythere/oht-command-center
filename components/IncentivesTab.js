'use client'
import React, { useState, useEffect, useMemo, useRef } from 'react'
import { commissionFor, splitIncentives, applyCommission, entryCommission } from '../lib/incentives'
import CeremonyEntries from './CeremonyEntries'

// Incentives tab (Payroll page): commission for Ceremony products sold by the team.
// 1) Products: each has a price and a commission (₱ per piece, or % of the price).
// 2) Calculator: type how many each person sold in the selected cutoff.
//    Approved Staff Portal entries (CeremonyEntries.js) are added on top of the typed counts.
// 3) Apply: puts the commission in the payslip's Incentives. Amounts typed there by hand are kept.

const num = v => parseFloat(v) || 0
const r2 = n => Math.round((n + Number.EPSILON) * 100) / 100
const NOT_STAFF = new Set(['test account', 'hr team'])
const EMPTY = { id: null, name: '', price: '', commission_type: 'fixed', commission_value: '' }
const sameRate = (a, b) => num(a.price) === num(b.price) && a.commission_type === b.commission_type && num(a.commission_value) === num(b.commission_value)

export default function IncentivesTab({ supabase, staff, selectedCutoff, savedRuns, setSavedRuns, setAdjustments, showToast, peso }) {
  const [products, setProducts] = useState([])
  const [sales, setSales]       = useState([])
  const [entries, setEntries]   = useState([])     // approved staff entries paid on this cutoff
  const [loading, setLoading]   = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [form, setForm]         = useState(EMPTY)
  const [busy, setBusy]         = useState(false)
  const [pending, setPending]   = useState(0)     // piece counts still being saved
  const [resetKey, setResetKey] = useState(0)     // bump to redraw inputs from saved values
  const [showHidden, setShowHidden] = useState(false)
  const cutoffRef = useRef(selectedCutoff.id)
  cutoffRef.current = selectedCutoff.id

  useEffect(() => { load() }, [selectedCutoff.id])

  async function load() {
    const cutoffId = selectedCutoff.id
    setLoading(true); setSales([]); setEntries([])
    const [p, s, e] = await Promise.all([
      supabase.from('incentive_products').select('*').order('name'),
      supabase.from('incentive_sales').select('*').eq('cutoff_id', cutoffId),
      supabase.from('ceremony_sales_entries').select('*, staff(first_name,last_name), ceremony_sales_items(*)').eq('status', 'approved').eq('pay_cutoff_id', cutoffId).order('sale_date'),
    ])
    if (cutoffRef.current !== cutoffId) return   // another cutoff was picked meanwhile
    const err = p.error || s.error || e.error
    setLoadError(err ? err.message : null)
    setProducts(p.data || []); setSales(s.data || []); setEntries(e.data || [])
    setLoading(false)
  }

  // Products
  async function saveProduct() {
    const name = form.name.trim()
    if (!name) { showToast('⚠️', 'Type the product name'); return }
    if (num(form.commission_value) <= 0) { showToast('⚠️', 'Type the commission'); return }
    if (num(form.price) < 0) { showToast('⚠️', 'The price can\'t be negative'); return }
    if (form.commission_type === 'percent' && num(form.price) <= 0) { showToast('⚠️', 'A % commission needs the price'); return }
    if (form.commission_type === 'percent' && num(form.commission_value) > 100) { showToast('⚠️', 'The % can\'t be more than 100'); return }
    if (products.some(p => p.id !== form.id && p.name.trim().toLowerCase() === name.toLowerCase())) { showToast('⚠️', `${name} is already on the list`); return }
    const row = { name, price: num(form.price), commission_type: form.commission_type, commission_value: num(form.commission_value), updated_at: new Date().toISOString() }
    setBusy(true)
    const q = form.id ? supabase.from('incentive_products').update(row).eq('id', form.id) : supabase.from('incentive_products').insert(row)
    const { data, error } = await q.select().single()
    setBusy(false)
    if (error) { showToast('❌', error.message); return }
    setProducts(prev => [...prev.filter(p => p.id !== data.id), data].sort((a, b) => a.name.localeCompare(b.name)))
    setForm(EMPTY)
    showToast('🍵', `${name} saved`)
  }

  async function toggleActive(p) {
    const { error } = await supabase.from('incentive_products').update({ is_active: !p.is_active, updated_at: new Date().toISOString() }).eq('id', p.id)
    if (error) { showToast('❌', error.message); return }
    setProducts(prev => prev.map(x => x.id === p.id ? { ...x, is_active: !p.is_active } : x))
  }

  // Pieces sold
  const saleOf = (staffId, productId) => sales.find(s => s.staff_id === staffId && s.product_id === productId)

  async function saveQty(staffId, product, input) {
    const raw = input.value.trim()
    const existing = saleOf(staffId, product.id)
    const qty = raw === '' ? 0 : Number(raw)
    if (input.validity?.badInput || !Number.isInteger(qty) || qty < 0) {
      showToast('⚠️', 'Type a whole number of pieces')
      setResetKey(k => k + 1)
      return
    }
    if (qty === (existing?.qty || 0)) return
    const cutoffId = selectedCutoff.id
    setPending(n => n + 1)
    let error, data
    if (qty === 0) {
      ({ error } = await supabase.from('incentive_sales').delete().eq('id', existing.id))
    } else {
      // A count already entered keeps the rate it was entered with
      const rate = existing || product
      ;({ data, error } = await supabase.from('incentive_sales').upsert({
        staff_id: staffId, cutoff_id: cutoffId, product_id: product.id, qty,
        price: num(rate.price), commission_type: rate.commission_type, commission_value: num(rate.commission_value),
        updated_at: new Date().toISOString(),
      }, { onConflict: 'staff_id,cutoff_id,product_id' }).select().single())
    }
    setPending(n => n - 1)
    if (error) { showToast('❌', 'Not saved: ' + error.message); setResetKey(k => k + 1); return }
    if (cutoffRef.current !== cutoffId) return
    setSales(prev => [...prev.filter(s => !(s.staff_id === staffId && s.product_id === product.id)), ...(data ? [data] : [])])
  }

  const outdated = sales.filter(s => { const p = products.find(x => x.id === s.product_id); return p && !sameRate(s, p) })
  async function useCurrentRates() {
    if (!confirm(`Recompute ${outdated.length} count(s) in ${selectedCutoff.label} with today's product rates?\n\nPayslips only change when you click Apply.`)) return
    setBusy(true)
    for (const s of outdated) {
      const p = products.find(x => x.id === s.product_id)
      const { error } = await supabase.from('incentive_sales').update({ price: p.price, commission_type: p.commission_type, commission_value: p.commission_value, updated_at: new Date().toISOString() }).eq('id', s.id)
      if (error) { showToast('❌', error.message); break }
    }
    setBusy(false)
    load()
  }

  // Calculator rows
  const columns = products.filter(p => p.is_active || sales.some(s => s.product_id === p.id) || entries.some(e => e.ceremony_sales_items.some(x => x.product_id === p.id)))
  const entryQty = (productId, staffId) => entries.filter(e => !staffId || e.staff_id === staffId).reduce((t, e) => t + e.ceremony_sales_items.filter(x => x.product_id === productId).reduce((n, x) => n + x.qty, 0), 0)
  const rows = useMemo(() => staff
    .filter(s => !NOT_STAFF.has(`${s.first_name || ''} ${s.last_name || ''}`.trim().toLowerCase()))
    .map(s => {
      const mine = sales.filter(x => x.staff_id === s.id)
      const run = savedRuns.find(r => r.staff_id === s.id && String(r.cutoff_id) === String(selectedCutoff.id))
      const commission = r2(mine.reduce((t, x) => t + commissionFor(x, x.qty), 0) + entries.filter(e => e.staff_id === s.id).reduce((t, e) => t + entryCommission(e), 0))
      const split = splitIncentives(run)
      return { s, run, commission, ...split, changed: !!run && split.applied !== commission }
    })
    .sort((a, b) => `${a.s.last_name} ${a.s.first_name}`.localeCompare(`${b.s.last_name} ${b.s.first_name}`)),
    [staff, sales, entries, savedRuns, selectedCutoff.id])
  const toApply = rows.filter(r => r.changed)
  const total = r2(rows.reduce((t, r) => t + r.commission, 0))
  const notListed = [...new Set(entries.filter(e => !rows.some(r => r.s.id === e.staff_id)).map(e => `${e.staff?.first_name || ''} ${e.staff?.last_name || ''}`.trim() || 'Unknown staff'))]
  const noPayslip = rows.filter(r => !r.run && r.commission > 0)
  const nameOf = s => `${s.first_name || ''} ${s.last_name || ''}`.trim()

  async function apply(list) {
    const lines = list.map(r => `${nameOf(r.s)}: Incentives ${peso(r.total)} → ${peso(r2(r.other + r.commission))}`)
    const manual = list.filter(r => r.other > 0)
    const paid = list.filter(r => r.run.paid)
    if (!confirm(`Update ${list.length} payslip(s) for ${selectedCutoff.label}?\n\n${lines.join('\n')}`
      + (manual.length ? `\n\nTyped by hand and kept: ${manual.map(r => `${r.s.first_name} ${peso(r.other)}`).join(', ')}. If that already includes this commission, cancel and clear it on the Payslips tab first.` : '')
      + (paid.length ? `\n\nAlready marked PAID: ${paid.map(r => r.s.first_name).join(', ')}. The difference still needs to be settled.` : ''))) return
    setBusy(true)
    let ok = 0; const failed = []
    for (const r of list) {
      // Start from the payslip as it is in the database now
      const { data: fresh, error: readErr } = await supabase.from('payroll_runs').select('id,incentives,commission,net_pay').eq('id', r.run.id).single()
      if (readErr) { failed.push(nameOf(r.s)); continue }
      const patch = applyCommission(fresh, r.commission)
      const { data, error } = await supabase.from('payroll_runs').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', fresh.id).select('id')
      if (error || !data?.length) { failed.push(nameOf(r.s)); continue }
      setSavedRuns(prev => prev.map(x => x.id === fresh.id ? { ...x, ...patch } : x))
      setAdjustments(prev => { const cur = { ...(prev[r.s.id] || {}) }; delete cur.incentives; return { ...prev, [r.s.id]: cur } })
      ok++
    }
    setBusy(false)
    if (failed.length) showToast('❌', `${ok} updated. Not updated: ${failed.join(', ')}`)
    else showToast('⭐', `Commission applied to ${ok} payslip(s)`)
  }

  // Styles
  const font = "'DM Sans',sans-serif"
  const card = { background: 'var(--white)', border: '1px solid var(--border)', borderRadius: 13, padding: 18, marginBottom: 16 }
  const input = { background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, padding: '8px 10px', fontSize: 12, fontFamily: font, color: 'var(--text-primary)', outline: 'none', width: '100%' }
  const label = { display: 'block', fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 4 }
  const mono = { fontFamily: "'DM Mono',monospace" }
  const th = { padding: '10px 12px', textAlign: 'left', fontSize: 10, fontWeight: 700, color: 'white', verticalAlign: 'bottom' }
  const td = { padding: '8px 12px', fontSize: 12, borderBottom: '1px solid var(--border)', color: 'var(--text-primary)' }
  const right = { textAlign: 'right', whiteSpace: 'nowrap' }
  const sticky = { position: 'sticky', left: 0, zIndex: 1 }
  const mainBtn = off => ({ background: 'var(--matcha-dark)', color: 'white', border: 'none', borderRadius: 8, padding: '8px 14px', fontSize: 12, fontWeight: 700, cursor: off ? 'default' : 'pointer', opacity: off ? 0.5 : 1, fontFamily: font, whiteSpace: 'nowrap' })
  const smallBtn = { background: 'var(--surface)', color: 'var(--text-muted)', border: '1px solid var(--border)', borderRadius: 7, padding: '4px 10px', fontSize: 11, fontWeight: 600, cursor: 'pointer', fontFamily: font }
  const notice = { background: 'var(--gold-pale)', border: '1px solid var(--gold)', borderRadius: 9, padding: '9px 13px', fontSize: 12, color: '#7a5a00', marginBottom: 12 }
  const rateText = p => p.commission_type === 'percent' ? `${num(p.commission_value)}% = ${peso(commissionFor(p, 1))} each` : `${peso(num(p.commission_value))} each`

  if (loading) return <div style={{ ...card, textAlign: 'center', color: 'var(--text-muted)', fontSize: 12 }}>Loading incentives…</div>
  if (loadError) return (
    <div style={{ ...card, fontSize: 12, color: '#c0392b' }}>
      <b>Couldn't load incentives.</b> If this is the first time opening this tab, run <b>incentives_setup.sql</b> and <b>ceremony_sales_setup.sql</b> in Supabase, then reload.
      <div style={{ ...mono, fontSize: 10, marginTop: 6 }}>{loadError}</div>
    </div>
  )

  const visibleProducts = products.filter(p => p.is_active || showHidden)
  const hiddenCount = products.filter(p => !p.is_active).length

  return (
    <div>
      <CeremonyEntries supabase={supabase} selectedCutoff={selectedCutoff} products={products} approved={entries} onChanged={load} showToast={showToast} peso={peso} />

      <div style={card}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 14 }}>
          <div style={{ flex: 1, minWidth: 220 }}>
            <div style={{ fontWeight: 700, fontSize: 14 }}>Ceremony commission, {selectedCutoff.label}</div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>Approved staff entries are added by themselves, shown as “+2 staff entry”. Type a count only for sales that staff did not enter. Payslips change only when you click Apply.</div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>Total commission</div>
            <div style={{ ...mono, fontSize: 18, fontWeight: 700, color: 'var(--matcha-dark)' }}>{peso(total)}</div>
          </div>
          <button onClick={() => apply(toApply)} disabled={busy || pending > 0 || !toApply.length} style={mainBtn(busy || pending > 0 || !toApply.length)}>
            {pending > 0 ? 'Saving…' : busy ? 'Working…' : `Apply to ${toApply.length} payslip${toApply.length === 1 ? '' : 's'}`}
          </button>
        </div>

        {noPayslip.length > 0 && <div style={notice}>No saved payslip yet for {noPayslip.map(r => r.s.first_name).join(', ')}. Your counts are kept: upload the timesheet, click Save Payroll, then come back and Apply.</div>}
        {notListed.length > 0 && <div style={notice}>{notListed.join(', ')}: approved sales are paid on this cutoff, but they are not on its payroll, so nothing is applied for them.</div>}
        {outdated.length > 0 && (
          <div style={{ ...notice, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span style={{ flex: 1, minWidth: 220 }}>{outdated.length} count(s) here use an older price or commission.</span>
            <button onClick={useCurrentRates} disabled={busy || pending > 0} style={smallBtn}>Use current rates</button>
          </div>
        )}

        {!columns.length ? (
          <div style={{ textAlign: 'center', padding: '28px 0', fontSize: 12, color: 'var(--text-muted)' }}>Add your first Ceremony product below to start.</div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead style={{ background: 'var(--espresso)' }}>
                <tr>
                  <th style={{ ...th, ...sticky, background: 'var(--espresso)' }}>Staff</th>
                  {columns.map(p => <th key={p.id} style={{ ...th, textAlign: 'center', minWidth: 96 }}>{p.name}<div style={{ fontWeight: 500, marginTop: 2 }}>{rateText(p)}</div></th>)}
                  <th style={{ ...th, ...right }}>Commission</th>
                  <th style={{ ...th, ...right }}>Payslip Incentives</th>
                  <th style={th}></th>
                </tr>
              </thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.s.id}>
                    <td style={{ ...td, ...sticky, background: 'var(--white)', whiteSpace: 'nowrap' }}>
                      <div style={{ fontWeight: 600 }}>{nameOf(r.s)}</div>
                      <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>{r.s.role || ''}</div>
                    </td>
                    {columns.map(p => {
                      const q = saleOf(r.s.id, p.id)?.qty
                      return (
                        <td key={p.id} style={{ ...td, textAlign: 'center' }}>
                          <input key={`${selectedCutoff.id}-${q || 0}-${resetKey}`} type="number" min="0" step="1" inputMode="numeric" defaultValue={q || ''} placeholder="0" disabled={busy}
                            aria-label={`${p.name} sold by ${nameOf(r.s)}`}
                            onBlur={e => saveQty(r.s.id, p, e.target)} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }}
                            style={{ ...input, ...mono, width: 64, textAlign: 'center', padding: '6px' }} />
                          {entryQty(p.id, r.s.id) > 0 && <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--matcha-dark)', marginTop: 3, whiteSpace: 'nowrap' }}>+{entryQty(p.id, r.s.id)} staff entry</div>}
                        </td>
                      )
                    })}
                    <td style={{ ...td, ...mono, ...right, fontWeight: 700, color: r.commission ? 'var(--matcha-dark)' : 'var(--text-muted)' }}>{r.commission ? peso(r.commission) : '—'}</td>
                    <td style={{ ...td, ...mono, ...right }}>
                      {r.run ? peso(r.total) : '—'}
                      {r.other > 0 && <div style={{ fontSize: 10, color: 'var(--text-muted)', fontFamily: font }}>{peso(r.other)} typed by hand</div>}
                    </td>
                    <td style={{ ...td, whiteSpace: 'nowrap', fontSize: 11 }}>
                      {!r.run ? <span style={{ color: 'var(--text-muted)' }}>No payslip yet</span>
                        : r.changed ? <button onClick={() => apply([r])} disabled={busy || pending > 0} style={smallBtn}>Apply</button>
                        : r.commission > 0 ? <span style={{ color: 'var(--matcha-dark)', fontWeight: 700 }}>✓ On payslip</span> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td style={{ ...td, ...sticky, background: 'var(--surface)', fontWeight: 700 }}>Pieces sold</td>
                  {columns.map(p => <td key={p.id} style={{ ...td, ...mono, background: 'var(--surface)', textAlign: 'center', fontWeight: 700 }}>{sales.filter(s => s.product_id === p.id).reduce((t, s) => t + s.qty, 0) + entryQty(p.id)}</td>)}
                  <td style={{ ...td, ...mono, ...right, background: 'var(--surface)', fontWeight: 700 }}>{peso(total)}</td>
                  <td colSpan={2} style={{ ...td, background: 'var(--surface)' }}></td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      <div style={card}>
        <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 12 }}>Ceremony products</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 10, alignItems: 'end', marginBottom: 14 }}>
          <div><label style={label} htmlFor="inc-name">Product</label><input id="inc-name" style={input} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></div>
          <div><label style={label} htmlFor="inc-price">Selling price (₱)</label><input id="inc-price" type="number" min="0" style={input} value={form.price} onChange={e => setForm({ ...form, price: e.target.value })} /></div>
          <div><label style={label} htmlFor="inc-type">Commission type</label>
            <select id="inc-type" style={input} value={form.commission_type} onChange={e => setForm({ ...form, commission_type: e.target.value })}>
              <option value="fixed">₱ per piece</option><option value="percent">% of price</option>
            </select>
          </div>
          <div><label style={label} htmlFor="inc-value">Commission ({form.commission_type === 'percent' ? '%' : '₱'})</label><input id="inc-value" type="number" min="0" style={input} value={form.commission_value} onChange={e => setForm({ ...form, commission_value: e.target.value })} /></div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={saveProduct} disabled={busy} style={mainBtn(busy)}>{form.id ? 'Save changes' : 'Add product'}</button>
            {form.id && <button onClick={() => setForm(EMPTY)} style={smallBtn}>Cancel</button>}
          </div>
        </div>
        {visibleProducts.map(p => (
          <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', borderTop: '1px solid var(--border)', padding: '9px 0', fontSize: 12, opacity: p.is_active ? 1 : 0.55 }}>
            <span style={{ flex: 1, minWidth: 140, fontWeight: 600 }}>{p.name}</span>
            <span style={{ color: 'var(--text-muted)' }}>{num(p.price) > 0 ? `Price ${peso(num(p.price))}` : 'No price'}</span>
            <span style={{ ...mono, color: 'var(--matcha-dark)', fontWeight: 600 }}>{rateText(p)}</span>
            <button style={smallBtn} onClick={() => setForm({ id: p.id, name: p.name, price: String(num(p.price) || ''), commission_type: p.commission_type, commission_value: String(num(p.commission_value)) })}>Edit</button>
            <button style={smallBtn} onClick={() => toggleActive(p)}>{p.is_active ? 'Hide' : 'Show again'}</button>
          </div>
        ))}
        {hiddenCount > 0 && <button style={{ ...smallBtn, marginTop: 8 }} onClick={() => setShowHidden(v => !v)}>{showHidden ? 'Hide' : 'See'} {hiddenCount} hidden product{hiddenCount === 1 ? '' : 's'}</button>}
      </div>
    </div>
  )
}
