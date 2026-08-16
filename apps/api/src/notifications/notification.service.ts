import { Injectable, Logger } from '@nestjs/common';
import { NotificationChannel, NotificationStatus, OrderStatus, type Prisma, UserRole, UserStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TelegramBotService, type TelegramInlineKeyboard } from '../telegram/telegram-bot.service';

export type NotificationPayload = Prisma.InputJsonValue;

@Injectable()
export class NotificationService {
  private readonly logger = new Logger(NotificationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly telegramBotService: TelegramBotService,
  ) {}

  private buildDeepLink(orderId: string, type: string): string {
    const botUsername = process.env.TELEGRAM_BOT_USERNAME ?? 'mover_platform_bot';
    return `https://t.me/${botUsername}?start=${encodeURIComponent(`${type}_${orderId}`)}`;
  }

  private buildText(type: string, payload: NotificationPayload): string {
    const data = (payload ?? {}) as Record<string, unknown>;
    const orderNumber = data.orderNumber ? `№ ${String(data.orderNumber)}` : '';
    const clientName = data.clientName ? String(data.clientName) : 'Клиент';
    const workerName = data.workerName ? String(data.workerName) : 'Исполнитель';
    const orderLabel = data.orderId ? `Заказ ${orderNumber}` : 'Заказ';
    const statusValue = String(data.status ?? data.statusLabel ?? '');

    switch (type) {
      case 'order.created':
        return `Новый заказ ${orderNumber} создан.\nАдрес: ${String(data.address ?? 'Адрес не указан')}\nСтоимость: ${String(data.price ?? '—')}\nСтатус: ${String(data.status ?? 'NEW')}`;
      case 'order.assigned':
        return `Заказ ${orderNumber} назначен на ${workerName}.\nДата: ${String(data.date ?? '—')}\nВремя: ${String(data.time ?? '—')}`;
      case 'order.status_changed': {
        if (statusValue === 'WORK_STARTED') {
          return `Работа по заказу ${orderNumber} началась.\nИсполнитель: ${workerName}`;
        }
        if (statusValue === 'WORK_COMPLETED') {
          return `Заказ ${orderNumber} завершён.\nПожалуйста, оцените работу и оставьте отзыв.`;
        }
        if (statusValue === 'CANCELLED') {
          return `Заказ ${orderNumber} отменён.`;
        }
        return `${orderLabel} обновлён.\nНовый статус: ${String(data.statusLabel ?? data.status ?? 'обновлён')}`;
      }
      case 'order.started':
        return `Работа по заказу ${orderNumber} началась.\nИсполнитель: ${workerName}`;
      case 'order.completed':
        return `Заказ ${orderNumber} завершён.\nПожалуйста, оцените работу и оставьте отзыв.`;
      case 'order.cancelled':
        return `Заказ ${orderNumber} отменён.`;
      case 'worker.new_order':
        return `Новый доступный заказ ${orderNumber}.\nДата: ${String(data.date ?? '—')}\nРайон: ${String(data.district ?? '—')}\nОплата: ${String(data.price ?? '—')}`;
      case 'worker.assigned':
        return `Вы назначены на заказ ${orderNumber}.\nАдрес: ${String(data.address ?? '—')}\nДата: ${String(data.date ?? '—')}\nВремя: ${String(data.time ?? '—')}`;
      case 'admin.new_order':
        return `Новый заказ ${orderNumber} от ${clientName}.\nАдрес: ${String(data.address ?? '—')}\nСтоимость: ${String(data.price ?? '—')}`;
      case 'admin.problem_order':
        return `Проблемный заказ ${orderNumber}.\nСтатус: ${String(data.status ?? '—')}\nАдрес: ${String(data.address ?? '—')}`;
      default:
        return `Обновление по заказу ${orderNumber}: ${JSON.stringify(data)}`;
    }
  }

  private buildReplyMarkup(type: string, payload: NotificationPayload) {
    const data = (payload ?? {}) as Record<string, unknown>;
    const orderId = typeof data.orderId === 'string' ? data.orderId : undefined;
    if (!orderId) {
      return undefined;
    }

    const url = this.buildDeepLink(orderId, type);
    const markup: TelegramInlineKeyboard = {
      inline_keyboard: [[{ text: 'Открыть заказ', url }]],
    };
    return markup;
  }

