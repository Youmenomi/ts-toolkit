import { withWrapper } from '../core/with-wrapper';
import type { Func } from '../types';

export type ResolverContext<TOrigFn extends Func, TReturn> = {
  original: TOrigFn;
  thisArg: ThisParameterType<TOrigFn>;
  args: Parameters<TOrigFn>;
  wrapper: Func<any, Parameters<TOrigFn>, TReturn>;
};

export type Resolver<TOrigFn extends Func, TReturn> = (
  context: ResolverContext<TOrigFn, TReturn>,
) => TReturn;

export function withResolve<TOrigFn extends Func = any, TReturn = any>(
  original: TOrigFn,
  resolver: Resolver<TOrigFn, TReturn>,
  onWrapped?: Func<
    any,
    [original: TOrigFn, wapper: Func<any, Parameters<TOrigFn>, TReturn>]
  >,
) {
  return withWrapper<TOrigFn, Func<any, Parameters<TOrigFn>, TReturn>>(
    original,
    (context) => {
      const { original } = context;
      function wrapper(
        this: ThisParameterType<TOrigFn>,
        ...args: Parameters<TOrigFn>
      ) {
        return resolver({
          original,
          thisArg: this,
          args,
          wrapper,
        });
      }
      return wrapper;
    },
    onWrapped,
  );
}
