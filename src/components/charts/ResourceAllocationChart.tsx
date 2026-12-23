import React from 'react';
import { Ship } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';

interface ResourceAllocationChartProps {
  data: { actor: string; allocated: number; capacity: number }[];
}

export default function ResourceAllocationChart({ data }: ResourceAllocationChartProps) {
  if (!data || data.length === 0) return null;

  return (
    <div className="bg-white rounded-lg border border-gray-200 p-4 shadow-sm animate-fade-in">
      <div className="flex justify-between items-center mb-1">
        <span className="text-xs font-semibold text-gray-700 uppercase tracking-wider flex items-center gap-1.5">
          <Ship className="w-3.5 h-3.5" /> Resource Allocation
        </span>
      </div>
      <div className="text-[10px] text-gray-500 mb-4">Actor workload vs available cargo capacity (TEUs).</div>
      <div className="h-48 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 5, right: 5, left: -25, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E7EB" />
            <XAxis dataKey="actor" tick={{ fontSize: 10, fill: '#6B7280' }} axisLine={false} tickLine={false} interval={0} angle={-30} textAnchor="end" height={40} />
            <YAxis tick={{ fontSize: 10, fill: '#6B7280' }} axisLine={false} tickLine={false} />
            <Tooltip 
              cursor={{ fill: '#F3F4F6' }}
              contentStyle={{ borderRadius: '6px', border: '1px solid #E5E7EB', fontSize: '11px', padding: '4px 8px' }}
            />
            <Legend wrapperStyle={{ fontSize: '10px' }} />
            <Bar dataKey="allocated" name="Allocated (TEUs)" fill="#10B981" radius={[2, 2, 0, 0]} />
            <Bar dataKey="capacity" name="Total Capacity" fill="#E5E7EB" radius={[2, 2, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
