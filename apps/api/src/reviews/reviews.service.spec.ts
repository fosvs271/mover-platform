import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { OrderStatus, ReviewStatus, UserRole } from '@prisma/client';
import { ReviewsService } from './reviews.service';

describe('ReviewsService', () => {
  let prismaMock: any;
  let service: ReviewsService;

  beforeEach(() => {
    prismaMock = {
      order: { findUnique: jest.fn() },
      orderAssignment: { findUnique: jest.fn() },
      review: {
        findFirst: jest.fn(),
        create: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
        groupBy: jest.fn(),
        findMany: jest.fn(),
      },
      workerProfile: { findUnique: jest.fn() },
      workerRating: { upsert: jest.fn() },
    };

    service = new ReviewsService(prismaMock);
  });

  it('allows a client to leave a review on their own closed order', async () => {
    prismaMock.order.findUnique.mockResolvedValue({
      id: 'order-1',
      status: OrderStatus.CLOSED,
      clientId: 'client-1',
      client: { user: { id: 'user-1' } },
      assignments: [{ id: 'assignment-1', workerId: 'worker-user-1', orderId: 'order-1' }],
    });
    prismaMock.orderAssignment.findUnique.mockResolvedValue({
      id: 'assignment-1',
      workerId: 'worker-user-1',
      orderId: 'order-1',
    });
    prismaMock.review.findFirst.mockResolvedValue(null);
    prismaMock.review.create.mockResolvedValue({
      id: 'review-1',
      orderId: 'order-1',
      assignmentId: 'assignment-1',
      clientId: 'client-1',
      workerId: 'worker-user-1',
      rating: 5,
      comment: 'Отлично',
      status: ReviewStatus.PUBLISHED,
    });
    prismaMock.review.groupBy.mockResolvedValue([
      { workerId: 'worker-user-1', _avg: { rating: 5 }, _count: { rating: 1 } },
    ]);
    prismaMock.workerRating.upsert.mockResolvedValue({ workerProfileId: 'worker-user-1' });

    const result = await service.createReview({
      orderId: 'order-1',
      assignmentId: 'assignment-1',
      clientId: 'client-1',
      workerId: 'worker-user-1',
      rating: 5,
      comment: 'Отлично',
      actorRole: UserRole.CLIENT,
      actorUserId: 'user-1',
    });

    expect(result.rating).toBe(5);
    expect(prismaMock.review.create).toHaveBeenCalled();
    expect(prismaMock.workerRating.upsert).toHaveBeenCalled();
  });

  it('rejects reviews before the order is closed', async () => {
    prismaMock.order.findUnique.mockResolvedValue({
      id: 'order-2',
      status: OrderStatus.WORK_COMPLETED,
      clientId: 'client-1',
      client: { user: { id: 'user-1' } },
      assignments: [{ id: 'assignment-2', workerId: 'worker-user-1', orderId: 'order-2' }],
    });

    await expect(
      service.createReview({
        orderId: 'order-2',
        assignmentId: 'assignment-2',
        clientId: 'client-1',
        workerId: 'worker-user-1',
        rating: 4,
        actorRole: UserRole.CLIENT,
        actorUserId: 'user-1',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects duplicate reviews for the same order and worker', async () => {
    prismaMock.order.findUnique.mockResolvedValue({
      id: 'order-3',
      status: OrderStatus.CLOSED,
      clientId: 'client-1',
      client: { user: { id: 'user-1' } },
      assignments: [{ id: 'assignment-3', workerId: 'worker-user-1', orderId: 'order-3' }],
    });
    prismaMock.orderAssignment.findUnique.mockResolvedValue({
      id: 'assignment-3',
      workerId: 'worker-user-1',
      orderId: 'order-3',
    });
    prismaMock.review.findFirst.mockResolvedValue({ id: 'existing-review' });

    await expect(
      service.createReview({
        orderId: 'order-3',
        assignmentId: 'assignment-3',
        clientId: 'client-1',
        workerId: 'worker-user-1',
        rating: 3,
        actorRole: UserRole.CLIENT,
        actorUserId: 'user-1',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects reviews from other clients', async () => {
    prismaMock.order.findUnique.mockResolvedValue({
      id: 'order-4',
      status: OrderStatus.CLOSED,
      clientId: 'client-1',
      client: { user: { id: 'user-1' } },
      assignments: [{ id: 'assignment-4', workerId: 'worker-user-1', orderId: 'order-4' }],
    });

    await expect(
      service.createReview({
        orderId: 'order-4',
        assignmentId: 'assignment-4',
        clientId: 'client-2',
        workerId: 'worker-user-1',
        rating: 5,
        actorRole: UserRole.CLIENT,
        actorUserId: 'user-2',
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('allows an admin to hide a review and recalculate the worker rating', async () => {
    prismaMock.review.findUnique.mockResolvedValue({
      id: 'review-5',
      workerId: 'worker-user-1',
      status: ReviewStatus.PUBLISHED,
    });
    prismaMock.review.update.mockResolvedValue({
      id: 'review-5',
      workerId: 'worker-user-1',
      status: ReviewStatus.HIDDEN,
    });
    prismaMock.review.groupBy.mockResolvedValue([]);
    prismaMock.workerRating.upsert.mockResolvedValue({ workerProfileId: 'worker-user-1' });

    const result = await service.updateReviewStatus('review-5', {
      status: ReviewStatus.HIDDEN,
      actorRole: UserRole.ADMIN,
    });

    expect(result.status).toBe(ReviewStatus.HIDDEN);
    expect(prismaMock.workerRating.upsert).toHaveBeenCalled();
  });
});
