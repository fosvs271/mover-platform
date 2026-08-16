import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { RegisterWorkerDto } from './dto/register-worker.dto';
import { UpdateWorkerProfileDto } from './dto/update-worker-profile.dto';
import { WorkersService } from './workers.service';

@Controller('workers')
export class WorkersController {
  constructor(private readonly workersService: WorkersService) {}

  @Get()
  listWorkers() {
    return this.workersService.listWorkers();
  }

  @Get(':id')
  findOne(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.workersService.findOne(id);
  }

  @Post('register')
  registerWorker(@Body() dto: RegisterWorkerDto) {
    return this.workersService.registerWorker(dto);
  }

  @Patch(':id/profile')
  updateProfile(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateWorkerProfileDto,
  ) {
    return this.workersService.updateProfile(id, dto);
  }

  @Get(':id/orders')
  getOrders(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.workersService.getWorkerOrders(id);
  }

  @Post(':id/orders/:orderId/accept')
  acceptOrder(
    @Param('id', new ParseUUIDPipe()) workerId: string,
    @Param('orderId', new ParseUUIDPipe()) orderId: string,
    @Body() dto: { workerId?: string; actorRole?: UserRole; actorUserId?: string },
  ) {
    const finalWorkerId = dto.workerId ?? workerId;
    if (finalWorkerId !== workerId) {
      throw new BadRequestException('Worker id mismatch');
    }

    if (dto.actorRole && dto.actorRole !== UserRole.WORKER) {
      throw new ForbiddenException('Only workers can accept assigned orders');
    }

    return this.workersService.acceptOrder(orderId, finalWorkerId);
  }

  @Post(':id/orders/:orderId/start')
  startOrder(
    @Param('id', new ParseUUIDPipe()) workerId: string,
    @Param('orderId', new ParseUUIDPipe()) orderId: string,
    @Body() dto: { workerId?: string; actorRole?: UserRole; actorUserId?: string },
  ) {
    const finalWorkerId = dto.workerId ?? workerId;
    if (finalWorkerId !== workerId) {
      throw new BadRequestException('Worker id mismatch');
    }

    if (dto.actorRole && dto.actorRole !== UserRole.WORKER) {
      throw new ForbiddenException('Only workers can start assigned orders');
    }

    return this.workersService.startOrder(orderId, finalWorkerId);
  }

  @Post(':id/orders/:orderId/complete')
  completeOrder(
    @Param('id', new ParseUUIDPipe()) workerId: string,
    @Param('orderId', new ParseUUIDPipe()) orderId: string,
    @Body() dto: { workerId?: string; actorRole?: UserRole; actorUserId?: string },
  ) {
    const finalWorkerId = dto.workerId ?? workerId;
    if (finalWorkerId !== workerId) {
      throw new BadRequestException('Worker id mismatch');
    }

    if (dto.actorRole && dto.actorRole !== UserRole.WORKER) {
      throw new ForbiddenException('Only workers can complete assigned orders');
    }

    return this.workersService.completeOrder(orderId, finalWorkerId);
  }
}
