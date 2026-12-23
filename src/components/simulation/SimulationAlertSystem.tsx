import React, { useEffect, useState } from 'react';
import { AlertCircle, AlertTriangle, BellRing, X } from 'lucide-react';

interface Notification {
  id: string;
  title: string;
  message: string;
  type: 'critical' | 'warning' | 'info';
  timestamp: number;
}

interface SimulationAlertSystemProps {
  totalTime: number;
  throughputData: { month: string; expected: number; actual: number }[];
  isSimulating: boolean;
}

export function SimulationAlertSystem({ totalTime, throughputData, isSimulating }: SimulationAlertSystemProps) {
  const [notifications, setNotifications] = useState<Notification[]>([]);

  useEffect(() => {
    // Only check when simulation finishes and data exists
    if (!isSimulating && totalTime > 0 && throughputData.length > 0) {
      const newNotifs: Notification[] = [];
      const baselineTime = 25; // Standard expected 25 days cycle time baseline

      // Check Cycle Time
      if (totalTime > baselineTime * 1.4) {
        newNotifs.push({
          id: `time-critical-${Date.now()}`,
          title: 'Critical Cycle Time Deviation',
          message: `Cycle time (${totalTime.toFixed(1)}d) exceeds baseline (${baselineTime}d) by >40%. Check bottlenecks.`,
          type: 'critical',
          timestamp: Date.now()
        });
      } else if (totalTime > baselineTime * 1.15) {
        newNotifs.push({
          id: `time-warning-${Date.now()}`,
          title: 'Cycle Time Warning',
          message: `Cycle time (${totalTime.toFixed(1)}d) is 15%+ above the ${baselineTime}d baseline.`,
          type: 'warning',
          timestamp: Date.now()
        });
      }

      // Check Throughput
      const totalExpected = throughputData.reduce((acc, curr) => acc + curr.expected, 0);
      const totalActual = throughputData.reduce((acc, curr) => acc + curr.actual, 0);
      
      if (totalExpected > 0) {
        const throughputRatio = totalActual / totalExpected;
        
        if (throughputRatio < 0.8) {
          newNotifs.push({
            id: `throughput-critical-${Date.now()}`,
            title: 'Severe Throughput Collapse',
            message: `Actual throughput is ${(100 - throughputRatio * 100).toFixed(1)}% below the expected baseline.`,
            type: 'critical',
            timestamp: Date.now() + 1
          });
        } else if (throughputRatio < 0.9) {
          newNotifs.push({
            id: `throughput-warning-${Date.now()}`,
            title: 'Throughput Deficit',
            message: `Throughput is trending ${(100 - throughputRatio * 100).toFixed(1)}% below baseline expectations.`,
            type: 'warning',
            timestamp: Date.now() + 1
          });
        }
      }

      if (newNotifs.length > 0) {
        setNotifications(prev => [...newNotifs, ...prev].slice(0, 5)); // Keep last 5 notifications
      }
    }
  }, [totalTime, throughputData, isSimulating]);

  const removeNotification = (id: string) => {
    setNotifications(prev => prev.filter(n => n.id !== id));
  };

  useEffect(() => {
    if (notifications.length > 0) {
      const timer = setTimeout(() => {
        setNotifications(prev => prev.slice(0, prev.length - 1)); // Remove oldest
      }, 8000);
      return () => clearTimeout(timer);
    }
  }, [notifications]);

  if (notifications.length === 0) return null;

  return (
    <div className="fixed bottom-4 right-4 z-[9999] flex flex-col gap-2 pointer-events-none">
      {notifications.map(notif => (
        <div 
          key={notif.id}
          className={`pointer-events-auto flex items-start gap-3 p-4 rounded-lg shadow-xl border w-80 animate-fade-in transition-all duration-300 ${
            notif.type === 'critical' ? 'bg-red-50 border-red-200 text-red-900' :
            notif.type === 'warning' ? 'bg-amber-50 border-amber-200 text-amber-900' :
            'bg-blue-50 border-blue-200 text-blue-900'
          }`}
        >
          <div className="mt-0.5 shrink-0">
            {notif.type === 'critical' && <AlertCircle className="w-5 h-5 text-red-600" />}
            {notif.type === 'warning' && <AlertTriangle className="w-5 h-5 text-amber-600" />}
            {notif.type === 'info' && <BellRing className="w-5 h-5 text-blue-600" />}
          </div>
          <div className="flex-1">
            <h4 className="font-semibold text-sm leading-tight mb-1">{notif.title}</h4>
            <p className="text-xs opacity-90 leading-relaxed">{notif.message}</p>
          </div>
          <button 
            onClick={() => removeNotification(notif.id)}
            className="text-gray-400 hover:text-gray-900 transition-colors p-1 shrink-0 -mr-1 -mt-1"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
