import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { createServer } from 'http';
import { Server as SocketIO } from 'socket.io';
import helmet from 'helmet';
import compression from 'compression';
import rateLimit from 'express-rate-limit';

import { pool, initializeDatabase } from './config/database.js';
import chatRoutes from './routes/chat.js';
import documentRoutes from './routes/documents.js';
import adminRoutes from './routes/admin.js';
import authRoutes from './routes/auth.js';
import { authenticateToken } from './middleware/auth.js';
import { errorHandler } from './middleware/errorHandler.js';

dotenv.config();

const app = express();
const httpServer = createServer(app);
const io = new SocketIO(httpServer, {
  cors: {
    origin: process.env.CLIENT_URL || 'http://localhost:5173',
    methods: ['GET', 'POST']
  }
});

const PORT = process.env.PORT || 3000;

// Middleware
app.use(helmet());
app.use(compression());
app.use(cors({
  origin: process.env.CLIENT_URL || 'http://localhost:5173',
  credentials: true
}));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // Limit each IP to 100 requests per windowMs
  message: 'Too many requests from this IP, please try again later.'
});

app.use('/api/', limiter);

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/chat', authenticateToken, chatRoutes);
app.use('/api/documents', authenticateToken, documentRoutes);
app.use('/api/admin', authenticateToken, adminRoutes);

// Serve uploaded files in development
if (process.env.NODE_ENV === 'development') {
  app.use('/uploads', express.static('uploads'));
}

// WebSocket connection for real-time chat
io.on('connection', (socket) => {
  console.log(`🔌 Client connected: ${socket.id}`);

  socket.on('chat_message', async (data) => {
    try {
      const { conversation_id, content, attachments } = data;
      const userId = socket.handshake.auth.userId;

      // Import RAG engine
      const { default: queryRAG } = await import('./services/ragEngine.js');

      // Emit thinking phases
      socket.emit('thinking_phase', { phase: 'searching' });

      // Process query
      const result = await queryRAG(content, {
        conversationId: conversation_id,
        userId,
        documentIds: attachments || []
      });

      socket.emit('thinking_phase', { phase: 'reasoning' });

      // Stream response in chunks
      const chunks = result.answer.match(/.{1,50}/g) || [];
      for (const chunk of chunks) {
        socket.emit('message_chunk', { chunk });
        await new Promise(resolve => setTimeout(resolve, 50));
      }

      // Send complete message
      socket.emit('message_complete', {
        content: result.answer,
        citations: result.sources,
        model: result.model,
        confidence: result.confidence,
        cost: result.cost,
        warnings: result.warnings
      });

    } catch (error) {
      console.error('WebSocket error:', error);
      socket.emit('error', { message: error.message });
    }
  });

  socket.on('disconnect', () => {
    console.log(`🔌 Client disconnected: ${socket.id}`);
  });
});

// Error handler (must be last)
app.use(errorHandler);

// Initialize database and start server
async function startServer() {
  try {
    // Initialize database schema
    await initializeDatabase();

    // Start HTTP server
    httpServer.listen(PORT, () => {
      console.log(`
╔════════════════════════════════════════════════════════════╗
║                                                            ║
║   🏛️  Chakshi Legal AI Backend Server                     ║
║                                                            ║
║   Status: ✅ Running                                       ║
║   Port: ${PORT}                                           ║
║   Environment: ${process.env.NODE_ENV || 'development'}   ║
║   WebSocket: ✅ Enabled                                    ║
║                                                            ║
║   API Endpoints:                                           ║
║   • POST   /api/auth/login                                ║
║   • POST   /api/auth/register                             ║
║   • POST   /api/chat/query                                ║
║   • POST   /api/documents/upload                          ║
║   • GET    /api/documents                                 ║
║   • POST   /api/admin/kb/upload                           ║
║                                                            ║
║   Documentation: http://localhost:${PORT}/health           ║
║                                                            ║
╚════════════════════════════════════════════════════════════╝
      `);
    });

    // Graceful shutdown
    process.on('SIGTERM', () => {
      console.log('SIGTERM received, closing server...');
      httpServer.close(() => {
        console.log('Server closed');
        pool.end();
        process.exit(0);
      });
    });

  } catch (error) {
    console.error('❌ Failed to start server:', error);
    process.exit(1);
  }
}

startServer();

export default app;
export { io };
