import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import type { PaymentConfig, RentConfig } from '../../lib/types'

interface EditState {
  effective_from: string
  monthly_fee: string
  on_demand_fee: string
}

// Proportional admin contribution: scales the latest admin_contribution by the fee ratio
function suggestAdminContrib(
  latestAdminContrib: number,
  latestMonthlyFee: number,
  newMonthlyFee: number,
): number {
  if (latestMonthlyFee <= 0 || newMonthlyFee <= 0) return latestAdminContrib
  return Math.round((latestAdminContrib * (newMonthlyFee / latestMonthlyFee)) * 100) / 100
}

export default function PaymentConfigPanel() {
  const [configs, setConfigs]           = useState<PaymentConfig[]>([])
  const [latestRent, setLatestRent]     = useState<RentConfig | null>(null)
  const [loading, setLoading]           = useState(false)
  const [error, setError]               = useState('')
  const [success, setSuccess]           = useState(false)

  // Add-new form
  const [effectiveFrom, setEffectiveFrom] = useState('')
  const [monthlyFee, setMonthlyFee]       = useState('')
  const [onDemandFee, setOnDemandFee]     = useState('')
  const [updateAdminContrib, setUpdateAdminContrib] = useState(true)

  // Edit / delete
  const [editId, setEditId]         = useState<string | null>(null)
  const [editState, setEditState]   = useState<EditState>({ effective_from: '', monthly_fee: '', on_demand_fee: '' })
  const [editLoading, setEditLoading] = useState(false)
  const [editError, setEditError]   = useState('')
  const [deleteId, setDeleteId]     = useState<string | null>(null)
  const [deleteLoading, setDeleteLoading] = useState(false)
  const [deleteError, setDeleteError] = useState('')

  async function fetchAll() {
    const [pc, rc] = await Promise.all([
      supabase.from('payment_config').select('*').order('effective_from', { ascending: false }),
      supabase.from('rent_config').select('*').order('effective_from', { ascending: false }).limit(1),
    ])
    setConfigs((pc.data ?? []) as PaymentConfig[])
    setLatestRent(rc.data?.[0] as RentConfig ?? null)
  }

  useEffect(() => { fetchAll() }, [])

  // Derive latest payment fee for proportional calculation
  const latestMonthlyFee = configs.length > 0 ? Number(configs[0].monthly_fee) : 53

  // Suggested admin contribution based on the new monthly fee being typed
  const newMonthlyFeeNum  = parseFloat(monthlyFee) || 0
  const currentAdminContrib = latestRent ? Number(latestRent.admin_contribution ?? 0) : 48
  const suggestedContrib  = newMonthlyFeeNum > 0
    ? suggestAdminContrib(currentAdminContrib, latestMonthlyFee, newMonthlyFeeNum)
    : currentAdminContrib

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true); setError(''); setSuccess(false)

    const { error: pcErr } = await supabase.from('payment_config').insert({
      effective_from: effectiveFrom,
      monthly_fee:    parseFloat(monthlyFee),
      on_demand_fee:  parseFloat(onDemandFee),
    })
    if (pcErr) { setError(pcErr.message); setLoading(false); return }

    // Optionally create a new rent_config row with updated admin contribution
    if (updateAdminContrib && latestRent) {
      const { error: rcErr } = await supabase.from('rent_config').insert({
        effective_from:     effectiveFrom,
        monthly_amount:     Number(latestRent.monthly_amount),
        admin_contribution: suggestedContrib,
      })
      if (rcErr) { setError(`Payment rates saved, but rent config update failed: ${rcErr.message}`); setLoading(false); fetchAll(); return }
    }

    setSuccess(true)
    setEffectiveFrom(''); setMonthlyFee(''); setOnDemandFee('')
    setUpdateAdminContrib(true)
    fetchAll()
    setLoading(false)
  }

  function startEdit(c: PaymentConfig) {
    setEditId(c.id)
    setEditState({
      effective_from: c.effective_from,
      monthly_fee:    Number(c.monthly_fee).toFixed(2),
      on_demand_fee:  Number(c.on_demand_fee).toFixed(2),
    })
    setEditError('')
  }

  async function handleSaveEdit(id: string) {
    setEditLoading(true); setEditError('')
    const { error: err } = await supabase.from('payment_config').update({
      effective_from: editState.effective_from,
      monthly_fee:    parseFloat(editState.monthly_fee),
      on_demand_fee:  parseFloat(editState.on_demand_fee),
    }).eq('id', id)
    if (err) { setEditError(err.message) } else { setEditId(null); fetchAll() }
    setEditLoading(false)
  }

  async function handleDelete(id: string) {
    setDeleteLoading(true); setDeleteError('')
    const { error: err } = await supabase.from('payment_config').delete().eq('id', id)
    if (err) { setDeleteError(err.message) } else { setDeleteId(null); fetchAll() }
    setDeleteLoading(false)
  }

  return (
    <div className="max-w-xl space-y-6">
      <p className="text-sm text-gray-600">
        Payment rates apply from their effective date onward. When you change the monthly fee, the
        admin contribution in Court Rent can be updated proportionally.
      </p>

      {/* ── Existing configs ───────────────────────────────────────── */}
      <div className="rounded-lg border border-gray-200 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-xs text-gray-500 uppercase tracking-wide">
            <tr>
              <th className="px-4 py-2 text-left">Effective From</th>
              <th className="px-4 py-2 text-right">Monthly Fee</th>
              <th className="px-4 py-2 text-right">On Demand Fee</th>
              <th className="px-4 py-2 w-20"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {configs.map(c =>
              editId === c.id ? (
                <tr key={c.id} className="bg-blue-50">
                  <td className="px-2 py-2">
                    <input type="date" value={editState.effective_from}
                      onChange={e => setEditState(s => ({ ...s, effective_from: e.target.value }))}
                      className="w-full px-2 py-1 border border-blue-300 rounded text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
                    />
                  </td>
                  <td className="px-2 py-2">
                    <input type="number" min="0" step="0.01" value={editState.monthly_fee}
                      onChange={e => setEditState(s => ({ ...s, monthly_fee: e.target.value }))}
                      className="w-full px-2 py-1 border border-blue-300 rounded text-xs text-right font-mono focus:outline-none focus:ring-1 focus:ring-blue-500"
                    />
                  </td>
                  <td className="px-2 py-2">
                    <input type="number" min="0" step="0.01" value={editState.on_demand_fee}
                      onChange={e => setEditState(s => ({ ...s, on_demand_fee: e.target.value }))}
                      className="w-full px-2 py-1 border border-blue-300 rounded text-xs text-right font-mono focus:outline-none focus:ring-1 focus:ring-blue-500"
                    />
                  </td>
                  <td className="px-2 py-2">
                    <div className="flex gap-1 justify-end">
                      <button onClick={() => handleSaveEdit(c.id)} disabled={editLoading}
                        className="px-2 py-1 bg-blue-500 hover:bg-blue-600 disabled:opacity-50 text-white text-xs rounded transition-colors">
                        {editLoading ? '…' : 'Save'}
                      </button>
                      <button onClick={() => setEditId(null)}
                        className="px-2 py-1 text-gray-500 text-xs rounded border border-gray-300 hover:border-gray-400 transition-colors">
                        Cancel
                      </button>
                    </div>
                    {editError && <p className="text-xs text-red-600 mt-1">{editError}</p>}
                  </td>
                </tr>
              ) : deleteId === c.id ? (
                <tr key={c.id} className="bg-red-50">
                  <td colSpan={3} className="px-4 py-2 text-sm text-red-700">
                    Delete this entry? This cannot be undone.
                    {deleteError && <span className="block text-xs text-red-600 mt-0.5">{deleteError}</span>}
                  </td>
                  <td className="px-2 py-2">
                    <div className="flex gap-1 justify-end">
                      <button onClick={() => handleDelete(c.id)} disabled={deleteLoading}
                        className="px-2 py-1 bg-red-500 hover:bg-red-600 disabled:opacity-50 text-white text-xs rounded transition-colors">
                        {deleteLoading ? '…' : 'Delete'}
                      </button>
                      <button onClick={() => { setDeleteId(null); setDeleteError('') }}
                        className="px-2 py-1 text-gray-500 text-xs rounded border border-gray-300 transition-colors">
                        Cancel
                      </button>
                    </div>
                  </td>
                </tr>
              ) : (
                <tr key={c.id} className="bg-white hover:bg-gray-50 group">
                  <td className="px-4 py-2 text-gray-700">
                    {new Date(c.effective_from + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })}
                  </td>
                  <td className="px-4 py-2 text-right font-mono text-gray-800">${Number(c.monthly_fee).toFixed(2)}</td>
                  <td className="px-4 py-2 text-right font-mono text-gray-800">${Number(c.on_demand_fee).toFixed(2)}</td>
                  <td className="px-4 py-2">
                    <div className="flex gap-1 justify-end opacity-0 group-hover:opacity-100 transition-opacity">
                      <button onClick={() => startEdit(c)}
                        className="px-2 py-1 text-blue-500 hover:text-blue-700 text-xs rounded border border-blue-200 hover:border-blue-400 transition-colors">
                        Edit
                      </button>
                      <button onClick={() => setDeleteId(c.id)}
                        className="px-2 py-1 text-red-400 hover:text-red-600 text-xs rounded border border-red-200 hover:border-red-400 transition-colors">
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              )
            )}
            {configs.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-4 text-center text-gray-400 text-xs">
                  No payment rates configured — using defaults ($53 monthly / $20 on demand)
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* ── Add new rate ──────────────────────────────────────────── */}
      <form onSubmit={handleAdd} className="space-y-4 border-t pt-4">
        <h3 className="text-sm font-semibold text-gray-700">Add New Rate</h3>

        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Effective From (21st)</label>
            <input type="date" required value={effectiveFrom} onChange={e => setEffectiveFrom(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Monthly Fee ($)</label>
            <input type="number" required min="0" step="0.01" value={monthlyFee}
              onChange={e => setMonthlyFee(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="53.00"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">On Demand Fee ($)</label>
            <input type="number" required min="0" step="0.01" value={onDemandFee}
              onChange={e => setOnDemandFee(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="20.00"
            />
          </div>
        </div>

        {/* Admin contribution suggestion */}
        {latestRent && newMonthlyFeeNum > 0 && newMonthlyFeeNum !== latestMonthlyFee && (
          <div className="bg-blue-50 border border-blue-200 rounded-lg px-4 py-3 space-y-2">
            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={updateAdminContrib}
                onChange={e => setUpdateAdminContrib(e.target.checked)}
                className="mt-0.5"
              />
              <span className="text-xs text-blue-800">
                Also add a Court Rent entry (same date, same rent{' '}
                <span className="font-mono">${Number(latestRent.monthly_amount).toFixed(2)}</span>)
                with admin contribution updated proportionally to{' '}
                <span className="font-semibold font-mono">${suggestedContrib.toFixed(2)}</span>
                {' '}(was <span className="font-mono">${currentAdminContrib.toFixed(2)}</span> at ${latestMonthlyFee.toFixed(2)}/month).
              </span>
            </label>
          </div>
        )}

        {error   && <p className="text-sm text-red-600">{error}</p>}
        {success && <p className="text-sm text-green-600">Payment rates saved.</p>}

        <button type="submit" disabled={loading}
          className="bg-blue-500 hover:bg-blue-600 disabled:opacity-50 text-white px-5 py-2 rounded-lg text-sm font-medium transition-colors">
          {loading ? 'Saving…' : 'Add Rate'}
        </button>
      </form>
    </div>
  )
}
