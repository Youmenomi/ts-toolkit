import { warnLostControl, warnSwallowed, warnUnguarded } from './trace';

/**
 * One running call. The calls it waits for with `guard()` are its children, and are aborted with it.
 *
 * The real AbortController is only created when `signal` is read, that is, when a native API needs it.
 */
export class AbortNode {
  private controller?: AbortController;
  private isAborted = false;
  private settled = false;
  private readonly abortCallbacks = new Set<() => void>();
  private readonly parents = new Set<AbortNode>();
  private readonly children = new Set<AbortNode>();
  private bodyRunning = false;
  private guards = 0;
  private abortThrown = false;

  /** Whether to warn when the body cannot stop. Not if it handles the abort in its own way. */
  expectsGuard = false;

  /** `name` is the one of the function, for the warnings. */
  constructor(readonly name: string) {}

  get aborted(): boolean {
    return this.isAborted;
  }

  get signal(): AbortSignal {
    if (!this.controller) {
      this.controller = new AbortController();
      if (this.isAborted) this.controller.abort();
    }
    return this.controller.signal;
  }

  /** Calls `callback` once aborted, or right away if that already happened. */
  onAbort(callback: () => void): () => void {
    if (this.isAborted) {
      callback();
      return () => {};
    }
    this.abortCallbacks.add(callback);
    return () => {
      this.abortCallbacks.delete(callback);
    };
  }

  /** From now on `child` is aborted together with this call. */
  link(child: AbortNode) {
    // A scope may be used after its call has ended. There is nothing left to abort then.
    if (child.settled || (this.settled && !this.isAborted)) return;
    this.children.add(child);
    child.parents.add(this);
    if (this.isAborted) this.abortChildren();
  }

  abort() {
    if (this.isAborted) return;
    this.isAborted = true;
    if (this.expectsGuard && this.guards === 0 && this.children.size === 0)
      this.checkBodyStops();
    this.controller?.abort();
    const callbacks = [...this.abortCallbacks];
    this.abortCallbacks.clear();
    for (const callback of callbacks) callback();
    this.abortChildren();
  }

  /** The call has ended: it can no longer be aborted, nor abort its children. */
  settle() {
    this.settled = true;
    for (const parent of this.parents) parent.children.delete(this);
    this.parents.clear();
    if (this.children.size === 0) return;
    warnLostControl(this, this.children.size);
    for (const child of this.children) child.parents.delete(this);
    this.children.clear();
  }

  /** The body waits with `guard()`. Call the result once it goes on. */
  enterGuard(): () => void {
    this.guards++;
    return () => {
      this.guards--;
    };
  }

  /** Call right before throwing an `AbortedError` into the body. */
  noteAbortThrown() {
    this.abortThrown = true;
  }

  /** The body has returned a promise of its own. */
  trackBody(result: Promise<unknown>) {
    this.bodyRunning = true;
    result.then(
      () => {
        this.bodyRunning = false;
        if (this.abortThrown) warnSwallowed(this);
      },
      () => {
        this.bodyRunning = false;
      },
    );
  }

  /** The body may be about to reach a `guard()`, such as when it has caused the abort itself. */
  private checkBodyStops() {
    setTimeout(() => {
      if (this.bodyRunning && !this.abortThrown) warnUnguarded(this);
    });
  }

  private abortChildren() {
    const children = [...this.children];
    this.children.clear();
    for (const child of children) {
      child.parents.delete(this);
      // Goes on as long as another call is waiting for it.
      if (child.parents.size === 0) child.abort();
    }
  }
}

/** Tells `guard()` which call a promise belongs to. */
const callNodes = new WeakMap<object, AbortNode>();

export function findCallNode(promise: unknown): AbortNode | undefined {
  return callNodes.get(promise as object);
}

/**
 * Starts a call that `guard()` can recognise by its promise.
 *
 * `run` calls `hideUnhandled` before it rejects because of an abort. Event handlers ignore the
 * promise, and an abort should not be reported as unhandled there. Whoever waits still gets the error.
 */
export function startCall<T>(
  name: PropertyKey,
  run: (node: AbortNode, hideUnhandled: () => void) => Promise<T>,
): Promise<T> {
  const node = new AbortNode(String(name));
  const promise: Promise<T> = run(node, () => {
    // Queued: a body that aborts itself at once gets here before `promise` is assigned.
    queueMicrotask(() => {
      promise.catch(() => {});
    });
  });
  callNodes.set(promise, node);
  return promise;
}

type Frame = { node: AbortNode; taken: boolean };

/** Only set while a body runs up to its first `await`, so it never has to be guessed. */
let currentFrame: Frame | undefined;

/**
 * Runs `body` as the body of `node`. When it is another abortable itself, as with two decorators on
 * one method, that call becomes a child.
 */
export function runBody<T>(node: AbortNode, body: () => T): T {
  const previous = currentFrame;
  currentFrame = { node, taken: false };
  try {
    const result = body();
    const child = findCallNode(result);
    if (child) node.link(child);
    if (result instanceof Promise) node.trackBody(result);
    return result;
  } finally {
    currentFrame = previous;
  }
}

/** The call whose body is running, once per run. */
export function takeCurrentNode(): AbortNode {
  if (!currentFrame)
    throw new Error(
      '[abort] abortScope() must be called inside an abortable, before its first await',
    );
  // Most likely a plain function called by the abortable: it would get the scope of its caller.
  if (currentFrame.taken)
    throw new Error(
      '[abort] abortScope() was already called by this abortable. ' +
        'Make the function an abortable of its own, or pass guard() to it',
    );
  currentFrame.taken = true;
  currentFrame.node.expectsGuard = true;
  return currentFrame.node;
}
