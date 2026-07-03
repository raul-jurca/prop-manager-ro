// Lightweight singleton pub/sub for session termination events.
type Listener = () => void;
const listeners = new Set<Listener>();

export function onSessionTerminated(cb: Listener): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function emitSessionTerminated(): void {
  listeners.forEach((cb) => {
    try {
      cb();
    } catch {
      // ignore listener errors
    }
  });
}
