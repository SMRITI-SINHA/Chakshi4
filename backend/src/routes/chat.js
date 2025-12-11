import express from 'express';
import queryRAG from '../services/ragEngine.js';
import generateLegalDraft from '../services/draftingEngine.js';
import { pool } from '../config/database.js';
import { AppError } from '../middleware/errorHandler.js';

const router = express.Router();

/**
 * POST /api/chat/query
 * Process a legal query using multi-layer RAG
 */
router.post('/query', async (req, res, next) => {
  try {
    const { content, conversationId, documentIds } = req.body;
    const userId = req.user.id;

    if (!content || content.trim().length === 0) {
      throw new AppError('Query content is required', 400);
    }

    // Create or get conversation
    let convId = conversationId;
    if (!convId) {
      const result = await pool.query(
        'INSERT INTO conversations (user_id, title) VALUES ($1, $2) RETURNING id',
        [userId, content.substring(0, 100)]
      );
      convId = result.rows[0].id;
    }

    // Save user message
    await pool.query(
      `INSERT INTO messages (conversation_id, role, content)
       VALUES ($1, $2, $3)`,
      [convId, 'user', content]
    );

    // Process query with RAG engine
    const result = await queryRAG(content, {
      conversationId: convId,
      userId,
      documentIds: documentIds || []
    });

    // Save assistant message
    await pool.query(
      `INSERT INTO messages (conversation_id, role, content, model, confidence, cost, citations, warnings)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [convId, 'assistant', result.answer, result.model, result.confidence, result.cost, JSON.stringify(result.sources), result.warnings]
    );

    res.json({
      conversationId: convId,
      response: result.answer,
      citations: result.sources,
      model: result.model,
      confidence: result.confidence,
      cost: result.cost,
      warnings: result.warnings,
      metadata: result.metadata
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/chat/draft
 * Generate a legal draft
 */
router.post('/draft', async (req, res, next) => {
  try {
    const {
      draftType,
      facts,
      parties,
      jurisdiction,
      templateId,
      stakes
    } = req.body;

    const userId = req.user.id;

    if (!draftType) {
      throw new AppError('Draft type is required', 400);
    }

    const result = await generateLegalDraft({
      draftType,
      facts: facts || {},
      parties: parties || [],
      jurisdiction: jurisdiction || 'India',
      templateId,
      userId,
      stakes: stakes || 'medium'
    });

    res.json({
      draft: result.draft,
      draftType: result.draftType,
      model: result.model,
      cost: result.cost,
      metadata: result.metadata
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/chat/conversations
 * Get user's conversation history
 */
router.get('/conversations', async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { limit = 20, offset = 0 } = req.query;

    const result = await pool.query(
      `SELECT
        c.id,
        c.title,
        c.created_at,
        c.updated_at,
        COUNT(m.id) as message_count
      FROM conversations c
      LEFT JOIN messages m ON c.id = m.conversation_id
      WHERE c.user_id = $1
      GROUP BY c.id
      ORDER BY c.updated_at DESC
      LIMIT $2 OFFSET $3`,
      [userId, limit, offset]
    );

    res.json({ conversations: result.rows });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/chat/conversations/:id
 * Get conversation messages
 */
router.get('/conversations/:id', async (req, res, next) => {
  try {
    const conversationId = req.params.id;
    const userId = req.user.id;

    // Verify ownership
    const conv = await pool.query(
      'SELECT id FROM conversations WHERE id = $1 AND user_id = $2',
      [conversationId, userId]
    );

    if (conv.rows.length === 0) {
      throw new AppError('Conversation not found', 404);
    }

    // Get messages
    const messages = await pool.query(
      `SELECT
        id,
        role,
        content,
        model,
        confidence,
        cost,
        citations,
        warnings,
        created_at
      FROM messages
      WHERE conversation_id = $1
      ORDER BY created_at ASC`,
      [conversationId]
    );

    res.json({ messages: messages.rows });
  } catch (error) {
    next(error);
  }
});

/**
 * DELETE /api/chat/conversations/:id
 * Delete a conversation
 */
router.delete('/conversations/:id', async (req, res, next) => {
  try {
    const conversationId = req.params.id;
    const userId = req.user.id;

    const result = await pool.query(
      'DELETE FROM conversations WHERE id = $1 AND user_id = $2 RETURNING id',
      [conversationId, userId]
    );

    if (result.rows.length === 0) {
      throw new AppError('Conversation not found', 404);
    }

    res.json({ message: 'Conversation deleted successfully' });
  } catch (error) {
    next(error);
  }
});

export default router;
