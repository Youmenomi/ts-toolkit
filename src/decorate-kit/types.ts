export type Func<T = any, A extends any[] = any, R = any> = (
  this: T,
  ...args: A
) => R;
