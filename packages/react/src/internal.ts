/**
 * `@gridforge/react/internal` — the extension surface the GridForge Pro package builds on.
 * Not a consumer API: no semver promise beyond "matches the `@gridforge/react`
 * version it shipped with".
 *
 * Pro imports Community code only through `@gridforge/react` and this entry, never by path,
 * so a Pro build can mark both external and share one copy of `GridContext` with the grid.
 */
export * from '@gridforge/core';
export * from '@gridforge/react-core';
// Both packages export this name; react-core's is the one the grid uses.
export type { EditingActivation } from '@gridforge/react-core';

export { registerGridModule, getGridModule } from './modules/gridModule';
export type {
  GridModule,
  GridModuleContext,
  GridModuleResult,
  GridModuleProviderProps,
  GridInteractionContext,
  GridInteractionResult,
} from './modules/gridModule';
// The OR-across-columns recogniser: the grid refuses the shape without a module that accepts it,
// the Pro licence gate reports it.
export { hasOrAcrossColumns } from './features/headerFilter/orAcrossColumns';

export { GRIDFORGE_VERSION, GRIDFORGE_RELEASE_DATE } from './runtime/version';
// `#gf-portal-root`: popovers, date pickers and the Pro context menu mount here.
export { getGridForgePortalRoot } from './overlay/getPortalRoot';
export { gridMessages, describeFeature } from './a11y/gridMessages';
export type { AnnounceOptions } from './a11y/useGridStatus';
export { warnRenderErrorOnce } from './utils/warnRenderErrorOnce';

export {
  ClipboardManager,
  ROW_SELECTION_CHECKBOX_COLUMN_ID,
} from './features/clipboard/ClipboardManager';
export type {
  ClipboardCopyOptions,
  ClipboardPasteCutActions,
  CopyResult,
} from './features/clipboard/ClipboardManager';

export { ExportManager } from './features/export/ExportManager';
export type { FormatExporter } from './features/export/ExportManager';
export { BaseExporter } from './features/export/exporters/BaseExporter';
export { colorToRgb } from './features/export/utils/styleExtractor';
export type * from './features/export/types';

export { resolveBadgeFromValue } from './formatting/badge';
export type * from './formatting/badge';
