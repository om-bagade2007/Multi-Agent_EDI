import { Server as HttpServer } from 'http';
import { Server as SocketIOServer, Socket } from 'socket.io';
import { eventBus } from './eventBus.js';
import { authService, AuthTokenPayload } from './authService.js';
import { MessageEnvelope } from '@emergency/shared';

export class SocketService {
  private io: SocketIOServer | null = null;

  public init(httpServer: HttpServer, corsOrigins: string[]): SocketIOServer {
    this.io = new SocketIOServer(httpServer, {
      cors: {
        origin: corsOrigins,
        methods: ['GET', 'POST'],
        credentials: true,
      },
    });

    // Authentication handshake middleware
    this.io.use((socket: Socket, next) => {
      try {
        const token =
          socket.handshake.auth?.token ||
          (socket.handshake.headers.authorization?.startsWith('Bearer ')
            ? socket.handshake.headers.authorization.substring(7).trim()
            : null) ||
          authService.parseCookies(socket.handshake.headers.cookie)?.accessToken;

        if (token) {
          const user = authService.verifyAccessToken(token);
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
        if (socket.data.user.role !== 'ADMIN' && socket.data.user.role !== role) {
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

    // Bridge all inter-agent messages to connected WebSocket clients
    eventBus.subscribe('*', (envelope: MessageEnvelope) => {
      if (!this.io) return;

      // Broadcast globally
      this.io.emit('agent_event', envelope);
      this.io.emit(envelope.eventType, envelope);

      // Targeted broadcast if related to a specific incident
      if (envelope.correlationId) {
        this.io.to(`incident:${envelope.correlationId}`).emit('incident_update', envelope);
      }
    });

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
}

export const socketService = new SocketService();

