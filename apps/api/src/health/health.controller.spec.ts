import { Test } from '@nestjs/testing';
import { HealthController } from './health.controller';

describe('HealthController', () => {
  it('returns a valid liveness payload', async () => {
    const module = await Test.createTestingModule({ controllers: [HealthController] }).compile();
    const body = module.get(HealthController).live();
    expect(body.status).toBe('ok');
    expect(body.service).toBe('api');
  });
});
