import crypto from 'crypto';
import { EventEmitter } from 'events';
import { Redis } from 'ioredis';
import { MessageEnvelope, AgentEventTypeEnum } from '@emergency/shared';
import { config } from '../config/index.js';

export type EventHandler<T = any> = (envelope: MessageEnvelope<T>) => Promise<void> | void;

export interface SubscribeOptions {
  /**
   * Optional competing-consumer group name.
   * When EVENT_BUS_TYPE=redis, only one instance per consumerGroup executes each messageId.
   */
  consumerGroup?: string;
  /**
   * When true in Redis mode, only invoke this listener on the instance that published the event
   * (useful when another layer such as @socket.io/redis-adapter handles cluster fan-out).
   */
  localOnly?: boolean;
}

interface RegisteredHandler {
  original: EventHandler;
  wrapped: EventHandler;
}

interface RedisBusWireMessage {
  originInstanceId: string;
  envelope: MessageEnvelope;
}

export class InterAgentEventBus {
  private static instance: InterAgentEventBus;
  private emitter: EventEmitter;
  private messageLog: MessageEnvelope[] = [];
  private maxHistory = 1000;
  private readonly instanceId = crypto.randomUUID();
  private readonly mode: 'in-memory' | 'redis';
  private readonly channelPrefix: string;
  private readonly busChannel: string;
  private readonly historyKey: string;

  private pubClient: Redis | null = null;
  private subClient: Redis | null = null;
  private connectPromise: Promise<void> | null = null;
  private isRedisReady = false;
  private handlerMap: Map<string, RegisteredHandler[]> = new Map();

  private constructor() {
    this.emitter = new EventEmitter();
    // Allow unlimited listeners for multi-agent dynamic subscriptions
    this.emitter.setMaxListeners(100);
    this.mode = config.eventBus.type === 'redis' ? 'redis' : 'in-memory';
    this.channelPrefix = config.eventBus.channelPrefix || 'aegis';
    this.busChannel = `${this.channelPrefix}:events`;
    this.historyKey = `${this.channelPrefix}:history`;
  }

  public static getInstance(): InterAgentEventBus {
    if (!InterAgentEventBus.instance) {
      InterAgentEventBus.instance = new InterAgentEventBus();
    }
    return InterAgentEventBus.instance;
  }

  public getMode(): 'in-memory' | 'redis' {
    return this.mode;
  }

  public isReady(): boolean {
    return this.mode === 'in-memory' ? true : this.isRedisReady;
  }

  public getInstanceId(): string {
    return this.instanceId;
  }

  public async ensureConnected(): Promise<void> {
    if (this.mode !== 'redis') return;
    if (this.isRedisReady && this.pubClient && this.subClient) return;
    if (this.connectPromise) return this.connectPromise;

    this.connectPromise = (async () => {
      const redisOptions = {
        lazyConnect: true,
        maxRetriesPerRequest: null as null,
        enableReadyCheck: true,
      };

      const pub = new Redis(config.eventBus.redisUrl, redisOptions);
      const sub = new Redis(config.eventBus.redisUrl, redisOptions);

      pub.on('error', (err) => {
        console.error('[EventBus:RedisPub] Connection error:', err.message);
      });
      sub.on('error', (err) => {
        console.error('[EventBus:RedisSub] Connection error:', err.message);
      });

      sub.on('message', (channel: string, rawMessage: string) => {
        if (channel !== this.busChannel) return;
        try {
          const parsed = JSON.parse(rawMessage) as RedisBusWireMessage;
          if (!parsed?.envelope) return;
          this.dispatchEnvelope(parsed.envelope, parsed.originInstanceId);
        } catch (err: any) {
          console.error('[EventBus:RedisSub] Failed to parse message:', err.message);
        }
      });

      await pub.connect();
      await sub.connect();
      await sub.subscribe(this.busChannel);

      this.pubClient = pub;
      this.subClient = sub;
      this.isRedisReady = true;
      console.log(`[EventBus] Connected to Redis cluster bus (channel: ${this.busChannel}).`);
    })();

    try {
      await this.connectPromise;
    } catch (err) {
      this.connectPromise = null;
      throw err;
    }
  }

  private dispatchEnvelope(envelope: MessageEnvelope, originInstanceId: string): void {
    const contextEnvelope = envelope as MessageEnvelope & { __originInstanceId?: string };
    Object.defineProperty(contextEnvelope, '__originInstanceId', {
      value: originInstanceId,
      enumerable: false,
      configurable: true,
    });

    this.emitter.emit(envelope.eventType, contextEnvelope);

    if (envelope.recipient) {
      this.emitter.emit(`to:${envelope.recipient}`, contextEnvelope);
    }

    this.emitter.emit('*', contextEnvelope);
  }

