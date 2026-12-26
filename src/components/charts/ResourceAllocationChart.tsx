import React from 'react';
import { Ship } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';

interface ResourceAllocationChartProps {
  data: { actor: string; allocated: number; capacity: number }[];
}

export default function ResourceAllocationChart({ data }: ResourceAllocationChartProps) {
  if (!data || data.length === 0) return null;

  return (
    <div className="bg-white dark:bg-slate-900 rounded-lg border border-gray-200 dark:border-slate-800 p-4 shadow-sm animate-fade-in">
      <div className="flex justify-between items-center mb-1">
        <span className="text-xs font-semibold text-gray-700 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
          <Ship className="w-3.5 h-3.5" /> Resource Allocation
        </span>
      </div>
      <div className="text-[10px] text-gray-500 dark:text-slate-400 mb-4">Actor workload vs available cargo capacity (TEUs).</div>
      <div className="h-48 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 5, right: 5, left: -25, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#94A3B8" strokeOpacity={0.25} />
            <XAxis dataKey="actor" tick={{ fontSize: 10, fill: '#94A3B8' }} axisLine={false} tickLine={false} interval={0} angle={-30} textAnchor="end" height={40} />
            <YAxis tick={{ fontSize: 10, fill: '#94A3B8' }} axisLine={false} tickLine={false} />
            <Tooltip 
              cursor={{ fill: 'rgba(148,163,184,0.12)' }}
              contentStyle={{ backgroundColor: '#0f172a', borderRadius: '6px', border: '1px solid #334155', color: '#f1f5f9', fontSize: '11px', padding: '4px 8px' }}
            />
            <Legend wrapperStyle={{ fontSize: '10px', color: '#94A3B8' }} />
            <Bar dataKey="allocated" name="Allocated (TEUs)" fill="#10B981" radius={[2, 2, 0, 0]} />
            <Bar dataKey="capacity" name="Total Capacity" fill="#64748B" fillOpacity={0.45} radius={[2, 2, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
