// @vitest-environment jsdom

import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import App from './main';

describe('Admin Panel', () => {
  it('renders the orders dashboard and filter controls', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    act(() => {
      root.render(<App />);
    });

    expect(container.textContent).toContain('Заказы');
    expect(container.textContent).toContain('Статус');
    expect(container.textContent).toContain('Список');

    act(() => {
      root.unmount();
    });
    container.remove();
  });
});
