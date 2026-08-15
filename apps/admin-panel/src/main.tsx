import { createRoot } from 'react-dom/client';
import { PrimaryButton } from '@mover/ui';
import './styles.css';

function App() {
  return (
    <main>
      <h1>Панель управления</h1>
      <p>Базовый каркас для диспетчерской и административной работы.</p>
      <PrimaryButton>Перейти к заказам</PrimaryButton>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
