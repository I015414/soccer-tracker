import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell, ReferenceLine,
} from 'recharts'
import type { AccumulatedData } from '../../lib/calculations'
import { getRentForMonth } from '../../lib/calculations'
import type { RentConfig } from '../../lib/types'

const fmt = (v: number) => `$${v.toFixed(0)}`

const MONTH_LABELS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']

function computeRentPeriods(rentConfigs: RentConfig[], year: number) {
  const byMonth = MONTH_LABELS.map((label, i) => ({
    label,
    rent: getRentForMonth(rentConfigs, year, i + 1),
  }))
  const periods: { amount: number; startLabel: string; endLabel: string; rangeLabel: string }[] = []
  let i = 0
  while (i < 12) {
    const rent = byMonth[i].rent
    let j = i
    while (j < 12 && byMonth[j].rent === rent) j++
    if (rent > 0) {
      const startLabel = byMonth[i].label
      const endLabel = byMonth[j - 1].label
      periods.push({
        amount: rent,
        startLabel,
        endLabel,
        rangeLabel: startLabel === endLabel ? startLabel : `${startLabel}–${endLabel}`,
      })
    }
    i = j
  }
  return periods
}

const RENT_COLORS = ['#EF4444', '#8B5CF6', '#F59E0B', '#10B981']

export default function AccumulatedChart({ data, rentConfigs, year }: { data: AccumulatedData[]; rentConfigs: RentConfig[]; year: number }) {
  const rentPeriods = computeRentPeriods(rentConfigs, year)
  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4">
      <h2 className="text-sm font-semibold text-gray-700 mb-4">$ Accumulated</h2>
      <ResponsiveContainer width="100%" height={240}>
        <BarChart data={data} margin={{ top: 4, right: 8, left: 8, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f0f0f0" />
          <XAxis dataKey="monthLabel" tick={{ fontSize: 12 }} axisLine={false} tickLine={false} />
          <YAxis tickFormatter={fmt} tick={{ fontSize: 11 }} axisLine={false} tickLine={false} width={64} />
          <Tooltip formatter={(v: number) => [`$${v.toFixed(2)}`, 'Balance']} />
          <ReferenceLine y={0} stroke="#d1d5db" />
          {rentPeriods.map((p, idx) => (
            <ReferenceLine
              key={idx}
              segment={[{ x: p.startLabel, y: p.amount }, { x: p.endLabel, y: p.amount }]}
              stroke={RENT_COLORS[idx % RENT_COLORS.length]}
              strokeDasharray="6 3"
              strokeWidth={2}
            />
          ))}
          <Bar dataKey="accumulated" name="Balance" radius={[3, 3, 0, 0]}>
            {data.map((entry, i) => (
              <Cell key={i} fill={entry.accumulated >= 0 ? '#4472C4' : '#EF4444'} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
      {rentPeriods.length > 0 && (
        <div className="flex flex-wrap gap-x-5 gap-y-1 mt-2 justify-end">
          {rentPeriods.map((p, idx) => {
            const color = RENT_COLORS[idx % RENT_COLORS.length]
            return (
              <div key={idx} className="flex items-center gap-1.5 text-xs" style={{ color }}>
                <svg width="24" height="4" className="flex-shrink-0">
                  <line x1="0" y1="2" x2="24" y2="2" stroke={color} strokeWidth="2" strokeDasharray="5 2" />
                </svg>
                <span>Court Rent {p.rangeLabel}: ${p.amount.toLocaleString()}</span>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
