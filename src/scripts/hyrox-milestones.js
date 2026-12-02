// Derive achievements from recorded history; preserve existing completed flags.
const positive = n => Number.isFinite(n) && n > 0;
const dateOK = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0,10) === d;
const validFinish = r => r && dateOK(r.date) && positive(r.seconds) && r.completed !== false && !['dnf','dns','dq','cancelled','incomplete'].includes(String(r.status || '').toLowerCase());
export function deriveMilestones(data) {
  const start = data.training?.startDate;
  const weeks = (data.training?.weekly || []).filter(r => Number.isInteger(r.week) && r.week > 0 && positive(r.longestJogKm) && positive(r.joggingKm) && r.longestJogKm <= r.joggingKm && positive(r.longestJogSeconds) && positive(r.joggingSeconds) && r.longestJogSeconds <= r.joggingSeconds).sort((a,b)=>a.week-b.week);
  const protocols = new Map((data.simulationProtocols || []).map(p=>[p.id,p]));
  const stations = data.stations || [];
  const sims = (data.simulations || [])
    .filter(s =>
      validFinish(s) &&
      dateOK(start) &&
      s.date >= start
    )
    .sort((a, b) => a.date.localeCompare(b.date));
  const races = (data.raceResults || []).filter(r=>validFinish(r) && r.completed === true && r.eventType === 'hyrox-race').sort((a,b)=>a.date.localeCompare(b.date));
  function simLevel(s) {
    const p = protocols.get(s.protocolId);
    if (!p) return 0;
    if (p.runKm != null || p.stationFractions != null) {
      if (!Number.isFinite(p.runKm) || p.runKm < 0 || p.runKm > 8 || stations.length !== 8 || !p.stationFractions) return 0;
      const fractions = stations.map(st=>p.stationFractions[st.name]);
      if (fractions.some(f=>!Number.isFinite(f)||f<0||f>1)) return 0;
      return Math.min(p.runKm/8,...fractions);
    }
    // Existing explicitly named legacy protocols are treated as completed workouts.
    if (p.id === 'full-open' && p.fullRace === true) return 1;
    if (p.id === 'half-open' && p.fullRace === false) return .5;
    return 0;
  }
  const runEvidence = km => {
    const r = weeks.find(r=>r.longestJogKm>=km);
    if (!r) return null;
    const from = dateOK(start)?Date.parse(start)+(r.week-1)*604800000:null;
    const exact = dateOK(r.longestJogDate) && (from===null || (Date.parse(r.longestJogDate)>=from && Date.parse(r.longestJogDate)<from+604800000));
    return { achievedWeek:r.week, ...(exact?{achievedDate:r.longestJogDate}:{} ) };
  };
  const simEvidence = threshold => {const s=sims.find(s=>simLevel(s)>=threshold);return s?{achievedDate:s.date}:null;};
  const raceEvidence = threshold => {const r=races.find(r=>r.seconds<threshold);return r?{achievedDate:r.date}:null;};
  const rules = new Map([
    ['Run 1 km continuously',()=>runEvidence(1)], ['Run 3 km continuously',()=>runEvidence(3)], ['Run 5 km continuously',()=>runEvidence(5)],
    ['Complete half HYROX simulation',()=>simEvidence(.5)], ['Complete full HYROX simulation',()=>simEvidence(1)],
    ['Finish first HYROX race',()=>raceEvidence(Infinity)], ['Achieve sub-90 finish',()=>raceEvidence(5400)]
  ]);
  return (data.milestones || []).map(m=>{
    if (m.completed === true) return m;
    const evidence=rules.get(m.title)?.();
    return evidence?{...m,...evidence,completed:true}:m;
  });
}
