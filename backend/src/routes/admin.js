import express from 'express';
import multer from 'multer';
import { processDocument } from '../services/documentProcessor.js';
import { uploadFile } from '../config/storage.js';
import { pool } from '../config/database.js';
import { requireAdmin } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { getSystemCostAnalytics } from '../utils/costTracker.js';

const router = express.Router();

// Apply admin check to all routes
router.use(requireAdmin);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 100 * 1024 * 1024 }
});

/**
 * POST /api/admin/kb/upload
 * Admin upload to knowledge base
 */
router.post('/kb/upload', upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) {
      throw new AppError('No file uploaded', 400);
    }

    const fileMetadata = await uploadFile(req.file, {
      folder: 'knowledge-base',
      userId: 'admin'
    });

    const result = await processDocument(req.file, {
      userId: null, // Admin documents are global
      filePath: fileMetadata.key,
      source: 'admin_upload',
      ...req.body
    });

    res.json({
      message: 'Document added to knowledge base',
      document: result
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/admin/kb/documents
 * Get all knowledge base documents
 */
router.get('/kb/documents', async (req, res, next) => {
  try {
    const { category, limit = 100, offset = 0 } = req.query;

    let query = 'SELECT * FROM documents WHERE user_id IS NULL';
    const params = [];
    let paramIndex = 1;

    if (category) {
      query += ` AND category = $${paramIndex}`;
      params.push(category);
      paramIndex++;
    }

    query += ` ORDER BY created_at DESC LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`;
    params.push(limit, offset);

    const result = await pool.query(query, params);

    res.json({ documents: result.rows });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/admin/analytics/overview
 * System-wide analytics
 */
router.get('/analytics/overview', async (req, res, next) => {
  try {
    const { days = 30 } = req.query;

    // Get cost analytics
    const costData = await getSystemCostAnalytics(days);

    // Get user stats
    const userStats = await pool.query(`
      SELECT
        COUNT(DISTINCT id) as total_users,
        COUNT(DISTINCT CASE WHEN created_at >= CURRENT_DATE - INTERVAL '7 days' THEN id END) as new_users_week
      FROM users
    `);

    // Get document stats
    const docStats = await pool.query(`
      SELECT
        COUNT(*) as total_documents,
        SUM(total_chunks) as total_chunks,
        COUNT(DISTINCT category) as categories
      FROM documents
    `);

    // Get query stats
    const queryStats = await pool.query(`
      SELECT
        COUNT(*) as total_queries,
        AVG(cost) as avg_cost,
        AVG(confidence) as avg_confidence
      FROM messages
      WHERE role = 'assistant'
        AND created_at >= CURRENT_DATE - INTERVAL '${days} days'
    `);

    res.json({
      users: userStats.rows[0],
      documents: docStats.rows[0],
      queries: queryStats.rows[0],
      costs: costData
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/admin/analytics/categories
 * Document category breakdown
 */
router.get('/analytics/categories', async (req, res, next) => {
  try {
    const result = await pool.query(`
      SELECT
        category,
        COUNT(*) as document_count,
        SUM(total_chunks) as total_chunks
      FROM documents
      GROUP BY category
      ORDER BY document_count DESC
    `);

    res.json({ categories: result.rows });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/admin/processing/queue
 * Get processing queue status
 */
router.get('/processing/queue', async (req, res, next) => {
  try {
    const result = await pool.query(`
      SELECT
        pj.*,
        d.title as document_title
      FROM processing_jobs pj
      LEFT JOIN documents d ON pj.document_id = d.id
      WHERE pj.status IN ('pending', 'processing')
      ORDER BY pj.created_at ASC
    `);

    res.json({ queue: result.rows });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/admin/processing/logs
 * Get processing logs
 */
router.get('/processing/logs', async (req, res, next) => {
  try {
    const { limit = 50, status } = req.query;

    let query = `
      SELECT
        pj.*,
        d.title as document_title
      FROM processing_jobs pj
      LEFT JOIN documents d ON pj.document_id = d.id
    `;

    const params = [];
    let paramIndex = 1;

    if (status) {
      query += ` WHERE pj.status = $${paramIndex}`;
      params.push(status);
      paramIndex++;
    }

    query += ` ORDER BY pj.created_at DESC LIMIT $${paramIndex}`;
    params.push(limit);

    const result = await pool.query(query, params);

    res.json({ logs: result.rows });
  } catch (error) {
    next(error);
  }
});

/**
 * PUT /api/admin/kb/documents/:id
 * Update document metadata
 */
router.put('/kb/documents/:id', async (req, res, next) => {
  try {
    const documentId = req.params.id;
    const { category, subcategories, tags, legal_domain } = req.body;

    const result = await pool.query(
      `UPDATE documents
       SET category = COALESCE($1, category),
           subcategories = COALESCE($2, subcategories),
           tags = COALESCE($3, tags),
           legal_domain = COALESCE($4, legal_domain),
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $5
       RETURNING *`,
      [category, subcategories, tags, legal_domain, documentId]
    );

    if (result.rows.length === 0) {
      throw new AppError('Document not found', 404);
    }

    res.json({ message: 'Document updated', document: result.rows[0] });
  } catch (error) {
    next(error);
  }
});

/**
 * DELETE /api/admin/kb/documents/:id
 * Delete document from knowledge base
 */
router.delete('/kb/documents/:id', async (req, res, next) => {
  try {
    const documentId = req.params.id;

    const result = await pool.query(
      'DELETE FROM documents WHERE id = $1 AND user_id IS NULL RETURNING id',
      [documentId]
    );

    if (result.rows.length === 0) {
      throw new AppError('Document not found', 404);
    }

    res.json({ message: 'Document deleted from knowledge base' });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/admin/users
 * Get all users
 */
router.get('/users', async (req, res, next) => {
  try {
    const { limit = 50, offset = 0 } = req.query;

    const result = await pool.query(
      `SELECT
        id,
        email,
        full_name,
        role,
        created_at,
        (SELECT COUNT(*) FROM conversations WHERE user_id = users.id) as conversation_count,
        (SELECT SUM(cost) FROM cost_tracking WHERE user_id = users.id) as total_cost
      FROM users
      ORDER BY created_at DESC
      LIMIT $1 OFFSET $2`,
      [limit, offset]
    );

    res.json({ users: result.rows });
  } catch (error) {
    next(error);
  }
});

export default router;
