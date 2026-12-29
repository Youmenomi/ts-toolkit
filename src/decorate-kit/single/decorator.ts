import { definePullMapKey, pullMap } from '../../pull-kit';
import { allowBare } from '../core/bare';
import { resolveWith } from '../resolve/decorator';
import { singleChannel } from './abort';
import { runSingle, type SingleStore } from './core';
import type { SingleOptions } from './types';

const SINGLE_STORES = definePullMapKey<PropertyKey, SingleStore>(
  'single-store-map',
);

/** Runs a method only once at a time. `mode` decides about the calls made in the meantime. */
export const single = /* @__PURE__ */ allowBare(
  (options: SingleOptions = {}) => {
    return resolveWith(({ thisArg, propertyKey, original, args }) => {
      const host =
        (options.isolated ?? true) ? thisArg : (thisArg.constructor as object);
      const stores = pullMap(host, SINGLE_STORES);
      let store = stores.get(propertyKey);
      if (!store) {
        store = new Map();
        stores.set(propertyKey, store);
      }
      return runSingle({
        name: propertyKey,
        args,
        callOriginal: () => original.apply(thisArg, args),
        store,
        registerAbort: (callback) =>
          singleChannel.onHost(host, propertyKey, callback),
        options,
      });
    });
  },
);
