import { createRoot } from 'react-dom/client';
import { PrimaryButton } from '@mover/ui';
import './styles.css';

function App() {
  return (
    <main>
      <h1>Заказ грузчиков</h1>
      <p>Мини-приложение готово к подключению сценария заказа.</p>
      <PrimaryButton>Создать заказ</PrimaryButton>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
