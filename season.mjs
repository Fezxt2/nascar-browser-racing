// Store a count of consecutive finishes. Daytona's night variant shares its round.
export const rounds = [
  ['day', 'Daytona', 'Florida, USA'],
  ['redbull', 'Red Bull Ring', 'Spielberg, Austria'],
  ['singapore', 'Singapore', 'Marina Bay, Singapore'],
  ['seattle', 'Seattle', 'Washington, USA'],
  ['monaco', 'Monaco', 'Monte Carlo, Monaco']
];
export const stage = map => rounds.findIndex(([id]) => id === (map === 'night' ? 'day' : map));
export const progress = value => Number.isInteger(value) && value >= 0 && value <= rounds.length ? value : 0;
export const unlocked = (done, map) => stage(map) >= 0 && stage(map) <= progress(done);
export function finishStage(done, {mode, map, lap, best, developer}) {
  done = progress(done);
  if (mode !== 'career' || developer || stage(map) !== done || !(lap >= 1 && best > 0 && Number.isFinite(best))) return done;
  return done + 1;
}
