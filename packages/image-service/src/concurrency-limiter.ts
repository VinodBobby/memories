import type { Request, Response, NextFunction } from 'express';

interface LimiterOptions {
  maxConcurrent: number;
  maxQueued: number;
  queueTimeoutMs: number;
}

type Waiter = {
  resolve: () => void;
  timer: ReturnType<typeof setTimeout>;
};

export function createConcurrencyLimiter(opts: LimiterOptions) {
  let active = 0;
  const queue: Waiter[] = [];

  function release() {
    active = Math.max(0, active - 1);
    const next = queue.shift();
    if (next) {
      clearTimeout(next.timer);
      active++;
      next.resolve();
    }
  }

  function getStats() {
    return { active, queued: queue.length, maxConcurrent: opts.maxConcurrent, maxQueued: opts.maxQueued };
  }

  function middleware(req: Request, res: Response, next: NextFunction) {
    if (active < opts.maxConcurrent) {
      active++;
      res.on('close', release);
      return next();
    }

    if (queue.length >= opts.maxQueued) {
      res.setHeader('Retry-After', '2');
      return res.status(503).json({
        error: 'Service busy',
        ...getStats(),
      });
    }

    const timer = setTimeout(() => {
      const idx = queue.indexOf(waiter);
      if (idx !== -1) queue.splice(idx, 1);
      res.setHeader('Retry-After', '2');
      res.status(503).json({
        error: 'Request timed out in queue',
        ...getStats(),
      });
    }, opts.queueTimeoutMs);

    const waiter: Waiter = {
      resolve: () => {
        res.on('close', release);
        next();
      },
      timer,
    };

    queue.push(waiter);
  }

  return { middleware, getStats };
}
