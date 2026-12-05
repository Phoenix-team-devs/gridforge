import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ThemeProvider, useTheme } from '@gridforge/react';

function Consumer({ onTheme }: { onTheme: (theme: ReturnType<typeof useTheme>['theme']) => void }) {
  const { theme } = useTheme();
  onTheme(theme);
  return <span data-testid="consumer">ok</span>;
}

describe('ThemeProvider', () => {
  it('provides default theme when no theme prop', () => {
    let theme: ReturnType<typeof useTheme>['theme'] | null = null;
    render(
      <ThemeProvider>
        <Consumer onTheme={(t) => (theme = t)} />
      </ThemeProvider>
    );
    expect(screen.getByTestId('consumer')).toBeInTheDocument();
    expect(theme).not.toBeNull();
    expect(theme?.name).toBe('basic');
  });

  it('provides theme by string name when theme is string', () => {
    let theme: ReturnType<typeof useTheme>['theme'] | null = null;
    render(
      <ThemeProvider theme="basic-dark">
        <Consumer onTheme={(t) => (theme = t)} />
      </ThemeProvider>
    );
    expect(theme).not.toBeNull();
    expect(theme?.name).toBe('basic-dark');
  });

  it('provides custom theme object when theme is object', () => {
    const customTheme = {
      name: 'custom',
      colors: {},
      densities: {
        compact: { spacing: {}, typography: {} },
        standard: { spacing: {}, typography: {} },
        comfortable: { spacing: {}, typography: {} },
      },
      defaultDensity: 'standard' as const,
    };
    let theme: ReturnType<typeof useTheme>['theme'] | null = null;
    render(
      <ThemeProvider theme={customTheme as any}>
        <Consumer onTheme={(t) => (theme = t)} />
      </ThemeProvider>
    );
    expect(theme?.name).toBe('custom');
  });

  it('useTheme throws when used outside ThemeProvider', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => {
      render(<Consumer onTheme={() => {}} />);
    }).toThrow('useTheme must be used within ThemeProvider');
    consoleSpy.mockRestore();
  });
});
