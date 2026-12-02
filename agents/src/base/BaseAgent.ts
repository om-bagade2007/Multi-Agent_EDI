import {
  AgentRole,
  MessageEnvelope,
  AgentEventType,
  AgentEventTypeEnum,
  AgentLog,
  AgentHeartbeatPayload,
} from '@emergency/shared';

export interface AgentBusSubscribeOptions {
  consumerGroup?: string;
  localOnly?: boolean;
}

export type AgentBusPublisher = (envelope: MessageEnvelope<any>) => Promise<void>;
export type AgentBusSubscriber = (
  eventType: string,
  handler: (envelope: MessageEnvelope<any>) => void,
  options?: AgentBusSubscribeOptions
) => void;

export abstract class BaseAgent {
  public readonly role: AgentRole;
  protected isRunning = false;
  protected isPaused = false;
  protected publishToBus: AgentBusPublisher;
  protected subscribeToBus: AgentBusSubscriber;
  protected heartbeatIntervalMs: number;
  private heartbeatTimer?: NodeJS.Timeout;
  protected startTime: number = Date.now();
  protected activeIncidentsCount = 0;
  protected allocatedResourcesCount = 0;

  constructor(
    role: AgentRole,
    publishToBus: AgentBusPublisher,
    subscribeToBus: AgentBusSubscriber,
    heartbeatIntervalMs = 15000
  ) {
    this.role = role;
    this.publishToBus = publishToBus;
    this.subscribeToBus = subscribeToBus;
    this.heartbeatIntervalMs = heartbeatIntervalMs;
  }

  public async start(): Promise<void> {
    if (this.isRunning) return;
    this.isRunning = true;
    this.startTime = Date.now();
    this.registerEventSubscriptions();
    this.startHeartbeat();
    console.log(`[Agent:${this.role}] Initialized and actively listening for events.`);
  }

  public async stop(): Promise<void> {
    this.isRunning = false;
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
    }
    console.log(`[Agent:${this.role}] Stopped.`);
  }

  /**
   * Subclasses implement their specific event subscriptions here
   */
  protected abstract registerEventSubscriptions(): void;

  /**
   * Helper to construct and broadcast a standardized envelope
   */
  protected async emitEvent<T = any>(
    eventType: AgentEventTypeEnum,
    recipient: AgentRole | 'BROADCAST',
    correlationId: string,
    priority: 1 | 2 | 3 | 4 | 5,
    payload: T
  ): Promise<void> {
    const envelope: MessageEnvelope<T> = {
      messageId: `msg-${this.role.toLowerCase()}-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      correlationId,
      timestamp: new Date().toISOString(),
      sender: this.role,
      recipient,
      eventType,
      priority,
      payload,
    };

    await this.publishToBus(envelope);
  }

  /**
   * Generates a traceable Agent Decision Log entry
   */
  protected createLogEntry(
    summary: string,
    reason: string,
    incidentId?: string,
    inputPayload?: Record<string, unknown>,
    outputPayload?: Record<string, unknown>,
    conflictResolved = false
  ): AgentLog {
    return {
      id: `log-${this.role.toLowerCase()}-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      incidentId,
      agentRole: this.role,
      eventType: 'DECISION_LOG',
      summary,
      decisionReason: reason,
      inputPayload,
      outputPayload,
      executionDurationMs: 0,
      conflictResolved,
      timestamp: new Date().toISOString(),
    };
  }

  private startHeartbeat(): void {
    this.heartbeatTimer = setInterval(async () => {
      if (!this.isRunning) return;
      const heartbeatPayload: AgentHeartbeatPayload = {
        agentRole: this.role,
        status: 'HEALTHY',
        activeIncidentCount: this.activeIncidentsCount,
        allocatedResourcesCount: this.allocatedResourcesCount,
        uptimeSeconds: Math.floor((Date.now() - this.startTime) / 1000),
        memoryUsageMb: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
        timestamp: new Date().toISOString(),
      };

      await this.emitEvent(
        AgentEventType.AGENT_HEARTBEAT,
        'BROADCAST',
        'system-heartbeat',
        1,
        heartbeatPayload
      );
    }, this.heartbeatIntervalMs);
  }

  public pause(): void {
    this.isPaused = true;
    console.log(`[Agent:${this.role}] PAUSED by Admin control.`);
  }

  public resume(): void {
    this.isPaused = false;
    console.log(`[Agent:${this.role}] RESUMED by Admin control.`);
  }

  public isAgentPaused(): boolean {
    return this.isPaused;
  }

  public getStatus() {
    return {
      role: this.role,
      isRunning: this.isRunning,
      isPaused: this.isPaused,
      uptimeSeconds: Math.floor((Date.now() - this.startTime) / 1000),
      activeIncidents: this.activeIncidentsCount,
      allocatedResources: this.allocatedResourcesCount,
    };
  }
}

