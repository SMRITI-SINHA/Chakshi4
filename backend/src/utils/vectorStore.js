import { Pinecone } from '@pinecone-database/pinecone';
import { pool } from '../config/database.js';
import dotenv from 'dotenv';

dotenv.config();

// Initialize Pinecone (if configured)
let pinecone = null;
let pineconeIndex = null;

const USE_PINECONE = process.env.PINECONE_API_KEY && process.env.PINECONE_INDEX_NAME;

if (USE_PINECONE) {
  try {
    pinecone = new Pinecone({
      apiKey: process.env.PINECONE_API_KEY,
    });

    pineconeIndex = pinecone.index(process.env.PINECONE_INDEX_NAME);
    console.log('✅ Connected to Pinecone vector database');
  } catch (error) {
    console.warn('⚠️ Pinecone not configured, using PostgreSQL pgvector:', error.message);
  }
}

/**
 * Store embeddings in vector database
 */
export async function storeEmbeddings(chunks) {
  if (USE_PINECONE && pineconeIndex) {
    // Store in Pinecone
    const vectors = chunks.map((chunk, idx) => ({
      id: `${chunk.documentId}_${chunk.chunkIndex}`,
      values: chunk.embedding,
      metadata: {
        documentId: chunk.documentId,
        chunkIndex: chunk.chunkIndex,
        content: chunk.content.substring(0, 1000), // Truncate for metadata
        tokenCount: chunk.tokenCount,
      },
    }));

    await pineconeIndex.upsert(vectors);
  } else {
    // Store in PostgreSQL with pgvector
    const client = await pool.connect();

    try {
      for (const chunk of chunks) {
        await client.query(
          `INSERT INTO document_chunks (document_id, chunk_index, content, embedding, token_count, metadata)
           VALUES ($1, $2, $3, $4::vector, $5, $6)
           ON CONFLICT (id) DO UPDATE
           SET content = EXCLUDED.content,
               embedding = EXCLUDED.embedding,
               token_count = EXCLUDED.token_count,
               metadata = EXCLUDED.metadata`,
          [
            chunk.documentId,
            chunk.chunkIndex,
            chunk.content,
            JSON.stringify(chunk.embedding),
            chunk.tokenCount,
            chunk.metadata || {}
          ]
        );
      }
    } finally {
      client.release();
    }
  }
}

/**
 * Semantic search using vector similarity
 */
export async function semanticSearch(queryEmbedding, options = {}) {
  const {
    topK = 10,
    filter = {},
    minScore = 0.7,
  } = options;

  if (USE_PINECONE && pineconeIndex) {
    // Search in Pinecone
    const results = await pineconeIndex.query({
      vector: queryEmbedding,
      topK,
      includeMetadata: true,
      filter,
    });

    return results.matches
      .filter(match => match.score >= minScore)
      .map(match => ({
        id: match.id,
        score: match.score,
        content: match.metadata.content,
        documentId: match.metadata.documentId,
        chunkIndex: match.metadata.chunkIndex,
        metadata: match.metadata,
      }));
  } else {
    // Search in PostgreSQL using pgvector
    const client = await pool.connect();

    try {
      let whereClause = '';
      const params = [JSON.stringify(queryEmbedding), topK];
      let paramIndex = 3;

      // Add filters
      if (filter.documentId) {
        whereClause = ` WHERE document_id = $${paramIndex}`;
        params.push(filter.documentId);
        paramIndex++;
      }

      const query = `
        SELECT
          dc.id,
          dc.document_id,
          dc.chunk_index,
          dc.content,
          dc.metadata,
          d.title as document_title,
          d.category,
          1 - (dc.embedding <=> $1::vector) as score
        FROM document_chunks dc
        JOIN documents d ON dc.document_id = d.id
        ${whereClause}
        ORDER BY dc.embedding <=> $1::vector
        LIMIT $2
      `;

      const result = await client.query(query, params);

      return result.rows
        .filter(row => row.score >= minScore)
        .map(row => ({
          id: row.id,
          score: row.score,
          content: row.content,
          documentId: row.document_id,
          chunkIndex: row.chunk_index,
          documentTitle: row.document_title,
          category: row.category,
          metadata: row.metadata,
        }));
    } finally {
      client.release();
    }
  }
}

/**
 * Hybrid search: semantic + keyword
 */
export async function hybridSearch(query, queryEmbedding, options = {}) {
  const {
    topK = 10,
    semanticWeight = 0.7,
    keywordWeight = 0.3,
  } = options;

  // Get semantic results
  const semanticResults = await semanticSearch(queryEmbedding, { topK: topK * 2 });

  // Get keyword results from PostgreSQL full-text search
  const client = await pool.connect();

  try {
    const keywordQuery = `
      SELECT
        dc.id,
        dc.document_id,
        dc.chunk_index,
        dc.content,
        dc.metadata,
        d.title as document_title,
        d.category,
        ts_rank(to_tsvector('english', dc.content), plainto_tsquery('english', $1)) as rank
      FROM document_chunks dc
      JOIN documents d ON dc.document_id = d.id
      WHERE to_tsvector('english', dc.content) @@ plainto_tsquery('english', $1)
      ORDER BY rank DESC
      LIMIT $2
    `;

    const keywordResult = await client.query(keywordQuery, [query, topK * 2]);

    // Combine and re-rank results
    const combinedResults = new Map();

    semanticResults.forEach(result => {
      const id = `${result.documentId}_${result.chunkIndex}`;
      combinedResults.set(id, {
        ...result,
        combinedScore: result.score * semanticWeight,
      });
    });

    keywordResult.rows.forEach(row => {
      const id = `${row.document_id}_${row.chunk_index}`;
      const existing = combinedResults.get(id);

      if (existing) {
        existing.combinedScore += row.rank * keywordWeight;
      } else {
        combinedResults.set(id, {
          id: row.id,
          documentId: row.document_id,
          chunkIndex: row.chunk_index,
          content: row.content,
          documentTitle: row.document_title,
          category: row.category,
          metadata: row.metadata,
          combinedScore: row.rank * keywordWeight,
        });
      }
    });

    // Sort by combined score and return top K
    return Array.from(combinedResults.values())
      .sort((a, b) => b.combinedScore - a.combinedScore)
      .slice(0, topK);
  } finally {
    client.release();
  }
}

/**
 * Delete embeddings for a document
 */
export async function deleteEmbeddings(documentId) {
  if (USE_PINECONE && pineconeIndex) {
    // Delete from Pinecone
    await pineconeIndex.deleteMany({
      filter: { documentId }
    });
  } else {
    // Delete from PostgreSQL
    await pool.query('DELETE FROM document_chunks WHERE document_id = $1', [documentId]);
  }
}

export { pinecone, pineconeIndex };
