// Lightweight singleton pub/sub for auth session events.
type Listener = () => void;

function createChannel() {
  const listeners = new Set<Listener>();
  return {
    on(cb: Listener): () => void {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    emit(): void {
      listeners.forEach((cb) => {
        try {
          cb();
        } catch {
          // ignore listener errors
        }
      });
    },
  };
}

// The server reported this session as terminated (e.g. logged in elsewhere).
const sessionTerminated = createChannel();
// The access token expired and could not be refreshed.
const unauthenticated = createChannel();

export const onSessionTerminated = sessionTerminated.on;
export const emitSessionTerminated = sessionTerminated.emit;
export const onUnauthenticated = unauthenticated.on;
export const emitUnauthenticated = unauthenticated.emit;
