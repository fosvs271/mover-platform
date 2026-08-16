import { createRoot } from 'react-dom/client';
import { useEffect, useMemo, useRef, useState } from 'react';
import './styles.css';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:3000';
const ADMIN_ID = '10000000-0000-4000-8000-000000000004';
const SESSION_STORAGE_KEY = 'mover-admin-auth-token';
const ORDER_STATUS_OPTIONS = ['ALL', 'NEW', 'SEARCHING_WORKERS', 'WORKERS_ASSIGNED', 'WORK_STARTED', 'WORK_COMPLETED', 'CLOSED', 'CANCELLED', 'NO_WORKERS'] as const;
const ORDER_STATUS_LABELS: Record<string, string> = { ALL: 'Все', DRAFT: 'Черновик', NEW: 'Новый', SEARCHING_WORKERS: 'Ищем грузчиков', WORKERS_ASSIGNED: 'Исполнитель назначен', WORK_STARTED: 'Работа началась', WORK_COMPLETED: 'Работа завершена', CLOSED: 'Закрыт', CANCELLED: 'Отменён', NO_WORKERS: 'Нет свободных рабочих', CONFIRMED: 'Подтверждён' };

type Worker = { id: string; username?: string | null; phone?: string | null; workerProfile?: { firstName?: string; lastName?: string; status?: string } };
type Order = { id: string; orderNumber: number; status: string; estimatedPrice: number | string; scheduledStartAt: string; durationMinutes: number; workerCount: number; comment?: string | null; specialConditions?: string | null; client?: { id: string; firstName?: string; lastName?: string; user?: { username?: string; phone?: string } }; location?: { formattedAddress?: string; addressLine1?: string }; assignments?: Array<{ id: string; worker?: { id: string; username?: string; workerProfile?: { firstName?: string; lastName?: string } } }> };

function toNumber(value: number | string | null | undefined): number { if (value === null || value === undefined || value === '') return 0; return Number(value); }
function formatPrice(value: number | string | null | undefined): string { return `${toNumber(value).toLocaleString('ru-RU')} ₽`; }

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
    const text = await response.text();
    throw new Error(text || 'Ошибка запроса');
  }
  return response.json() as Promise<T>;
}

