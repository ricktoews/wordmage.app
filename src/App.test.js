import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from './App';

test('the main navigation opens and closes from Settings', () => {
  render(<MemoryRouter initialEntries={['/settings']}><App /></MemoryRouter>);
  const toggle = screen.getByRole('button', { name: 'Open navigation menu' });
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute('aria-expanded', 'true');
  fireEvent.click(screen.getByRole('button', { name: 'Close navigation menu' }));
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
});

test('an empty training room links to practice setup', () => {
  render(<MemoryRouter initialEntries={['/training-room']}><App /></MemoryRouter>);
  fireEvent.click(screen.getByRole('button', { name: 'Set up training' }));
  expect(screen.getByPlaceholderText('Enter word')).toBeInTheDocument();
});

test('the picker updates the body palette for portals and persists across mounts', () => {
  const settings = <MemoryRouter initialEntries={['/settings']}><App /></MemoryRouter>;
  const { unmount } = render(settings);
  try {
    for (const theme of ['paper', 'ink', 'classic', 'fogbound']) {
      const swatch = document.querySelector(`.theme-swatch[data-theme="${theme}"]`);
      fireEvent.click(swatch.closest('button'));
      expect(document.body).toHaveAttribute('data-theme', theme);
      expect(localStorage.getItem('wordmage.albumTheme')).toBe(theme);
    }
    unmount();
    expect(document.body).not.toHaveAttribute('data-theme');
    render(settings);
    expect(document.body).toHaveAttribute('data-theme', 'fogbound');

    localStorage.setItem('wordmage.albumTheme', 'ink');
    fireEvent(window, new StorageEvent('storage', { key: 'wordmage.albumTheme' }));
    expect(document.body).toHaveAttribute('data-theme', 'ink');
  } finally {
    localStorage.removeItem('wordmage.albumTheme');
  }
});
