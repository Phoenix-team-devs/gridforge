import * as React from 'react';

export type Renderable<TProps> = React.ReactNode | React.ComponentType<TProps>;

/**
 * Renders a `columnDef.header` / `cell` template: a component (function, class, `memo`,
 * `forwardRef`) is rendered as an element with `props`; anything else (text, a node) as is.
 * Same rules as TanStack Table's `flexRender` (v8.21.3, MIT, see `./sortingFns.ts`).
 */
export function flexRender<TProps extends object>(
  Comp: Renderable<TProps>,
  props: TProps
): React.ReactNode | React.JSX.Element {
  return !Comp ? null : isReactComponent<TProps>(Comp) ? <Comp {...props} /> : Comp;
}

function isReactComponent<TProps>(component: unknown): component is React.ComponentType<TProps> {
  return typeof component === 'function' || isExoticComponent(component);
}

function isExoticComponent(component: any) {
  return (
    typeof component === 'object' &&
    typeof component.$$typeof === 'symbol' &&
    ['react.memo', 'react.forward_ref'].includes(component.$$typeof.description)
  );
}
