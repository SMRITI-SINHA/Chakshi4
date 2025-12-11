import { createEmbeddings, generateChatCompletion, verifyAnswer, calculateCost, selectModel } from '../config/openai.js';
import { hybridSearch } from '../utils/vectorStore.js';
import { pool } from '../config/database.js';
import { trackCost } from '../utils/costTracker.js';

/**
 * Multi-layer RAG engine with intelligent model routing
 * Layer 1: Fast understanding (GPT-4o-mini)
 * Layer 2: Verification (GPT-4)
 * Layer 3: Deep reasoning (o1-pro) - only when needed
 */
export async function queryRAG(query, options = {}) {
  const {
    conversationId = null,
    userId = null,
    documentIds = [],
    maxSourceChunks = 10,
  } = options;

  console.log(`🔍 Processing query: "${query.substring(0, 50)}..."`);

  try {
    // Step 1: Analyze query complexity
    const queryAnalysis = await analyzeQuery(query);
    console.log(`📊 Query analysis:`, queryAnalysis);

    // Step 2: Create query embedding
    const [queryEmbedding] = await createEmbeddings([query]);

    // Step 3: Retrieve relevant chunks (hybrid search)
    const relevantChunks = await hybridSearch(query, queryEmbedding, {
      topK: maxSourceChunks,
      filter: documentIds.length > 0 ? { documentId: documentIds } : {}
    });

    console.log(`📚 Retrieved ${relevantChunks.length} relevant chunks`);

    if (relevantChunks.length === 0) {
      return {
        answer: "I couldn't find relevant information in the knowledge base to answer this query. Please upload relevant documents or rephrase your question.",
        confidence: 0,
        sources: [],
        model: 'none',
        cost: 0,
        warnings: ['No relevant documents found']
      };
    }

    // Step 4: Determine model tier based on query analysis
    const modelTier = selectModel({
      queryComplexity: queryAnalysis.complexity,
      legalDomain: queryAnalysis.legalDomain,
      stakes: queryAnalysis.stakes,
      documentCount: relevantChunks.length,
      requiresDeepReasoning: queryAnalysis.requiresDeepReasoning,
      hasConflictingPrecedents: queryAnalysis.hasConflictingPrecedents,
      isConstitutionalMatter: queryAnalysis.isConstitutionalMatter,
    });

    console.log(`🤖 Selected model tier: ${modelTier}`);

    let answer, confidence, verificationResult, totalCost = 0;
    const warnings = [];

    // Step 5: Layer 1 - Initial answer generation
    const layer1Result = await generateInitialAnswer(query, relevantChunks, queryAnalysis);
    answer = layer1Result.answer;
    confidence = layer1Result.confidence;
    totalCost += layer1Result.cost;

    console.log(`✅ Layer 1 complete - Confidence: ${confidence}`);

    // Step 6: Layer 2 - Verification (if needed)
    if (modelTier !== 'mini' || confidence < 0.8) {
      console.log(`🔍 Triggering Layer 2 verification...`);
      verificationResult = await verifyAnswer(answer, relevantChunks);
      totalCost += estimateVerificationCost(answer, relevantChunks);

      if (!verificationResult.is_verified || verificationResult.confidence < 0.7) {
        warnings.push(...verificationResult.warnings);

        // Re-generate with more powerful model
        const layer2Result = await generateVerifiedAnswer(query, relevantChunks, queryAnalysis, verificationResult);
        answer = layer2Result.answer;
        confidence = layer2Result.confidence;
        totalCost += layer2Result.cost;

        console.log(`✅ Layer 2 complete - Updated confidence: ${confidence}`);
      } else {
        confidence = Math.max(confidence, verificationResult.confidence);
      }
    }

    // Step 7: Layer 3 - Deep reasoning (only for complex cases)
    if (modelTier === 'pro') {
      console.log(`🧠 Triggering Layer 3 deep reasoning...`);
      const layer3Result = await generateDeepAnswer(query, relevantChunks, queryAnalysis);
      answer = layer3Result.answer;
      confidence = layer3Result.confidence;
      totalCost += layer3Result.cost;

      console.log(`✅ Layer 3 complete - Final confidence: ${confidence}`);
    }

    // Step 8: Extract citations
    const citations = extractCitations(relevantChunks);

    // Step 9: Track costs
    if (userId) {
      await trackCost({
        userId,
        operationType: 'query',
        model: modelTier,
        cost: totalCost,
        metadata: {
          query: query.substring(0, 100),
          chunksRetrieved: relevantChunks.length,
        }
      });
    }

    console.log(`💰 Total cost: ₹${totalCost.toFixed(2)}`);

    return {
      answer,
      confidence,
      sources: citations,
      model: modelTier,
      cost: totalCost,
      warnings: warnings.length > 0 ? warnings : null,
      metadata: {
        chunksRetrieved: relevantChunks.length,
        queryComplexity: queryAnalysis.complexity,
        modelPath: getModelPath(modelTier, confidence),
      }
    };
  } catch (error) {
    console.error('❌ Error in RAG query:', error);
    throw error;
  }
}

/**
 * Analyze query to determine complexity and requirements
 */
