/**
 * Internal barrel for the header-filter feature. Nothing here is re-exported
 * from the top-level `@gridforge/react` barrel — feature components stay
 * internal.
 */
export { HeaderFilterPopover, type HeaderFilterPopoverProps } from './HeaderFilterPopover';
export {
  HeaderFilterInline,
  HeaderFilterInlineCellContent,
  type HeaderFilterInlineColumn,
  type HeaderFilterInlineProps,
  type HeaderFilterInlineCellContentProps,
} from './HeaderFilterInline';
export { HeaderFilterCell, type HeaderFilterCellProps } from './HeaderFilterCell';
export { FunnelIcon } from './FunnelIcon';
export { OperatorMenuIcon } from './OperatorMenuIcon';
export {
  resolveOperatorSetForColumn,
  resolveDefaultOperator,
  resolveColumnAxis,
  resolveLeafCaseSensitive,
  columnIsActivated,
} from './typeInference';
export {
  EMPTY_TREE,
  collectLeavesForColumn,
  findFirstLeafForColumn,
  removeLeavesForColumn,
  replaceColumnLeaves,
  upsertSingleLeafForColumn,
  makeLeaf,
  cloneTree,
} from './treeOps';
