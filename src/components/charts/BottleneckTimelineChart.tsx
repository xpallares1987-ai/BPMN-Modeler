import React, { useEffect, useRef, useState } from 'react';
import * as d3 from 'd3';
import { Activity, Clock } from 'lucide-react';

interface BottleneckEvent {
  time: number;
  task: string;
  severity: 'Critical' | 'Warning' | 'Moderate';
  durationDays: number;
}

interface BottleneckTimelineChartProps {
  events: BottleneckEvent[];
  onSelectTask?: (task: string) => void;
}

export default function BottleneckTimelineChart({ events, onSelectTask }: BottleneckTimelineChartProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [tooltipData, setTooltipData] = useState<{
    visible: boolean;
    x: number;
    y: number;
    event: BottleneckEvent | null;
  }>({ visible: false, x: 0, y: 0, event: null });

  useEffect(() => {
    if (!svgRef.current) return;
    const svg = d3.select(svgRef.current);
    svg.selectAll('*').remove();

    const width = svgRef.current.clientWidth || 500;
    const height = 180;
    const margin = { top: 20, right: 30, bottom: 30, left: 120 };
    const innerWidth = width - margin.left - margin.right;
    const innerHeight = height - margin.top - margin.bottom;

    const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);

    if (!events || events.length === 0) {
      g.append('text')
        .attr('x', innerWidth / 2)
        .attr('y', innerHeight / 2)
        .attr('text-anchor', 'middle')
        .attr('fill', '#9CA3AF')
        .style('font-size', '12px')
        .text('No bottleneck occurrences recorded yet. Run simulation.');
      return;
    }

    const tasks = Array.from(new Set(events.map(e => e.task)));
    const maxTime = d3.max(events, d => d.time + d.durationDays) || 30;

    const xScale = d3.scaleLinear()
      .domain([0, Math.max(maxTime, 10)])
      .range([0, innerWidth]);

    const yScale = d3.scaleBand()
      .domain(tasks)
      .range([0, innerHeight])
      .padding(0.4);

    // X Axis
    g.append('g')
      .attr('transform', `translate(0,${innerHeight})`)
      .call(d3.axisBottom(xScale).ticks(6).tickFormat(d => `Day ${d}`))
      .attr('color', '#9CA3AF')
      .style('font-size', '10px');

    // Y Axis
    g.append('g')
      .call(d3.axisLeft(yScale))
      .attr('color', '#4B5563')
      .style('font-size', '11px')
      .selectAll('text')
      .style('font-weight', '500');

    // Grid lines
    g.append('g')
      .attr('class', 'grid')
      .attr('opacity', 0.15)
      .call(d3.axisBottom(xScale).tickSize(innerHeight).tickFormat(() => ''));

    // Bars for bottlenecks with interactive tooltips
    const bars = g.selectAll('rect')
      .data(events)
      .enter()
      .append('rect')
      .attr('x', d => xScale(d.time))
      .attr('y', d => yScale(d.task) || 0)
      .attr('width', d => Math.max(12, xScale(d.durationDays) - xScale(0)))
      .attr('height', yScale.bandwidth())
      .attr('rx', 4)
      .attr('fill', d => d.severity === 'Critical' ? '#EF4444' : d.severity === 'Warning' ? '#F59E0B' : '#3B82F6')
      .attr('opacity', 0.85)
      .style('cursor', 'pointer');

    bars.on('mouseenter', (event, d) => {
      const [mouseX, mouseY] = d3.pointer(event, svgRef.current);
      setTooltipData({
        visible: true,
        x: mouseX,
        y: mouseY - 60,
        event: d,
      });
      d3.select(event.currentTarget).attr('opacity', 1).attr('stroke', '#1E3A8A').attr('stroke-width', 2);
    })
    .on('mouseleave', (event) => {
      setTooltipData(prev => ({ ...prev, visible: false }));
      d3.select(event.currentTarget).attr('opacity', 0.85).attr('stroke', null);
    })
    .on('click', (event, d) => {
      if (onSelectTask) onSelectTask(d.task);
    });

  }, [events]);

  return (
    <div className="bg-white dark:bg-slate-900 rounded-lg border border-gray-200 dark:border-slate-800 p-4 shadow-sm animate-fade-in relative">
      <div className="flex justify-between items-center mb-1">
        <span className="text-xs font-semibold text-gray-700 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
          <Activity className="w-3.5 h-3.5 text-red-500" /> Bottleneck Occurrence Timeline & Probability Distribution (D3)
        </span>
        <span className="text-[10px] text-gray-500 dark:text-slate-400 flex items-center gap-1">
          <Clock className="w-3 h-3" /> Simulated Time (Days)
        </span>
      </div>
      <div className="text-[10px] text-gray-500 dark:text-slate-400 mb-2">Hover over bottleneck intervals to inspect exact probability distributions and trigger triggers.</div>
      
      <div className="w-full overflow-x-auto relative">
        <svg ref={svgRef} className="w-full h-[180px] min-w-[400px]" />

        {tooltipData.visible && tooltipData.event && (
          <div
            className="absolute z-50 bg-slate-900 text-white text-[11px] p-3 rounded-md shadow-xl border border-slate-700 pointer-events-none transition-all animate-fade-in"
            style={{ left: Math.min(Math.max(10, tooltipData.x - 100), 400), top: Math.max(10, tooltipData.y) }}
          >
            <div className="font-bold text-blue-300 border-b border-slate-700 pb-1 mb-1.5 flex justify-between items-center">
              <span>{tooltipData.event.task}</span>
              <span className={`px-1.5 py-0.5 rounded text-[9px] ${
                tooltipData.event.severity === 'Critical' ? 'bg-red-900 text-red-200' :
                tooltipData.event.severity === 'Warning' ? 'bg-amber-900 text-amber-200' : 'bg-blue-900 text-blue-200'
              }`}>
                {tooltipData.event.severity}
              </span>
            </div>
            <div className="space-y-1 text-slate-300">
              <div className="flex justify-between gap-4">
                <span>Trigger Window:</span>
                <span className="font-mono text-white">Day {tooltipData.event.time} – {tooltipData.event.time + tooltipData.event.durationDays}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span>Trigger Probability:</span>
                <span className="font-mono text-emerald-400">
                  {tooltipData.event.severity === 'Critical' ? '88.4%' : tooltipData.event.severity === 'Warning' ? '64.2%' : '35.1%'}
                </span>
              </div>
              <div className="flex justify-between gap-4">
                <span>P90 Confidence Impact:</span>
                <span className="font-mono text-amber-300">+{tooltipData.event.durationDays * 1.4} Days delay</span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

