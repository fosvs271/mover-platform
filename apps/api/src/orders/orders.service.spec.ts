import { BadRequestException } from '@nestjs/common';
import { OrderStatus } from '@prisma/client';
import { OrdersService } from './orders.service';

describe('OrdersService', () => {
  let prismaMock: any;
  let service: OrdersService;

  beforeEach(() => {
    prismaMock = {
      clientProfile: { findUnique: jest.fn() },
      location: { findUnique: jest.fn(), create: jest.fn() },
      service: { findFirst: jest.fn() },
      order: {
        create: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
        findMany: jest.fn(),
      },
      orderItem: { create: jest.fn() },
      orderStatusHistory: { create: jest.fn() },
      user: { findUnique: jest.fn() },
      orderAssignment: { upsert: jest.fn() },
    };

    service = new OrdersService(prismaMock, {
      notifyOrderCreated: jest.fn(),
      notifyOrderStatusChanged: jest.fn(),
      notifyWorkerAssigned: jest.fn(),
    } as any);
  });

  it('calculates the default pricing as basePrice × workers × hours', () => {
    expect(service.calculateEstimatedPrice(1600, 2, 240)).toBe(12800);
  });

  it('allows the base lifecycle transition NEW -> SEARCHING_WORKERS', () => {
    expect(() => service.assertStatusTransition(OrderStatus.NEW, OrderStatus.SEARCHING_WORKERS)).not.toThrow();
  });

  it('rejects invalid status transitions', () => {
    expect(() => service.assertStatusTransition(OrderStatus.NEW, OrderStatus.CLOSED)).toThrow(BadRequestException);
  });

  it('creates an order with NEW status and a calculated estimate', async () => {
    prismaMock.clientProfile.findUnique.mockResolvedValue({ id: 'client-1' });
    prismaMock.location.create.mockResolvedValue({ id: 'location-1' });
    prismaMock.service.findFirst.mockResolvedValue({
      id: 'service-1',
      code: 'movers-standard',
      basePrice: 1600,
      minDurationMinutes: 120,
    });
    prismaMock.order.create.mockResolvedValue({
      id: 'order-1',
      status: OrderStatus.NEW,
      estimatedPrice: 6400,
      clientId: 'client-1',
      locationId: 'location-1',
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    prismaMock.order.findUnique.mockResolvedValue({
      id: 'order-1',
      status: OrderStatus.NEW,
      estimatedPrice: 6400,
      clientId: 'client-1',
      locationId: 'location-1',
      items: [],
      client: { user: {} },
      location: { id: 'location-1' },
      assignments: [],
      statusHistory: [],
    });
    prismaMock.orderItem.create.mockResolvedValue({ id: 'item-1' });
    prismaMock.orderStatusHistory.create.mockResolvedValue({ id: 'history-1' });

    const result = await service.createOrder({
      clientId: 'client-1',
      scheduledStartAt: '2030-01-10T10:00:00.000Z',
      durationMinutes: 240,
      workerCount: 2,
      serviceCode: 'movers-standard',
    });

    expect(result.status).toBe(OrderStatus.NEW);
    expect(result.estimatedPrice).toBe(6400);
    expect(prismaMock.order.create).toHaveBeenCalled();
  });
});
