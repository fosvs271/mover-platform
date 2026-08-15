import pino, { type LoggerOptions } from 'pino';

export function createLogger(level: string = 'info') {
  const options: LoggerOptions = {
    level,
    redact: ['req.headers.authorization', 'req.headers.cookie', 'password', 'token'],
    base: undefined,
  };
  return pino(options);
}
