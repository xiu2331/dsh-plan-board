/**
 * Late-bound React facade. esbuild bundles every source module at load time,
 * before the Host's ModuleLoader hands us React, so JSX must not capture the
 * real object too early. A Proxy forwards every access once setReact() runs.
 */

let real = null;

export function setReact(value) {
  real = value;
}

const React = new Proxy(
  {},
  {
    get(_target, property) {
      if (!real) throw new Error('React runtime is not ready');
      return real[property];
    },
  },
);

export default React;
