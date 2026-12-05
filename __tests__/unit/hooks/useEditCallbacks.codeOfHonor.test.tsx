/**
 * useEditCallbacks: the inline `setFeatureViolation` + `console.warn` emits previously in
 * `handlePaste` (lines 445-467) and `handleCut` (lines 376-393) of
 * `packages/react/src/hooks/useEditCallbacks.ts` are removed. The new
 * `clipboard.paste` and `clipboard.cut` rows in `useLicenseViolations` replace
 * them and emit at mount/config-change time, not at action time.
 *
 * This test asserts the structural removal of the inline emit by inspecting
 * the source of `useEditCallbacks.ts`. Source-level assertions (rather than
 * runtime fixtures) are appropriate here because the hook has many production
 * dependencies that aren't useful to mock for a single negative-shape check —
 * the question we want answered is "does this file still contain the inline
 * setFeatureViolation call?" which is precisely a structural question.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const useEditCallbacksSource = readFileSync(
  resolve(__dirname, '../../../packages/react/src/hooks/useEditCallbacks.ts'),
  'utf-8'
);

describe('useEditCallbacks — Code of Honor inline-emit removal', () => {
  it('handlePaste does not call setFeatureViolation (canonical site moved to useLicenseViolations)', () => {
    // Locate the body of handlePaste — from `const handlePaste = useCallback(`
    // to the closing `);` of the useCallback at the same indentation level.
    const start = useEditCallbacksSource.indexOf('const handlePaste = useCallback(');
    expect(start).toBeGreaterThanOrEqual(0);
    const end = useEditCallbacksSource.indexOf('const handleCommitAndNavigate', start);
    const handlePasteBody = useEditCallbacksSource.slice(start, end);
    expect(handlePasteBody).not.toMatch(/setFeatureViolation\s*\(/);
  });

  it('handleCut does not call setFeatureViolation (canonical site moved to useLicenseViolations)', () => {
    const start = useEditCallbacksSource.indexOf('const handleCut = useCallback(');
    expect(start).toBeGreaterThanOrEqual(0);
    const end = useEditCallbacksSource.indexOf('const handlePaste = useCallback(', start);
    const handleCutBody = useEditCallbacksSource.slice(start, end);
    expect(handleCutBody).not.toMatch(/setFeatureViolation\s*\(/);
  });

  it('UseEditCallbacksOptions does not declare setFeatureViolation field (no inline-emit channel)', () => {
    // Locate the interface block.
    const start = useEditCallbacksSource.indexOf('interface UseEditCallbacksOptions');
    expect(start).toBeGreaterThanOrEqual(0);
    const end = useEditCallbacksSource.indexOf('}', start);
    const interfaceBody = useEditCallbacksSource.slice(start, end);
    expect(interfaceBody).not.toMatch(/setFeatureViolation/);
  });

  it('module no longer imports the canUseClipboardPaste helper (gating moved out)', () => {
    // The old inline gate previously called `canUseClipboardPaste` /
    // `canUseClipboardCut` from `featureGates`. Under the Code of Honor, those
    // helpers are still used — but only by Grid.tsx (to thread `canUse*` flags
    // into useLicenseViolations), not by useEditCallbacks. Verify the helpers
    // are not referenced from this hook.
    expect(useEditCallbacksSource).not.toMatch(/canUseClipboardPaste/);
    expect(useEditCallbacksSource).not.toMatch(/canUseClipboardCut/);
  });
});
