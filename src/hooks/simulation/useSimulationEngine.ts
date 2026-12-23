import { useState, useCallback } from 'react';
import type { FclMonteCarloConfig, FclMonteCarloResult } from '../../lib/fclMonteCarloConfig';

export function useSimulationEngine() {
  const [monteCarloResults, setMonteCarloResults] = useState<FclMonteCarloResult | null>(null);

  const [sensitivityResults, setSensitivityResults] = useState<{
    parameter: string;
    baseline: number;
    low: { val: string; time: number };
    mid: { val: string; time: number };
    high: { val: string; time: number };
  } | null>(null);

  const runWorkerSimulation = useCallback(
    (
      runs: number,
      tasks: string[],
      priority: string,
      destination: string,
      fclVolume: number
    ): Promise<number[]> => {
      return new Promise((resolve, reject) => {
        try {
          const worker = new Worker(new URL('../../workers/monteCarlo.worker.ts', import.meta.url), {
            type: 'module',
          });
          worker.onmessage = (e) => {
            resolve(e.data.samples);
            worker.terminate();
          };
          worker.onerror = (err) => {
            reject(err);
            worker.terminate();
          };
          worker.postMessage({ type: 'simulate', runs, tasks, priority, destination, fclVolume });
        } catch (error) {
          reject(error);
        }
      });
    },
    []
  );

  const runWorkerDistribution = useCallback(
    (
      runs: number,
      baseTime: number,
      freightDelayVar: number
    ): Promise<{ mean: number; p50: number; p90: number; p99: number; samples: number[] }> => {
      return new Promise((resolve, reject) => {
        try {
          const worker = new Worker(new URL('../../workers/monteCarlo.worker.ts', import.meta.url), {
            type: 'module',
          });
          worker.onmessage = (e) => {
            const { samples, mean, p50, p90, p99 } = e.data;
            resolve({ mean, p50, p90, p99, samples });
            worker.terminate();
          };
          worker.onerror = (err) => {
            reject(err);
            worker.terminate();
          };
          worker.postMessage({ type: 'distribution', runs, baseTime, freightDelayVar });
        } catch (error) {
          reject(error);
        }
      });
    },
    []
  );

  const runFclBottleneckMonteCarlo = useCallback(
    (
      config: FclMonteCarloConfig,
      context: { priority: string; destination: string; fclVolume: number }
    ): Promise<FclMonteCarloResult> => {
      return new Promise((resolve, reject) => {
        try {
          const worker = new Worker(new URL('../../workers/monteCarlo.worker.ts', import.meta.url), {
            type: 'module',
          });
          worker.onmessage = (e) => {
            resolve(e.data as FclMonteCarloResult);
            worker.terminate();
          };
          worker.onerror = (err) => {
            reject(err);
            worker.terminate();
          };
          worker.postMessage({
            type: 'fclBottleneckMonteCarlo',
            config,
            priority: context.priority,
            destination: context.destination,
            fclVolume: context.fclVolume,
          });
        } catch (error) {
          reject(error);
        }
      });
    },
    []
  );

  return {
    monteCarloResults,
    setMonteCarloResults,
    sensitivityResults,
    setSensitivityResults,
    runWorkerSimulation,
    runWorkerDistribution,
    runFclBottleneckMonteCarlo,
  };
}
