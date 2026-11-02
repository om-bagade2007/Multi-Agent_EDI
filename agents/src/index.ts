import { BaseAgent, AgentBusPublisher, AgentBusSubscriber } from './base/BaseAgent.js';
import { MasterCoordinatorAgent } from './master/MasterCoordinatorAgent.js';
import { HospitalAgent } from './hospital/HospitalAgent.js';
import { PoliceAgent } from './police/PoliceAgent.js';
import { FireAgent } from './fire/FireAgent.js';
import { DisasterAgent } from './disaster/DisasterAgent.js';
import { AgentRole } from '@emergency/shared';

export * from './base/BaseAgent.js';
export * from './master/MasterCoordinatorAgent.js';
export * from './hospital/HospitalAgent.js';
export * from './police/PoliceAgent.js';
export * from './fire/FireAgent.js';
export * from './disaster/DisasterAgent.js';

export class AgentClusterManager {
  private agents: Map<AgentRole, BaseAgent> = new Map();

  constructor(publisher: AgentBusPublisher, subscriber: AgentBusSubscriber) {
    this.agents.set('MASTER', new MasterCoordinatorAgent(publisher, subscriber));
    this.agents.set('HOSPITAL', new HospitalAgent(publisher, subscriber));
    this.agents.set('POLICE', new PoliceAgent(publisher, subscriber));
    this.agents.set('FIRE', new FireAgent(publisher, subscriber));
    this.agents.set('DISASTER', new DisasterAgent(publisher, subscriber));
  }

  public async startAll(): Promise<void> {
    console.log('[Cluster Manager] Booting all 5 emergency coordination agents...');
    for (const [role, agent] of this.agents.entries()) {
      await agent.start();
    }
    console.log('[Cluster Manager] All 5 agents are active and synchronized.');
  }

  public async stopAll(): Promise<void> {
    for (const [role, agent] of this.agents.entries()) {
      await agent.stop();
    }
    console.log('[Cluster Manager] All agents stopped.');
  }

  public getAgent(role: AgentRole): BaseAgent | undefined {
    return this.agents.get(role);
  }

  public getClusterStatus() {
    const statuses: Record<string, any> = {};
    for (const [role, agent] of this.agents.entries()) {
      statuses[role] = agent.getStatus();
    }
    return statuses;
  }
}

