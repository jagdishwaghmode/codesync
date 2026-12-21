import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import ThemeToggle from '../src/components/common/ThemeToggle';
import { ThemeProvider } from '../src/context/ThemeContext';

afterEach(() => {
  localStorage.removeItem('codesync:theme');
  document.documentElement.dataset.theme = 'light';
});

it('starts in light mode and remembers a dark-mode choice', async () => {
  const view = render(
    <ThemeProvider>
      <ThemeToggle />
    </ThemeProvider>,
  );
  expect(screen.getByRole('button', { name: 'Switch to dark mode' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Switch to dark mode' }));
  await waitFor(() => expect(document.documentElement.dataset.theme).toBe('dark'));
  expect(localStorage.getItem('codesync:theme')).toBe('dark');
  view.unmount();
  render(
    <ThemeProvider>
      <ThemeToggle />
    </ThemeProvider>,
  );
  expect(screen.getByRole('button', { name: 'Switch to light mode' })).toBeInTheDocument();
  act(() => {
    window.dispatchEvent(new StorageEvent('storage', { key: 'codesync:theme', newValue: 'light' }));
  });
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Switch to dark mode' })).toBeInTheDocument(),
  );
});
