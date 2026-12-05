/**
 * GridForge runtime version metadata. Injected at build time.
 * GRIDFORGE_VERSION: package version (e.g. "1.0.0").
 * GRIDFORGE_RELEASE_DATE: first release date of this minor line, YYYY-MM-DD, from
 * `gridforge.lineReleaseDate` in packages/react/package.json. Patch releases keep it.
 * Used by license verification to compare package release date with payload.updatesUntil.
 */
declare const __GRIDFORGE_VERSION__: string | undefined;
declare const __GRIDFORGE_RELEASE_DATE__: string | undefined;

export const GRIDFORGE_VERSION: string =
  typeof __GRIDFORGE_VERSION__ !== 'undefined' ? __GRIDFORGE_VERSION__ : '0.0.0';

export const GRIDFORGE_RELEASE_DATE: string =
  typeof __GRIDFORGE_RELEASE_DATE__ !== 'undefined' ? __GRIDFORGE_RELEASE_DATE__ : '';
