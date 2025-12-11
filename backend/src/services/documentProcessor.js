import pdfParse from 'pdf-parse';
import mammoth from 'mammoth';
import Tesseract from 'tesseract.js';
import { createEmbeddings, MODEL_CONFIG } from '../config/openai.js';
import { storeEmbeddings } from '../utils/vectorStore.js';
import { pool } from '../config/database.js';
import crypto from 'crypto';

/**
 * Process uploaded document
 */
export async function processDocument(file, metadata = {}) {
  try {
    console.log(`📄 Processing document: ${file.originalname || file.name}`);

    // Step 1: Extract text based on file type
    let extractedText = '';
    const mimeType = file.mimetype || getMimeType(file.originalname);

    if (mimeType === 'application/pdf') {
      extractedText = await extractPdfText(file);
    } else if (mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
               mimeType === 'application/msword') {
      extractedText = await extractWordText(file);
    } else if (mimeType.startsWith('image/')) {
      extractedText = await extractImageText(file);
    } else if (mimeType === 'text/plain') {
      extractedText = file.buffer.toString('utf-8');
    } else {
      throw new Error(`Unsupported file type: ${mimeType}`);
    }

    if (!extractedText || extractedText.length < 50) {
      throw new Error('Insufficient text extracted from document');
    }

    // Step 2: Clean and normalize text
    const cleanedText = cleanText(extractedText);

    // Step 3: Calculate content hash
    const contentHash = crypto.createHash('sha256').update(cleanedText).digest('hex');

    // Step 4: Extract metadata using AI
    const documentMetadata = await extractMetadata(cleanedText, metadata);

    // Step 5: Intelligent chunking
    const chunks = await intelligentChunking(cleanedText, documentMetadata);

    console.log(`✂️ Created ${chunks.length} chunks from document`);

    // Step 6: Generate embeddings
    const chunkTexts = chunks.map(chunk => chunk.content);
    const embeddings = await createEmbeddings(chunkTexts);

    console.log(`🧮 Generated ${embeddings.length} embeddings`);

    // Step 7: Store document in database
    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      const documentResult = await client.query(
        `INSERT INTO documents (
          user_id, title, original_filename, file_path, file_size, mime_type,
          category, subcategories, document_type, jurisdiction, legal_domain, tags,
          content_text, content_hash, total_chunks, processing_status, metadata
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
        RETURNING id`,
        [
          metadata.userId || null,
          documentMetadata.title || file.originalname,
          file.originalname || file.name,
          metadata.filePath || null,
          file.size,
          mimeType,
          documentMetadata.category,
          documentMetadata.subcategories,
          documentMetadata.documentType,
          documentMetadata.jurisdiction,
          documentMetadata.legalDomain,
          documentMetadata.tags,
          cleanedText,
          contentHash,
          chunks.length,
          'completed',
          documentMetadata
        ]
      );

      const documentId = documentResult.rows[0].id;

      // Step 8: Store chunks with embeddings
      const chunksWithMetadata = chunks.map((chunk, idx) => ({
        documentId,
        chunkIndex: idx,
        content: chunk.content,
        embedding: embeddings[idx],
        tokenCount: chunk.tokenCount,
        metadata: chunk.metadata,
      }));

      await storeEmbeddings(chunksWithMetadata);

      await client.query('COMMIT');

      console.log(`✅ Document processed successfully: ID ${documentId}`);

      return {
        documentId,
        title: documentMetadata.title,
        totalChunks: chunks.length,
        category: documentMetadata.category,
        metadata: documentMetadata,
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  } catch (error) {
    console.error('❌ Error processing document:', error);
    throw error;
  }
}

/**
 * Extract text from PDF
 */
async function extractPdfText(file) {
  try {
    const dataBuffer = file.buffer || require('fs').readFileSync(file.path);
    const data = await pdfParse(dataBuffer);
    return data.text;
  } catch (error) {
    console.error('Error extracting PDF text:', error);
    throw new Error('Failed to extract text from PDF');
  }
}

/**
 * Extract text from Word document
 */
async function extractWordText(file) {
  try {
    const dataBuffer = file.buffer || require('fs').readFileSync(file.path);
    const result = await mammoth.extractRawText({ buffer: dataBuffer });
    return result.value;
  } catch (error) {
    console.error('Error extracting Word text:', error);
    throw new Error('Failed to extract text from Word document');
  }
}

/**
 * Extract text from image using OCR
 */
async function extractImageText(file) {
  try {
    const dataBuffer = file.buffer || require('fs').readFileSync(file.path);
    const { data: { text } } = await Tesseract.recognize(dataBuffer, 'eng');
    return text;
  } catch (error) {
    console.error('Error performing OCR:', error);
    throw new Error('Failed to extract text from image');
  }
}

/**
 * Clean and normalize extracted text
 */
function cleanText(text) {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/^\s+|\s+$/gm, '')
    .trim();
}

