import type { Func } from '../types';

export type WrapFactoryContext<
  TOwner = any,
  TPropertyKey extends keyof TOwner = keyof TOwner,
  TOrigFn extends Func<TOwner> = Func<TOwner>,
> = {
  target: TOwner;
  propertyKey: TPropertyKey;
  descriptor: TypedPropertyDescriptor<TOrigFn>;
  original: TOrigFn;
};

export function decorateWith<
  TOwner = any,
  TPropertyKey extends keyof TOwner = keyof TOwner,
  TOrigFn extends TOwner[keyof TOwner] & Func<TOwner> = TOwner[keyof TOwner] &
    Func<TOwner>,
  TWrapper extends Func<TOwner> = Func<TOwner>,
>(
  wrapFactory: (
    context: WrapFactoryContext<TOwner, TPropertyKey, TOrigFn>,
  ) => TWrapper,
) {
  return (
    target: TOwner,
    propertyKey: TPropertyKey,
    descriptor: TypedPropertyDescriptor<TOrigFn>,
    _wrapperType?: TWrapper,
  ) => {
    // Undefined for a field, a class, or when TypeScript compiles standard decorators.
    const original = (descriptor as typeof descriptor | undefined)?.value;
    if (typeof original !== 'function') throw misuseError(propertyKey);
    (descriptor.value as any) = wrapFactory({
      target,
      propertyKey,
      descriptor,
      original,
    });
    return descriptor;
  };
}

function misuseError(
  propertyKey: PropertyKey | ClassMethodDecoratorContext | undefined,
) {
  // Standard decorators receive a context object here instead of the name.
  if (typeof propertyKey === 'object')
    return new Error(
      '[decorate-kit] Standard decorators are not supported yet. Enable "experimentalDecorators" in tsconfig.json.',
    );
  const name =
    propertyKey === undefined ? 'A class' : `"${String(propertyKey)}"`;
  return new Error(
    `[decorate-kit] ${name} is not a method. Only methods can be decorated; use a wrapper for other functions.`,
  );
}

export type GetWrappedFnType<
  TDecorator extends ReturnType<typeof decorateWith<any, any, any>>,
> = NonNullable<Parameters<TDecorator>[3]>;

/**
@example

const signature = Symbol('signature');

const myDecorator = decorateWith((_context)=>{
    _context.target;//Test
    _context.original;//(a: number, b: number): number
    _context.propertyKey;//"test"
    _context.descriptor;//TypedPropertyDescriptor<(a: number) => string>
    const outputFn = function (a:string){
        return a.length;
    };
    (outputFn as any)[signature] = true;
    return outputFn;
});

function myDecorated<TOrigFn extends ((...args: any[]) => any)>(fn:TOrigFn){
    if(!(fn as any)[signature]) throw new Error('The provided function is not decorated with the corresponding decorator.');
    return fn as any as GetWrappedFnType<typeof myDecorator>;
}

class Test {
    @myDecorator
    add(a: number, b: number) {
        return a + b;
    }

    @decorateWith((_context)=>{
        _context.target;//Test
        _context.original;//(a: number, b: number): number
        _context.propertyKey;//"test"
        _context.descriptor;//TypedPropertyDescriptor<(a: number) => string>
        return function (a:string){
            return a.length;
        };
    })
    test(a: number) {
        return a.toString();
    }
}
const test = new Test();

myDecorated(test.add)//(a: string) => number 
const result = myDecorated(test.add)('1');
result;//number

*/

/**
@example

const signature = Symbol('signature');

function myDecorator<
    TOwner,
    TOrigFn extends TOwner[keyof TOwner]&Func<TOwner>,
    TToString extends boolean,
>(
    toString: TToString,
    ownerHandler:(owner:TOwner)=>any
){
    return decorateWith<
        TOwner,
        keyof TOwner,
        TOrigFn,
        (...args:Parameters<TOrigFn>)=>TToString extends true ? string : number
    >((_context)=>{
            function wrapper(this:TOwner, ...args:Parameters<TOrigFn>):TToString extends true ? string : number;
            function wrapper(this:TOwner, ...args:Parameters<TOrigFn>){
                ownerHandler(this);
                if(toString) return args.length.toString();
                else return args.length;
            }
            (wrapper as any)[signature] = toString;
            return wrapper;
        }
    );
};

function myDecorated<TOrigFn extends ((...args: any[]) => any), TToString extends boolean>(fn:TOrigFn, toString:TToString){
    if((fn as any)[signature] === undefined) throw new Error('The provided function is not decorated with the corresponding decorator.');
    if((fn as any)[signature] !== toString) throw new Error("Invalid usage of 'myDecorated'. The 'toString' parameter in 'myDecorated' does not match the 'toString' parameter of the decorated method.");
    return fn as any as GetWrappedFnType<ReturnType<typeof myDecorator<any, TOrigFn, TToString>>>;
}

class Test {
    @myDecorator(true, (c)=>{
        c//Test
        c.add//Test.add(a: number, b: number): number
    })
    add(a: number, b: number) {
        return a + b;
    }
}
const test = new Test();

const resultString = myDecorated(test.add, true);//(a: number, b: number) => string
const resultNumber = myDecorated(test.add, false);//(a: number, b: number) => number

*/
