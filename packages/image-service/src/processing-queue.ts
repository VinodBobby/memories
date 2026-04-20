type Task<T> = {
  fn: () => Promise<T>;
  resolve: (value: T) => void;
  reject: (reason: unknown) => void;
};

export class ProcessingQueue {
  private active = 0;
  private queue: Task<unknown>[] = [];

  constructor(
    private readonly maxConcurrent: number,
    private readonly name: string
  ) {}

  async enqueue<T>(fn: () => Promise<T>): Promise<T> {
    if (this.active < this.maxConcurrent) {
      this.active++;
      try {
        return await fn();
      } finally {
        this.active--;
        this.drain();
      }
    }

    return new Promise<T>((resolve, reject) => {
      this.queue.push({ fn, resolve, reject } as Task<unknown>);
    });
  }

  private drain() {
    while (this.active < this.maxConcurrent && this.queue.length > 0) {
      const task = this.queue.shift()!;
      this.active++;
      task
        .fn()
        .then(task.resolve)
        .catch(task.reject)
        .finally(() => {
          this.active--;
          this.drain();
        });
    }
  }

  getStats() {
    return {
      name: this.name,
      active: this.active,
      queued: this.queue.length,
      maxConcurrent: this.maxConcurrent,
    };
  }
}
