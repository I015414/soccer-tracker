import type { Payment, RentConfig, InitialBalance } from './types'
import {
  getMonthlyBreakdown,
  getAccumulatedBalance,
  getRentForMonth,
} from './calculations'

function allDataYears(payments: Payment[], initialBalances: InitialBalance[]): number[] {
  return Array.from(new Set([
    ...payments.map(p => {
      const d = p.type === 'monthly' && p.period_start
        ? new Date(p.period_start + 'T12:00:00Z')
        : new Date(p.payment_date)
      return d.getFullYear()
    }),
    ...initialBalances.map(b => Number(b.year)),
    new Date().getFullYear(),
  ])).sort()
}

function setCurrencyFmt(ws: Record<string, unknown>, XLSX: typeof import('xlsx'), rows: number, cols: number[]) {
  for (let r = 1; r <= rows; r++) {
    for (const c of cols) {
      const cell = ws[XLSX.utils.encode_cell({ r, c })] as { z?: string } | undefined
      if (cell) cell.z = '"$"#,##0.00'
    }
  }
}

export async function exportToExcel(
  payments: Payment[],
  rentConfigs: RentConfig[],
  initialBalances: InitialBalance[],
  selectedYear: number,
) {
  const XLSX = await import('xlsx')
  const wb = XLSX.utils.book_new()
  const years = allDataYears(payments, initialBalances)

  // ── Sheet 1: Payments (raw data, pivot-ready) ─────────────────────
  const paymentRows = payments
    .slice()
    .sort((a, b) => new Date(a.payment_date).getTime() - new Date(b.payment_date).getTime())
    .map(p => {
      const eff = p.type === 'monthly' && p.period_start
        ? new Date(p.period_start + 'T12:00:00Z')
        : new Date(p.payment_date)
      return {
        'Payment Date': new Date(p.payment_date).toLocaleDateString('en-US', { timeZone: 'UTC' }),
        'Year':   eff.getFullYear(),
        'Month':  eff.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }),
        'Player': p.player_name,
        'Email':  p.player_email ?? '',
        'Amount': Number(p.amount),
        'Type':   p.type === 'monthly' ? 'Monthly' : 'On Demand',
        'Source': p.source.charAt(0).toUpperCase() + p.source.slice(1),
        'Period': p.period_start ?? '',
        'Notes':  p.notes ?? '',
      }
    })

  const wsP = XLSX.utils.json_to_sheet(paymentRows)
  wsP['!cols'] = [
    { wch: 14 }, { wch: 6 }, { wch: 7 }, { wch: 24 }, { wch: 26 },
    { wch: 10 }, { wch: 12 }, { wch: 14 }, { wch: 12 }, { wch: 30 },
  ]
  setCurrencyFmt(wsP as Record<string, unknown>, XLSX, paymentRows.length, [5])
  XLSX.utils.book_append_sheet(wb, wsP, 'Payments')

  // ── Sheet 2: Monthly Summary (income / expense / balance per month) ─
  const summaryRows: Record<string, number | string>[] = []
  for (const y of years) {
    const breakdown   = getMonthlyBreakdown(payments, rentConfigs, y)
    const accumulated = getAccumulatedBalance(payments, rentConfigs, initialBalances, y)
    for (let i = 0; i < 12; i++) {
      const m    = breakdown[i]
      const rent = getRentForMonth(rentConfigs, y, i + 1)
      summaryRows.push({
        'Year':                    y,
        'Month':                   m.monthLabel,
        'Monthly Players ($)':     m.monthlyTotal,
        'On Demand ($)':           m.onDemandTotal,
        'Admin Contribution ($)':  m.adminContribution,
        'Total Collected ($)':     m.total,
        'Rent ($)':                rent,
        'Balance ($)':             m.total - rent,
        'Accumulated ($)':         accumulated[i].accumulated,
      })
    }
  }

  const wsS = XLSX.utils.json_to_sheet(summaryRows)
  wsS['!cols'] = [
    { wch: 6 }, { wch: 7 }, { wch: 20 }, { wch: 14 },
    { wch: 22 }, { wch: 18 }, { wch: 10 }, { wch: 12 }, { wch: 15 },
  ]
  setCurrencyFmt(wsS as Record<string, unknown>, XLSX, summaryRows.length, [2, 3, 4, 5, 6, 7, 8])
  XLSX.utils.book_append_sheet(wb, wsS, 'Monthly Summary')

  // ── Sheet 3: Player Totals ────────────────────────────────────────
  const playerMap = new Map<string, { monthly: number; onDemand: number; count: number }>()
  for (const p of payments) {
    const v = playerMap.get(p.player_name) ?? { monthly: 0, onDemand: 0, count: 0 }
    if (p.type === 'monthly') v.monthly += Number(p.amount)
    else v.onDemand += Number(p.amount)
    v.count++
    playerMap.set(p.player_name, v)
  }
  const playerRows = Array.from(playerMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([name, v]) => ({
      'Player':                 name,
      'Monthly ($)':            v.monthly,
      'On Demand ($)':          v.onDemand,
      'Total Paid ($)':         v.monthly + v.onDemand,
      '# Transactions':         v.count,
    }))

  const wsPl = XLSX.utils.json_to_sheet(playerRows)
  wsPl['!cols'] = [{ wch: 24 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 15 }]
  setCurrencyFmt(wsPl as Record<string, unknown>, XLSX, playerRows.length, [1, 2, 3])
  XLSX.utils.book_append_sheet(wb, wsPl, 'Player Totals')

  // ── Sheet 4: Settings (rent config + initial balances) ───────────
  const rentRows = rentConfigs
    .slice()
    .sort((a, b) => a.effective_from.localeCompare(b.effective_from))
    .map(r => ({
      'Effective From':          r.effective_from,
      'Monthly Rent ($)':        Number(r.monthly_amount),
      'Admin Contribution ($)':  Number(r.admin_contribution ?? 0),
    }))

  const wsR = XLSX.utils.json_to_sheet(rentRows)
  wsR['!cols'] = [{ wch: 15 }, { wch: 16 }, { wch: 22 }]
  setCurrencyFmt(wsR as Record<string, unknown>, XLSX, rentRows.length, [1, 2])

  // Append initial balances below, with a gap
  if (initialBalances.length > 0) {
    const startRow = rentRows.length + 3
    XLSX.utils.sheet_add_aoa(wsR, [['Initial Balances']], { origin: { r: startRow, c: 0 } })
    XLSX.utils.sheet_add_aoa(wsR, [['Year', 'Amount ($)', 'Notes']], { origin: { r: startRow + 1, c: 0 } })
    const ibRows = initialBalances
      .slice()
      .sort((a, b) => a.year - b.year)
      .map(b => [b.year, Number(b.amount), b.notes ?? ''])
    XLSX.utils.sheet_add_aoa(wsR, ibRows, { origin: { r: startRow + 2, c: 0 } })
    for (let r = startRow + 2; r < startRow + 2 + ibRows.length; r++) {
      const cell = wsR[XLSX.utils.encode_cell({ r, c: 1 })] as { z?: string } | undefined
      if (cell) cell.z = '"$"#,##0.00'
    }
  }

  XLSX.utils.book_append_sheet(wb, wsR, 'Settings')

  // ── Download ──────────────────────────────────────────────────────
  const dateStr = new Date().toISOString().slice(0, 10)
  XLSX.writeFile(wb, `soccer-tracker-${selectedYear}-export-${dateStr}.xlsx`)
}
