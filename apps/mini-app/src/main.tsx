import { createRoot } from 'react-dom/client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { PrimaryButton } from '@mover/ui';
import './styles.css';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:3000';
const DEMO_CLIENT_ID = '20000000-0000-4000-8000-000000000001';
const DEMO_WORKER_ID = '10000000-0000-4000-8000-000000000002';
const SESSION_STORAGE_KEY = 'mover-auth-token';
const ORDER_STATUS_STEPS = ['NEW', 'SEARCHING_WORKERS', 'WORKERS_ASSIGNED', 'WORK_STARTED', 'WORK_COMPLETED', 'CLOSED'] as const;
const SERVICE_OPTIONS = [{ code: 'movers-standard', label: 'Грузчики', basePrice: 1600 }] as const;

const ORDER_STATUS_LABELS: Record<string, string> = {
  DRAFT: 'Черновик',
  NEW: 'Новый',
  SEARCHING_WORKERS: 'Ищем грузчиков',
  WORKERS_ASSIGNED: 'Исполнитель назначен',
  WORK_STARTED: 'Работа началась',
  WORK_COMPLETED: 'Работа завершена',
  CLOSED: 'Закрыт',
  CANCELLED: 'Отменён',
  NO_WORKERS: 'Нет свободных рабочих',
  CONFIRMED: 'Подтверждён',
};

type Order = {
  id: string;
  orderNumber: number;
  status: string;
  estimatedPrice: number | string;
  scheduledStartAt: string;
  durationMinutes: number;
  workerCount: number;
  comment?: string | null;
  specialConditions?: string | null;
  location?: { formattedAddress?: string; addressLine1?: string };
  client?: { firstName?: string; lastName?: string; user?: { username?: string; phone?: string } };
  items?: Array<{ service?: { name?: string } }>;
  reviews?: Array<{ id: string; rating: number; comment?: string | null; status?: string; client?: { firstName?: string; lastName?: string } }>;
  assignments?: Array<{ id: string; status: string; worker?: { id?: string; username?: string; workerProfile?: { firstName?: string; lastName?: string } } }>;
};

type FormState = {
  serviceCode: string;
  workerCount: number;
  date: string;
  time: string;
  durationMinutes: number;
  address: string;
  comment: string;
};

type WorkerProfile = { id: string; userId: string; firstName: string; lastName: string; phone?: string | null; status?: string; skills?: string[] | null; districts?: Array<{ district?: { name?: string } }> };

function toNumber(value: number | string | null | undefined): number {
  if (value === null || value === undefined || value === '') return 0;
  return Number(value);
}

function formatPrice(value: number | string | null | undefined): string {
  return `${toNumber(value).toLocaleString('ru-RU')} ₽`;
}

function getStoredAuthToken(): string | null {
  if (typeof window === 'undefined') return null;
  return window.sessionStorage.getItem(SESSION_STORAGE_KEY);
}

function setStoredAuthToken(token: string | null) {
  if (typeof window === 'undefined') return;
  if (token) {
    window.sessionStorage.setItem(SESSION_STORAGE_KEY, token);
    return;
  }

  window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
}

