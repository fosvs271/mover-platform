import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AssignmentStatus, OrderStatus, UserRole, UserStatus, WorkerStatus } from '@prisma/client';
import { NotificationService } from '../notifications/notification.service';
import { PrismaService } from '../prisma/prisma.service';
import { RegisterWorkerDto } from './dto/register-worker.dto';
import { UpdateWorkerProfileDto } from './dto/update-worker-profile.dto';

@Injectable()
export class WorkersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationService: NotificationService,
  ) {}

  private async findProfileByUserId(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        workerProfile: {
          include: {
            districts: { include: { district: true } },
            rating: true,
          },
        },
      },
    });

    if (!user || user.role !== UserRole.WORKER) {
      throw new NotFoundException(`Worker ${userId} not found`);
    }

    return user;
  }

  async listWorkers() {
    return this.prisma.user.findMany({
      where: { role: UserRole.WORKER, status: UserStatus.ACTIVE },
      include: {
        workerProfile: {
          include: {
            districts: { include: { district: true } },
            rating: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(id: string) {
    return this.findProfileByUserId(id);
  }

  async registerWorker(dto: RegisterWorkerDto) {
    const user = await this.prisma.user.upsert({
      where: { id: dto.userId },
      create: {
        id: dto.userId,
        telegramId: dto.telegramId ?? `worker-${dto.userId}`,
        username: dto.username ?? `worker_${dto.userId.slice(0, 8)}`,
        phone: dto.phone ?? null,
        role: UserRole.WORKER,
        status: UserStatus.ACTIVE,
      },
      update: {
        role: UserRole.WORKER,
        status: UserStatus.ACTIVE,
        phone: dto.phone ?? undefined,
        username: dto.username ?? undefined,
      },
    });

    const nextStatus = (dto.status ?? WorkerStatus.ACTIVE) as WorkerStatus;
    const profile = await this.prisma.workerProfile.upsert({
      where: { userId: user.id },
      create: {
        userId: user.id,
        firstName: dto.firstName,
        lastName: dto.lastName,
        middleName: dto.middleName ?? null,
        status: nextStatus,
        skills: dto.services ?? [],
        hourlyRate: dto.hourlyRate ?? null,
      },
      update: {
        firstName: dto.firstName,
        lastName: dto.lastName,
        middleName: dto.middleName ?? undefined,
        status: nextStatus,
        skills: dto.services ?? undefined,
        hourlyRate: dto.hourlyRate ?? undefined,
      },
    });

    if (dto.districts && dto.districts.length > 0) {
      const districtEntries = [] as Array<{ workerProfileId: string; districtId: string }>;

      for (const districtValue of dto.districts) {
        const district = await this.prisma.district.findFirst({
          where: {
            OR: [{ slug: districtValue }, { name: districtValue }],
            isActive: true,
          },
        });

        if (district) {
          districtEntries.push({ workerProfileId: profile.id, districtId: district.id });
        }
      }

      if (districtEntries.length > 0) {
        await this.prisma.workerDistrict.deleteMany({ where: { workerProfileId: profile.id } });
        await this.prisma.workerDistrict.createMany({
          data: districtEntries,
          skipDuplicates: true,
        });
      }
    }

    return this.findOne(user.id);
  }

  async updateProfile(id: string, dto: UpdateWorkerProfileDto) {
    const user = await this.findProfileByUserId(id);
    const nextStatus = dto.status ?? user.workerProfile?.status ?? WorkerStatus.ACTIVE;

    const profile = await this.prisma.workerProfile.upsert({
      where: { userId: user.id },
      create: {
        userId: user.id,
        firstName: dto.firstName ?? user.workerProfile?.firstName ?? user.username ?? 'Worker',
        lastName: dto.lastName ?? user.workerProfile?.lastName ?? 'Profile',
        middleName: dto.middleName ?? user.workerProfile?.middleName ?? null,
        status: nextStatus,
        skills: dto.services ?? user.workerProfile?.skills ?? [],
        hourlyRate: dto.hourlyRate ?? user.workerProfile?.hourlyRate ?? null,
      },
      update: {
        firstName: dto.firstName ?? user.workerProfile?.firstName ?? undefined,
        lastName: dto.lastName ?? user.workerProfile?.lastName ?? undefined,
        middleName: dto.middleName ?? user.workerProfile?.middleName ?? undefined,
        status: nextStatus,
        skills: dto.services ?? user.workerProfile?.skills ?? undefined,
        hourlyRate: dto.hourlyRate ?? user.workerProfile?.hourlyRate ?? undefined,
      },
    });

    await this.prisma.user.update({
      where: { id: user.id },
      data: { phone: dto.phone ?? user.phone ?? undefined },
    });

    if (dto.districts && dto.districts.length > 0) {
      const districtEntries = [] as Array<{ workerProfileId: string; districtId: string }>;

      for (const districtValue of dto.districts) {
        const district = await this.prisma.district.findFirst({
          where: {
            OR: [{ slug: districtValue }, { name: districtValue }],
            isActive: true,
          },
        });

        if (district) {
          districtEntries.push({ workerProfileId: profile.id, districtId: district.id });
        }
      }

      if (districtEntries.length > 0) {
        await this.prisma.workerDistrict.deleteMany({ where: { workerProfileId: profile.id } });
        await this.prisma.workerDistrict.createMany({
          data: districtEntries,
          skipDuplicates: true,
        });
      }
    }

    return this.findOne(user.id);
  }

  async getWorkerOrders(workerId: string) {
    const worker = await this.findProfileByUserId(workerId);
    const assignments = await this.prisma.orderAssignment.findMany({
      where: { workerId: worker.id },
      include: {
        order: {
          include: {
            client: { include: { user: true } },
            location: true,
            items: { include: { service: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return assignments.map((assignment) => ({
      ...assignment.order,
      assignmentStatus: assignment.status,
      assignmentId: assignment.id,
      earnings: assignment.earnings,
      acceptedAt: assignment.acceptedAt,
      startedAt: assignment.startedAt,
      completedAt: assignment.completedAt,
    }));
  }

  async validateWorkerOrderAccess(orderId: string, workerId: string) {
    const assignment = await this.prisma.orderAssignment.findUnique({
      where: { orderId_workerId: { orderId, workerId } },
      include: { order: true },
    });

    if (!assignment) {
      throw new ForbiddenException('Worker cannot access this order');
    }

    return assignment;
  }

  async acceptOrder(orderId: string, workerId: string) {
    const assignment = await this.validateWorkerOrderAccess(orderId, workerId);

    if (assignment.order.status === OrderStatus.SEARCHING_WORKERS) {
      await this.prisma.order.update({
        where: { id: orderId },
        data: { status: OrderStatus.WORKERS_ASSIGNED, version: { increment: 1 } },
      });
    }

    await this.prisma.orderAssignment.update({
      where: { id: assignment.id },
      data: {
        status: AssignmentStatus.ACCEPTED,
        acceptedAt: new Date(),
        version: { increment: 1 },
      },
    });

    await this.prisma.orderStatusHistory.create({
      data: {
        orderId,
        toStatus: OrderStatus.WORKERS_ASSIGNED,
        reason: 'Worker accepted the order',
      },
    });

    const updatedOrder = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: {
        client: { include: { user: true } },
        location: true,
        items: { include: { service: true } },
        assignments: {
          include: {
            worker: { include: { workerProfile: true } },
          },
        },
        statusHistory: { orderBy: { createdAt: 'desc' } },
      },
    });

    if (updatedOrder) {
      await this.notificationService.notifyOrderStatusChanged(
        {
          ...updatedOrder,
          estimatedPrice: Number(updatedOrder.estimatedPrice ?? 0),
        },
        'Worker accepted the order',
      );
    }

    return updatedOrder;
  }

  async startOrder(orderId: string, workerId: string) {
    const assignment = await this.validateWorkerOrderAccess(orderId, workerId);

    if (assignment.order.status !== OrderStatus.WORKERS_ASSIGNED) {
      throw new BadRequestException('Order is not ready to be started by the worker');
    }

    await this.prisma.orderAssignment.update({
      where: { id: assignment.id },
      data: {
        status: AssignmentStatus.WORK_STARTED,
        startedAt: new Date(),
        version: { increment: 1 },
      },
    });

    const updatedOrder = await this.prisma.order.update({
      where: { id: orderId },
      data: { status: OrderStatus.WORK_STARTED, version: { increment: 1 } },
    });

    await this.prisma.orderStatusHistory.create({
      data: {
        orderId,
        fromStatus: assignment.order.status,
        toStatus: updatedOrder.status,
        reason: 'Worker started work',
      },
    });

    await this.notificationService.notifyOrderStatusChanged(
      {
        ...updatedOrder,
        estimatedPrice: Number(updatedOrder.estimatedPrice ?? 0),
      },
      'Worker started work',
    );
    return updatedOrder;
  }

  async completeOrder(orderId: string, workerId: string) {
    const assignment = await this.validateWorkerOrderAccess(orderId, workerId);

    if (assignment.order.status !== OrderStatus.WORK_STARTED) {
      throw new BadRequestException('Order must be in progress before completion');
    }

    await this.prisma.orderAssignment.update({
      where: { id: assignment.id },
      data: {
        status: AssignmentStatus.WORK_COMPLETED,
        completedAt: new Date(),
        version: { increment: 1 },
      },
    });

    const updatedOrder = await this.prisma.order.update({
      where: { id: orderId },
      data: { status: OrderStatus.WORK_COMPLETED, version: { increment: 1 } },
    });

    await this.prisma.orderStatusHistory.create({
      data: {
        orderId,
        fromStatus: assignment.order.status,
        toStatus: updatedOrder.status,
        reason: 'Worker completed the order',
      },
    });

    await this.notificationService.notifyOrderCompleted(
      {
        ...updatedOrder,
        estimatedPrice: Number(updatedOrder.estimatedPrice ?? 0),
      },
      workerId,
    );
    return updatedOrder;
  }
}
