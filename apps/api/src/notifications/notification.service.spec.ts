import { NotificationChannel, NotificationStatus } from '@prisma/client';
import { NotificationService } from './notification.service';

describe('NotificationService', () => {
  let prismaMock: any;
  let telegramBotService: { sendMessage: jest.Mock };
  let service: NotificationService;

  beforeEach(() => {
    process.env.TELEGRAM_BOT_USERNAME = 'mover_platform_bot';

    prismaMock = {
      user: { findUnique: jest.fn(), findMany: jest.fn() },
      notification: { findUnique: jest.fn(), create: jest.fn(), update: jest.fn() },
      order: { findUnique: jest.fn() },
    };

    telegramBotService = {
      sendMessage: jest.fn().mockResolvedValue(true),
    };

    service = new NotificationService(prismaMock, telegramBotService as any);
  });

  it('sends a Telegram notification and records it as sent', async () => {
    prismaMock.user.findUnique.mockResolvedValue({ id: 'user-1', telegramId: '42', role: 'CLIENT', status: 'ACTIVE' });
    prismaMock.notification.findUnique.mockResolvedValue(null);
    prismaMock.notification.create.mockResolvedValue({ id: 'note-1', status: NotificationStatus.PENDING });
    prismaMock.notification.update.mockResolvedValue({ id: 'note-1', status: NotificationStatus.SENT });

    const result = await service.createNotification({
      userId: 'user-1',
      type: 'order.created',
      payload: { orderId: 'order-1', orderNumber: 101 },
      idempotencyKey: 'order.created:order-1',
      channel: NotificationChannel.TELEGRAM,
    });

    expect(telegramBotService.sendMessage).toHaveBeenCalledWith('42', expect.stringContaining('Новый заказ'), expect.any(Object));
    expect(prismaMock.notification.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'note-1' },
        data: expect.objectContaining({ status: NotificationStatus.SENT }),
      }),
    );
    expect(result).toEqual({ id: 'note-1', status: NotificationStatus.PENDING });
  });

  it('does not create duplicate notifications for the same idempotency key', async () => {
    const existing = { id: 'existing-1', idempotencyKey: 'order.created:order-2' };
    prismaMock.notification.findUnique.mockResolvedValue(existing);

    const result = await service.createNotification({
      userId: 'user-1',
      type: 'order.created',
      payload: { orderId: 'order-2', orderNumber: 202 },
      idempotencyKey: 'order.created:order-2',
    });

    expect(result).toEqual(existing);
    expect(prismaMock.notification.create).not.toHaveBeenCalled();
  });

  it('skips notifications when the user has no telegram chat id', async () => {
    prismaMock.user.findUnique.mockResolvedValue({ id: 'user-2', telegramId: null, role: 'CLIENT', status: 'ACTIVE' });
    prismaMock.notification.findUnique.mockResolvedValue(null);

    const result = await service.createNotification({
      userId: 'user-2',
      type: 'order.created',
      payload: { orderId: 'order-3', orderNumber: 303 },
      idempotencyKey: 'order.created:order-3',
    });

    expect(result).toBeNull();
    expect(telegramBotService.sendMessage).not.toHaveBeenCalled();
  });

  it('marks notifications as failed if Telegram send fails', async () => {
    prismaMock.user.findUnique.mockResolvedValue({ id: 'user-3', telegramId: '88', role: 'CLIENT', status: 'ACTIVE' });
    prismaMock.notification.findUnique.mockResolvedValue(null);
    prismaMock.notification.create.mockResolvedValue({ id: 'note-2', status: NotificationStatus.PENDING });
    telegramBotService.sendMessage.mockRejectedValue(new Error('Telegram API unavailable'));

    await service.createNotification({
      userId: 'user-3',
      type: 'order.created',
      payload: { orderId: 'order-4', orderNumber: 404 },
      idempotencyKey: 'order.created:order-4',
    });

    expect(prismaMock.notification.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'note-2' },
        data: expect.objectContaining({ status: NotificationStatus.FAILED }),
      }),
    );
  });
});
