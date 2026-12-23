import React from 'react';
import { BarChart2 } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';

interface LeadTimeDistributionChartProps {
  data: { range: string; count: number }[];
}

export default function LeadTimeDistributionChart({ data }: LeadTimeDistributionChartProps) {
  if (!data || data.length === 0) return null;

  return (
    <div className="bg-white rounded-lg border border-gray-200 p-4 shadow-sm animate-fade-in">
      <div className="flex justify-between items-center mb-1">
        <span className="text-xs font-semibold text-gray-700 uppercase tracking-wider flex items-center gap-1.5">
          <BarChart2 className="w-3.5 h-3.5" /> Lead Time Distribution
        </span>
      </div>
      <div className="text-[10px] text-gray-500 mb-4">Monte Carlo simulation across 1,000 stochastic workflow paths (days).</div>
      <div className="h-40 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 5, right: 5, left: -25, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E7EB" />
            <XAxis dataKey="range" tick={{ fontSize: 10, fill: '#6B7280' }} axisLine={false} tickLine={false} />
            <YAxis tick={{ fontSize: 10, fill: '#6B7280' }} axisLine={false} tickLine={false} />
            <Tooltip 
              cursor={{ fill: '#F3F4F6' }}
              contentStyle={{ borderRadius: '6px', border: '1px solid #E5E7EB', fontSize: '11px', padding: '4px 8px' }}
              formatter={(value: number) => [`${value} paths`, 'Count']}
              labelFormatter={(label: string) => `~${label} days`}
            />
            <Bar dataKey="count" fill="#3b82f6" radius={[2, 2, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
