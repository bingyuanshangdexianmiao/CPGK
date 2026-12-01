// One replaceable, public state stream. The game drives flush from its own loop;
// this helper never starts timers, persists documents, or retries disconnected frames.
export function createLatestStream({hz, maxBytes, send, connected, now = () => performance.now()}) {
  if (!(Number.isFinite(hz) && hz > 0 && hz <= 60 && Number.isSafeInteger(maxBytes) && maxBytes > 0)) throw new RangeError('Invalid stream budget');
  const encoder = new TextEncoder();
  let pending, nextAt = -Infinity, closed = false;
  return {
    offer(publicState) { if (!closed) pending = publicState; },
    flush() {
      if (closed || pending === undefined) return false;
      if (!connected()) { pending = undefined; return false; }
      const time = now();
      if (time < nextAt) return false;
      const state = pending; pending = undefined;
      nextAt = time + 1000 / hz; // Never catch up by sending a burst after a stalled frame.
      const json = JSON.stringify(state);
      if (encoder.encode(json).length > maxBytes) throw new RangeError('Realtime payload exceeds byte budget');
      send(json);
      return true;
    },
    close() { closed = true; pending = undefined; }
  };
}
