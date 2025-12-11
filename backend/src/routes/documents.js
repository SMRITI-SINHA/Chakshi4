import express from 'express';
import multer from 'multer';
import { processDocument } from '../services/documentProcessor.js';
import { uploadFile, deleteFile } from '../config/storage.js';
import { pool } from '../config/database.js';
import { AppError } from '../middleware/errorHandler.js';

const router = express.Router();

// Configure multer for file uploads
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 100 * 1024 * 1024, // 100MB
  },
  fileFilter: (req, file, cb) => {
    const allowedTypes = [
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/msword',
      'text/plain',
      'image/png',
      'image/jpeg'
    ];

    if (allowedTypes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new AppError('Invalid file type', 400));
    }
  }
});

/**
 * POST /api/documents/upload
 * Upload and process a document
 */
router.post('/upload', upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) {
      throw new AppError('No file uploaded', 400);
    }

    const userId = req.user.id;

    // Upload to storage
    const fileMetadata = await uploadFile(req.file, {
      folder: 'documents',
      userId
    });

    // Process document
    const result = await processDocument(req.file, {
      userId,
      filePath: fileMetadata.key,
      ...req.body
    });

    res.json({
      message: 'Document uploaded and processed successfully',
      document: result
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/documents/batch-upload
 * Upload multiple documents
 */
router.post('/batch-upload', upload.array('files', 50), async (req, res, next) => {
  try {
    if (!req.files || req.files.length === 0) {
      throw new AppError('No files uploaded', 400);
    }

    const userId = req.user.id;
    const results = [];

    for (const file of req.files) {
      try {
        const fileMetadata = await uploadFile(file, { folder: 'documents', userId });
        const result = await processDocument(file, {
          userId,
          filePath: fileMetadata.key
        });
        results.push({ success: true, document: result });
      } catch (error) {
        results.push({
          success: false,
          filename: file.originalname,
          error: error.message
        });
      }
    }

    res.json({
      message: 'Batch upload completed',
      results
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/documents
 * Get user's documents
 */
router.get('/', async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { category, limit = 50, offset = 0, search } = req.query;

    let query = `
      SELECT
        id,
        title,
        original_filename,
        category,
        subcategories,
        document_type,
        jurisdiction,
        legal_domain,
        tags,
        file_size,
        total_chunks,
        processing_status,
        created_at
      FROM documents
      WHERE user_id = $1
    `;

    const params = [userId];
    let paramIndex = 2;

    if (category) {
      query += ` AND category = $${paramIndex}`;
      params.push(category);
      paramIndex++;
    }

    if (search) {
      query += ` AND (title ILIKE $${paramIndex} OR to_tsvector('english', content_text) @@ plainto_tsquery('english', $${paramIndex}))`;
      params.push(`%${search}%`);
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
 * GET /api/documents/:id
 * Get document details
 */
router.get('/:id', async (req, res, next) => {
  try {
    const documentId = req.params.id;
    const userId = req.user.id;

    const result = await pool.query(
      `SELECT * FROM documents WHERE id = $1 AND user_id = $2`,
      [documentId, userId]
    );

    if (result.rows.length === 0) {
      throw new AppError('Document not found', 404);
    }

    res.json({ document: result.rows[0] });
  } catch (error) {
    next(error);
  }
});

/**
 * DELETE /api/documents/:id
 * Delete a document
 */
router.delete('/:id', async (req, res, next) => {
  try {
    const documentId = req.params.id;
    const userId = req.user.id;

    // Get document
    const doc = await pool.query(
      'SELECT file_path FROM documents WHERE id = $1 AND user_id = $2',
      [documentId, userId]
    );

    if (doc.rows.length === 0) {
      throw new AppError('Document not found', 404);
    }

    // Delete from storage
    if (doc.rows[0].file_path) {
      await deleteFile(doc.rows[0].file_path);
    }

    // Delete from database (cascades to chunks)
    await pool.query('DELETE FROM documents WHERE id = $1', [documentId]);

    res.json({ message: 'Document deleted successfully' });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/documents/:id/summary
 * Get AI-generated summary of document
 */
router.get('/:id/summary', async (req, res, next) => {
  try {
    const documentId = req.params.id;
    const userId = req.user.id;

    const doc = await pool.query(
      'SELECT content_text FROM documents WHERE id = $1 AND user_id = $2',
      [documentId, userId]
    );

    if (doc.rows.length === 0) {
      throw new AppError('Document not found', 404);
    }

    const { default: openai } = await import('../config/openai.js');
    const { MODEL_CONFIG } = await import('../config/openai.js');

    const response = await openai.chat.completions.create({
      model: MODEL_CONFIG.mini.model,
      messages: [
        {
          role: 'system',
          content: 'You are a legal document summarizer. Provide concise, accurate summaries.'
        },
        {
          role: 'user',
          content: `Summarize this legal document:\n\n${doc.rows[0].content_text.substring(0, 10000)}`
        }
      ],
      max_tokens: 500
    });

    res.json({ summary: response.choices[0].message.content });
  } catch (error) {
    next(error);
  }
});

export default router;
