export function isPromise<T = any>(value: unknown): value is Promise<T> {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as any).then === 'function'
  );
}

/**
 * Throws when a method name is misspelled, instead of silently doing nothing.
 * Checked here and not by the types: those would refuse `this` and private methods.
 *
 * `host` is an instance, or a class for methods whose state is shared by all instances.
 */
export function assertMethod(
  tool: string,
  host: object,
  propertyKey: PropertyKey,
) {
  const isMethodOf = (target: any) =>
    typeof target?.[propertyKey] === 'function';
  if (isMethodOf(host)) return;
  if (typeof host === 'function' && isMethodOf(host.prototype)) return;
  throw new TypeError(`[${tool}] "${String(propertyKey)}" is not a method.`);
}
