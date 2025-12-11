import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const { Pool } = pg;

// PostgreSQL connection pool
export const pool = new Pool({
  connectionString: process.env.POSTGRES_URL,
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000,
});

// Test database connection
pool.on('connect', () => {
  console.log('✅ Connected to PostgreSQL database');
});

pool.on('error', (err) => {
  console.error('❌ Unexpected error on idle PostgreSQL client', err);
  process.exit(-1);
});

// Database initialization script
export async function initializeDatabase() {
  const client = await pool.connect();

  try {
    console.log('🔧 Initializing database schema...');

    // Enable pgvector extension
    await client.query('CREATE EXTENSION IF NOT EXISTS vector');

    // Users table
    await client.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        email VARCHAR(255) UNIQUE NOT NULL,
        password_hash VARCHAR(255) NOT NULL,
        full_name VARCHAR(255),
        role VARCHAR(50) DEFAULT 'user',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Documents table
    await client.query(`
      CREATE TABLE IF NOT EXISTS documents (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        title VARCHAR(500) NOT NULL,
        original_filename VARCHAR(500),
        file_path VARCHAR(1000),
        file_size BIGINT,
        mime_type VARCHAR(100),
        source VARCHAR(100) DEFAULT 'upload',
        source_id VARCHAR(500),
        category VARCHAR(100),
        subcategories TEXT[],
        document_type VARCHAR(100),
        jurisdiction VARCHAR(100),
        legal_domain VARCHAR(100),
        tags TEXT[],
        content_text TEXT,
        content_hash VARCHAR(64),
        total_chunks INTEGER DEFAULT 0,
        processing_status VARCHAR(50) DEFAULT 'pending',
        processing_error TEXT,
        metadata JSONB,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        last_synced TIMESTAMP
      )
    `);

    // Create full-text search index
    await client.query(`
      CREATE INDEX IF NOT EXISTS documents_content_search_idx
      ON documents USING GIN (to_tsvector('english', content_text))
    `);

    // Document chunks table with vector embeddings
    await client.query(`
      CREATE TABLE IF NOT EXISTS document_chunks (
        id SERIAL PRIMARY KEY,
        document_id INTEGER REFERENCES documents(id) ON DELETE CASCADE,
        chunk_index INTEGER NOT NULL,
        content TEXT NOT NULL,
        embedding vector(1536),
        token_count INTEGER,
        metadata JSONB,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Create vector similarity index
    await client.query(`
      CREATE INDEX IF NOT EXISTS document_chunks_embedding_idx
      ON document_chunks USING ivfflat (embedding vector_cosine_ops)
      WITH (lists = 100)
    `);

    // Conversations table
    await client.query(`
      CREATE TABLE IF NOT EXISTS conversations (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        title VARCHAR(500),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Messages table
    await client.query(`
      CREATE TABLE IF NOT EXISTS messages (
        id SERIAL PRIMARY KEY,
        conversation_id INTEGER REFERENCES conversations(id) ON DELETE CASCADE,
        role VARCHAR(50) NOT NULL,
        content TEXT NOT NULL,
        model VARCHAR(100),
        confidence DECIMAL(3,2),
        cost DECIMAL(10,4),
        citations JSONB,
        warnings TEXT[],
        attachments JSONB,
        metadata JSONB,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Regulatory updates table
    await client.query(`
      CREATE TABLE IF NOT EXISTS regulatory_updates (
        id SERIAL PRIMARY KEY,
        authority VARCHAR(100) NOT NULL,
        title VARCHAR(500) NOT NULL,
        url VARCHAR(1000),
        content TEXT,
        content_hash VARCHAR(64) UNIQUE,
        published_date DATE,
        scraped_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        is_urgent BOOLEAN DEFAULT false,
        category VARCHAR(100),
        metadata JSONB
      )
    `);

    // Cloud storage connections
    await client.query(`
      CREATE TABLE IF NOT EXISTS cloud_connections (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        provider VARCHAR(50) NOT NULL,
        folder_id VARCHAR(500),
        folder_link TEXT,
        access_token TEXT,
        refresh_token TEXT,
        auto_sync BOOLEAN DEFAULT true,
        sync_frequency VARCHAR(50) DEFAULT 'daily',
        last_sync TIMESTAMP,
        config JSONB,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Processing jobs queue
    await client.query(`
      CREATE TABLE IF NOT EXISTS processing_jobs (
        id SERIAL PRIMARY KEY,
        job_type VARCHAR(100) NOT NULL,
        status VARCHAR(50) DEFAULT 'pending',
        document_id INTEGER REFERENCES documents(id) ON DELETE CASCADE,
        progress INTEGER DEFAULT 0,
        error TEXT,
        metadata JSONB,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        started_at TIMESTAMP,
        completed_at TIMESTAMP
      )
    `);

    // Cost tracking
    await client.query(`
      CREATE TABLE IF NOT EXISTS cost_tracking (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id),
        operation_type VARCHAR(100) NOT NULL,
        model VARCHAR(100),
        input_tokens INTEGER,
        output_tokens INTEGER,
        cost DECIMAL(10,4),
        metadata JSONB,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Analytics table
    await client.query(`
      CREATE TABLE IF NOT EXISTS analytics (
        id SERIAL PRIMARY KEY,
        event_type VARCHAR(100) NOT NULL,
        user_id INTEGER REFERENCES users(id),
        data JSONB,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Create indexes for performance
    await client.query('CREATE INDEX IF NOT EXISTS idx_documents_user_id ON documents(user_id)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_documents_category ON documents(category)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_documents_created_at ON documents(created_at DESC)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_messages_conversation_id ON messages(conversation_id)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_cost_tracking_user_id ON cost_tracking(user_id)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_cost_tracking_created_at ON cost_tracking(created_at DESC)');

    console.log('✅ Database schema initialized successfully');
  } catch (error) {
    console.error('❌ Error initializing database:', error);
    throw error;
  } finally {
    client.release();
  }
}

// Helper function for transactions
export async function withTransaction(callback) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export default pool;
