// Tiny pub/sub store. Subscribers re-run on any change.
export function createStore(initial) {
  let state = initial;
  const subs = new Set();
  return {
    get() { return state; },
    set(patch) {
      state = typeof patch === 'function' ? patch(state) : { ...state, ...patch };
      subs.forEach((fn) => fn(state));
    },
    subscribe(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    }
  };
}

export const DEFAULT_SETTINGS = {
  defaultMinLapTimeMs: 3000,
  defaultMaxLaps: 50,
  beepVolume: 0.4,
  units: 'metric'
};
