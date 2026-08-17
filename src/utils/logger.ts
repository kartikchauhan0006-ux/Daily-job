import { format } from 'node:util';

type LogLevel = 'INFO' | 'WARN' | 'ERROR' | 'DEBUG';

function log(level: LogLevel, message: string, ...args: unknown[]): void {
  const prefix = `[${level}]`;
  const text = args.length > 0 ? format(message, ...args) : message;
  if (level === 'ERROR') {
    console.error(prefix, text);
  } else if (level === 'WARN') {
    console.warn(prefix, text);
  } else if (level === 'DEBUG') {
    if (process.env['DEBUG'] === 'true') {
      console.log(prefix, text);
    }
  } else {
    console.log(prefix, text);
  }
}

export const logger = {
  info: (msg: string, ...args: unknown[]) => log('INFO', msg, ...args),
  warn: (msg: string, ...args: unknown[]) => log('WARN', msg, ...args),
  error: (msg: string, ...args: unknown[]) => log('ERROR', msg, ...args),
  debug: (msg: string, ...args: unknown[]) => log('DEBUG', msg, ...args),
};
