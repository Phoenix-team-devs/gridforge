import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { BaseCell } from '@gridforge/react';

describe('BaseCell', () => {
  it('renders children', () => {
    render(<BaseCell>Hello</BaseCell>);
    expect(screen.getByText('Hello')).toBeInTheDocument();
  });

  it('applies base class gf-cell', () => {
    const { container } = render(<BaseCell>Content</BaseCell>);
    const div = container.firstChild as HTMLElement;
    expect(div).toHaveClass('gf-cell');
  });

  it('applies gf-cell-focused when isFocused is true', () => {
    const { container } = render(<BaseCell isFocused>Content</BaseCell>);
    const div = container.firstChild as HTMLElement;
    expect(div).toHaveClass('gf-cell-focused');
  });

  it('applies gf-cell-editing when isEditing is true', () => {
    const { container } = render(<BaseCell isEditing>Content</BaseCell>);
    const div = container.firstChild as HTMLElement;
    expect(div).toHaveClass('gf-cell-editing');
  });

  it('omits gf-cell-editing when editingChrome is false even if isEditing is true (overlay stub)', () => {
    const { container } = render(
      <BaseCell isEditing editingChrome={false}>
        Content
      </BaseCell>
    );
    const div = container.firstChild as HTMLElement;
    expect(div).not.toHaveClass('gf-cell-editing');
    expect(div).toHaveAttribute('tabIndex', '-1');
  });

  it('applies gf-cell-in-range when isInRange is true', () => {
    const { container } = render(<BaseCell isInRange>Content</BaseCell>);
    const div = container.firstChild as HTMLElement;
    expect(div).toHaveClass('gf-cell-in-range');
  });

  it('focused active cell without range gets only gf-cell-focused', () => {
    const { container } = render(
      <BaseCell isFocused isInRange={false}>
        Content
      </BaseCell>
    );
    const div = container.firstChild as HTMLElement;
    expect(div).toHaveClass('gf-cell-focused');
    expect(div).not.toHaveClass('gf-cell-in-range');
  });

  it('active cell inside range has both focused and in-range classes', () => {
    const { container } = render(
      <BaseCell isFocused isInRange>
        Content
      </BaseCell>
    );
    const div = container.firstChild as HTMLElement;
    expect(div).toHaveClass('gf-cell-focused');
    expect(div).toHaveClass('gf-cell-in-range');
  });

  it('composes editing and invalid with in-range', () => {
    const { container } = render(
      <BaseCell isEditing isInvalid isInRange>
        Content
      </BaseCell>
    );
    const div = container.firstChild as HTMLElement;
    expect(div).toHaveClass('gf-cell-editing');
    expect(div).toHaveClass('gf-cell-invalid');
    expect(div).toHaveClass('gf-cell-in-range');
  });

  it('applies custom className', () => {
    const { container } = render(
      <BaseCell className="custom-class">Content</BaseCell>
    );
    const div = container.firstChild as HTMLElement;
    expect(div).toHaveClass('custom-class');
  });

  it('applies style', () => {
    const { container } = render(
      <BaseCell style={{ width: '100px' }}>Content</BaseCell>
    );
    const div = container.firstChild as HTMLElement;
    expect(div).toHaveStyle({ width: '100px' });
  });

  it('calls onClick when clicked', () => {
    const onClick = vi.fn();
    const { container } = render(<BaseCell onClick={onClick}>Content</BaseCell>);
    fireEvent.click(container.firstChild as HTMLElement);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('calls onDoubleClick when double-clicked', () => {
    const onDoubleClick = vi.fn();
    const { container } = render(
      <BaseCell onDoubleClick={onDoubleClick}>Content</BaseCell>
    );
    fireEvent.doubleClick(container.firstChild as HTMLElement);
    expect(onDoubleClick).toHaveBeenCalledTimes(1);
  });

  it('has tabIndex 0', () => {
    const { container } = render(<BaseCell>Content</BaseCell>);
    const div = container.firstChild as HTMLElement;
    expect(div).toHaveAttribute('tabIndex', '0');
  });
});