  async createNotification({
    userId,
    type,
    payload,
    idempotencyKey,
    channel = NotificationChannel.TELEGRAM,
  }: {
    userId: string;
    type: string;
    payload: NotificationPayload;
    idempotencyKey?: string;
    channel?: NotificationChannel;
  }) {
    if (idempotencyKey) {
      const existing = await this.prisma.notification.findUnique({
        where: { idempotencyKey },
      });
      if (existing) {
        return existing;
      }
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, telegramId: true, role: true, status: true },
    });

    if (!user) {
      this.logger.warn(`Skipping notification for missing user ${userId}`);
      return null;
    }

    if (!user.telegramId) {
      this.logger.warn(`Skipping Telegram notification for user ${userId}: missing telegramId`);
      return null;
    }

    const record = await this.prisma.notification.create({
      data: {
        userId: user.id,
        channel,
        type,
        payload,
        idempotencyKey: idempotencyKey ?? `${type}:${userId}:${Date.now()}`,
        status: NotificationStatus.PENDING,
      },
    });

    try {
      const text = this.buildText(type, payload);
      const keyboard = this.buildReplyMarkup(type, payload);
      await this.telegramBotService.sendMessage(user.telegramId, text, keyboard);

      await this.prisma.notification.update({
        where: { id: record.id },
        data: {
          status: NotificationStatus.SENT,
          sentAt: new Date(),
          errorMessage: null,
        },
      });

      return record;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Telegram send failed';
      this.logger.error(`Failed to send Telegram notification ${type} to user ${userId}: ${message}`);

      await this.prisma.notification.update({
        where: { id: record.id },
        data: {
          status: NotificationStatus.FAILED,
          failedAt: new Date(),
          errorMessage: message,
        },
      });

      return record;
    }
  }

  async notifyOrderCreated(order: { id: string; orderNumber: number; status: OrderStatus; estimatedPrice?: number | string | null; scheduledStartAt?: Date | string | null; client?: { user?: { id?: string } } | null; location?: { formattedAddress?: string | null } | null }) {
    const clientUserId = order.client?.user?.id;
    if (clientUserId) {
      await this.createNotification({
        userId: clientUserId,
        type: 'order.created',
        payload: {
          orderId: order.id,
          orderNumber: order.orderNumber,
          status: order.status,
          statusLabel: 'Создан',
          address: order.location?.formattedAddress ?? 'Адрес не указан',
          price: order.estimatedPrice != null ? `${Number(order.estimatedPrice).toLocaleString('ru-RU')} ₽` : '—',
          date: order.scheduledStartAt ? new Date(order.scheduledStartAt).toLocaleDateString('ru-RU') : '—',
          time: order.scheduledStartAt ? new Date(order.scheduledStartAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) : '—',
        },
        idempotencyKey: `order.created:${order.id}`,
      });
    }

    const adminUsers = await this.prisma.user.findMany({
      where: { OR: [{ role: UserRole.ADMIN }, { role: UserRole.DISPATCHER }], status: UserStatus.ACTIVE },
      select: { id: true },
    });

    for (const admin of adminUsers) {
      await this.createNotification({
        userId: admin.id,
        type: 'admin.new_order',
        payload: {
          orderId: order.id,
          orderNumber: order.orderNumber,
          status: order.status,
          address: order.location?.formattedAddress ?? 'Адрес не указан',
          price: order.estimatedPrice != null ? `${Number(order.estimatedPrice).toLocaleString('ru-RU')} ₽` : '—',
          clientName: 'Клиент',
        },
        idempotencyKey: `admin.new_order:${order.id}:${admin.id}`,
      });
    }
  }

  async notifyWorkerAssigned(order: { id: string; orderNumber: number; scheduledStartAt?: Date | string | null; location?: { formattedAddress?: string | null } | null; status: OrderStatus; estimatedPrice?: number | string | null }, workerUserId: string) {
    await this.createNotification({
      userId: workerUserId,
      type: 'worker.assigned',
      payload: {
        orderId: order.id,
        orderNumber: order.orderNumber,
        status: order.status,
        address: order.location?.formattedAddress ?? 'Адрес не указан',
        date: order.scheduledStartAt ? new Date(order.scheduledStartAt).toLocaleDateString('ru-RU') : '—',
        time: order.scheduledStartAt ? new Date(order.scheduledStartAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) : '—',
      },
      idempotencyKey: `worker.assigned:${order.id}:${workerUserId}`,
    });

    const clientProfile = await this.prisma.order.findUnique({
      where: { id: order.id },
      select: { client: { include: { user: true } } },
    });

    if (clientProfile?.client?.user?.id) {
      await this.createNotification({
        userId: clientProfile.client.user.id,
        type: 'order.assigned',
        payload: {
          orderId: order.id,
          orderNumber: order.orderNumber,
          status: order.status,
          statusLabel: 'Исполнитель назначен',
          date: order.scheduledStartAt ? new Date(order.scheduledStartAt).toLocaleDateString('ru-RU') : '—',
          time: order.scheduledStartAt ? new Date(order.scheduledStartAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) : '—',
          workerName: 'Исполнитель',
        },
        idempotencyKey: `order.assigned:${order.id}`,
      });
    }
  }

  async notifyOrderCancelled(
    order: {
      id: string;
      orderNumber: number;
      status: OrderStatus;
      estimatedPrice?: number | string | null;
      location?: { formattedAddress?: string | null } | null;
    },
    reason?: string,
  ) {
    const orderWithClients = await this.prisma.order.findUnique({
      where: { id: order.id },
      include: {
        client: { include: { user: true } },
        location: true,
        assignments: { include: { worker: { include: { workerProfile: true } } } },
      },
    });

    if (!orderWithClients) {
      return;
    }

    const payload = {
      orderId: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      statusLabel: reason ?? 'Заказ отменён',
      address: order.location?.formattedAddress ?? orderWithClients.location?.formattedAddress ?? 'Адрес не указан',
    };

    const clientUserId = orderWithClients.client?.user?.id;
    if (clientUserId) {
      await this.createNotification({
        userId: clientUserId,
        type: 'order.cancelled',
        payload,
        idempotencyKey: `order.cancelled:${order.id}`,
      });
    }

    for (const assignment of orderWithClients.assignments) {
      if (assignment.worker?.id) {
        await this.createNotification({
          userId: assignment.worker.id,
          type: 'order.cancelled',
          payload,
          idempotencyKey: `worker.cancelled:${order.id}:${assignment.worker.id}`,
        });
      }
    }

    const adminUsers = await this.prisma.user.findMany({
      where: { OR: [{ role: UserRole.ADMIN }, { role: UserRole.DISPATCHER }], status: UserStatus.ACTIVE },
      select: { id: true },
    });

    for (const admin of adminUsers) {
      await this.createNotification({
        userId: admin.id,
        type: 'admin.problem_order',
        payload,
        idempotencyKey: `admin.cancelled:${order.id}:${admin.id}`,
      });
    }
  }

  async notifyOrderStatusChanged(
    order: {
      id: string;
      orderNumber: number;
      status: OrderStatus;
      estimatedPrice?: number | string | null;
      location?: { formattedAddress?: string | null } | null;
    },
    reason?: string,
  ) {
    if (order.status === OrderStatus.CANCELLED) {
      await this.notifyOrderCancelled(order, reason);
      return;
    }

    const orderWithClients = await this.prisma.order.findUnique({
      where: { id: order.id },
      include: {
        client: { include: { user: true } },
        location: true,
        assignments: { include: { worker: { include: { workerProfile: true } } } },
      },
    });

    if (!orderWithClients) {
      return;
    }

    const clientUserId = orderWithClients.client?.user?.id;
    if (clientUserId) {
      await this.createNotification({
        userId: clientUserId,
        type: 'order.status_changed',
        payload: {
          orderId: order.id,
          orderNumber: order.orderNumber,
          status: order.status,
          statusLabel: reason ?? order.status,
          address: order.location?.formattedAddress ?? orderWithClients.location?.formattedAddress ?? 'Адрес не указан',
        },
        idempotencyKey: `order.status_changed:${order.id}:${order.status}`,
      });
    }

    for (const assignment of orderWithClients.assignments) {
      if (assignment.worker?.id) {
        await this.createNotification({
          userId: assignment.worker.id,
          type: 'order.status_changed',
          payload: {
            orderId: order.id,
            orderNumber: order.orderNumber,
            status: order.status,
            statusLabel: reason ?? order.status,
            address: order.location?.formattedAddress ?? orderWithClients.location?.formattedAddress ?? 'Адрес не указан',
          },
          idempotencyKey: `worker.status_changed:${order.id}:${assignment.worker.id}:${order.status}`,
        });
      }
    }

    const adminUsers = await this.prisma.user.findMany({
      where: { OR: [{ role: UserRole.ADMIN }, { role: UserRole.DISPATCHER }], status: UserStatus.ACTIVE },
      select: { id: true },
    });

    for (const admin of adminUsers) {
      await this.createNotification({
        userId: admin.id,
        type: 'admin.problem_order',
        payload: {
          orderId: order.id,
          orderNumber: order.orderNumber,
          status: order.status,
          statusLabel: reason ?? order.status,
          address: order.location?.formattedAddress ?? orderWithClients.location?.formattedAddress ?? 'Адрес не указан',
        },
        idempotencyKey: `admin.status_changed:${order.id}:${admin.id}:${order.status}`,
      });
    }
  }

  async notifyOrderCompleted(
    order: {
      id: string;
      orderNumber: number;
      status: OrderStatus;
      estimatedPrice?: number | string | null;
      location?: { formattedAddress?: string | null } | null;
    },
    workerUserId: string,
  ) {
    const clientProfile = await this.prisma.order.findUnique({
      where: { id: order.id },
      select: { client: { include: { user: true } } },
    });

    if (clientProfile?.client?.user?.id) {
      await this.createNotification({
        userId: clientProfile.client.user.id,
        type: 'order.completed',
        payload: {
          orderId: order.id,
          orderNumber: order.orderNumber,
          status: order.status,
          statusLabel: 'Работа завершена',
          address: order.location?.formattedAddress ?? 'Адрес не указан',
        },
        idempotencyKey: `order.completed:${order.id}`,
      });
    }

    await this.createNotification({
      userId: workerUserId,
      type: 'order.status_changed',
      payload: {
        orderId: order.id,
        orderNumber: order.orderNumber,
        status: order.status,
        statusLabel: 'Заказ завершён',
        address: order.location?.formattedAddress ?? 'Адрес не указан',
      },
      idempotencyKey: `worker.order_completed:${order.id}:${workerUserId}`,
    });
  }
}
