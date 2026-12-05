/**
 * Status-bar page indicator — RESERVED at v1.
 *
 * The `config.statusBar.indicators.pageIndicator` field is
 * accepted by the type system for forward compatibility with pagination;
 * it produces NO visible element at v1 regardless of the field's
 * value. When pagination ships, this component reads pagination state and
 * renders `"Page N of M"`. At v1, the component returns `null`.
 */
import React from 'react';

export function PageIndicator(): React.JSX.Element | null {
  return null;
}
