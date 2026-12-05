import { applyThemeVariables as applyThemeVariablesImpl } from '@gridforge/react-core';

/** Re-export from react-core for backward compatibility. */
export const applyThemeVariables = applyThemeVariablesImpl;

/**
 * Merge custom styles with theme defaults
 */
export function mergeStyles(
  themeStyles: Partial<React.CSSProperties>,
  customStyles?: React.CSSProperties
): React.CSSProperties {
  return {
    ...themeStyles,
    ...customStyles,
  };
}

/**
 * Get CSS variable value
 */
export function getCSSVariable(variableName: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(variableName).trim();
}

/**
 * Set CSS variable value
 */
export function setCSSVariable(variableName: string, value: string): void {
  document.documentElement.style.setProperty(variableName, value);
}

/**
 * Build class names with the `gf-` prefix
 */
export function gridClass(...classes: (string | undefined | null | false)[]): string {
  return classes
    .filter(Boolean)
    .map((cls) => (cls ? `gf-${cls}` : ''))
    .filter(Boolean)
    .join(' ');
}
