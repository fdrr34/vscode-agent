import type { HostToWebviewMessage, WebviewToHostMessage } from '../../src/shared/protocol';

interface VsCodeApi { postMessage(message: WebviewToHostMessage): void; getState(): unknown; setState(state: unknown): void; }
declare global { interface Window { acquireVsCodeApi?: () => VsCodeApi; } }

const api: VsCodeApi = typeof window !== 'undefined' && typeof window.acquireVsCodeApi === 'function'
  ? window.acquireVsCodeApi()
  : { postMessage: (m) => console.debug('[Mock]', m), getState: () => undefined, setState: () => undefined };

export function postToHost(message: WebviewToHostMessage): void { api.postMessage(message); }
export function onHostMessage(handler: (message: HostToWebviewMessage) => void): () => void {
  const listener = (e: MessageEvent<HostToWebviewMessage>) => { if (e.data && typeof e.data === 'object' && 'type' in e.data) handler(e.data); };
  window.addEventListener('message', listener);
  return () => window.removeEventListener('message', listener);
}
