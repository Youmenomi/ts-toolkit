import type { Func } from '../types';

export type WrapFactoryContext<TOrigFn extends (...args: any[]) => any = any> =
  {
    original: TOrigFn;
  };

export function withWrapper<
  TOrigFn extends (...args: any[]) => any,
  TWrapper extends (...args: any[]) => any,
>(
  original: TOrigFn,
  wrapFactory: (context: WrapFactoryContext<TOrigFn>) => TWrapper,
  onWrapped?: Func<any, [original: TOrigFn, wapper: TWrapper]>,
) {
  const wapper = wrapFactory({
    original,
  });
  if (onWrapped) onWrapped(original, wapper);
  return wapper;
}

/**
@example

class Test {
    add(a: number, b: number) {
        return a + b;
    }
}
const test = new Test();

{
    const wrapper = withWrapper<Test['add'], Test['add']>(test.add, (_context)=>{
        return function (a, b){//(a: number, b: number): number
            return 3;
        };
    });
    wrapper(1,2);//(a: number, b: number) => number
}
{
    const wrapper = withWrapper(test.add, (_context)=>{
        return function (c:string){//(c: string): string
            return '123';
        };
    });
    wrapper('1');//(c: string) => string
}

function myWrapper<TFn extends (a:number, b:number) => any, TToString extends boolean>(
  fn: TFn,
  toString: TToString,
){
    return withWrapper(fn, (_context)=>{
        function wrapper(...[a,b]:Parameters<TFn>):TToString extends true ? string : number;
        function wrapper(...[a,b]:Parameters<TFn>){
            const sum = a+b;
            if(toString) return sum.toString();
            else return sum;
        }
        return wrapper;
    });
}
    
{
    const wrapper = myWrapper(test.add, false);
    wrapper(1,2);//(a: number, b: number) => number
}
{
    const wrapper = myWrapper(test.add, true);
    wrapper(1,2);//(a: number, b: number) => string
}
    
*/
