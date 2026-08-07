"use client";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type {
  CashForecastPoint,
  CashFlowPoint,
  Holding,
  InvestmentProjectionPoint,
  NetWorthPoint,
  PortfolioSnapshot,
  SpendingCategory,
} from "@/lib/types";
import { formatCurrency } from "@/lib/utils";

const tooltipStyle = {
  background: "#ffffff",
  border: "1px solid #dde1e2",
  borderRadius: "10px",
  boxShadow: "0 8px 30px rgba(16,35,63,.12)",
  color: "#10233f",
  fontSize: 12,
};

export function CashFlowChart({ data }: { data: CashFlowPoint[] }) {
  return (
    <div className="h-[290px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 16, right: 10, left: -14, bottom: 0 }}>
          <defs>
            <linearGradient id="incomeFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#10233f" stopOpacity={0.16} />
              <stop offset="100%" stopColor="#10233f" stopOpacity={0} />
            </linearGradient>
            <linearGradient id="spendingFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#168467" stopOpacity={0.2} />
              <stop offset="100%" stopColor="#168467" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="#e7e9e7" strokeDasharray="4 4" vertical={false} />
          <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: "#72808d", fontSize: 12 }} dy={8} />
          <YAxis
            axisLine={false}
            tickLine={false}
            tick={{ fill: "#72808d", fontSize: 12 }}
            tickFormatter={(value) => `$${value / 1000}k`}
          />
          <Tooltip
            contentStyle={tooltipStyle}
            formatter={(value) => formatCurrency(Number(value))}
          />
          <Area
            type="monotone"
            dataKey="income"
            stroke="#10233f"
            strokeWidth={2.5}
            fill="url(#incomeFill)"
            activeDot={{ r: 4, fill: "#10233f" }}
          />
          <Area
            type="monotone"
            dataKey="spending"
            stroke="#168467"
            strokeWidth={2.5}
            fill="url(#spendingFill)"
            activeDot={{ r: 4, fill: "#168467" }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function NetWorthChart({ data }: { data: NetWorthPoint[] }) {
  return (
    <div className="h-[330px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 18, right: 12, left: -4, bottom: 0 }}>
          <defs>
            <linearGradient id="netWorthFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#168467" stopOpacity={0.26} />
              <stop offset="100%" stopColor="#168467" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="#e7e9e7" strokeDasharray="4 4" vertical={false} />
          <XAxis
            dataKey="label"
            axisLine={false}
            tickLine={false}
            tick={{ fill: "#72808d", fontSize: 12 }}
            dy={8}
          />
          <YAxis
            yAxisId="value"
            axisLine={false}
            tickLine={false}
            tick={{ fill: "#72808d", fontSize: 12 }}
            tickFormatter={(value) => `$${Math.round(value / 1000)}k`}
          />
          <YAxis
            yAxisId="debt"
            orientation="right"
            axisLine={false}
            tickLine={false}
            tick={{ fill: "#9a6a70", fontSize: 11 }}
            tickFormatter={(value) => `$${Math.round(value / 1000)}k`}
          />
          <Tooltip
            contentStyle={tooltipStyle}
            formatter={(value, name) => [
              formatCurrency(Number(value)),
              name === "netWorth"
                ? "Net worth"
                : name === "assets"
                  ? "Assets"
                  : "Liabilities",
            ]}
          />
          <Area
            yAxisId="value"
            type="monotone"
            dataKey="netWorth"
            stroke="#168467"
            strokeWidth={3}
            fill="url(#netWorthFill)"
            activeDot={{ r: 4, fill: "#168467" }}
          />
          <Line
            yAxisId="value"
            type="monotone"
            dataKey="assets"
            stroke="#10233f"
            strokeWidth={1.8}
            dot={false}
          />
          <Line
            yAxisId="debt"
            type="monotone"
            dataKey="liabilities"
            stroke="#c84c58"
            strokeWidth={1.8}
            strokeDasharray="5 4"
            dot={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function CashForecastChart({ data }: { data: CashForecastPoint[] }) {
  const floor = data[0]?.floor ?? 0;
  return (
    <div className="h-[280px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 16, right: 12, left: -8, bottom: 0 }}>
          <defs>
            <linearGradient id="forecastFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#2d6f9f" stopOpacity={0.22} />
              <stop offset="100%" stopColor="#2d6f9f" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="#e7e9e7" strokeDasharray="4 4" vertical={false} />
          <XAxis
            dataKey="label"
            axisLine={false}
            tickLine={false}
            tick={{ fill: "#72808d", fontSize: 11 }}
            dy={8}
          />
          <YAxis
            axisLine={false}
            tickLine={false}
            tick={{ fill: "#72808d", fontSize: 11 }}
            tickFormatter={(value) => `$${Math.round(value / 1000)}k`}
          />
          <Tooltip
            contentStyle={tooltipStyle}
            formatter={(value) => [formatCurrency(Number(value)), "Projected cash"]}
          />
          <ReferenceLine
            y={floor}
            stroke="#c87a2e"
            strokeDasharray="5 4"
            label={{ value: "Safety floor", fill: "#9a6429", fontSize: 11, position: "insideTopRight" }}
          />
          <Area
            type="monotone"
            dataKey="balance"
            stroke="#2d6f9f"
            strokeWidth={2.6}
            fill="url(#forecastFill)"
            activeDot={{ r: 4, fill: "#2d6f9f" }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function InvestmentProjectionChart({
  data,
}: {
  data: InvestmentProjectionPoint[];
}) {
  return (
    <div className="h-[340px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 18, right: 14, left: 0, bottom: 0 }}>
          <CartesianGrid stroke="#e7e9e7" strokeDasharray="4 4" vertical={false} />
          <XAxis
            dataKey="label"
            axisLine={false}
            tickLine={false}
            tick={{ fill: "#72808d", fontSize: 12 }}
            dy={8}
          />
          <YAxis
            axisLine={false}
            tickLine={false}
            tick={{ fill: "#72808d", fontSize: 12 }}
            tickFormatter={(value) => `$${Math.round(value / 1000)}k`}
          />
          <Tooltip
            contentStyle={tooltipStyle}
            formatter={(value, name) => [
              formatCurrency(Number(value)),
              name === "contributions"
                ? "Principal contributed"
                : `${String(name).charAt(0).toUpperCase()}${String(name).slice(1)} case`,
            ]}
          />
          <Line
            type="monotone"
            dataKey="contributions"
            stroke="#9aa4ad"
            strokeWidth={1.6}
            strokeDasharray="5 4"
            dot={false}
          />
          <Line
            type="monotone"
            dataKey="conservative"
            stroke="#637b93"
            strokeWidth={2}
            dot={false}
          />
          <Line
            type="monotone"
            dataKey="expected"
            stroke="#168467"
            strokeWidth={3}
            dot={false}
            activeDot={{ r: 4, fill: "#168467" }}
          />
          <Line
            type="monotone"
            dataKey="aggressive"
            stroke="#10233f"
            strokeWidth={2}
            dot={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function PortfolioHistoryChart({
  data,
}: {
  data: PortfolioSnapshot["history"];
}) {
  return (
    <div className="h-[280px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 18, right: 12, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="portfolioHistoryFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#168467" stopOpacity={0.24} />
              <stop offset="100%" stopColor="#168467" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="#e7e9e7" strokeDasharray="4 4" vertical={false} />
          <XAxis
            dataKey="label"
            axisLine={false}
            tickLine={false}
            tick={{ fill: "#72808d", fontSize: 11 }}
            dy={8}
          />
          <YAxis
            axisLine={false}
            tickLine={false}
            tick={{ fill: "#72808d", fontSize: 11 }}
            tickFormatter={(value) => `$${Math.round(value / 1000)}k`}
          />
          <Tooltip
            contentStyle={tooltipStyle}
            formatter={(value) => [formatCurrency(Number(value)), "Portfolio value"]}
          />
          <Area
            type="monotone"
            dataKey="value"
            stroke="#168467"
            strokeWidth={2.8}
            fill="url(#portfolioHistoryFill)"
            activeDot={{ r: 4, fill: "#168467" }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function SpendingDonut({
  data,
  total,
}: {
  data: SpendingCategory[];
  total: number;
}) {
  return (
    <div className="relative h-[210px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={data}
            dataKey="amount"
            nameKey="name"
            innerRadius={62}
            outerRadius={88}
            paddingAngle={2}
            stroke="none"
          >
            {data.map((entry) => (
              <Cell key={entry.name} fill={entry.color} />
            ))}
          </Pie>
          <Tooltip
            contentStyle={tooltipStyle}
            formatter={(value) => formatCurrency(Number(value))}
          />
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
        <div>
          <p className="text-2xl font-bold">{formatCurrency(total)}</p>
          <p className="text-xs text-[#78838f]">this month</p>
        </div>
      </div>
    </div>
  );
}

export function SpendingBarChart({ data }: { data: SpendingCategory[] }) {
  return (
    <div className="h-[360px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ left: 20, right: 30 }}>
          <CartesianGrid stroke="#e7e9e7" strokeDasharray="4 4" horizontal={false} />
          <XAxis
            type="number"
            axisLine={false}
            tickLine={false}
            tick={{ fill: "#72808d", fontSize: 12 }}
            tickFormatter={(value) => `$${value}`}
          />
          <YAxis
            dataKey="name"
            type="category"
            axisLine={false}
            tickLine={false}
            width={100}
            tick={{ fill: "#10233f", fontSize: 12, fontWeight: 500 }}
          />
          <Tooltip
            contentStyle={tooltipStyle}
            formatter={(value) => formatCurrency(Number(value))}
          />
          <Bar dataKey="amount" radius={[0, 5, 5, 0]} barSize={22}>
            {data.map((entry) => (
              <Cell key={entry.name} fill={entry.color} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function InvestmentDonut({ data }: { data: Holding[] }) {
  const colors = ["#10233f", "#168467", "#2d6f9f", "#d8893b", "#8a62a5", "#8aa49b"];
  return (
    <div className="h-[280px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={data}
            dataKey="value"
            nameKey="symbol"
            innerRadius={70}
            outerRadius={105}
            paddingAngle={2}
            stroke="none"
          >
            {data.map((entry, index) => (
              <Cell key={entry.symbol} fill={colors[index % colors.length]} />
            ))}
          </Pie>
          <Tooltip
            contentStyle={tooltipStyle}
            formatter={(value) => formatCurrency(Number(value))}
          />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}
