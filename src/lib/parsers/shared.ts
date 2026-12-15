export type PaymentType = 'monthly' | 'on_demand' | 'unknown'

export interface StagingRow {
  id: string
  source: 'venmo' | 'zelle'
  venmo_transaction_id?: string
  zelle_key_base?: string
  player_name: string
  raw_amount: number
  note: string
  payment_date: string
  included: boolean
  is_duplicate?: boolean
  type: PaymentType
  count: number
  unit_amount: number
  period_start: string
  is_split_child?: boolean
  // Split amount tracking
  split_group_id?: string       // shared UUID for all rows from the same original transaction
  split_original_amount?: number // original full transaction amount
  split_suffix?: string          // 'p' for parent, 'c1'/'c2'/... for children — used in dedup keys
}

export function classifyAmount(
  amount: number,
  monthlyFee = 53,
  onDemandFee = 20,
): { type: PaymentType; count: number; unit_amount: number } {
  if (amount <= 0) return { type: 'unknown', count: 1, unit_amount: amount }

  const isMonthly  = monthlyFee  > 0 && Number.isFinite(amount / monthlyFee)  && amount % monthlyFee  === 0
  const isOnDemand = onDemandFee > 0 && Number.isFinite(amount / onDemandFee) && amount % onDemandFee === 0

  if (isMonthly  && !isOnDemand) return { type: 'monthly',   count: amount / monthlyFee,  unit_amount: monthlyFee }
  if (isOnDemand && !isMonthly)  return { type: 'on_demand', count: amount / onDemandFee, unit_amount: onDemandFee }
  // Ambiguous (divisible by both) or neither
  return { type: 'unknown', count: 1, unit_amount: amount }
}

export function defaultPeriodStart(paymentDate: string): string {
  const d = new Date(paymentDate)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  return `${y}-${m}-21`
}
