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
  const periods: { amount: number; rangeLabel: string }[] = []
  let i = 0
  while (i < 12) {
    const rent = byMonth[i].rent
    let j = i
    while (j < 12 && byMonth[j].rent === rent) j++
    if (rent > 0) {
      const from = byMonth[i].label
      const to = byMonth[j - 1].label
      periods.push({ amount: rent, rangeLabel: from === to ? from : `${from}–${to}` })
    }
    i = j
  }
  return periods
}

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
              y={p.amount}
              stroke="#EF4444"
              strokeDasharray="6 3"
              strokeWidth={2}
              label={{ value: `Rent ${p.rangeLabel} $${p.amount}`, fill: '#EF4444', fontSize: 11, position: 'insideTopRight' }}
            />
          ))}
          <Bar
            dataKey="accumulated" name="Balance" radius={[3, 3, 0, 0]}
          >
            {data.map((entry, i) => (
              <Cell key={i} fill={entry.accumulated >= 0 ? '#4472C4' : '#EF4444'} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