function App() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [statusFilter, setStatusFilter] = useState<(typeof ORDER_STATUS_OPTIONS)[number]>('ALL');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  async function loadData(filter = statusFilter) {
    if (!isMountedRef.current) {
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const [ordersData, workersData] = await Promise.all([
        fetchJson<Order[]>(filter === 'ALL' ? '/orders' : `/orders?status=${encodeURIComponent(filter)}`),
        fetchJson<Worker[]>('/workers'),
      ]);
      if (!isMountedRef.current) {
        return;
      }
      setOrders(ordersData);
      setWorkers(workersData);
      if (ordersData[0] && !selectedOrderId) setSelectedOrderId(ordersData[0].id);
      if (selectedOrderId && !ordersData.some((order) => order.id === selectedOrderId)) setSelectedOrderId(ordersData[0]?.id ?? null);
    } catch (loadError) {
      if (isMountedRef.current) {
        setError(loadError instanceof Error ? loadError.message : 'Не удалось загрузить данные');
      }
    } finally {
      if (isMountedRef.current) {
        setLoading(false);
      }
    }
  }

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

  useEffect(() => {
    void (async () => {
      await ensureTelegramAuth();
      await loadData();
    })();
  }, []);
  useEffect(() => { void loadData(statusFilter); }, [statusFilter]);

  const selectedOrder = useMemo(() => orders.find((order) => order.id === selectedOrderId) ?? orders[0] ?? null, [orders, selectedOrderId]);

  async function assignWorker(orderId: string, workerId: string) {
    if (!workerId) return;
    if (!window.confirm('Назначить исполнителя на заказ?')) return;
    try {
      await fetchJson<Order>(`/orders/${orderId}/assign`, { method: 'POST', body: JSON.stringify({ workerId, actorRole: 'ADMIN', actorUserId: ADMIN_ID }) });
      await loadData();
    } catch (assignError) {
      setError(assignError instanceof Error ? assignError.message : 'Не удалось назначить исполнителя');
    }
  }

  async function changeStatus(orderId: string, nextStatus: string) {
    if (!window.confirm(`Перевести заказ в статус «${ORDER_STATUS_LABELS[nextStatus] ?? nextStatus}»?`)) return;
    try {
      await fetchJson<Order>(`/orders/${orderId}/status`, { method: 'PATCH', body: JSON.stringify({ status: nextStatus, reason: 'Admin action from panel', actorRole: 'ADMIN', actorUserId: ADMIN_ID }) });
      await loadData();
    } catch (statusError) {
      setError(statusError instanceof Error ? statusError.message : 'Не удалось изменить статус');
    }
  }

  return (
    <div className="admin-shell">
      <header className="admin-header">
        <div>
          <p className="eyebrow">Admin Panel</p>
          <h1>Заказы</h1>
        </div>
        <div className="filter-wrap">
          <label>
            <span>Статус</span>
            <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as (typeof ORDER_STATUS_OPTIONS)[number])}>
              {ORDER_STATUS_OPTIONS.map((option) => <option key={option} value={option}>{ORDER_STATUS_LABELS[option] ?? option}</option>)}
            </select>
          </label>
        </div>
      </header>

      {error && <div className="notice error">{error}</div>}

      <main className="admin-layout">
        <section className="panel list-panel">
          <div className="panel-header">
            <h2>Список</h2>
            <button type="button" className="secondary-btn" onClick={() => void loadData()}>Обновить</button>
          </div>
          {loading && <div className="empty-state">Загрузка заказов…</div>}
          {!loading && orders.length === 0 && <div className="empty-state">Заказов по фильтру нет.</div>}
          {!loading && orders.length > 0 && (
            <div className="order-list">
              {orders.map((order) => (
                <button key={order.id} type="button" className={selectedOrder?.id === order.id ? 'order-row selected' : 'order-row'} onClick={() => setSelectedOrderId(order.id)}>
                  <div className="row-top"><strong>№ {order.orderNumber}</strong><span className="badge">{ORDER_STATUS_LABELS[order.status] ?? order.status}</span></div>
                  <span>{order.location?.formattedAddress || order.location?.addressLine1 || 'Адрес не указан'}</span>
                  <div className="row-meta"><small>{new Date(order.scheduledStartAt).toLocaleString('ru-RU', { dateStyle: 'medium', timeStyle: 'short' })}</small><strong>{formatPrice(order.estimatedPrice)}</strong></div>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="panel detail-panel">
          {!selectedOrder && !loading && <div className="empty-state">Выберите заказ.</div>}
          {selectedOrder && (
            <>
              <div className="panel-header">
                <h2>Заказ № {selectedOrder.orderNumber}</h2>
                <span className="badge accent">{ORDER_STATUS_LABELS[selectedOrder.status] ?? selectedOrder.status}</span>
              </div>

              <div className="detail-card">
                <h3>Клиент</h3>
                <p>{selectedOrder.client?.firstName || 'Клиент'} {selectedOrder.client?.lastName || ''}</p>
                <p className="muted">{selectedOrder.client?.user?.username || selectedOrder.client?.user?.phone || 'Telegram user'}</p>
              </div>

              <div className="detail-card">
                <h3>Данные заказа</h3>
                <ul>
                  <li><span>Адрес</span><strong>{selectedOrder.location?.formattedAddress || selectedOrder.location?.addressLine1 || 'Адрес не указан'}</strong></li>
                  <li><span>Время</span><strong>{new Date(selectedOrder.scheduledStartAt).toLocaleString('ru-RU', { dateStyle: 'medium', timeStyle: 'short' })}</strong></li>
                  <li><span>Длительность</span><strong>{selectedOrder.durationMinutes} мин</strong></li>
                  <li><span>Исполнители</span><strong>{selectedOrder.workerCount}</strong></li>
                  <li><span>Стоимость</span><strong>{formatPrice(selectedOrder.estimatedPrice)}</strong></li>
                  <li><span>Комментарий</span><strong>{selectedOrder.specialConditions || selectedOrder.comment || '—'}</strong></li>
                </ul>
              </div>

              <div className="detail-card actions-card">
                <h3>Назначение</h3>
                <div className="action-row">
                  <select value={selectedOrder.assignments?.[0]?.worker?.id ?? ''} onChange={(event) => assignWorker(selectedOrder.id, event.target.value)}>
                    <option value="">Выберите работника</option>
                    {workers.map((worker) => (
                      <option key={worker.id} value={worker.id}>{worker.workerProfile?.firstName || worker.username || 'Worker'} {worker.workerProfile?.lastName || ''}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="detail-card actions-card">
                <h3>Статус</h3>
                <div className="action-row stack">
                  <select value={selectedOrder.status} onChange={(event) => void changeStatus(selectedOrder.id, event.target.value)}>
                    {ORDER_STATUS_OPTIONS.filter((option) => option !== 'ALL').map((option) => <option key={option} value={option}>{ORDER_STATUS_LABELS[option] ?? option}</option>)}
                  </select>
                </div>
              </div>
            </>
          )}
        </section>
      </main>
    </div>
  );
}

export default App;

if (typeof document !== 'undefined') {
  const rootElement = document.getElementById('root');
  if (rootElement) createRoot(rootElement).render(<App />);
}
