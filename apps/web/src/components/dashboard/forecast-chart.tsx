"use client"

import { Area, AreaChart, CartesianGrid, ReferenceLine, XAxis, YAxis } from "recharts"
import { ChartConfig, ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart"
import type { ForecastDay } from "@/services/dashboard.service"

const chartConfig = {
  balance: { label: "Saldo previsto", color: "oklch(0.62 0.17 255)" },
} satisfies ChartConfig

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" })

const shortDate = (iso: string) => {
  const [, m, d] = iso.split("-")
  return `${d}/${m}`
}

export function ForecastChart({ days, hidden }: { days: ForecastDay[]; hidden: boolean }) {
  const data = days.map((d) => ({ date: d.date, balance: d.balance }))
  return (
    <ChartContainer config={chartConfig} className="min-h-[280px] max-h-[280px] w-full">
      <AreaChart accessibilityLayer data={data}>
        <CartesianGrid vertical={false} strokeDasharray="3 3" className="stroke-border/30" />
        <XAxis
          dataKey="date"
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          minTickGap={32}
          tickFormatter={shortDate}
          tick={{ fontSize: 13, fill: "currentColor" }}
        />
        <YAxis
          tickLine={false}
          axisLine={false}
          width={hidden ? 8 : 56}
          tickFormatter={(v) => (hidden ? "" : `R$${(v / 1000).toFixed(0)}k`)}
          tick={{ fontSize: 13, fill: "currentColor" }}
        />
        <ReferenceLine y={0} className="stroke-rose-400/60" strokeDasharray="4 4" />
        <ChartTooltip
          content={
            <ChartTooltipContent
              labelFormatter={(_, payload) => shortDate(String(payload?.[0]?.payload?.date ?? ""))}
              formatter={(value) => (hidden ? "R$ ****" : brl.format(Number(value)))}
            />
          }
        />
        <defs>
          <linearGradient id="fillForecast" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="var(--color-balance)" stopOpacity={0.3} />
            <stop offset="95%" stopColor="var(--color-balance)" stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <Area
          dataKey="balance"
          type="stepAfter"
          fill="url(#fillForecast)"
          stroke="var(--color-balance)"
          strokeWidth={2}
        />
      </AreaChart>
    </ChartContainer>
  )
}
