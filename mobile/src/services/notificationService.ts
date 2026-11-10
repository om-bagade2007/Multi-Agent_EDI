export interface PushNotificationMessage {
  id: string;
  title: string;
  body: string;
  incidentId?: string;
  timestamp: string;
  priority: 'HIGH' | 'MAX' | 'NORMAL';
}

class NotificationService {
  private listeners: ((notification: PushNotificationMessage) => void)[] = [];
  private history: PushNotificationMessage[] = [];

  public notify(title: string, body: string, incidentId?: string, priority: 'HIGH' | 'MAX' | 'NORMAL' = 'HIGH') {
    const msg: PushNotificationMessage = {
      id: `notif-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      title,
      body,
      incidentId,
      timestamp: new Date().toISOString(),
      priority,
    };

    this.history.unshift(msg);
    if (this.history.length > 20) {
      this.history.pop();
    }

    this.listeners.forEach((listener) => listener(msg));
    return msg;
  }

  public subscribe(listener: (notification: PushNotificationMessage) => void) {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  public getRecent(): PushNotificationMessage[] {
    return this.history;
  }
}

export const notificationService = new NotificationService();

