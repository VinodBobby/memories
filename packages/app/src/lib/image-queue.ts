type QueueEntry = {
  id: string;
  priority: number;
  resolve: () => void;
};

class ImageRequestQueue {
  private maxConcurrent: number;
  private active = 0;
  private queue: QueueEntry[] = [];
  private cancelled = new Set<string>();

  constructor(maxConcurrent = 6) {
    this.maxConcurrent = maxConcurrent;
  }

  enqueue(id: string, priority = 0): Promise<void> {
    this.cancelled.delete(id);

    if (this.active < this.maxConcurrent) {
      this.active++;
      return Promise.resolve();
    }

    return new Promise<void>((resolve) => {
      this.queue.push({ id, priority, resolve });
      this.queue.sort((a, b) => b.priority - a.priority);
    });
  }

  release(id: string): void {
    this.active = Math.max(0, this.active - 1);
    this.flush();
  }

  cancel(id: string): void {
    this.cancelled.add(id);
    const idx = this.queue.findIndex((e) => e.id === id);
    if (idx !== -1) {
      this.queue.splice(idx, 1);
    }
  }

  private flush(): void {
    while (this.queue.length > 0 && this.active < this.maxConcurrent) {
      const next = this.queue.shift();
      if (!next) break;
      if (this.cancelled.has(next.id)) {
        this.cancelled.delete(next.id);
        continue;
      }
      this.active++;
      next.resolve();
    }
  }
}

export const imageQueue = new ImageRequestQueue(6);
