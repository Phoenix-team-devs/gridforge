/**
 * The grid-module seam is not app API. `@gridforge/react` (this `index.ts`) exports
 * none of it, value or type; `@gridforge/react/internal` keeps all of it for the Pro package.
 */
import { describe, it, expect } from 'vitest';
import { resolve } from 'path';
import ts from 'typescript';
import * as api from './index';
import * as internal from './internal';

const rootDir = resolve(__dirname, '../../..');
const SEAM_NAMES = [
  'registerGridModule',
  'getGridModule',
  'GridModule',
  'GridModuleContext',
  'GridModuleResult',
  'GridModuleProviderProps',
  'GridFormulaContext',
  'GridInteractionContext',
  'GridInteractionResult',
];
const INTERNAL_NAMES = [
  'registerGridModule',
  'GridModule',
  'GridModuleContext',
  'GridModuleResult',
  'GridModuleProviderProps',
  'GridInteractionContext',
  'GridInteractionResult',
];

describe('@gridforge/react entry', () => {
  it('main entry does not export the grid-module seam', () => {
    // Same compiler options as `__tests__/unit/pkg/publishableReact.test.ts`.
    const indexFile = resolve(__dirname, 'index.ts');
    const internalFile = resolve(__dirname, 'internal.ts');
    const program = ts.createProgram([indexFile, internalFile], {
      strict: true,
      noEmit: true,
      skipLibCheck: true,
      jsx: ts.JsxEmit.ReactJSX,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2020,
      baseUrl: rootDir,
      paths: {
        '@gridforge/core': ['packages/core/src'],
        '@gridforge/react-core': ['packages/react-core/src'],
      },
      typeRoots: [resolve(rootDir, 'node_modules/@types')],
    });
    const checker = program.getTypeChecker();
    const exportsOf = (file: string) => {
      const source = program.getSourceFile(file);
      if (!source) throw new Error(`not in program: ${file}`);
      const moduleSymbol = checker.getSymbolAtLocation(source);
      if (!moduleSymbol) throw new Error(`no module symbol: ${file}`);
      return new Set(checker.getExportsOfModule(moduleSymbol).map((s) => s.name));
    };

    const main = exportsOf(indexFile);
    // Guard: an empty or unresolved export list must not pass the "not exported" checks.
    expect(main.has('GridForge'), 'value export GridForge').toBe(true);
    expect(main.has('GridConfig'), 'type export GridConfig').toBe(true);
    expect(SEAM_NAMES.filter((name) => main.has(name))).toEqual([]);

    const internalExports = exportsOf(internalFile);
    expect(INTERNAL_NAMES.filter((name) => !internalExports.has(name))).toEqual([]);
  }, 60_000);

  it('main entry runtime has no registerGridModule', () => {
    expect('registerGridModule' in api).toBe(false);
    expect('getGridModule' in api).toBe(false);
    expect(typeof internal.registerGridModule).toBe('function');
  });
});
