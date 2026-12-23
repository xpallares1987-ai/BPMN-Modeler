export interface SimulationMetric {
  memory: number;
  fps: number;
  latency: number;
}

export interface DistributionDataPoint {
  range: string;
  count: number;
}

export interface ResourceDataPoint {
  actor: string;
  allocated: number;
  capacity: number;
}

export interface ThroughputDataPoint {
  month: string;
  expected: number;
  actual: number;
  bottleneckTask?: string;
}

export interface BottleneckEvent {
  time: number;
  task: string;
  severity: 'Critical' | 'Warning' | 'Moderate';
  durationDays: number;
}

export interface MonteCarloSummary {
  meanLeadTime: number;
  p50: number;
  p90: number;
  p99: number;
  slaBreachProbability: number;
  runsCount: number;
}

export interface SimulationScenario {
  id: string;
  name: string;
  description: string;
  fclVolume: number;
  priority: string;
  volatility: string;
  playbackSpeed: number;
  createdAt: string;
}

