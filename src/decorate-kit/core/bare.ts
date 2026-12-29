/** A method decorator used without parentheses: `@single` instead of `@single()`. */
export type BareDecorator = (
  target: any,
  propertyKey: any,
  descriptor: TypedPropertyDescriptor<any>,
) => TypedPropertyDescriptor<any>;

/**
 * Lets a decorator without required arguments be used without parentheses. Otherwise forgetting them
 * would leave the method as it is, without any error at runtime.
 */
export function allowBare<TFactory extends (options?: any) => any>(
  factory: TFactory,
) {
  return ((...args: unknown[]) =>
    // Options are a single object. Anything else comes from the runtime, which passes
    // the class when a class is decorated, and more than one argument for a member.
    args.length > 1 || typeof args[0] === 'function'
      ? factory()(...args)
      : factory(args[0])) as unknown as TFactory & BareDecorator;
}
