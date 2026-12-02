// Transparent heuristic, not a validated race forecast. All times in seconds.

export function projectRace(data) {
  const defaults = {
    decay: 0.8,
    roxzoneSeconds: 360,
    stationFactor: 1.10,
    minimumRunFactor: 1.05
  };

  const cfg = {
    ...defaults,
    ...data.projection
  };

  if (
    !Number.isFinite(cfg.decay) ||
    cfg.decay <= 0 ||
    cfg.decay > 1
  ) {
    cfg.decay = defaults.decay;
  }

  if (
    !Number.isFinite(cfg.roxzoneSeconds) ||
    cfg.roxzoneSeconds < 0
  ) {
    cfg.roxzoneSeconds = defaults.roxzoneSeconds;
  }

  if (
    !Number.isFinite(cfg.stationFactor) ||
    cfg.stationFactor < 1
  ) {
    cfg.stationFactor = defaults.stationFactor;
  }

  if (
    !Number.isFinite(cfg.minimumRunFactor) ||
    cfg.minimumRunFactor < 1
  ) {
    cfg.minimumRunFactor = defaults.minimumRunFactor;
  }

  const positive = x =>
    Number.isFinite(x) && x > 0;

  const dateOK = d =>
    typeof d === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(d) &&
    Number.isFinite(Date.parse(d)) &&
    new Date(d).toISOString().slice(0, 10) === d;

  if (!dateOK(data.training.startDate)) {
    return [];
  }

  const start = Date.parse(data.training.startDate);

  const week = date =>
    dateOK(date)
      ? 1 + Math.floor(
          (Date.parse(date) - start) / 604800000
        )
      : NaN;

  const weekly = data.training.weekly.filter(r=>Number.isInteger(r.week)&&r.week>0&&positive(r.joggingKm)&&positive(r.joggingSeconds)&&positive(r.longestJogKm)&&r.longestJogKm<=r.joggingKm).sort((a,b)=>a.week-b.week);
  const stations = data.stations;
  if(stations.length!==8 || !weekly.length) return [];
  const rows=[];
  for(const current of weekly) {
    const w=current.week;
    const history=weekly.filter(r=>r.week<=w);
    const prs=stations.map(s=>Math.min(...s.efforts.filter(e=>positive(e.seconds)&&week(e.date)>0&&week(e.date)<=w).map(e=>e.seconds)));
    if(prs.some(p=>!Number.isFinite(p))) continue;
    let weightedSeconds=0, weightedKm=0;
    for(const r of history){const weight=cfg.decay**(w-r.week);weightedSeconds+=weight*r.joggingSeconds;weightedKm+=weight*r.joggingKm;}
    const pace=weightedSeconds/weightedKm;
    const stationSeconds=prs.reduce((a,b)=>a+b,0);
    const runSeconds=8*pace;
    const longest = current.longestJogKm;

    // Preserve previously demonstrated endurance.
    const longestHistoricalJog = Math.max(
      ...history.map(r => r.longestJogKm)
    );

    const ready = longestHistoricalJog >= 1;
    const potential=runSeconds+stationSeconds+cfg.roxzoneSeconds;
    const runFactor=cfg.minimumRunFactor;
    const rawExpected=runSeconds*runFactor+stationSeconds*cfg.stationFactor+cfg.roxzoneSeconds;
    // Only use simulations from completed earlier weeks. Weekly aggregates cannot
    // establish which same-week efforts preceded the simulation.
    const protocols=new Map((data.simulationProtocols||[]).map(p=>[p.id,p]));
    const calibrations=[];

    for (const sim of data.simulations || []) {

      if (sim.completed !== true) continue;

      const status = String(
        sim.status || ''
      ).trim().toLowerCase();

      if ([
        'dnf',
        'dns',
        'dq',
        'cancelled',
        'canceled',
        'incomplete'
      ].includes(status)) {
        continue;
      }

      const sw = week(sim.date);
      const protocol = protocols.get(sim.protocolId);

      if (
        !protocol ||
        !positive(sim.seconds) ||
        !(sw > 0 && sw < w)
      ) {
        continue;
      }

      // Freeze the reference at the last recorded week strictly before the event.
      const prior=rows.filter(r=>r.week<sw).at(-1);
      if(!prior?.ready) continue;
      // A partial protocol must explicitly describe every station (zero = omitted).
      // Fractions refer to the fixed benchmark workload, not merely race distance.
      const runKm=protocol.runKm ?? (protocol.fullRace?8:null);
      const fractions=protocol.stationFractions ?? (protocol.fullRace?Object.fromEntries(stations.map(s=>[s.name,1])):null);
      const rox=protocol.roxzoneSeconds ?? (protocol.fullRace?cfg.roxzoneSeconds:null);
      if(!Number.isFinite(runKm)||runKm<0||runKm>8||!fractions||!Number.isFinite(rox)||rox<0) continue;
      const parts=stations.map(s=>fractions[s.name]);
      if(parts.some(v=>!Number.isFinite(v)||v<0||v>1)) continue;
      // Time-weighted race coverage excludes transitions; partial station time
      // is approximated linearly at the same load. Different loads are unsupported.
      const partialRun=runKm*prior.pace*cfg.minimumRunFactor;
      const partialStations=parts.reduce((sum,f,i)=>sum+f*prior.prs[i],0)*cfg.stationFactor;
      const predicted=partialRun+partialStations+rox;
      const coverage=(partialRun+partialStations)/(prior.runSeconds*cfg.minimumRunFactor+prior.stationSeconds*cfg.stationFactor);
      if(!positive(predicted)||!positive(coverage)||coverage>1.000001) continue;
      calibrations.push({coverage:Math.min(1,coverage),factor:sim.seconds/predicted,weight:coverage**2});
    }
    const calibration=calibrations.length?calibrations.reduce((a,c)=>a+c.factor*c.weight,0)/calibrations.reduce((a,c)=>a+c.weight,0):1;
    rows.push({week:w,pace,prs,stationSeconds,runSeconds,roxzoneSeconds:cfg.roxzoneSeconds,potential,expected:ready?Math.max(potential,rawExpected*calibration):null,rawExpected,ready,longest,calibration,calibrationCount:calibrations.length,calibrationCoverages:calibrations.map(c=>c.coverage)});
  }
  return rows;
}
