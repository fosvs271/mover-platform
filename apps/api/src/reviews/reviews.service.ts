import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { OrderStatus, ReviewStatus, UserRole, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateReviewDto } from './dto/create-review.dto';
import { UpdateReviewStatusDto } from './dto/update-review-status.dto';

@Injectable()
export class ReviewsService {
  constructor(private readonly prisma: PrismaService) {}

  private async recalculateWorkerRating(workerProfileId: string): Promise<void> {
    const summary = await this.prisma.review.groupBy({
      by: ['workerId'],
      where: {
        workerId: workerProfileId,
        status: { not: ReviewStatus.HIDDEN },
      },
      _avg: { rating: true },
      _count: { rating: true },
    });

    const group = summary[0];
    const averageRating = Number(group?._avg?.rating ?? 0);
    const reviewsCount = Number(group?._count?.rating ?? 0);

    await this.prisma.workerRating.upsert({
      where: { workerProfileId },
      create: {
        workerProfileId,
        averageRating: new Prisma.Decimal(averageRating.toFixed(2)),
        reviewsCount,
        completedOrders: reviewsCount,
      },
      update: {
        averageRating: new Prisma.Decimal(averageRating.toFixed(2)),
        reviewsCount,
        completedOrders: reviewsCount,
      },
    });
  }

  async findOne(id: string) {
    const review = await this.prisma.review.findUnique({
      where: { id },
      include: {
        order: true,
        assignment: true,
        client: { include: { user: true } },
        worker: { include: { user: true } },
      },
    });

    if (!review) {
      throw new NotFoundException(`Review ${id} not found`);
    }

    return review;
  }

  async listReviews(filters?: { orderId?: string; workerId?: string; clientId?: string }) {
    const where: Prisma.ReviewWhereInput = {};

    if (filters?.orderId) {
      where.orderId = filters.orderId;
    }

    if (filters?.workerId) {
      where.workerId = filters.workerId;
    }

    if (filters?.clientId) {
      where.clientId = filters.clientId;
    }

    return this.prisma.review.findMany({
      where,
      include: {
        order: true,
        assignment: true,
        client: { include: { user: true } },
        worker: { include: { user: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createReview(dto: CreateReviewDto) {
    const order = await this.prisma.order.findUnique({
      where: { id: dto.orderId },
      include: {
        client: { include: { user: true } },
        assignments: true,
      },
    });

    if (!order) {
      throw new NotFoundException(`Order ${dto.orderId} not found`);
    }

    if (dto.clientId !== order.clientId) {
      throw new ForbiddenException('Client can only review their own order');
    }

    if (dto.actorRole && dto.actorRole !== UserRole.CLIENT) {
      throw new ForbiddenException('Only clients can create reviews');
    }

    const ownerIdentifier = order.client?.user?.id ?? dto.clientId;
    if (dto.actorUserId && dto.actorUserId !== ownerIdentifier && dto.actorUserId !== dto.clientId) {
      throw new ForbiddenException('Authenticated user does not own this order');
    }

    if (order.status !== OrderStatus.CLOSED) {
      throw new BadRequestException('Reviews are only available after the order is closed');
    }

    const assignment = dto.assignmentId
      ? await this.prisma.orderAssignment.findUnique({ where: { id: dto.assignmentId } })
      : order.assignments.find((item) => item.workerId === dto.workerId) ?? null;

    if (!assignment || assignment.orderId !== order.id) {
      throw new BadRequestException('Assignment not found for this order');
    }

    if (assignment.workerId !== dto.workerId) {
      throw new BadRequestException('Assignment does not match the worker selected for the review');
    }

    const existingReview = await this.prisma.review.findFirst({
      where: { orderId: dto.orderId, workerId: dto.workerId },
    });

    if (existingReview) {
      throw new BadRequestException('A review for this order and worker already exists');
    }

    const review = await this.prisma.review.create({
      data: {
        orderId: dto.orderId,
        assignmentId: assignment.id,
        clientId: dto.clientId,
        workerId: dto.workerId,
        rating: dto.rating,
        comment: dto.comment?.trim() || null,
        status: ReviewStatus.PUBLISHED,
      },
      include: {
        order: true,
        assignment: true,
        client: { include: { user: true } },
        worker: { include: { user: true } },
      },
    });

    await this.recalculateWorkerRating(dto.workerId);
    return review;
  }

  async updateReviewStatus(id: string, dto: UpdateReviewStatusDto) {
    if (dto.actorRole && dto.actorRole !== UserRole.ADMIN) {
      throw new ForbiddenException('Only admins can hide or moderate reviews');
    }

    const review = await this.prisma.review.findUnique({ where: { id } });
    if (!review) {
      throw new NotFoundException(`Review ${id} not found`);
    }

    const updated = await this.prisma.review.update({
      where: { id },
      data: { status: dto.status },
      include: {
        order: true,
        assignment: true,
        client: { include: { user: true } },
        worker: { include: { user: true } },
      },
    });

    await this.recalculateWorkerRating(review.workerId);
    return updated;
  }

  async getWorkerRatingSummary(workerUserId: string) {
    const workerProfile = await this.prisma.workerProfile.findUnique({
      where: { userId: workerUserId },
      include: {
        rating: true,
        reviews: {
          where: { status: { not: ReviewStatus.HIDDEN } },
          include: {
            client: { include: { user: true } },
            order: true,
          },
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!workerProfile) {
      throw new NotFoundException(`Worker ${workerUserId} not found`);
    }

    const summary = workerProfile.rating ?? {
      workerProfileId: workerProfile.id,
      averageRating: new Prisma.Decimal(0),
      reviewsCount: 0,
      completedOrders: 0,
      cancellationsCount: 0,
      updatedAt: new Date(),
    };

    return {
      workerProfileId: workerProfile.id,
      averageRating: Number(summary.averageRating ?? 0),
      reviewsCount: summary.reviewsCount ?? 0,
      completedOrders: summary.completedOrders ?? 0,
      reviews: workerProfile.reviews,
    };
  }
}
