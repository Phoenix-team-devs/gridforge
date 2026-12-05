/**
 * Hook that returns a stable keydown handler for the grid. Consumes engine state/commands
 * and context from the render layer (afterNavigate, onCopy, onPaste, etc.).
 */
import { useCallback, useRef } from 'react';
import { createGridKeyDownHandler } from './keyboard';
import type { GridKeyboardContext } from './keyboard';

export function useGridKeyboard(context: GridKeyboardContext): {
  onKeyDown: (e: KeyboardEvent) => void;
} {
  const contextRef = useRef(context);
  contextRef.current = context;
  const onKeyDown = useCallback((e: KeyboardEvent) => {
    createGridKeyDownHandler(contextRef.current)(e);
  }, []);
  return { onKeyDown };
}
