import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import type { Payment, RentConfig, InitialBalance, PaymentConfig } from '../../lib/types'

interface BackupFile {
  schema_version: number
  app: string
  exported_at: string
  data: {
    payments: Payment[]
    rent_config: RentConfig[]
    initial_balance: InitialBalance[]
    payment_config: PaymentConfig[]
  }
}

function triggerDownload(content: string, filename: string) {
  const blob = new Blob([content], { type: 'application/json' })
  const url  = URL.createObjectURL(blob)
  const a    = document.createElement('a')
  a.href     = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

export default function BackupRestore() {
  const [backupLoading,  setBackupLoading]  = useState(false)
  const [restoreLoading, setRestoreLoading] = useState(false)
  const [backupMsg,      setBackupMsg]      = useState<{ ok: boolean; text: string } | null>(null)
  const [restoreMsg,     setRestoreMsg]     = useState<{ ok: boolean; text: string } | null>(null)
  const [pending,        setPending]        = useState<BackupFile | null>(null)

  // ── Backup ────────────────────────────────────────────────────────
  async function handleBackup() {
    setBackupLoading(true)
    setBackupMsg(null)
    const [p, r, b, pc] = await Promise.all([
      supabase.from('payments').select('*').order('payment_date', { ascending: true }),
      supabase.from('rent_config').select('*').order('effective_from', { ascending: true }),
      supabase.from('initial_balance').select('*').order('year', { ascending: true }),
      supabase.from('payment_config').select('*').order('effective_from', { ascending: true }),
    ])
    if (p.error || r.error || b.error || pc.error) {
      setBackupMsg({ ok: false, text: 'Failed to fetch data. Check your connection.' })
      setBackupLoading(false)
      return
    }
    const backup: BackupFile = {
      schema_version: 1,
      app: 'soccer-tracker',
      exported_at: new Date().toISOString(),
      data: {
        payments:        p.data as Payment[],
        rent_config:     r.data as RentConfig[],
        initial_balance: b.data as InitialBalance[],
        payment_config:  pc.data as PaymentConfig[],
      },
    }
    const dateStr  = new Date().toISOString().slice(0, 10)
    triggerDownload(JSON.stringify(backup, null, 2), `soccer-tracker-backup-${dateStr}.json`)
    setBackupMsg({
      ok: true,
      text: `Backup downloaded — ${(p.data as Payment[]).length} payments, ` +
            `${(r.data as RentConfig[]).length} rent configs, ` +
            `${(b.data as InitialBalance[]).length} initial balances, ` +
            `${(pc.data as PaymentConfig[]).length} payment configs.`,
    })
    setBackupLoading(false)
  }

  // ── Restore: file selection ───────────────────────────────────────
  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    e.target.value = ''
    setRestoreMsg(null)
    try {
      const parsed = JSON.parse(await file.text()) as BackupFile
    if (parsed.schema_version !== 1 || parsed.app !== 'soccer-tracker' || !parsed.data?.payments) {
        setRestoreMsg({ ok: false, text: 'Invalid backup file. Make sure this is a soccer-tracker backup.' })
        return
      }
      setPending(parsed)
    } catch {
      setRestoreMsg({ ok: false, text: 'Could not parse the file. Make sure it is a valid JSON backup.' })
    }
  }

  // ── Restore: confirm ──────────────────────────────────────────────
  async function handleConfirmRestore() {
    if (!pending) return
    setRestoreLoading(true)
    setRestoreMsg(null)
    const { data } = pending

    const results = await Promise.all([
      data.payments.length > 0
        ? supabase.from('payments').upsert(data.payments, { onConflict: 'id' })
        : Promise.resolve({ error: null }),
      data.rent_config.length > 0
        ? supabase.from('rent_config').upsert(data.rent_config, { onConflict: 'id' })
        : Promise.resolve({ error: null }),
      data.initial_balance.length > 0
        ? supabase.from('initial_balance').upsert(data.initial_balance, { onConflict: 'id' })
        : Promise.resolve({ error: null }),
      (data.payment_config ?? []).length > 0
        ? supabase.from('payment_config').upsert(data.payment_config, { onConflict: 'id' })
        : Promise.resolve({ error: null }),
    ])

    const firstError = results.map(r => r.error).find(Boolean)
    if (firstError) {
      setRestoreMsg({ ok: false, text: firstError.message })
      setRestoreLoading(false)
      return
    }

    setPending(null)
    setRestoreMsg({
      ok: true,
      text: `Restored — ${data.payments.length} payments, ` +
            `${data.rent_config.length} rent configs, ` +
            `${data.initial_balance.length} initial balances. ` +
            'Reload the page to see the updated data.',
    })
    setRestoreLoading(false)
  }

  return (
    <div className="space-y-6 max-w-lg">

      {/* ── Backup ────────────────────────────────────────────────── */}
      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-gray-700">Download Backup</h3>
        <p className="text-xs text-gray-500">
          Downloads a full snapshot of all payments, rent config, and initial balances as a JSON file.
          Safe to run at any time — it only reads data.
        </p>
        <button
          onClick={handleBackup}
          disabled={backupLoading}
          className="bg-blue-500 hover:bg-blue-600 disabled:opacity-50 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
        >
          {backupLoading ? 'Preparing…' : 'Download Backup'}
        </button>
        {backupMsg && (
          <p className={`text-xs rounded px-3 py-2 border ${
            backupMsg.ok
              ? 'text-green-700 bg-green-50 border-green-200'
              : 'text-red-600 bg-red-50 border-red-200'
          }`}>
            {backupMsg.text}
          </p>
        )}
      </section>

      <hr className="border-gray-100" />

      {/* ── Restore ───────────────────────────────────────────────── */}
      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-gray-700">Restore from Backup</h3>
        <p className="text-xs text-gray-500">
          Loads a previously downloaded backup. Existing records with matching IDs are updated;
          new records are inserted. Records not in the backup are left untouched.
        </p>

        {!pending ? (
          <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-gray-300 bg-white hover:bg-gray-50 cursor-pointer text-sm text-gray-700 transition-colors">
            Choose backup file…
            <input type="file" accept=".json" className="hidden" onChange={handleFileSelect} />
          </label>
        ) : (
          <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 space-y-3">
            <p className="text-xs font-medium text-amber-800">
              Ready to restore backup from{' '}
              {new Date(pending.exported_at).toLocaleString('en-US', {
                dateStyle: 'medium', timeStyle: 'short',
              })}:
            </p>
            <ul className="text-xs text-amber-700 list-disc list-inside space-y-0.5">
              <li>{pending.data.payments.length} payments</li>
              <li>{pending.data.rent_config.length} rent configs</li>
              <li>{pending.data.initial_balance.length} initial balances</li>
            </ul>
            <div className="flex gap-2">
              <button
                onClick={handleConfirmRestore}
                disabled={restoreLoading}
                className="bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white px-4 py-1.5 rounded-lg text-sm font-medium transition-colors"
              >
                {restoreLoading ? 'Restoring…' : 'Confirm Restore'}
              </button>
              <button
                onClick={() => { setPending(null); setRestoreMsg(null) }}
                disabled={restoreLoading}
                className="px-4 py-1.5 rounded-lg border border-gray-300 text-sm text-gray-600 hover:bg-gray-50 transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {restoreMsg && (
          <p className={`text-xs rounded px-3 py-2 border ${
            restoreMsg.ok
              ? 'text-green-700 bg-green-50 border-green-200'
              : 'text-red-600 bg-red-50 border-red-200'
          }`}>
            {restoreMsg.text}
          </p>
        )}
      </section>
    </div>
  )
}
