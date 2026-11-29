export interface QueuedIncident {
  id: string;
  type: string;
  description: string;
  severity: number;
  latitude: number;
  longitude: number;
  timestamp: string;
  synced: boolean;
}

class OfflineStorageManager {
  private queue: QueuedIncident[] = [];

  public queueReport(data: {
    type: string;
    description: string;
    severity: number;
    latitude: number;
    longitude: number;
  }): QueuedIncident {
    const item: QueuedIncident = {
      id: `offline-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      type: data.type,
      description: data.description,
      severity: data.severity,
      latitude: data.latitude,
      longitude: data.longitude,
      timestamp: new Date().toISOString(),
      synced: false,
    };

    this.queue.push(item);
    return item;
  }

  public getQueue(): QueuedIncident[] {
    return this.queue;
  }

  public markSynced(id: string): void {
    this.queue = this.queue.filter((q) => q.id !== id);
  }

  /**
   * Attempts to sync all queued reports when connection is restored
   */
  public async syncPendingQueue(
    submitFn: (item: QueuedIncident) => Promise<any>
  ): Promise<{ syncedCount: number; failedCount: number }> {
    let syncedCount = 0;
    let failedCount = 0;
    const remaining: QueuedIncident[] = [];

    for (const item of this.queue) {
      try {
        await submitFn(item);
        syncedCount++;
      } catch {
        remaining.push(item);
        failedCount++;
      }
    }
    this.queue = remaining;
    return { syncedCount, failedCount };
  }

  /**
   * Generates standardized Emergency SMS fallback string
   * Format: AEGIS SOS [TYPE] [SEV] [LAT,LNG] [DESC]
   */
  public generateSmsFallback(data: {
    type: string;
    severity: number;
    latitude: number;
    longitude: number;
    description: string;
  }): { recipient: string; body: string } {
    const body = `AEGIS SOS | ${data.type} | SEV:${data.severity} | LOC:${data.latitude.toFixed(4)},${data.longitude.toFixed(4)} | ${data.description.slice(0, 80)}`;
    return {
      recipient: '112',
      body,
    };
  }
}

export const offlineStorage = new OfflineStorageManager();

