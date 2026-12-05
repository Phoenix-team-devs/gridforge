/**
 * The calendar libraries stay behind the one `import()` (the eager source never imports them at
 * runtime; mutants G1, G2).
 *
 * Kept in its own file (not `calendarLoader.test.ts`): that file imports the
 * loader, so before Implementation it fails to load and this check could not show its own red
 * reason (runtime imports in `DateEditor.tsx` / `DatePickerPrimitive.tsx`, no loader).
 *
 * Parsed with the TypeScript API, so type positions never count: `import type`, inline
 * `type` specifiers, and type queries such as `import('./components/ColumnWindowBoundary')`
 * at `Grid.tsx:456, 2131` (an `ImportTypeNode`, not a call).
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'fs';
import { join, relative, resolve } from 'path';
import ts from 'typescript';

const srcDir = resolve(__dirname, '../..');
const LIBRARY_SPECIFIERS = ['react-datepicker', '@floating-ui/react'];
const LIBRARY_CSS = 'react-datepicker/dist/react-datepicker.css';

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      if (name === '__tests__' || name === '__integration__' || name === 'node_modules') continue;
      out.push(...sourceFiles(full));
    } else if (
      /\.(ts|tsx)$/.test(name) &&
      !/\.(test|spec|stories)\.tsx?$/.test(name) &&
      !name.endsWith('.d.ts')
    ) {
      out.push(full);
    }
  }
  return out;
}

interface FileImports {
  file: string;
  runtimeSpecifiers: string[];
  dynamicImportCalls: number;
}

function isTypeOnlyImport(node: ts.ImportDeclaration): boolean {
  const clause = node.importClause;
  if (!clause) return false; // side-effect import: runtime
  if (clause.isTypeOnly) return true;
  if (clause.name) return false;
  const bindings = clause.namedBindings;
  if (bindings && ts.isNamedImports(bindings) && bindings.elements.length > 0) {
    return bindings.elements.every((e) => e.isTypeOnly);
  }
  return false;
}

function scan(file: string): FileImports {
  const text = readFileSync(file, 'utf-8');
  const sf = ts.createSourceFile(
    file,
    text,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  );
  const runtimeSpecifiers: string[] = [];
  let dynamicImportCalls = 0;
  const visit = (node: ts.Node): void => {
    if (
      ts.isImportDeclaration(node) &&
      ts.isStringLiteral(node.moduleSpecifier) &&
      !isTypeOnlyImport(node)
    ) {
      runtimeSpecifiers.push(node.moduleSpecifier.text);
    } else if (
      ts.isExportDeclaration(node) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier) &&
      !node.isTypeOnly
    ) {
      runtimeSpecifiers.push(node.moduleSpecifier.text);
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      dynamicImportCalls += 1;
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return {
    file: relative(srcDir, file).split('\\').join('/'),
    runtimeSpecifiers,
    dynamicImportCalls,
  };
}

const scanned = sourceFiles(srcDir).map(scan);

describe('calendar libraries are reached only through the loader', () => {
  it('scans the package source (sanity: the date modules are in the set)', () => {
    const files = scanned.map((s) => s.file);
    expect(files).toContain('cells/DateEditor.tsx');
    expect(files).toContain('datePicker/DatePickerPrimitive.tsx');
  });

  it.each(LIBRARY_SPECIFIERS)(
    "only datePicker/calendarLibrary.ts imports '%s' at runtime",
    (specifier) => {
      const importers = scanned
        .filter((s) => s.runtimeSpecifiers.includes(specifier))
        .map((s) => s.file);
      expect(importers).toEqual(['datePicker/calendarLibrary.ts']);
    }
  );

  it('the library stylesheet stays imported only by the two eager date modules (G2)', () => {
    const importers = scanned
      .filter((s) => s.runtimeSpecifiers.includes(LIBRARY_CSS))
      .map((s) => s.file)
      .sort();
    expect(importers).toEqual(['cells/DateEditor.tsx', 'datePicker/DatePickerPrimitive.tsx']);
  });

  it('the only runtime dynamic import call is in datePicker/calendarLoader.ts (G1)', () => {
    const withCalls = scanned.filter((s) => s.dynamicImportCalls > 0);
    expect(withCalls.map((s) => s.file)).toEqual(['datePicker/calendarLoader.ts']);
    expect(withCalls[0]?.dynamicImportCalls).toBe(1);
  });

  it('type queries are not mistaken for dynamic imports (Grid.tsx keeps its import() types)', () => {
    const grid = scanned.find((s) => s.file === 'Grid.tsx');
    expect(grid).toBeDefined();
    expect(readFileSync(join(srcDir, 'Grid.tsx'), 'utf-8')).toContain(
      "import('./components/ColumnWindowBoundary')"
    );
    expect(grid!.dynamicImportCalls).toBe(0);
  });
});
