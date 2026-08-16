import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { AssignmentStatus, OrderStatus, UserRole, UserStatus, WorkerStatus } from '@prisma/client';
import { WorkersService } from './workers.service';

describe('WorkersService', () => {
  let prismaMock: any;
  let service: WorkersService;

  beforeEach(() => {
    prismaMock = {
      user: { upsert: jest.fn(), update: jest.fn(), findUnique: jest.fn() },
      workerProfile: { upsert: jest.fn(), deleteMany: jest.fn() },
      district: { findFirst: jest.fn() },
      workerDistrict: { deleteMany: jest.fn(), createMany: jest.fn() },
      orderAssignment: { findUnique: jest.fn(), update: jest.fn(), findMany: jest.fn() },
      order: { update: jest.fn(), findUnique: jest.fn() },
      orderStatusHistory: { create: jest.fn() },
    };

    service = new WorkersService(prismaMock, {
      notifyOrderStatusChanged: jest.fn(),
      notifyOrderCompleted: jest.fn(),
    } as any);
  });

  it('registers a worker profile and keeps the role active', async () => {
    prismaMock.user.upsert.mockResolvedValue({ id: 'worker-1', role: UserRole.WORKER, status: UserStatus.ACTIVE });
    prismaMock.workerProfile.upsert.mockResolvedValue({ id: 'profile-1', userId: 'worker-1' });
    prismaMock.user.findUnique.mockResolvedValue({
      id: 'worker-1',
      role: UserRole.WORKER,
      status: UserStatus.ACTIVE,
      workerProfile: { id: 'profile-1', status: WorkerStatus.ACTIVE, skills: ['moving'] },
    });

    const result = await service.registerWorker({
      userId: 'worker-1',
      firstName: 'Алексей',
      lastName: 'Исполнителей',
      phone: '+79990000002',
      services: ['moving', 'packing'],
      districts: ['tverskoy'],
      hourlyRate: 550,
      status: WorkerStatus.ACTIVE,
    });

    expect(result.id).toBe('worker-1');
    expect(prismaMock.user.upsert).toHaveBeenCalled();
    expect(prismaMock.workerProfile.upsert).toHaveBeenCalled();
  });

  it('blocks access when the worker is not assigned to the order', async () => {
    prismaMock.orderAssignment.findUnique.mockResolvedValue(null);

    await expect(service.validateWorkerOrderAccess('order-1', 'worker-2')).rejects.toThrow(ForbiddenException);
  });

  it('allows a worker to start an assigned order', async () => {
    prismaMock.orderAssignment.findUnique.mockResolvedValue({
      id: 'assignment-1',
      orderId: 'order-1',
      workerId: 'worker-1',
      status: AssignmentStatus.ACCEPTED,
      order: { id: 'order-1', status: OrderStatus.WORKERS_ASSIGNED },
    });
    prismaMock.order.update.mockResolvedValue({ id: 'order-1', status: OrderStatus.WORK_STARTED });
    prismaMock.orderAssignment.update.mockResolvedValue({ id: 'assignment-1', status: AssignmentStatus.WORK_STARTED });
    prismaMock.orderStatusHistory.create.mockResolvedValue({ id: 'history-1' });

    const result = await service.startOrder('order-1', 'worker-1');

    expect(result.status).toBe(OrderStatus.WORK_STARTED);
    expect(prismaMock.order.update).toHaveBeenCalled();
  });

  it('allows a worker to complete a started order', async () => {
    prismaMock.orderAssignment.findUnique.mockResolvedValue({
      id: 'assignment-1',
      orderId: 'order-1',
      workerId: 'worker-1',
      status: AssignmentStatus.WORK_STARTED,
      order: { id: 'order-1', status: OrderStatus.WORK_STARTED },
    });
    prismaMock.order.update.mockResolvedValue({ id: 'order-1', status: OrderStatus.WORK_COMPLETED });
    prismaMock.orderAssignment.update.mockResolvedValue({ id: 'assignment-1', status: AssignmentStatus.WORK_COMPLETED });
    prismaMock.orderStatusHistory.create.mockResolvedValue({ id: 'history-2' });

    const result = await service.completeOrder('order-1', 'worker-1');

    expect(result.status).toBe(OrderStatus.WORK_COMPLETED);
    expect(prismaMock.order.update).toHaveBeenCalled();
  });

  it('rejects invalid worker action when the order is not in progress', async () => {
    prismaMock.orderAssignment.findUnique.mockResolvedValue({
      id: 'assignment-1',
      orderId: 'order-1',
      workerId: 'worker-1',
      status: AssignmentStatus.ACCEPTED,
      order: { id: 'order-1', status: OrderStatus.NEW },
    });

    await expect(service.startOrder('order-1', 'worker-1')).rejects.toThrow(BadRequestException);
  });
});
