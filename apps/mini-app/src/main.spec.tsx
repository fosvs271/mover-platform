// @vitest-environment jsdom

import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import App from './main';

describe('Mini App', () => {
  it('renders the order form and pricing summary', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    act(() => {
      root.render(<App />);
    });

    expect(container.textContent).toContain('Заказ грузчиков');
    expect(container.textContent).toContain('Предварительная стоимость');
    expect(container.textContent).toContain('Создаём заказ');

    act(() => {
      root.unmount();
    });
    container.remove();
  });
});
