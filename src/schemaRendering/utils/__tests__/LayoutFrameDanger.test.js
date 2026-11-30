import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import LayoutFrame from '../LayoutFrame';
import { resolveLayout } from '../choiceStyles';

// tone: "danger" turns the title pill (or the fold toggle) red; other cards keep their colours

const frame = (layout, collapse) =>
  render(<LayoutFrame resolved={resolveLayout(layout)} collapse={collapse}><span>inside</span></LayoutFrame>);

test('a danger card has a red title pill and the danger class', () => {
  const { container } = frame({ preset: 'card', title: 'REMOVE', tone: 'danger' });
  expect(screen.getByText('REMOVE').style.color).toBe('rgb(185, 28, 28)');
  expect(container.firstChild.className).toContain('choice-card-danger');
});

test('a folded danger card has a red toggle that still unfolds it', () => {
  const onToggle = jest.fn();
  frame({ preset: 'card', title: 'REMOVE', tone: 'danger', collapsed: true }, { isCollapsed: true, onToggle });
  const toggle = screen.getByRole('button', { name: /REMOVE/ });
  expect(toggle.style.color).toBe('rgb(185, 28, 28)');
  fireEvent.click(toggle);
  expect(onToggle).toHaveBeenCalled();
});

test('a plain card is not red', () => {
  const { container } = frame({ preset: 'card', title: 'ACTIONS' });
  expect(screen.getByText('ACTIONS').style.color).not.toBe('rgb(185, 28, 28)');
  expect(container.firstChild.className || '').not.toContain('choice-card-danger');
});
