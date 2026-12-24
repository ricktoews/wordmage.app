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
