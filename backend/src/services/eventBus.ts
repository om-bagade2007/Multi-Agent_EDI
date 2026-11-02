import { EventEmitter } from 'events';
import { MessageEnvelope, AgentEventTypeEnum } from '@emergency/shared';

export type EventHandler<T = any> = (envelope: MessageEnvelope<T>) => Promise<void> | void;

export class InterAgentEventBus {
  private static instance: InterAgentEventBus;
  private emitter: EventEmitter;
  private messageLog: MessageEnvelope[] = [];
  private maxHistory = 1000;

  private constructor() {
    this.emitter = new EventEmitter();
    // Allow unlimited listeners for multi-agent dynamic subscriptions
    this.emitter.setMaxListeners(100);
  }

  public static getInstance(): InterAgentEventBus {
    if (!InterAgentEventBus.instance) {
      InterAgentEventBus.instance = new InterAgentEventBus();
    }
    return InterAgentEventBus.instance;
  }

  /**
   * Publish an envelope to the bus
   */
  public async publish<T = any>(envelope: MessageEnvelope<T>): Promise<void> {
    // Record in history buffer for replay & audit
    this.messageLog.push(envelope);
    if (this.messageLog.length > this.maxHistory) {
      this.messageLog.shift();
    }

    // Emit by exact event type
    this.emitter.emit(envelope.eventType, envelope);

    // Emit by recipient (for directed messages)
    if (envelope.recipient) {
      this.emitter.emit(`to:${envelope.recipient}`, envelope);
    }

    // Emit to wildcard catch-all (used by WebSocket streamer & admin monitor)
    this.emitter.emit('*', envelope);
  }

  /**
   * Subscribe to a specific event type
   */
  public subscribe<T = any>(eventType: AgentEventTypeEnum | string, handler: EventHandler<T>): void {
    this.emitter.on(eventType, handler);
  }

  /**
   * Subscribe to messages addressed specifically to an agent recipient
   */
  public subscribeRecipient<T = any>(recipient: string, handler: EventHandler<T>): void {
    this.emitter.on(`to:${recipient}`, handler);
  }

  /**
   * Unsubscribe handler
   */
  public unsubscribe(eventType: string, handler: EventHandler): void {
    this.emitter.off(eventType, handler);
  }

  /**
   * Get recent message history
   */
  public getHistory(limit = 100): MessageEnvelope[] {
    return this.messageLog.slice(-limit);
  }
}

export const eventBus = InterAgentEventBus.getInstance();

