import type React from "react";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- runtime component shape checks
type ReactComponent = React.FC<any> | React.ComponentClass<any, any>;

export const isFunctionComponent = (
  component: unknown,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): component is React.FC<any> => typeof component === "function";

export const isClassComponent = (
  component: unknown,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): component is React.ComponentClass<any, any> =>
  typeof component === "function" &&
  Boolean(
    (component as React.ComponentClass).prototype?.isReactComponent ||
      (component as React.ComponentClass).prototype?.render,
  );

export const isForwardRefComponent = (
  component: unknown,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): component is React.ForwardRefExoticComponent<any> =>
  typeof component === "object" &&
  component !== null &&
  (component as { $$typeof?: symbol }).$$typeof?.toString() ===
    "Symbol(react.forward_ref)";

export const isReactComponent = (
  component: unknown,
): component is ReactComponent =>
  isFunctionComponent(component) ||
  isForwardRefComponent(component) ||
  isClassComponent(component);