  private async tryClaimCompetingExecution(consumerGroup: string, messageId: string): Promise<boolean> {
    if (this.mode !== 'redis' || !this.pubClient || !this.isRedisReady) {
      return true;
    }
    try {
      const claimKey = `${this.channelPrefix}:claim:${consumerGroup}:${messageId}`;
      const result = await this.pubClient.set(claimKey, this.instanceId, 'EX', 120, 'NX');
      return result === 'OK';
    } catch (err: any) {
      console.error(`[EventBus] Redis claim error for ${consumerGroup}:`, err.message);
      return false;
    }
  }

  /**
   * Publish an envelope to the bus
   */
  public async publish<T = any>(envelope: MessageEnvelope<T>): Promise<void> {
    // Record in local history buffer
    this.messageLog.push(envelope);
    if (this.messageLog.length > this.maxHistory) {
      this.messageLog.shift();
    }

    if (this.mode === 'redis') {
      await this.ensureConnected();
      const wire: RedisBusWireMessage = {
        originInstanceId: this.instanceId,
        envelope,
      };
      const serialized = JSON.stringify(wire);
      await this.pubClient!.pipeline()
        .lpush(this.historyKey, JSON.stringify(envelope))
        .ltrim(this.historyKey, 0, this.maxHistory - 1)
        .publish(this.busChannel, serialized)
        .exec();
      return;
    }

    this.dispatchEnvelope(envelope, this.instanceId);
  }

  /**
   * Subscribe to a specific event type
   */
  public subscribe<T = any>(
    eventType: AgentEventTypeEnum | string,
    handler: EventHandler<T>,
    options?: SubscribeOptions
  ): void {
    const wrapped: EventHandler<T> = async (envelope: MessageEnvelope<T>) => {
      const origin = (envelope as any).__originInstanceId as string | undefined;

      if (this.mode === 'redis') {
        if (options?.localOnly && origin && origin !== this.instanceId) {
          return;
        }
        if (options?.consumerGroup) {
          const won = await this.tryClaimCompetingExecution(options.consumerGroup, envelope.messageId);
          if (!won) return;
        }
      }

      return handler(envelope);
    };

    const existing = this.handlerMap.get(eventType) || [];
    existing.push({ original: handler as EventHandler, wrapped: wrapped as EventHandler });
    this.handlerMap.set(eventType, existing);
    this.emitter.on(eventType, wrapped);
  }

  /**
   * Subscribe to messages addressed specifically to an agent recipient
   */
  public subscribeRecipient<T = any>(
    recipient: string,
    handler: EventHandler<T>,
    options?: SubscribeOptions
  ): void {
    this.subscribe(`to:${recipient}`, handler, options);
  }

  /**
   * Unsubscribe handler
   */
  public unsubscribe(eventType: string, handler: EventHandler): void {
    const entries = this.handlerMap.get(eventType);
    if (entries) {
      const match = entries.find((e) => e.original === handler);
      if (match) {
        this.emitter.off(eventType, match.wrapped);
        this.handlerMap.set(
          eventType,
          entries.filter((e) => e !== match)
        );
        return;
      }
    }
    this.emitter.off(eventType, handler);
  }

  /**
   * Get recent message history (local buffer)
   */
  public getHistory(limit = 100): MessageEnvelope[] {
    return this.messageLog.slice(-limit);
  }

  /**
   * Get recent message history across the cluster when using Redis
   */
  public async getHistoryAsync(limit = 100): Promise<MessageEnvelope[]> {
    if (this.mode === 'redis') {
      await this.ensureConnected();
      const rawItems = await this.pubClient!.lrange(this.historyKey, 0, Math.max(0, limit - 1));
      return rawItems
        .map((item) => {
          try {
            return JSON.parse(item) as MessageEnvelope;
          } catch {
            return null;
          }
        })
        .filter((x): x is MessageEnvelope => Boolean(x))
        .reverse();
    }
    return this.getHistory(limit);
  }

  public async close(): Promise<void> {
    this.isRedisReady = false;
    this.connectPromise = null;
    if (this.subClient) {
      await this.subClient.quit().catch(() => undefined);
      this.subClient = null;
    }
    if (this.pubClient) {
      await this.pubClient.quit().catch(() => undefined);
      this.pubClient = null;
    }
  }
}

export const eventBus = InterAgentEventBus.getInstance();