/**
 * Extract metadata using GPT-4o-mini
 */
async function extractMetadata(text, existingMetadata = {}) {
  try {
    const prompt = `Analyze this legal document and extract metadata:

${text.substring(0, 3000)}

Return JSON only:
{
  "title": "Document title",
  "category": "Case Precedents|Statutory Acts|Templates|Regulatory Updates|Contract Forms|Court Formats",
  "subcategories": ["subcategory1", "subcategory2"],
  "documentType": "Judgment|Notification|Circular|Petition|Contract|etc",
  "jurisdiction": "Supreme Court|High Court|District Court|etc",
  "legalDomain": "Corporate Law|Criminal Law|Civil Law|etc",
  "tags": ["tag1", "tag2", "tag3"],
  "extractedEntities": {
    "caseNumber": "if applicable",
    "parties": ["party names"],
    "court": "court name",
    "judges": ["judge names"],
    "date": "YYYY-MM-DD"
  }
}`;

    const openai = (await import('../config/openai.js')).default;
    const response = await openai.chat.completions.create({
      model: MODEL_CONFIG.mini.model,
      messages: [
        { role: 'system', content: 'You are a legal document analyzer. Return only valid JSON.' },
        { role: 'user', content: prompt }
      ],
      temperature: 0.3,
      max_tokens: 1000,
    });

    const metadata = JSON.parse(response.choices[0].message.content);
    return { ...metadata, ...existingMetadata };
  } catch (error) {
    console.error('Error extracting metadata:', error);
    return {
      title: existingMetadata.title || 'Untitled Document',
      category: 'Templates',
      subcategories: [],
      documentType: 'Unknown',
      jurisdiction: 'India',
      legalDomain: 'General',
      tags: [],
      ...existingMetadata
    };
  }
}

/**
 * Intelligent chunking with legal context awareness
 */
async function intelligentChunking(text, metadata = {}) {
  const chunks = [];
  const maxChunkSize = 1000; // tokens
  const overlapSize = 200; // tokens

  // Split by sections/paragraphs first
  const sections = text.split(/\n\n+/);
  let currentChunk = '';
  let currentTokens = 0;

  for (const section of sections) {
    const sectionTokens = estimateTokens(section);

    if (currentTokens + sectionTokens > maxChunkSize && currentChunk) {
      // Save current chunk
      chunks.push({
        content: currentChunk.trim(),
        tokenCount: currentTokens,
        metadata: {
          category: metadata.category,
          legalDomain: metadata.legalDomain,
        }
      });

      // Start new chunk with overlap
      const overlapText = getLastNTokens(currentChunk, overlapSize);
      currentChunk = overlapText + '\n\n' + section;
      currentTokens = estimateTokens(currentChunk);
    } else {
      currentChunk += '\n\n' + section;
      currentTokens += sectionTokens;
    }
  }

  // Add final chunk
  if (currentChunk.trim()) {
    chunks.push({
      content: currentChunk.trim(),
      tokenCount: currentTokens,
      metadata: {
        category: metadata.category,
        legalDomain: metadata.legalDomain,
      }
    });
  }

  return chunks;
}

/**
 * Estimate token count (rough approximation)
 */
function estimateTokens(text) {
  // Rough estimate: 1 token ≈ 4 characters for English
  return Math.ceil(text.length / 4);
}

/**
 * Get last N tokens from text
 */
function getLastNTokens(text, n) {
  const approxChars = n * 4;
  return text.slice(-approxChars);
}

/**
 * Get MIME type from filename
 */
function getMimeType(filename) {
  const ext = filename.toLowerCase().split('.').pop();
  const mimeTypes = {
    'pdf': 'application/pdf',
    'docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'doc': 'application/msword',
    'txt': 'text/plain',
    'png': 'image/png',
    'jpg': 'image/jpeg',
    'jpeg': 'image/jpeg',
  };
  return mimeTypes[ext] || 'application/octet-stream';
}

export default processDocument;
