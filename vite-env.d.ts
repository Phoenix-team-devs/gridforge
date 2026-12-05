/// <reference types="vite/client" />

declare module '*.png' {
  const src: string;
  export default src;
}

// Minimal ambient declaration so source files can reference `process.env.NODE_ENV`
// for static dev-vs-prod gating without pulling `@types/node`. The actual value is
// substituted at build time by Vite (define) and at consumer build time by the
// consumer's bundler (webpack/rollup/vite all replace this token by default).
declare const process: {
  env: {
    NODE_ENV?: 'production' | 'development' | 'test' | string;
  };
};
