type QueueEntry = {
  id: string;
  priority: number;
  resolve: () => void;
};

const SLOT_TIMEOUT_MS = 30_000;

class ImageRequestQueue {
  private maxConcurrent: number;
  private active = 0;
  private queue: QueueEntry[] = [];
  private held = new Set<string>();
  private timers = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(maxConcurrent = 6) {
    this.maxConcurrent = maxConcurrent;
  }

  enqueue(id: string, priority = 0): Promise<void> {
    if (this.held.has(id)) {
      return Promise.resolve();
    }

    if (this.active < this.maxConcurrent) {
      this.active++;
      this.held.add(id);
      this.startTimeout(id);
      return Promise.resolve();
    }

    return new Promise<void>((resolve) => {
      this.queue.push({ id, priority, resolve });
      this.queue.sort((a, b) => b.priority - a.priority);
    });
  }

  release(id: string): void {
    if (!this.held.has(id)) return;
    this.held.delete(id);
    this.clearTimeout(id);
    this.active = Math.max(0, this.active - 1);
    this.flush();
  }

  cancel(id: string): void {
    const idx = this.queue.findIndex((e) => e.id === id);
    if (idx !== -1) {
      this.queue.splice(idx, 1);
      return;
    }
    if (this.held.has(id)) {
      this.release(id);
    }
  }

  private startTimeout(id: string): void {
    this.timers.set(
      id,
      setTimeout(() => {
        this.release(id);
      }, SLOT_TIMEOUT_MS)
    );
  }

  private clearTimeout(id: string): void {
    const timer = this.timers.get(id);
    if (timer) {
      clearTimeout(timer);
      this.timers.delete(id);
    }
  }

  private flush(): void {
    while (this.queue.length > 0 && this.active < this.maxConcurrent) {
      const next = this.queue.shift();
      if (!next) break;
      this.active++;
      this.held.add(next.id);
      this.startTimeout(next.id);
      next.resolve();
    }
  }
}

export const imageQueue = new ImageRequestQueue(6);
