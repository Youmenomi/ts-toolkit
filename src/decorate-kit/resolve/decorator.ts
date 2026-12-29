import { decorateWith, type WrapFactoryContext } from '../core/decorate-with';
import type { Func } from '../types';

export type ResolverContext<
  TOwner,
  TPropertyKey extends keyof TOwner,
  TOrigFn extends Func,
  TReturn,
> = {
  propertyKey: TPropertyKey;
  original: TOrigFn;
  thisArg: TOwner;
  args: Parameters<TOrigFn>;
  wrapper: Func<TOwner, Parameters<TOrigFn>, TReturn>;
};

export type Resolver<
  TOwner,
  TPropertyKey extends keyof TOwner,
  TOrigFn extends Func,
  TReturn,
> = (
  context: ResolverContext<TOwner, TPropertyKey, TOrigFn, TReturn>,
) => TReturn;

export function resolveWith<
  TOwner = any,
  TPropertyKey extends keyof TOwner = any,
  TOrigFn extends TOwner[keyof TOwner] & Func<TOwner> = any,
  TReturn = any,
>(
  resolver: Resolver<TOwner, TPropertyKey, TOrigFn, TReturn>,
  onWrapped?: Func<
    any,
    [
      wapper: Func<TOwner, Parameters<TOrigFn>, TReturn>,
      context: WrapFactoryContext<TOwner, TPropertyKey, TOrigFn>,
    ]
  >,
) {
  return decorateWith<
    TOwner,
    TPropertyKey,
    TOrigFn,
    Func<TOwner, Parameters<TOrigFn>, TReturn>
  >((context) => {
    const { original, propertyKey } = context;
    function wrapper(this: TOwner, ...args: Parameters<TOrigFn>) {
      return resolver({
        propertyKey,
        original,
        thisArg: this,
        args,
        wrapper,
      });
    }
    if (onWrapped) onWrapped(wrapper, context);
    return wrapper;
  });
}

/**
@example

import { GetWrappedFnType } from "../core/decorate-with";

const myDecorator = resolveWith((_context)=>{
    return 'test';
}, (_original, wapper)=>{
    wapper
});

function myDecorated<TOrigFn extends ((...args: any[]) => any)>(fn:TOrigFn){
    return fn as any as GetWrappedFnType<ReturnType<typeof resolveWith<any, any, TOrigFn, string>>>;
}

class Test {
    @myDecorator
    add(a: number, b: number) {
        return a + b;
    }

    @resolveWith((_context)=>{
        _context.args//[a: number]
        _context.original//(a: number) => string
        _context.propertyKey//"test"
        _context.thisArg//Test
        _context.wrapper//Func<Test, [a: number], any>
        return 1;
    }, (wapper, context)=>{
        wapper//Func<Test, [a: number], any>
        context.descriptor//TypedPropertyDescriptor<(a: number) => string>
        context.original//(a: number) => string
        context.propertyKey//"test"
        context.target//Test
    })
    test(a: number) {
        return a.toString();
    }
}
const test = new Test();

myDecorated(test.add)//Func<any, [a: number, b: number], string>
const result = myDecorated(test.add)(1,2);
result;//string

*/