async function analyzeQuery(query) {
  const analysisPrompt = `Analyze this legal query and return JSON only:

Query: "${query}"

Return:
{
  "complexity": "low|medium|high",
  "legalDomain": "Corporate Law|Criminal Law|Civil Law|Constitutional Law|etc",
  "stakes": "low|medium|high",
  "requiresDeepReasoning": true/false,
  "hasConflictingPrecedents": true/false,
  "isConstitutionalMatter": true/false,
  "queryType": "question|drafting|analysis|comparison",
  "keyEntities": ["entity1", "entity2"]
}`;

  try {
    const response = await generateChatCompletion([
      { role: 'system', content: 'You are a legal query analyzer. Return only valid JSON.' },
      { role: 'user', content: analysisPrompt }
    ], 'mini', { temperature: 0.1, maxTokens: 500 });

    const analysis = JSON.parse(response.choices[0].message.content);
    return analysis;
  } catch (error) {
    console.error('Error analyzing query:', error);
    return {
      complexity: 'medium',
      legalDomain: 'General',
      stakes: 'medium',
      requiresDeepReasoning: false,
      hasConflictingPrecedents: false,
      isConstitutionalMatter: false,
      queryType: 'question',
      keyEntities: []
    };
  }
}

/**
 * Layer 1: Generate initial answer with GPT-4o-mini
 */
async function generateInitialAnswer(query, chunks, queryAnalysis) {
  const context = chunks.map((chunk, idx) =>
    `[Source ${idx + 1}: ${chunk.documentTitle}]\n${chunk.content}`
  ).join('\n\n---\n\n');

  const systemPrompt = `You are a legal AI assistant. Provide accurate, well-cited answers based ONLY on the provided sources.

RULES:
1. Every claim must cite a source using [Source N]
2. Do not make up information
3. If sources don't contain the answer, say so
4. Use clear, professional legal language
5. Structure your answer with headings if appropriate`;

  const userPrompt = `Query: ${query}

Sources:
${context}

Please answer the query based on the sources provided. Cite all sources used.`;

  const response = await generateChatCompletion([
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userPrompt }
  ], 'mini', { maxTokens: 2000 });

  const answer = response.choices[0].message.content;
  const usage = response.usage;
  const cost = calculateCost('mini', usage.prompt_tokens, usage.completion_tokens);

  // Estimate confidence based on citation density
  const citationCount = (answer.match(/\[Source \d+\]/g) || []).length;
  const confidence = Math.min(0.9, citationCount / 5); // Max 0.9 for Layer 1

  return { answer, confidence, cost };
}

/**
 * Layer 2: Generate verified answer with GPT-4
 */
async function generateVerifiedAnswer(query, chunks, queryAnalysis, verificationResult) {
  const context = chunks.map((chunk, idx) =>
    `[Source ${idx + 1}: ${chunk.documentTitle}]\n${chunk.content}`
  ).join('\n\n---\n\n');

  const systemPrompt = `You are an expert legal analyst with verification capabilities. Generate accurate, well-cited answers.

Previous attempt had these issues:
${verificationResult.issues.join('\n')}

REQUIREMENTS:
1. Address all identified issues
2. Provide stronger citations
3. Ensure no contradictions
4. Use precise legal terminology`;

  const userPrompt = `Query: ${query}

Sources:
${context}

Provide a comprehensive, verified answer.`;

  const response = await generateChatCompletion([
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userPrompt }
  ], 'standard', { maxTokens: 3000 });

  const answer = response.choices[0].message.content;
  const usage = response.usage;
  const cost = calculateCost('standard', usage.prompt_tokens, usage.completion_tokens);
  const confidence = 0.95; // High confidence after verification

  return { answer, confidence, cost };
}

/**
 * Layer 3: Deep reasoning with o1-pro
 */
async function generateDeepAnswer(query, chunks, queryAnalysis) {
  const context = chunks.map((chunk, idx) =>
    `[Source ${idx + 1}: ${chunk.documentTitle}]\n${chunk.content}`
  ).join('\n\n---\n\n');

  const userPrompt = `You are handling a complex legal matter requiring deep analysis.

Query: ${query}

Domain: ${queryAnalysis.legalDomain}
Complexity: ${queryAnalysis.complexity}

Sources:
${context}

Provide a thorough analysis considering:
1. All relevant legal principles
2. Conflicting precedents (if any)
3. Nuanced interpretations
4. Practical implications

Your response should be comprehensive and well-reasoned.`;

  const response = await generateChatCompletion([
    { role: 'user', content: userPrompt }
  ], 'pro', { maxTokens: 8000 });

  const answer = response.choices[0].message.content;
  const usage = response.usage;
  const cost = calculateCost('pro', usage.prompt_tokens, usage.completion_tokens);
  const confidence = 0.98; // Highest confidence with o1-pro

  return { answer, confidence, cost };
}

/**
 * Extract citations from chunks
 */
function extractCitations(chunks) {
  return chunks.map((chunk, idx) => ({
    sourceNumber: idx + 1,
    documentId: chunk.documentId,
    documentTitle: chunk.documentTitle,
    snippet: chunk.content.substring(0, 200) + '...',
    category: chunk.category,
  }));
}

/**
 * Estimate verification cost
 */
function estimateVerificationCost(answer, chunks) {
  const estimatedInputTokens = (answer.length + chunks.reduce((sum, c) => sum + c.content.length, 0)) / 4;
  const estimatedOutputTokens = 500;
  return calculateCost('standard', estimatedInputTokens, estimatedOutputTokens);
}

/**
 * Get model execution path
 */
function getModelPath(finalTier, confidence) {
  if (finalTier === 'pro') {
    return ['mini', 'standard', 'pro'];
  } else if (finalTier === 'standard' || confidence < 0.8) {
    return ['mini', 'standard'];
  } else {
    return ['mini'];
  }
}

export default queryRAG;
