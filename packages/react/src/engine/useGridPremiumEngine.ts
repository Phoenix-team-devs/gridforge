/**
 * Premium engine composition: builds on the react-core base engine and applies
 * typed premium/private feature contributions. This is the canonical entrypoint
 * for Grid and any consumer that needs the full (Basic + premium) engine.
 */
import { useMemo } from 'react';
import { useGridEngine } from '@gridforge/react-core';
// Internal cross-package primitives — deep-imported.
import {
  composeState,
  composeCommands,
  composeView,
} from '@gridforge/react-core/engine/features/compose';
import type { GridEngine, UseGridEngineOptions } from '@gridforge/react-core';
import { usePremiumPlaceholderFeature } from './premiumFeatures';
import type { PremiumEngineContext } from './premiumTypes';

export function useGridPremiumEngine<TData = any>(
  options: UseGridEngineOptions<TData>
): GridEngine<TData> {
  const baseEngine = useGridEngine<TData>(options);

  const premiumContext = useMemo<PremiumEngineContext<TData>>(
    () => ({ baseEngine, options }),
    [baseEngine, options]
  );

  const premiumContribution = usePremiumPlaceholderFeature<TData>(premiumContext);

  const state = useMemo(
    () => composeState(baseEngine.state, premiumContribution),
    [baseEngine.state, premiumContribution]
  );

  const commands = useMemo(
    () => composeCommands(baseEngine.commands, premiumContribution),
    [baseEngine.commands, premiumContribution]
  );

  const view = useMemo(
    () => composeView(baseEngine.view, premiumContribution),
    [baseEngine.view, premiumContribution]
  );

  return useMemo(
    () => ({
      state,
      commands,
      view,
      mutationDispatcher: baseEngine.mutationDispatcher,
    }),
    [state, commands, view, baseEngine.mutationDispatcher]
  );
}
