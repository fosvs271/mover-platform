import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { OrderStatus, UserRole, type Prisma } from '@prisma/client';
import { NotificationService } from '../notifications/notification.service';
import { PrismaService } from '../prisma/prisma.service';
import { type AssignWorkerDto } from './dto/assign-worker.dto';
import { type CreateOrderDto } from './dto/create-order.dto';
import { type UpdateOrderStatusDto } from './dto/update-order-status.dto';

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationService: NotificationService,
  ) {}

  calculateEstimatedPrice(basePrice: number, workerCount: number, durationMinutes: number): number {
    const hours = durationMinutes / 60;
    return Number((basePrice * workerCount * hours).toFixed(2));
  }

  assertStatusTransition(currentStatus: OrderStatus, nextStatus: OrderStatus): void {
    if (currentStatus === nextStatus) {
      return;
    }

    const allowedTransitions: Partial<Record<OrderStatus, OrderStatus[]>> = {
      [OrderStatus.DRAFT]: [OrderStatus.NEW],
      [OrderStatus.NEW]: [OrderStatus.SEARCHING_WORKERS, OrderStatus.CANCELLED],
      [OrderStatus.SEARCHING_WORKERS]: [OrderStatus.WORKERS_ASSIGNED, OrderStatus.NO_WORKERS, OrderStatus.CANCELLED],
      [OrderStatus.WORKERS_ASSIGNED]: [OrderStatus.WORK_STARTED, OrderStatus.CANCELLED],
      [OrderStatus.WORK_STARTED]: [OrderStatus.WORK_COMPLETED, OrderStatus.CANCELLED],
      [OrderStatus.WORK_COMPLETED]: [OrderStatus.CLOSED],
      [OrderStatus.NO_WORKERS]: [OrderStatus.SEARCHING_WORKERS],
      [OrderStatus.CONFIRMED]: [OrderStatus.WORK_STARTED, OrderStatus.CANCELLED],
    };

    const allowed = allowedTransitions[currentStatus] ?? [];
    if (!allowed.includes(nextStatus)) {
      throw new BadRequestException(
        `Invalid status transition from ${currentStatus} to ${nextStatus}.`,
      );
    }
  }

  assertRoleAllowed(actorRole: UserRole | undefined, allowedRoles: UserRole[]): void {
    if (!actorRole) {
      return;
    }

    if (!allowedRoles.includes(actorRole)) {
      throw new ForbiddenException(`Role ${actorRole} is not allowed to perform this action`);
    }
  }

  async listOrders(status?: OrderStatus, clientId?: string) {
    const where: Prisma.OrderWhereInput = {};

    if (status) {
      where.status = status;
    }

    if (clientId) {
      where.clientId = clientId;
    }

    return this.prisma.order.findMany({
      where,
      include: {
        items: { include: { service: true } },
        client: { include: { user: true } },
        location: true,
        assignments: {
          include: {
            worker: { include: { workerProfile: true } },
          },
        },
        reviews: {
          include: {
            client: { include: { user: true } },
            worker: { include: { user: true } },
          },
          orderBy: { createdAt: 'desc' },
        },
        statusHistory: { orderBy: { createdAt: 'desc' } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(id: string) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: {
        items: { include: { service: true } },
        client: { include: { user: true } },
        location: true,
        assignments: {
          include: {
            worker: { include: { workerProfile: true } },
          },
        },
        reviews: {
          include: {
            client: { include: { user: true } },
            worker: { include: { user: true } },
          },
          orderBy: { createdAt: 'desc' },
        },
        statusHistory: { orderBy: { createdAt: 'desc' } },
      },
    });

    if (!order) {
      throw new NotFoundException(`Order ${id} not found`);
    }

    return order;
  }

  async createOrder(dto: CreateOrderDto) {
    if (!dto.clientId) {
      throw new BadRequestException('clientId is required');
    }

    const clientProfile = await this.prisma.clientProfile.findUnique({
      where: { id: dto.clientId },
    });

    if (!clientProfile) {
      throw new NotFoundException(`Client profile ${dto.clientId} not found`);
    }

    const effectiveLocationId = dto.locationId;
    let location;

    if (effectiveLocationId) {
      location = await this.prisma.location.findUnique({ where: { id: effectiveLocationId } });
      if (!location) {
        throw new NotFoundException(`Location ${effectiveLocationId} not found`);
      }
    } else {
      const formattedAddress = dto.formattedAddress ?? dto.addressLine1 ?? 'Адрес не указан';
      location = await this.prisma.location.create({
        data: {
          formattedAddress,
          addressLine1: dto.addressLine1 ?? formattedAddress,
          comment: dto.comment,
        },
      });
    }

    const serviceCode = dto.serviceCode ?? dto.items?.[0]?.serviceCode ?? 'movers-standard';
    const service = await this.prisma.service.findFirst({
      where: {
        code: serviceCode,
        isActive: true,
        deletedAt: null,
      },
    });

    if (!service) {
      throw new NotFoundException(`Service ${serviceCode} not found`);
    }

    const estimatedPrice = this.calculateEstimatedPrice(
      Number(service.basePrice),
      dto.workerCount,
      dto.durationMinutes,
    );

    const order = await this.prisma.order.create({
      data: {
        clientId: clientProfile.id,
        locationId: location.id,
        status: OrderStatus.NEW,
        scheduledStartAt: new Date(dto.scheduledStartAt),
        durationMinutes: dto.durationMinutes,
        workerCount: dto.workerCount,
        specialConditions: dto.specialConditions ?? null,
        estimatedPrice,
        finalPrice: null,
        discountAmount: 0,
        currency: 'RUB',
        priceSnapshot: {
          serviceCode,
          basePrice: Number(service.basePrice),
          workerCount: dto.workerCount,
          durationMinutes: dto.durationMinutes,
          estimatedPrice,
        },
      },
      include: {
        items: { include: { service: true } },
        client: { include: { user: true } },
        location: true,
        assignments: {
          include: {
            worker: { include: { workerProfile: true } },
          },
        },
        statusHistory: { orderBy: { createdAt: 'desc' } },
      },
    });

    await this.prisma.orderItem.create({
      data: {
        orderId: order.id,
        serviceId: service.id,
        quantity: dto.items?.[0]?.quantity ?? 1,
        unitPrice: Number(service.basePrice),
        totalPrice: estimatedPrice,
        metadata: {
          serviceCode,
          workerCount: dto.workerCount,
        },
      },
    });

    await this.prisma.orderStatusHistory.create({
      data: {
        orderId: order.id,
        toStatus: OrderStatus.NEW,
        reason: 'Order created',
      },
    });

    const createdOrder = await this.findOne(order.id);
    await this.notificationService.notifyOrderCreated({
      ...createdOrder,
      estimatedPrice: Number(createdOrder.estimatedPrice ?? 0),
    });
    return createdOrder;
  }

  async updateOrderStatus(id: string, dto: UpdateOrderStatusDto) {
    this.assertRoleAllowed(dto.actorRole, [UserRole.ADMIN, UserRole.DISPATCHER]);

    const order = await this.prisma.order.findUnique({ where: { id } });

    if (!order) {
      throw new NotFoundException(`Order ${id} not found`);
    }

    this.assertStatusTransition(order.status, dto.status);

    const updated = await this.prisma.order.update({
      where: { id },
      data: {
        status: dto.status,
        version: { increment: 1 },
      },
      include: {
        items: { include: { service: true } },
        client: { include: { user: true } },
        location: true,
        assignments: {
          include: {
            worker: { include: { workerProfile: true } },
          },
        },
        statusHistory: { orderBy: { createdAt: 'desc' } },
      },
    });

    await this.prisma.orderStatusHistory.create({
      data: {
        orderId: id,
        fromStatus: order.status,
        toStatus: dto.status,
        reason: dto.reason ?? 'Status updated',
      },
    });

    await this.notificationService.notifyOrderStatusChanged(
      {
        ...updated,
        estimatedPrice: Number(updated.estimatedPrice ?? 0),
      },
      dto.reason ?? 'Status updated',
    );
    return updated;
  }

  async assignWorker(id: string, dto: AssignWorkerDto) {
    this.assertRoleAllowed(dto.actorRole, [UserRole.ADMIN, UserRole.DISPATCHER]);

    const order = await this.prisma.order.findUnique({ where: { id } });
    if (!order) {
      throw new NotFoundException(`Order ${id} not found`);
    }

    const worker = await this.prisma.user.findUnique({
      where: { id: dto.workerId },
    });

    if (!worker || worker.role !== 'WORKER') {
      throw new NotFoundException(`Worker ${dto.workerId} not found`);
    }

    await this.prisma.orderAssignment.upsert({
      where: { orderId_workerId: { orderId: id, workerId: worker.id } },
      create: {
        orderId: id,
        workerId: worker.id,
        status: 'OFFERED',
      },
      update: {
        status: 'OFFERED',
      },
    });

    const nextStatus = OrderStatus.WORKERS_ASSIGNED;
    if (order.status !== nextStatus) {
      await this.updateOrderStatus(id, {
        status: nextStatus,
        reason: `Worker ${worker.id} assigned`,
      });
    }

    const assignedOrder = await this.findOne(id);
    await this.notificationService.notifyWorkerAssigned(
      {
        ...assignedOrder,
        estimatedPrice: Number(assignedOrder.estimatedPrice ?? 0),
      },
      worker.id,
    );
    return assignedOrder;
  }
}
