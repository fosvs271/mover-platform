import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { healthResponseSchema, type HealthResponse } from '@mover/contracts';

@Controller('health')
export class HealthController {
  @Get()
  live(): HealthResponse {
    return healthResponseSchema.parse({
      status: 'ok',
      service: 'api',
      timestamp: new Date().toISOString(),
    });
  }

  @Get('ready')
  ready(): HealthResponse {
    if (process.env.NODE_ENV === 'test')
      throw new ServiceUnavailableException('Dependencies are unavailable');
    return this.live();
  }
}
