import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const ids = {
  clientUser: '10000000-0000-4000-8000-000000000001',
  workerUser: '10000000-0000-4000-8000-000000000002',
  dispatcherUser: '10000000-0000-4000-8000-000000000003',
  adminUser: '10000000-0000-4000-8000-000000000004',
  clientProfile: '20000000-0000-4000-8000-000000000001',
  workerProfile: '20000000-0000-4000-8000-000000000002',
  location: '30000000-0000-4000-8000-000000000001',
  order: '40000000-0000-4000-8000-000000000001',
  assignment: '50000000-0000-4000-8000-000000000001',
  availability: '60000000-0000-4000-8000-000000000001',
  ticket: '70000000-0000-4000-8000-000000000001',
  audit: '80000000-0000-4000-8000-000000000001',
  history: '90000000-0000-4000-8000-000000000001',
};

async function main(): Promise<void> {
  const now = new Date();
  const tomorrow = new Date(now.getTime() + 86_400_000);
  const shiftEnd = new Date(tomorrow.getTime() + 14_400_000);
  const [tverskoy, himki] = await Promise.all([
    prisma.district.upsert({
      where: { slug: 'tverskoy' },
      create: {
        name: 'Тверской',
        slug: 'tverskoy',
        region: 'MOSCOW',
        polygon: { type: 'Polygon', coordinates: [] },
      },
      update: { isActive: true, deletedAt: null },
    }),
    prisma.district.upsert({
      where: { slug: 'himki' },
      create: {
        name: 'Химки',
        slug: 'himki',
        region: 'MOSCOW_OBLAST',
        polygon: { type: 'Polygon', coordinates: [] },
      },
      update: { isActive: true, deletedAt: null },
    }),
  ]);
  const service = await prisma.service.upsert({
    where: { code: 'movers-standard' },
    create: {
      code: 'movers-standard',
      name: 'Грузчики',
      description: 'Погрузка, разгрузка и перенос вещей',
      basePrice: 1600,
      workerHourlyRate: 550,
    },
    update: { isActive: true, deletedAt: null, basePrice: 1600, workerHourlyRate: 550 },
  });
  const [clientUser, workerUser, dispatcherUser, adminUser] = await Promise.all([
    prisma.user.upsert({
      where: { telegramId: '100000001' },
      create: {
        id: ids.clientUser,
        telegramId: '100000001',
        username: 'demo_client',
        phone: '+79990000001',
        role: 'CLIENT',
        status: 'ACTIVE',
      },
      update: { status: 'ACTIVE', deletedAt: null },
    }),
    prisma.user.upsert({
      where: { telegramId: '100000002' },
      create: {
        id: ids.workerUser,
        telegramId: '100000002',
        username: 'demo_worker',
        phone: '+79990000002',
        role: 'WORKER',
        status: 'ACTIVE',
      },
      update: { status: 'ACTIVE', deletedAt: null },
    }),
    prisma.user.upsert({
      where: { telegramId: '100000003' },
      create: {
        id: ids.dispatcherUser,
        telegramId: '100000003',
        username: 'demo_dispatcher',
        phone: '+79990000003',
        role: 'DISPATCHER',
        status: 'ACTIVE',
      },
      update: { status: 'ACTIVE', deletedAt: null },
    }),
    prisma.user.upsert({
      where: { telegramId: '100000004' },
      create: {
        id: ids.adminUser,
        telegramId: '100000004',
        username: 'demo_admin',
        phone: '+79990000004',
        role: 'ADMIN',
        status: 'ACTIVE',
      },
      update: { status: 'ACTIVE', deletedAt: null },
    }),
  ]);
  const location = await prisma.location.upsert({
    where: { id: ids.location },
    create: {
      id: ids.location,
      districtId: tverskoy.id,
      formattedAddress: 'Москва, Тверская улица, 1',
      addressLine1: 'Тверская улица, 1',
      entrance: '1',
      floor: 4,
      latitude: 55.757,
      longitude: 37.613,
    },
    update: { districtId: tverskoy.id, deletedAt: null },
  });
  const client = await prisma.clientProfile.upsert({
    where: { userId: clientUser.id },
    create: {
      id: ids.clientProfile,
      userId: clientUser.id,
      firstName: 'Иван',
      lastName: 'Клиентов',
      defaultLocationId: location.id,
    },
    update: { defaultLocationId: location.id, deletedAt: null },
  });
  const worker = await prisma.workerProfile.upsert({
    where: { userId: workerUser.id },
    create: {
      id: ids.workerProfile,
      userId: workerUser.id,
      firstName: 'Алексей',
      lastName: 'Исполнителей',
      status: 'ACTIVE',
      hourlyRate: 550,
      skills: ['moving', 'packing'],
      verifiedAt: now,
    },
    update: { status: 'ACTIVE', isBlocked: false, deletedAt: null },
  });
  await Promise.all([
    prisma.workerDistrict.upsert({
      where: {
        workerProfileId_districtId: { workerProfileId: worker.id, districtId: tverskoy.id },
      },
      create: { workerProfileId: worker.id, districtId: tverskoy.id },
      update: {},
    }),
    prisma.workerDistrict.upsert({
      where: { workerProfileId_districtId: { workerProfileId: worker.id, districtId: himki.id } },
      create: { workerProfileId: worker.id, districtId: himki.id },
      update: {},
    }),
    prisma.workerRating.upsert({
      where: { workerProfileId: worker.id },
      create: {
        workerProfileId: worker.id,
        averageRating: 4.9,
        reviewsCount: 12,
        completedOrders: 18,
      },
      update: { averageRating: 4.9, reviewsCount: 12, completedOrders: 18 },
    }),
    prisma.workerAvailability.upsert({
      where: { id: ids.availability },
      create: {
        id: ids.availability,
        workerId: workerUser.id,
        districtId: tverskoy.id,
        startsAt: tomorrow,
        endsAt: shiftEnd,
      },
      update: { startsAt: tomorrow, endsAt: shiftEnd, status: 'AVAILABLE' },
    }),
  ]);
  const promoCode = await prisma.promoCode.upsert({
    where: { code: 'MOSCOW10' },
    create: {
      code: 'MOSCOW10',
      discountType: 'PERCENT',
      discountValue: 10,
      maxDiscount: 1000,
      minOrderAmount: 2000,
      validFrom: now,
    },
    update: { isActive: true, deletedAt: null },
  });
  const order = await prisma.order.upsert({
    where: { id: ids.order },
    create: {
      id: ids.order,
      clientId: client.id,
      locationId: location.id,
      promoCodeId: promoCode.id,
      status: 'CONFIRMED',
      scheduledStartAt: tomorrow,
      durationMinutes: 240,
      workerCount: 1,
      specialConditions: 'Позвонить за 30 минут',
      estimatedPrice: 3800,
      finalPrice: 3420,
      discountAmount: 380,
      priceSnapshot: { basePrice: 1600, workerHourlyRate: 550, durationMinutes: 240 },
    },
    update: { status: 'CONFIRMED', scheduledStartAt: tomorrow, promoCodeId: promoCode.id },
  });
  const assignment = await prisma.orderAssignment.upsert({
    where: { orderId_workerId: { orderId: order.id, workerId: workerUser.id } },
    create: {
      id: ids.assignment,
      orderId: order.id,
      workerId: workerUser.id,
      status: 'ACCEPTED',
      acceptedAt: now,
      earnings: 2200,
    },
    update: { status: 'ACCEPTED', acceptedAt: now, earnings: 2200 },
  });
  await Promise.all([
    prisma.orderItem.upsert({
      where: { orderId_serviceId: { orderId: order.id, serviceId: service.id } },
      create: { orderId: order.id, serviceId: service.id, unitPrice: 3800, totalPrice: 3800 },
      update: { unitPrice: 3800, totalPrice: 3800 },
    }),
    prisma.orderStatusHistory.upsert({
      where: { id: ids.history },
      create: {
        id: ids.history,
        orderId: order.id,
        toStatus: 'CONFIRMED',
        changedById: dispatcherUser.id,
        reason: 'Демо-подтверждение',
      },
      update: { toStatus: 'CONFIRMED' },
    }),
    prisma.payment.upsert({
      where: { idempotencyKey: 'seed-payment-order-1' },
      create: {
        orderId: order.id,
        provider: 'MANUAL',
        amount: 3420,
        idempotencyKey: 'seed-payment-order-1',
      },
      update: { amount: 3420 },
    }),
    prisma.payout.upsert({
      where: { orderAssignmentId: assignment.id },
      create: {
        workerId: workerUser.id,
        orderAssignmentId: assignment.id,
        amount: 2200,
        idempotencyKey: 'seed-payout-assignment-1',
      },
      update: { amount: 2200 },
    }),
    prisma.review.upsert({
      where: { assignmentId: assignment.id },
      create: {
        orderId: order.id,
        assignmentId: assignment.id,
        clientId: client.id,
        workerId: worker.id,
        rating: 5,
        comment: 'Отличная работа',
      },
      update: { rating: 5, status: 'PUBLISHED', deletedAt: null },
    }),
    prisma.notification.upsert({
      where: { idempotencyKey: 'seed-notification-order-1' },
      create: {
        userId: clientUser.id,
        channel: 'TELEGRAM',
        type: 'ORDER_CONFIRMED',
        payload: { orderId: order.id },
        idempotencyKey: 'seed-notification-order-1',
      },
      update: { status: 'PENDING' },
    }),
    prisma.supportTicket.upsert({
      where: { id: ids.ticket },
      create: {
        id: ids.ticket,
        authorId: clientUser.id,
        orderId: order.id,
        assigneeId: dispatcherUser.id,
        subject: 'Демо-обращение',
        message: 'Нужна проверка адреса',
      },
      update: { status: 'OPEN' },
    }),
    prisma.auditLog.upsert({
      where: { id: ids.audit },
      create: {
        id: ids.audit,
        actorUserId: adminUser.id,
        action: 'SEED_CREATED',
        entityType: 'Order',
        entityId: order.id,
        requestId: 'seed-phase-2',
        after: { status: 'CONFIRMED' },
      },
      update: { after: { status: 'CONFIRMED' } },
    }),
    prisma.referral.upsert({
      where: { referredUserId: workerUser.id },
      create: { referrerUserId: clientUser.id, referredUserId: workerUser.id },
      update: { status: 'PENDING' },
    }),
  ]);
  await prisma.systemSetting.upsert({
    where: { key: 'platform_status' },
    create: { key: 'platform_status', value: { value: 'development' } },
    update: { value: { value: 'development' } },
  });
  console.info('Development fixtures seeded successfully');
}

void main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
