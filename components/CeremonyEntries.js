'use client'
import React, { useState, useEffect } from 'react'
import { CUTOFF_PERIODS } from '../lib/payroll'
import { payCutoffFor, entryCommission, commissionFor } from '../lib/incentives'
import { notifyOne } from '../lib/notify'

// Ceremony sales typed in by staff (Staff Portal → Ceremony Sales), waiting for a check.
// Approving sets which cutoff pays the commission; the Incentives tab then counts it.

const fmtDate = iso => new Date(iso + 'T00:00:00').toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' })
const txnKey = e => `${e.payment_mode}|${(e.transaction_no || '').trim().toLowerCase()}`

export default function CeremonyEntries({ supabase, selectedCutoff, products, approved, onChanged, showToast, peso }) {
  const [pending, setPending] = useState([])
  const [others, setOthers]   = useState([])   // all entries not rejected, to spot repeated transaction numbers
  const [paid, setPaid]       = useState(new Set())  // "staffId|cutoffId" of payslips already marked paid
  const [payOn, setPayOn]     = useState({})
  const [notes, setNotes]     = useState({})
  const [busy, setBusy]       = useState(false)
  const [showApproved, setShowApproved] = useState(false)

  useEffect(() => { load() }, [])

  async function load() {
    const [p, o, r] = await Promise.all([
      supabase.from('ceremony_sales_entries').select('*, staff(first_name,last_name), ceremony_sales_items(*)').eq('status', 'pending').order('sale_date'),
      supabase.from('ceremony_sales_entries').select('id,payment_mode,transaction_no,staff(first_name)').neq('status', 'rejected'),
      supabase.from('payroll_runs').select('staff_id,cutoff_id').eq('paid', true).gte('cutoff_end', '2026-12-31'),
    ])
    const err = p.error || o.error || r.error
    if (err) { showToast('❌', 'Staff sales: ' + err.message); return }
    setPending(p.data || []); setOthers(o.data || [])
    setPaid(new Set((r.data || []).map(x => `${x.staff_id}|${x.cutoff_id}`)))
  }

  const nameOf = e => `${e.staff?.first_name || ''} ${e.staff?.last_name || ''}`.trim() || 'Unknown staff'
  const productName = id => products.find(p => p.id === id)?.name || 'Item'
  const cutoffById = id => CUTOFF_PERIODS.find(c => c.id === Number(id))
  const cutoffOf = e => cutoffById(payOn[e.id]) || payCutoffFor(CUTOFF_PERIODS, e.sale_date, id => paid.has(`${e.staff_id}|${id}`))
  const repeatsOf = e => others.filter(o => o.id !== e.id && txnKey(o) === txnKey(e))
  const clear = pending.filter(e => cutoffOf(e) && !repeatsOf(e).length)

  // Only moves entries that still have the expected status and were not edited since they were loaded
  async function setStatus(e, patch) {
    const { data, error } = await supabase.from('ceremony_sales_entries')
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq('id', e.id).eq('status', e.status).eq('updated_at', e.updated_at).select('id')
    if (error) { showToast('❌', error.message); return false }
    if (!data?.length) { showToast('⚠️', `${nameOf(e)}'s entry was just changed. Check it again.`); return false }
    return true
  }

  async function approve(list) {
    if (list.length > 1 && !confirm(`Approve ${list.length} entries?\n\nTotal commission: ${peso(list.reduce((t, e) => t + entryCommission(e), 0))}`)) return
    setBusy(true)
    const done = []
    for (const e of list) {
      const cutoff = cutoffOf(e)
      if (!cutoff) { showToast('⚠️', 'Choose which cutoff pays this'); continue }
      if (await setStatus(e, { status: 'approved', pay_cutoff_id: cutoff.id, review_note: null, reviewed_at: new Date().toISOString() })) done.push({ e, cutoff })
    }
    // One notification per person, not per entry
    for (const staffId of new Set(done.map(d => d.e.staff_id))) {
      const mine = done.filter(d => d.e.staff_id === staffId)
      notifyOne(staffId, { type: 'general', title: '🍵 Ceremony sales approved', message: `${mine.length} entr${mine.length === 1 ? 'y' : 'ies'} approved, ${peso(mine.reduce((t, d) => t + entryCommission(d.e), 0))} commission. Pays on: ${[...new Set(mine.map(d => d.cutoff.label))].join('; ')}.` }).catch(() => {})
    }
    if (done.length) showToast('✅', `${done.length} approved, pays on ${[...new Set(done.map(d => d.cutoff.label))].join('; ')}`)
    setBusy(false); await load(); onChanged()
  }

  async function reject(e) {
    const note = (notes[e.id] || '').trim()
    if (!note) { showToast('⚠️', 'Type the reason first, so they know what to fix'); return }
    setBusy(true)
    if (await setStatus(e, { status: 'rejected', pay_cutoff_id: null, review_note: note, reviewed_at: new Date().toISOString() })) {
      showToast('↩️', 'Entry rejected')
      notifyOne(e.staff_id, { type: 'general', title: '🍵 Ceremony sale not approved', message: `${fmtDate(e.sale_date)}, ${e.payment_mode} ${e.transaction_no}: ${note}` }).catch(() => {})
    }
    setBusy(false); await load()
  }

  async function undo(e) {
    if (!confirm(`Move ${nameOf(e)}'s ${fmtDate(e.sale_date)} sale back to waiting?\n\nIf its commission is already on a payslip, click Apply again after this.`)) return
    setBusy(true)
    if (await setStatus(e, { status: 'pending', pay_cutoff_id: null, reviewed_at: null })) showToast('↩️', 'Back to waiting')
    setBusy(false); await load(); onChanged()
  }

  const font = "'DM Sans',sans-serif"
  const card = { background: 'var(--white)', border: '1px solid var(--border)', borderRadius: 13, padding: 18, marginBottom: 16 }
  const muted = { fontSize: 11, color: 'var(--text-muted)' }
  const mono = { fontFamily: "'DM Mono',monospace" }
  const field = { background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, padding: '6px 9px', fontSize: 11, fontFamily: font, color: 'var(--text-primary)', outline: 'none' }
  const mainBtn = { background: 'var(--matcha-dark)', color: 'white', border: 'none', borderRadius: 8, padding: '7px 13px', fontSize: 11, fontWeight: 700, cursor: 'pointer', opacity: busy ? 0.5 : 1, fontFamily: font, whiteSpace: 'nowrap' }
  const smallBtn = { ...mainBtn, background: 'var(--surface)', color: 'var(--text-muted)', border: '1px solid var(--border)' }

  const details = e => (
    <div style={{ flex: 1, minWidth: 240 }}>
      <div style={{ fontSize: 13, fontWeight: 700 }}>{nameOf(e)} <span style={{ ...mono, color: 'var(--matcha-dark)' }}>{peso(entryCommission(e))}</span></div>
      <div style={{ ...muted, marginTop: 2 }}>{fmtDate(e.sale_date)} · {e.payment_mode} · No. <b>{e.transaction_no}</b></div>
      {e.ceremony_sales_items.map(x => <div key={x.id} style={{ fontSize: 11, marginTop: 3 }}>{x.qty} × {productName(x.product_id)} <span style={muted}>({peso(commissionFor(x, x.qty))})</span></div>)}
    </div>
  )

  return (
    <div style={card}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 220 }}>
          <div style={{ fontWeight: 700, fontSize: 14 }}>Staff sales entries{pending.length > 0 ? `: ${pending.length} to check` : ''}</div>
          <div style={{ ...muted, marginTop: 2 }}>{pending.length ? 'Check the transaction number, then approve. Commission pays at the end of the month.' : 'Nothing to check right now. New entries from the Staff Portal show up here.'}</div>
        </div>
        {clear.length > 1 && <button onClick={() => approve(clear)} disabled={busy} style={mainBtn}>Approve all {clear.length}</button>}
      </div>

      {pending.map(e => {
        const repeats = repeatsOf(e), cutoff = cutoffOf(e)
        return (
          <div key={e.id} style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'flex-start', borderTop: '1px solid var(--border)', marginTop: 12, paddingTop: 12 }}>
            <div style={{ flex: 1, minWidth: 240 }}>
              {details(e)}
              {repeats.length > 0 && <div style={{ fontSize: 11, fontWeight: 700, color: '#c0392b', marginTop: 5 }}>⚠️ Same transaction number as another entry by {[...new Set(repeats.map(o => o.staff?.first_name || 'someone'))].join(', ')}</div>}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 7, minWidth: 230 }}>
              <label style={{ ...muted, display: 'flex', alignItems: 'center', gap: 6 }}>Pays on
                <select value={cutoff?.id || ''} onChange={ev => setPayOn(prev => ({ ...prev, [e.id]: ev.target.value }))} style={{ ...field, flex: 1 }}>
                  {!cutoff && <option value="">Choose a cutoff</option>}
                  {CUTOFF_PERIODS.filter(c => c.end >= e.sale_date).map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
                </select>
              </label>
              <input value={notes[e.id] || ''} onChange={ev => setNotes(prev => ({ ...prev, [e.id]: ev.target.value }))} placeholder="Reason, if rejecting" aria-label="Reason, if rejecting" style={field} />
              <div style={{ display: 'flex', gap: 7 }}>
                <button onClick={() => approve([e])} disabled={busy} style={{ ...mainBtn, flex: 1 }}>Approve</button>
                <button onClick={() => reject(e)} disabled={busy} style={{ ...smallBtn, flex: 1 }}>Reject</button>
              </div>
            </div>
          </div>
        )
      })}

      {approved.length > 0 && (
        <div style={{ borderTop: '1px solid var(--border)', marginTop: 12, paddingTop: 10 }}>
          <button onClick={() => setShowApproved(v => !v)} style={smallBtn}>{showApproved ? 'Hide' : 'See'} {approved.length} approved for {selectedCutoff.label}</button>
          {showApproved && approved.map(e => (
            <div key={e.id} style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-start', padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
              {details(e)}
              <button onClick={() => undo(e)} disabled={busy} style={smallBtn}>Undo approval</button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
