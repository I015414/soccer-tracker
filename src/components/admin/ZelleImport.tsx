import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { parseBankCSV } from '../../lib/parsers/zelle'
import type { StagingRow } from '../../lib/parsers/shared'
import type { PaymentInsert, PaymentConfig } from '../../lib/types'
import ReviewTable from './ReviewTable'

function expandRows(rows: StagingRow[]): PaymentInsert[] {
  const result: PaymentInsert[] = []
  for (const row of rows) {
    if (!row.included || row.is_duplicate || row.type === 'unknown') continue
    for (let i = 0; i < row.count; i++) {
      const periodDate = new Date(row.period_start + 'T12:00:00Z')
      periodDate.setMonth(periodDate.getMonth() + i)
      const y = periodDate.getFullYear()
      const m = String(periodDate.getMonth() + 1).padStart(2, '0')
      const periodStart = `${y}-${m}-21`
      const baseKey = row.split_suffix
        ? `${row.zelle_key_base}_${row.split_suffix}`
        : row.zelle_key_base
      const zelleKey = baseKey ? `${baseKey}::${i}` : undefined
      result.push({
        player_name: row.player_name,
        amount: row.unit_amount,
        type: row.type as 'monthly' | 'on_demand',
        period_start: row.type === 'monthly' ? periodStart : undefined,
        payment_date: row.payment_date,
        source: 'zelle',
        zelle_key: zelleKey,
        notes: row.note || undefined,
      })
    }
  }
  return result
}

function fmtDate(d: Date) {
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) +
    ' at ' + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
}

export default function ZelleImport() {
  const [rows, setRows] = useState<StagingRow[]>([])
  const [loading, setLoading] = useState(false)
  const [status, setStatus] = useState<'idle' | 'reviewing' | 'done' | 'error'>('idle')
  const [stats, setStats] = useState<{ imported: number; skipped: number } | null>(null)
  const [errorMsg, setErrorMsg] = useState('')
  const [lastImported, setLastImported] = useState<Date | null>(null)
  const [monthlyFee, setMonthlyFee] = useState(53)
  const [onDemandFee, setOnDemandFee] = useState(20)

  useEffect(() => {
    supabase
      .from('payments')
      .select('created_at')
      .eq('source', 'zelle')
      .order('created_at', { ascending: false })
      .limit(1)
      .then(({ data }) => {
        if (data?.[0]) setLastImported(new Date(data[0].created_at))
      })
    supabase
      .from('payment_config')
      .select('*')
      .lte('effective_from', new Date().toISOString().slice(0, 10))
      .order('effective_from', { ascending: false })
      .limit(1)
      .then(({ data }) => {
        if (data?.[0]) {
          const cfg = data[0] as PaymentConfig
          setMonthlyFee(Number(cfg.monthly_fee))
          setOnDemandFee(Number(cfg.on_demand_fee))
        }
      })
  }, [])

  async function handleFile(file: File) {
    const text = await file.text()
    const parsed = parseBankCSV(text, monthlyFee, onDemandFee)
    if (parsed.length === 0) {
      setErrorMsg('No Zelle credit transactions found in this bank CSV.')
      setStatus('error')
      return
    }

    // Check which transactions already exist in DB (first period slot ::0)
    const checkKeys = parsed
      .map(r => r.zelle_key_base ? `${r.zelle_key_base}::0` : null)
      .filter(Boolean) as string[]
    const existingBases = new Set<string>()
    if (checkKeys.length > 0) {
      const { data: existing } = await supabase
        .from('payments')
        .select('zelle_key')
        .in('zelle_key', checkKeys)
      ;(existing ?? []).forEach((r: { zelle_key: string }) => {
        existingBases.add(r.zelle_key.replace(/::0$/, ''))
      })
    }

    setRows(parsed.map(r => ({
      ...r,
      is_duplicate: existingBases.has(r.zelle_key_base ?? ''),
    })))
    setStatus('reviewing')
    setErrorMsg('')
  }

  async function handleConfirm() {
    setLoading(true)
    setErrorMsg('')
    const toInsert = expandRows(rows)

    if (toInsert.length === 0) {
      setStats({ imported: 0, skipped: rows.filter(r => r.included).length })
      setStatus('done')
      setLoading(false)
      return
    }

    // Final dedup check before insert (handles edge cases like split rows)
    const keys = toInsert.map(r => r.zelle_key).filter(Boolean) as string[]
    const { data: existing } = await supabase.from('payments').select('zelle_key').in('zelle_key', keys)
    const existingKeys = new Set((existing ?? []).map((r: { zelle_key: string }) => r.zelle_key))
    const newRows = toInsert.filter(r => !existingKeys.has(r.zelle_key ?? ''))

    let imported = 0
    if (newRows.length > 0) {
      const { error } = await supabase.from('payments').insert(newRows)
      if (error) { setErrorMsg(error.message); setStatus('error'); setLoading(false); return }
      imported = newRows.length
    }
    setStats({ imported, skipped: toInsert.length - imported })
    setStatus('done')
    setLastImported(new Date())
    setLoading(false)
  }

  return (
    <div className="space-y-4">
      {status === 'idle' || status === 'error' ? (
        <>
          <div className="flex items-center justify-between">
            <p className="text-sm text-gray-600">
              Upload your bank statement CSV. Only Zelle credit transactions are imported. Review before confirming.
            </p>
            {lastImported && (
              <span className="text-xs text-gray-400 whitespace-nowrap ml-4">
                Last import: {fmtDate(lastImported)}
              </span>
            )}
          </div>
          <label className="flex flex-col items-center justify-center border-2 border-dashed border-gray-300 rounded-xl p-8 cursor-pointer hover:border-blue-400 hover:bg-blue-50 transition-colors">
            <span className="text-2xl mb-2">🏦</span>
            <span className="text-sm font-medium text-gray-600">Click to select a CSV file</span>
            <span className="text-xs text-gray-400 mt-1">Bank statement format (Citizens Bank / Zelle)</span>
            <input type="file" accept=".csv" className="hidden" onChange={e => { if (e.target.files?.[0]) handleFile(e.target.files[0]) }} />
          </label>
          {errorMsg && <p className="text-sm text-red-600">{errorMsg}</p>}
        </>
      ) : status === 'reviewing' ? (
        <>
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-gray-700">Review Zelle Transactions</h3>
            <div className="flex items-center gap-4">
              {lastImported && (
                <span className="text-xs text-gray-400">Last import: {fmtDate(lastImported)}</span>
              )}
              <button onClick={() => { setStatus('idle'); setRows([]) }} className="text-xs text-gray-400 hover:text-gray-600 underline">Cancel</button>
            </div>
          </div>
          <ReviewTable rows={rows} onChange={setRows} onConfirm={handleConfirm} loading={loading} />
        </>
      ) : (
        <div className="bg-green-50 border border-green-200 rounded-lg p-3 text-sm text-green-800">
          Import complete — <strong>{stats?.imported} new records</strong> added, {stats?.skipped} duplicate(s) skipped.
          <button onClick={() => { setStatus('idle'); setRows([]); setStats(null) }} className="ml-3 underline text-green-700">Import another</button>
        </div>
      )}
    </div>
  )
}
