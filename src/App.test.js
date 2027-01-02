import { Profiler } from 'react';
import PopupWordPrompt from './components/PopupWordPrompt';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ALBUM_THEMES } from './utils/themes';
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

test('Settings previews the same Random sample as the theme changes without live actions', () => {
  render(<MemoryRouter initialEntries={['/settings']}><App /></MemoryRouter>);
  try {
    const preview = screen.getByRole('region', { name: 'Random page preview' });
    expect(screen.getByRole('radiogroup').nextElementSibling).toBe(preview);
    expect(preview).toHaveTextContent('Featured favorite');
    expect(preview).toHaveTextContent('Preview');
    expect(preview.querySelector('button, a')).toBeNull();
    const sample = preview.textContent;
    fireEvent.click(screen.getByRole('radio', { name: 'Sage' }));
    expect(preview.closest('[data-theme]')).toHaveAttribute('data-theme', 'sage');
    expect(preview.textContent).toBe(sample);
  } finally {
    localStorage.removeItem('wordmage.albumTheme');
  }
});

test('the picker updates the body palette for portals and persists across mounts', () => {
  const settings = <MemoryRouter initialEntries={['/settings']}><App /></MemoryRouter>;
  let view = render(settings);
  expect(document.body).toHaveAttribute('data-theme', 'classic');
  try {
    for (const theme of ALBUM_THEMES) {
      const swatch = document.querySelector(`.theme-swatch[data-theme="${theme}"]`);
      const button = swatch.closest('button');
      expect(button).toHaveAccessibleName();
      fireEvent.click(button);
      expect(button).toHaveAttribute('aria-checked', 'true');
      expect(document.body).toHaveAttribute('data-theme', theme);
      expect(localStorage.getItem('wordmage.albumTheme')).toBe(theme);

      view.unmount();
      expect(document.body).not.toHaveAttribute('data-theme');
      view = render(settings);
      expect(document.body).toHaveAttribute('data-theme', theme);
    }

    localStorage.setItem('wordmage.albumTheme', 'ink');
    fireEvent(window, new StorageEvent('storage', { key: 'wordmage.albumTheme' }));
    expect(document.body).toHaveAttribute('data-theme', 'ink');
  } finally {
    localStorage.removeItem('wordmage.albumTheme');
  }
});


test('prompt clicks outside the app root do not rerender the app during capture', () => {
  const commit = jest.fn();
  render(<Profiler id="app" onRender={commit}>
    <MemoryRouter initialEntries={['/settings']}><App /></MemoryRouter>
  </Profiler>);
  // Word dialogs are portaled to the body, outside the app's DOM tree.
  render(<PopupWordPrompt wordObj={{ word: 'susurrus' }} />);
  commit.mockClear();
  fireEvent.click(screen.getByText('Etymology'));
  expect(screen.getByRole('checkbox', { name: 'Etymology' })).toBeChecked();
  expect(commit).not.toHaveBeenCalled();
  localStorage.removeItem('wordmage.promptTopics.v1');
});
