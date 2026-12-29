import type { SpaceReply, SpaceRequest } from "./stateSpace";
// One atlas per app session. Switching pages does not discard node identities,
// representative states, discovered shortcuts, or the solved origin.
let worker: Worker | null = null;
let serial = 0;
const pending = new Map<number, { resolve: (reply: SpaceReply) => void; reject: (error: Error) => void }>();
export function requestSpace(body: SpaceRequest): Promise<SpaceReply> {
  if (!worker) {
    worker = new Worker(new URL("./stateSpace.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }: MessageEvent<SpaceReply>) => {
      const task = pending.get(data.id); pending.delete(data.id);
      if (data.error) task?.reject(new Error(data.error)); else task?.resolve(data);
    };
    worker.onerror = () => {
      for (const task of pending.values()) task.reject(new Error("State-space calculation failed. Reload to retry."));
      pending.clear();
    };
  }
  return new Promise((resolve, reject) => {
    const id = ++serial;
    pending.set(id, { resolve, reject });
    worker!.postMessage({ ...body, id });
  });
}
if (import.meta.hot) import.meta.hot.dispose(() => {
  worker?.terminate(); worker = null;
  for (const task of pending.values()) task.reject(new Error("Explorer updated"));
  pending.clear();
});
