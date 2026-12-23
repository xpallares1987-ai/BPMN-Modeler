self.onmessage = (e) => {
  const { nodesMap, entryNodes, configs, tasks, iterations = 1000, batchSize = 1 } = e.data;

  const runIteration = () => {
     const findLongestPath = (nodeId: string, visited = new Set<string>()): number => {
        if (visited.has(nodeId)) return 0;
        visited.add(nodeId);
        
        const node = nodesMap[nodeId];
        if (!node) return 0;

        let maxOut = 0;
        const outgoing = node.outgoing || [];
        for (const targetId of outgoing) {
            const pathTime = findLongestPath(targetId, new Set(visited));
            if (pathTime > maxOut) maxOut = pathTime;
        }
        
        let myTime = 0;
        if (node.type.includes('Task')) {
            const c = configs[nodeId];
            const baseTime = c?.leadTime || 0;
            const capacity = c?.capacity > 0 ? c.capacity : 1;
            const runsRequired = Math.ceil(batchSize / capacity);

            if (c?.distribution === 'Normal' && c?.variance > 0) {
                const u = 1 - Math.random();
                const v = Math.random();
                const z = Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
                myTime = Math.max(0, baseTime + z * c.variance);
            } else if (c?.distribution === 'Exponential') {
                const u = Math.random();
                myTime = -Math.log(1 - u) * baseTime;
            } else {
                myTime = baseTime;
            }
            
            myTime = myTime * runsRequired;
        }
        return myTime + maxOut;
     };

     let maxTotalTime = 0;
     entryNodes.forEach((nodeId: string) => {
        const t = findLongestPath(nodeId);
        if (t > maxTotalTime) maxTotalTime = t;
     });

     // Simple fallback if disjointed graph
     if (maxTotalTime === 0 && tasks.length > 0) {
        tasks.forEach((tId: string) => { 
            let myTime = configs[tId]?.leadTime || 0;
            const c = configs[tId];
            const capacity = c?.capacity > 0 ? c.capacity : 1;
            const runsRequired = Math.ceil(batchSize / capacity);

            if (c?.distribution === 'Normal' && c?.variance > 0) {
                const u = 1 - Math.random(); const v = Math.random();
                const z = Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
                myTime = Math.max(0, myTime + z * c.variance);
            }
            maxTotalTime += (myTime * runsRequired); 
        });
     }

     // Cost Calculation for this iteration
     let totalCost = 0;
     tasks.forEach((tId: string) => {
        const c = configs[tId];
        if (c && c.resources) {
           const taskLeadTimeDays = c.leadTime || 0;
           const humanHours = taskLeadTimeDays * 8; 
           const systemHours = taskLeadTimeDays * 24; 
           
           c.resources.forEach((res: any) => {
              if (res.type === 'Human') {
                 totalCost += humanHours * res.hourlyCost;
              } else {
                 totalCost += systemHours * res.hourlyCost;
              }
           });
        }
     });
     return { time: maxTotalTime, cost: totalCost };
  };

  let minTime = Infinity;
  let maxTime = 0;
  let sumTime = 0;
  let sumCost = 0;

  for(let i=0; i<iterations; i++) {
      const res = runIteration();
      if (res.time < minTime) minTime = res.time;
      if (res.time > maxTime) maxTime = res.time;
      sumTime += res.time;
      sumCost += res.cost;
  }

  const avgTime = sumTime / iterations;
  const avgCost = sumCost / iterations;

  // Identify Bottlenecks (Static based on base configs)
  let minCap = Infinity;
  let bottleneck = "None";
  tasks.forEach((tId: string) => {
      const c = configs[tId];
      if (c && c.capacity < minCap) {
          minCap = c.capacity;
          bottleneck = tId; // Just the ID for now, we'll map to name in UI
      }
  });

  self.postMessage({
      avgTime,
      avgCost,
      minTime,
      maxTime,
      bottleneckId: bottleneck,
      minCap
  });
};
