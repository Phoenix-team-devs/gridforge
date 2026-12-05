/**
 * Hook that returns stable cell interaction handlers. Behavior decisions run in
 * engine; render layer (Grid) attaches to DOM and performs target/button checks.
 */
import { useCallback, useRef } from 'react';
import {
  createCellMouseDownHandler,
  createCellClickHandler,
  createStartEditHandler,
} from './cellInteractions';
import type { CellMouseDownNativeEvent, GridCellInteractionContext } from './cellInteractions';

export function useGridInteractions(context: GridCellInteractionContext): {
  onCellMouseDown: (
    rowIndex: number,
    columnId: string,
    globalColIdx: number,
    detail?: number,
    shiftKey?: boolean,
    nativeEvent?: CellMouseDownNativeEvent
  ) => void;
  onCellClick: (
    rowIndex: number,
    columnId: string,
    colIdx: number,
    shiftKey?: boolean,
    ctrlOrMetaKey?: boolean
  ) => void;
  onStartEdit: (rowIndex: number, columnId: string) => void;
} {
  const contextRef = useRef(context);
  contextRef.current = context;

  const onCellMouseDown = useCallback(
    (
      rowIndex: number,
      columnId: string,
      globalColIdx: number,
      detail?: number,
      shiftKey?: boolean,
      nativeEvent?: CellMouseDownNativeEvent,
    ) => {
      createCellMouseDownHandler(contextRef.current)(
        rowIndex,
        columnId,
        globalColIdx,
        detail,
        shiftKey,
        nativeEvent
      );
    },
    []
  );

  const onCellClick = useCallback(
    (
      rowIndex: number,
      columnId: string,
      colIdx: number,
      shiftKey?: boolean,
      ctrlOrMetaKey?: boolean
    ) => {
      createCellClickHandler(contextRef.current)(
        rowIndex,
        columnId,
        colIdx,
        shiftKey,
        ctrlOrMetaKey
      );
    },
    []
  );

  const onStartEdit = useCallback((rowIndex: number, columnId: string) => {
    createStartEditHandler(contextRef.current)(rowIndex, columnId);
  }, []);

  return { onCellMouseDown, onCellClick, onStartEdit };
}
