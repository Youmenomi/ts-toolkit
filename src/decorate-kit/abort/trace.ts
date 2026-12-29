import type { AbortNode } from './node';

export type AbortEventType =
  | 'lost-control' // a call ended while calls it had guarded were still running
  | 'unguarded' // a call was aborted while it waited without guard(), so it goes on
  | 'swallowed'; // a call caught the AbortedError and went on

export type AbortEvent = {
  type: AbortEventType;
  node?: AbortNode;
  meta?: Record<string, unknown>;
};

export type AbortEventListener = (event: AbortEvent) => void;

const listeners = new Set<AbortEventListener>();

/** Listens to the warnings of the abort system. Returns a function that stops listening. */
export function onAbortEvent(listener: AbortEventListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function emitAbortEvent(event: AbortEvent) {
  for (const listener of listeners) {
    try {
      listener(event);
    } catch (error) {
      // A broken listener must not affect the call being traced.
      console.error('[abort] listener error:', error);
    }
  }
}

function warn(
  type: AbortEventType,
  node: AbortNode,
  message: string,
  meta?: Record<string, unknown>,
) {
  emitAbortEvent({ type, node, meta });
  const name = node.name ? `"${node.name}"` : 'An unnamed function';
  console.warn(`[abort] ${type}: ${name} ${message}`);
}

export function warnLostControl(node: AbortNode, unfinishedChildren: number) {
  warn(
    'lost-control',
    node,
    `has ended with ${unfinishedChildren} unfinished children. ` +
      `Did you forget to await guard(), or did guard.race() or a failed guard.all() leave them behind? ` +
      `If they should go on, call them without guard().`,
    { unfinishedChildren },
  );
}

export function warnUnguarded(node: AbortNode) {
  warn(
    'unguarded',
    node,
    `was aborted while waiting for something without guard(), so it goes on. ` +
      `Wrap everything it awaits with guard(), or use guard.fetch() / guard.delay().`,
  );
}

export function warnSwallowed(node: AbortNode) {
  warn(
    'swallowed',
    node,
    `has caught the AbortedError of its own abort and went on. ` +
      `Throw it again in the catch block, or use finally to clean up.`,
  );
}