async function fetchJson<T>(url: string, options?: RequestInit): Promise<T> {
  const token = getStoredAuthToken();
  const response = await fetch(`${API_BASE_URL}${url}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options?.headers ?? {}),
    },
  });

  if (!response.ok) {
    const message = await response.text();
    throw new Error(message || 'Ошибка запроса');
  }

  return response.json() as Promise<T>;
}

function getServiceMeta(code: string) {
  return SERVICE_OPTIONS.find((option) => option.code === code) ?? SERVICE_OPTIONS[0];
}

function getEstimatedPrice(form: FormState): number {
  const service = getServiceMeta(form.serviceCode);
  return Number((service.basePrice * form.workerCount * (form.durationMinutes / 60)).toFixed(2));
}

function getStatusProgress(status: string): number {
  const index = ORDER_STATUS_STEPS.indexOf(status as (typeof ORDER_STATUS_STEPS)[number]);
  if (index < 0) return 0;
  return ((index + 1) / ORDER_STATUS_STEPS.length) * 100;
}

function ClientFlow() {
  const [screen, setScreen] = useState<'form' | 'orders' | 'details'>('form');
  const [form, setForm] = useState<FormState>({
    serviceCode: 'movers-standard',
    workerCount: 2,
    date: '',
    time: '09:00',
    durationMinutes: 240,
    address: '',
    comment: '',
  });
  const [orders, setOrders] = useState<Order[]>([]);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [createdOrder, setCreatedOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isMountedRef = useRef(true);

  const estimatedPrice = useMemo(() => getEstimatedPrice(form), [form]);

  useEffect(() => {
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  async function ensureTelegramAuth() {
    if (typeof window === 'undefined' || !isMountedRef.current) {
      return false;
    }

    const existingToken = getStoredAuthToken();
    if (existingToken) {
      return true;
    }

    const initData = (window as typeof window & { Telegram?: { WebApp?: { initData?: string } } }).Telegram?.WebApp?.initData;
    if (!initData) {
      return false;
    }

    try {
      const result = await fetchJson<{ token: string; user: { id: string; role: string } }>('/auth/telegram/validate', {
        method: 'POST',
        body: JSON.stringify({ initData }),
      });

      if (result.token) {
        if (isMountedRef.current) {
          setStoredAuthToken(result.token);
        }
        return true;
      }
    } catch (authError) {
      if (isMountedRef.current) {
        setError(authError instanceof Error ? authError.message : 'Не удалось авторизоваться через Telegram');
      }
    }

    return false;
  }

  async function loadOrders() {
    if (!isMountedRef.current) {
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const data = await fetchJson<Order[]>(`/orders?clientId=${DEMO_CLIENT_ID}`);
      if (!isMountedRef.current) {
        return;
      }
      setOrders(data);
      if (data[0]) setSelectedOrder(data[0]);
    } catch (loadError) {
      if (isMountedRef.current) {
        setError(loadError instanceof Error ? loadError.message : 'Не удалось загрузить заказы');
      }
    } finally {
      if (isMountedRef.current) {
        setLoading(false);
      }
    }
  }

  async function openOrderDetails(order: Order) {
    setLoading(true);
    setError(null);
    try {
      const detail = await fetchJson<Order>(`/orders/${order.id}`);
      setSelectedOrder(detail);
      setCreatedOrder(detail);
      setScreen('details');
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Не удалось загрузить детали заказа');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void (async () => {
      await ensureTelegramAuth();
      await loadOrders();
    })();
  }, []);

  async function submitOrder(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isMountedRef.current) {
      return;
    }

    setLoading(true);
    setError(null);

    if (!form.date || !form.address) {
      if (isMountedRef.current) {
        setError('Заполните дату и адрес');
        setLoading(false);
      }
      return;
    }

    const payload = {
      clientId: DEMO_CLIENT_ID,
      serviceCode: form.serviceCode,
      scheduledStartAt: new Date(`${form.date}T${form.time}:00`).toISOString(),
      durationMinutes: Number(form.durationMinutes),
      workerCount: Number(form.workerCount),
      formattedAddress: form.address,
      addressLine1: form.address,
      specialConditions: form.comment,
      comment: form.comment,
      items: [{ serviceCode: form.serviceCode, quantity: 1 }],
    };

    try {
      const result = await fetchJson<Order>('/orders', { method: 'POST', body: JSON.stringify(payload) });
      setCreatedOrder(result);
      setSelectedOrder(result);
      setScreen('details');
      await loadOrders();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Не удалось создать заказ');
    } finally {
      setLoading(false);
    }
  }

  const statusText = ORDER_STATUS_LABELS[selectedOrder?.status ?? createdOrder?.status ?? 'NEW'] ?? 'Новый';
  const progress = getStatusProgress(selectedOrder?.status ?? createdOrder?.status ?? 'NEW');

  return (
    <>
      <nav className="nav">
        <button type="button" className={screen === 'form' ? 'nav-btn active' : 'nav-btn'} onClick={() => setScreen('form')}>Новый заказ</button>
        <button type="button" className={screen === 'orders' ? 'nav-btn active' : 'nav-btn'} onClick={() => { setScreen('orders'); void loadOrders(); }}>Мои заказы</button>
      </nav>

      {error && <div className="notice error">{error}</div>}

      {screen === 'form' && (
        <main className="page card">
          <form onSubmit={submitOrder} className="order-form">
            <div className="field-row">
              <label>
                <span>Услуга</span>
                <select value={form.serviceCode} onChange={(event) => setForm((current) => ({ ...current, serviceCode: event.target.value }))}>
                  {SERVICE_OPTIONS.map((item) => <option key={item.code} value={item.code}>{item.label}</option>)}
                </select>
              </label>
              <label>
                <span>Рабочих</span>
                <input type="number" min={1} max={10} value={form.workerCount} onChange={(event) => setForm((current) => ({ ...current, workerCount: Number(event.target.value) || 1 }))} />
              </label>
            </div>

            <div className="field-row">
              <label>
                <span>Дата</span>
                <input type="date" value={form.date} onChange={(event) => setForm((current) => ({ ...current, date: event.target.value }))} />
              </label>
              <label>
                <span>Время</span>
                <input type="time" value={form.time} onChange={(event) => setForm((current) => ({ ...current, time: event.target.value }))} />
              </label>
            </div>

            <label>
              <span>Часов</span>
              <input type="number" min={1} max={12} value={form.durationMinutes / 60} onChange={(event) => setForm((current) => ({ ...current, durationMinutes: Number(event.target.value || 1) * 60 }))} />
            </label>

            <label>
              <span>Адрес</span>
              <textarea rows={3} value={form.address} placeholder="Москва, Тверская улица, 1" onChange={(event) => setForm((current) => ({ ...current, address: event.target.value }))} />
            </label>

            <label>
              <span>Комментарий</span>
              <textarea rows={3} value={form.comment} placeholder="Подъём, упаковка, позвонить за 30 минут" onChange={(event) => setForm((current) => ({ ...current, comment: event.target.value }))} />
            </label>

            <div className="price-box">
              <div>
                <small>Предварительная стоимость</small>
                <strong>{formatPrice(estimatedPrice)}</strong>
              </div>
              <span>{form.workerCount} рабочих × {form.durationMinutes / 60} ч</span>
            </div>

            <PrimaryButton type="submit" disabled={loading}>{loading ? 'Создаём заказ...' : 'Создаём заказ'}</PrimaryButton>
          </form>
        </main>
      )}

      {screen === 'orders' && (
        <main className="page card">
          <div className="section-header">
            <h2>Мои заказы</h2>
            <button type="button" className="ghost-btn" onClick={() => void loadOrders()}>Обновить</button>
          </div>

          {loading && <div className="empty-state">Загрузка заказов…</div>}
          {!loading && orders.length === 0 && <div className="empty-state">У вас пока нет заказов.</div>}

          {!loading && orders.length > 0 && (
            <div className="orders-list">
              {orders.map((order) => (
                <button key={order.id} type="button" className="order-card" onClick={() => void openOrderDetails(order)}>
                  <div className="order-card-header"><span>№ {order.orderNumber}</span><span className="badge">{ORDER_STATUS_LABELS[order.status] ?? order.status}</span></div>
                  <p className="muted">{order.location?.formattedAddress || order.location?.addressLine1 || 'Адрес не указан'}</p>
                  <div className="meta-row"><span>{new Date(order.scheduledStartAt).toLocaleString('ru-RU', { dateStyle: 'medium', timeStyle: 'short' })}</span><strong>{formatPrice(order.estimatedPrice)}</strong></div>
                </button>
              ))}
            </div>
          )}
        </main>
      )}

      {screen === 'details' && (selectedOrder || createdOrder) && (
        <main className="page card details-page">
          <div className="section-header">
            <h2>Заказ № {selectedOrder?.orderNumber ?? createdOrder?.orderNumber}</h2>
            <button type="button" className="ghost-btn" onClick={() => setScreen('orders')}>К списку</button>
          </div>
          <div className="status-panel">
            <div><p className="eyebrow">Статус</p><strong>{statusText}</strong></div>
            <div className="progress-track"><span style={{ width: `${progress}%` }} /></div>
          </div>
          <div className="details-grid">
            <div className="detail-block">
              <h3>Детали</h3>
              <ul>
                <li><span>Дата и время</span><strong>{new Date(selectedOrder?.scheduledStartAt ?? createdOrder?.scheduledStartAt ?? Date.now()).toLocaleString('ru-RU', { dateStyle: 'medium', timeStyle: 'short' })}</strong></li>
                <li><span>Длительность</span><strong>{selectedOrder?.durationMinutes ?? createdOrder?.durationMinutes ?? 0} мин</strong></li>
                <li><span>Рабочих</span><strong>{selectedOrder?.workerCount ?? createdOrder?.workerCount ?? 1}</strong></li>
                <li><span>Адрес</span><strong>{selectedOrder?.location?.formattedAddress || createdOrder?.location?.formattedAddress || 'Адрес не указан'}</strong></li>
                <li><span>Стоимость</span><strong>{formatPrice(selectedOrder?.estimatedPrice ?? createdOrder?.estimatedPrice)}</strong></li>
              </ul>
            </div>
            <div className="detail-block">
              <h3>Прогресс</h3>
              <ol className="status-list">
                {ORDER_STATUS_STEPS.map((status) => <li key={status} className={selectedOrder?.status === status || createdOrder?.status === status ? 'active' : ''}>{ORDER_STATUS_LABELS[status] ?? status}</li>)}
              </ol>
            </div>
          </div>
        </main>
      )}
    </>
  );
}

function WorkerFlow() {
  const [view, setView] = useState<'profile' | 'available' | 'assigned'>('profile');
  const [profile, setProfile] = useState<WorkerProfile | null>(null);
  const [availableOrders, setAvailableOrders] = useState<Order[]>([]);
  const [assignedOrders, setAssignedOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ firstName: 'Алексей', lastName: 'Исполнителей', phone: '+79990000002', services: 'moving,packing', districts: 'tverskoy,himki', hourlyRate: '550' });

  async function loadWorkerData() {
    setLoading(true);
    setError(null);
    try {
      const [worker, assigned, available] = await Promise.all([
        fetchJson<WorkerProfile>(`/workers/${DEMO_WORKER_ID}`),
        fetchJson<Order[]>(`/workers/${DEMO_WORKER_ID}/orders`),
        fetchJson<Order[]>(`/orders?status=WORKERS_ASSIGNED`),
      ]);
      setProfile(worker);
      setAssignedOrders(assigned);
      setAvailableOrders(available);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Не удалось загрузить данные исполнителя');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void loadWorkerData(); }, []);

  async function saveProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const payload = {
        userId: DEMO_WORKER_ID,
        firstName: form.firstName,
        lastName: form.lastName,
        phone: form.phone,
        services: form.services.split(',').map((item) => item.trim()).filter(Boolean),
        districts: form.districts.split(',').map((item) => item.trim()).filter(Boolean),
        hourlyRate: Number(form.hourlyRate),
        status: 'ACTIVE',
      };
      const result = await fetchJson<WorkerProfile>('/workers/register', { method: 'POST', body: JSON.stringify(payload) });
      setProfile(result);
      setView('assigned');
      await loadWorkerData();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Не удалось сохранить профиль');
    } finally {
      setLoading(false);
    }
  }

  async function handleWorkerAction(orderId: string, action: 'accept' | 'start' | 'complete') {
    setLoading(true);
    setError(null);
    try {
      await fetchJson<Order>(`/workers/${DEMO_WORKER_ID}/orders/${orderId}/${action}`, { method: 'POST', body: JSON.stringify({ workerId: DEMO_WORKER_ID, actorRole: 'WORKER' }) });
      await loadWorkerData();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : 'Не удалось выполнить действие');
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <nav className="nav worker-nav">
        <button type="button" className={view === 'profile' ? 'nav-btn active' : 'nav-btn'} onClick={() => setView('profile')}>Профиль</button>
        <button type="button" className={view === 'available' ? 'nav-btn active' : 'nav-btn'} onClick={() => setView('available')}>🔥 Доступные заказы</button>
        <button type="button" className={view === 'assigned' ? 'nav-btn active' : 'nav-btn'} onClick={() => setView('assigned')}>📋 Мои заказы</button>
      </nav>

      {error && <div className="notice error">{error}</div>}

      {view === 'profile' && (
        <main className="page card">
          <div className="section-header"><h2>Профиль</h2><button type="button" className="ghost-btn" onClick={() => void loadWorkerData()}>Обновить</button></div>
          <form onSubmit={saveProfile} className="order-form">
            <div className="field-row">
              <label><span>Имя</span><input value={form.firstName} onChange={(event) => setForm((current) => ({ ...current, firstName: event.target.value }))} /></label>
              <label><span>Фамилия</span><input value={form.lastName} onChange={(event) => setForm((current) => ({ ...current, lastName: event.target.value }))} /></label>
            </div>
            <label><span>Телефон</span><input value={form.phone} onChange={(event) => setForm((current) => ({ ...current, phone: event.target.value }))} /></label>
            <label><span>Услуги</span><input value={form.services} onChange={(event) => setForm((current) => ({ ...current, services: event.target.value }))} /></label>
            <label><span>Районы</span><input value={form.districts} onChange={(event) => setForm((current) => ({ ...current, districts: event.target.value }))} /></label>
            <label><span>Почасовая ставка</span><input value={form.hourlyRate} onChange={(event) => setForm((current) => ({ ...current, hourlyRate: event.target.value }))} /></label>
            <div className="profile-summary">
              <div><small>Статус</small><strong>{profile?.status ?? 'ACTIVE'}</strong></div>
              <div><small>Районы</small><strong>{profile?.districts?.map((entry) => entry.district?.name ?? 'Район').join(', ') || 'Не указаны'}</strong></div>
            </div>
            <PrimaryButton type="submit" disabled={loading}>{loading ? 'Сохраняем профиль…' : 'Сохранить профиль'}</PrimaryButton>
          </form>
        </main>
      )}

      {view === 'available' && (
        <main className="page card">
          <div className="section-header"><h2>Доступные заказы</h2><button type="button" className="ghost-btn" onClick={() => void loadWorkerData()}>Обновить</button></div>
          {loading && <div className="empty-state">Загрузка доступных заказов…</div>}
          {!loading && availableOrders.length === 0 && <div className="empty-state">Пока нет доступных заказов.</div>}
          {!loading && availableOrders.length > 0 && (
            <div className="orders-list">
              {availableOrders.map((order) => (
                <div key={order.id} className="order-card worker-order-card">
                  <div className="order-card-header"><span>№ {order.orderNumber}</span><span className="badge">{ORDER_STATUS_LABELS[order.status] ?? order.status}</span></div>
                  <p className="muted">{order.location?.formattedAddress || 'Адрес не указан'}</p>
                  <div className="meta-row compact"><span>{new Date(order.scheduledStartAt).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span><strong>{formatPrice(order.estimatedPrice)}</strong></div>
                  <div className="tiny-grid"><span>{order.durationMinutes} мин</span><span>{order.workerCount} чел.</span><span>{order.location?.formattedAddress ? 'Район' : 'Адрес'}</span></div>
                  <button type="button" className="primary-btn small" onClick={() => void handleWorkerAction(order.id, 'accept')}>Принять заказ</button>
                </div>
              ))}
            </div>
          )}
        </main>
      )}

      {view === 'assigned' && (
        <main className="page card">
          <div className="section-header"><h2>Мои заказы</h2><button type="button" className="ghost-btn" onClick={() => void loadWorkerData()}>Обновить</button></div>
          {loading && <div className="empty-state">Загрузка заказов исполнителя…</div>}
          {!loading && assignedOrders.length === 0 && <div className="empty-state">У вас пока нет назначенных заказов.</div>}
          {!loading && assignedOrders.length > 0 && (
            <div className="orders-list">
              {assignedOrders.map((order) => (
                <div key={order.id} className="order-card worker-order-card">
                  <div className="order-card-header"><span>№ {order.orderNumber}</span><span className="badge accent">{ORDER_STATUS_LABELS[order.status] ?? order.status}</span></div>
                  <p className="muted">{order.location?.formattedAddress || 'Адрес не указан'}</p>
                  <div className="meta-row compact"><span>{new Date(order.scheduledStartAt).toLocaleString('ru-RU', { dateStyle: 'medium', timeStyle: 'short' })}</span><strong>{formatPrice(order.estimatedPrice)}</strong></div>
                  <div className="tiny-grid"><span>{order.durationMinutes} мин</span><span>{order.workerCount} чел.</span><span>{String(order.comment || order.specialConditions || 'Комментарий отсутствует')}</span></div>
                  {order.status === 'WORKERS_ASSIGNED' && <button type="button" className="primary-btn small" onClick={() => void handleWorkerAction(order.id, 'start')}>Начать работу</button>}
                  {order.status === 'WORK_STARTED' && <button type="button" className="primary-btn small" onClick={() => void handleWorkerAction(order.id, 'complete')}>Завершить работу</button>}
                </div>
              ))}
            </div>
          )}
        </main>
      )}
    </>
  );
}

function App() {
  const [role, setRole] = useState<'client' | 'worker'>('client');
  return (
    <div className="app-shell">
      <header className="topbar">
        <div>
          <p className="eyebrow">Mover Platform</p>
          <h1>{role === 'client' ? 'Заказ грузчиков' : 'Кабинет исполнителя'}</h1>
        </div>
        <div className="role-switch">
          <button type="button" className={role === 'client' ? 'nav-btn active' : 'nav-btn'} onClick={() => setRole('client')}>Клиент</button>
          <button type="button" className={role === 'worker' ? 'nav-btn active' : 'nav-btn'} onClick={() => setRole('worker')}>Исполнитель</button>
        </div>
      </header>
      {role === 'client' ? <ClientFlow /> : <WorkerFlow />}
    </div>
  );
}

export default App;

if (typeof document !== 'undefined') {
  const rootElement = document.getElementById('root');
  if (rootElement) {
    createRoot(rootElement).render(<App />);
  }
}
