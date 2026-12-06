import { Server as HttpServer } from 'http';
import { Server as SocketIOServer, Socket } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import { Redis } from 'ioredis';
import { eventBus } from './eventBus.js';
import { authService, AuthTokenPayload } from './authService.js';
import { config, isOriginAllowed } from '../config/index.js';
import { MessageEnvelope } from '@emergency/shared';

export class SocketService {
  private io: SocketIOServer | null = null;
  private redisPubClient: Redis | null = null;
  private redisSubClient: Redis | null = null;
  private busListenerBound = false;

  public async init(httpServer: HttpServer, corsOrigins: string[]): Promise<SocketIOServer> {
    this.io = new SocketIOServer(httpServer, {
      cors: {
        origin: (origin, callback) => {
          callback(null, !origin || isOriginAllowed(origin));
        },
        methods: ['GET', 'POST'],
        credentials: true,
      },
    });

    if (config.eventBus.type === 'redis') {
      const redisOptions = {
        lazyConnect: true,
        maxRetriesPerRequest: null as null,
      };
      this.redisPubClient = new Redis(config.eventBus.redisUrl, redisOptions);
      this.redisSubClient = new Redis(config.eventBus.redisUrl, redisOptions);

      this.redisPubClient.on('error', (err) => {
        console.error('[WebSocket:RedisAdapterPub] Error:', err.message);
      });
      this.redisSubClient.on('error', (err) => {
        console.error('[WebSocket:RedisAdapterSub] Error:', err.message);
      });

      await Promise.all([this.redisPubClient.connect(), this.redisSubClient.connect()]);
      this.io.adapter(createAdapter(this.redisPubClient, this.redisSubClient));
      console.log('[WebSocket] Attached @socket.io/redis-adapter for multi-instance fanout.');
    }

    // Authentication handshake middleware
    this.io.use(async (socket: Socket, next) => {
      try {
        const token =
          socket.handshake.auth?.token ||
          (socket.handshake.headers.authorization?.startsWith('Bearer ')
            ? socket.handshake.headers.authorization.substring(7).trim()
            : null) ||
          authService.parseCookies(socket.handshake.headers.cookie)?.accessToken;

        if (token) {
          const user = await authService.verifyAccessToken(token);
          if (!user) {
            return next(new Error('Authentication error: Invalid or expired token'));
          }
          socket.data.user = user;
        }
        next();
      } catch (err: any) {
        next(new Error(`Authentication error: ${err.message}`));
      }
    });

    this.io.on('connection', (socket: Socket) => {
      const user: AuthTokenPayload | undefined = socket.data.user;
      console.log(`[WebSocket] Client connected: ${socket.id} (User: ${user?.email || 'Anonymous/Citizen'})`);

      // Client joins room by role or incident (e.g. citizen tracking specific incident)
      socket.on('join_incident', (incidentId: string) => {
        socket.join(`incident:${incidentId}`);
        console.log(`[WebSocket] Client ${socket.id} joined incident:${incidentId}`);
      });

      socket.on('join_role_channel', (role: string) => {
        if (!socket.data.user) {
          socket.emit('auth_error', { message: 'Authentication required to subscribe to role channel' });
          return;
        }
        if (
          socket.data.user.role !== 'ADMIN' &&
          socket.data.user.role !== 'MASTER_ADMIN' &&
          socket.data.user.role !== role
        ) {
          socket.emit('auth_error', { message: `Forbidden: Cannot subscribe to ${role} channel` });
          return;
        }
        socket.join(`role:${role}`);
        console.log(`[WebSocket] Client ${socket.id} (${socket.data.user.email}) joined role:${role}`);
      });

      socket.on('disconnect', () => {
        console.log(`[WebSocket] Client disconnected: ${socket.id}`);
      });
    });

    // Bridge inter-agent messages to connected WebSocket clients (localOnly prevents duplicate emits when Redis adapter distributes)
    if (!this.busListenerBound) {
      this.busListenerBound = true;
      eventBus.subscribe(
        '*',
        (envelope: MessageEnvelope) => {
          if (!this.io) return;

          // Broadcast globally (replicated across instances via @socket.io/redis-adapter)
          this.io.emit('agent_event', envelope);
          this.io.emit(envelope.eventType, envelope);

          // Targeted broadcast if related to a specific incident
          if (envelope.correlationId) {
            this.io.to(`incident:${envelope.correlationId}`).emit('incident_update', envelope);
          }
        },
        { localOnly: true }
      );
    }

    return this.io;
  }

  public getIO(): SocketIOServer {
    if (!this.io) {
      throw new Error('[WebSocket] Socket.IO server has not been initialized');
    }
    return this.io;
  }

  public broadcast(event: string, data: any): void {
    if (this.io) {
      this.io.emit(event, data);
    }
  }

  public async close(): Promise<void> {
    if (this.io) {
      await new Promise<void>((resolve) => {
        this.io!.close(() => resolve());
      });
      this.io = null;
    }
    if (this.redisSubClient) {
      await this.redisSubClient.quit().catch(() => undefined);
      this.redisSubClient = null;
    }
    if (this.redisPubClient) {
      await this.redisPubClient.quit().catch(() => undefined);
      this.redisPubClient = null;
    }
  }
}

export const socketService = new SocketService();
