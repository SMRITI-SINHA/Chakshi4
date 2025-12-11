import OpenAI from 'openai';
import dotenv from 'dotenv';

dotenv.config();

// Initialize OpenAI client
export const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

// Model configuration with pricing (in rupees per 1M tokens)
export const MODEL_CONFIG = {
  // Embedding model
  embeddings: {
    model: 'text-embedding-3-small',
    inputCostPerMillion: 1.65, // ₹1.65 per 1M tokens (approx $0.02)
  },

  // Fast understanding layer (Layer 1)
  mini: {
    model: 'gpt-4o-mini',
    inputCostPerMillion: 12.38, // ₹12.38 per 1M tokens
    outputCostPerMillion: 49.50, // ₹49.50 per 1M tokens
    maxTokens: 16000,
    temperature: 0.3,
  },

  // Verification layer (Layer 2)
  standard: {
    model: 'gpt-4-turbo-preview',
    inputCostPerMillion: 824.50, // ₹824.50 per 1M tokens
    outputCostPerMillion: 2473.50, // ₹2473.50 per 1M tokens
    maxTokens: 4096,
    temperature: 0.2,
  },

  // Deep reasoning layer (Layer 3)
  pro: {
    model: 'o1-pro',
    inputCostPerMillion: 12368.00, // ₹12,368 per 1M tokens (high cost)
    outputCostPerMillion: 49472.00, // ₹49,472 per 1M tokens
    maxTokens: 32000,
    temperature: 1, // o1 models don't support temperature adjustment
  },
};

// Calculate cost for a completion
export function calculateCost(modelTier, inputTokens, outputTokens) {
  const config = MODEL_CONFIG[modelTier];
  if (!config) {
    throw new Error(`Unknown model tier: ${modelTier}`);
  }

  const inputCost = (inputTokens / 1000000) * config.inputCostPerMillion;
  const outputCost = (outputTokens / 1000000) * config.outputCostPerMillion;

  return inputCost + outputCost;
}

// Smart model router - decides which model to use
export function selectModel(context) {
  const {
    queryComplexity = 'medium',
    legalDomain = 'general',
    stakes = 'medium',
    documentCount = 0,
    requiresDeepReasoning = false,
    hasConflictingPrecedents = false,
    isConstitutionalMatter = false,
  } = context;

  // Layer 3 (o1-pro) triggers
  if (
    requiresDeepReasoning ||
    isConstitutionalMatter ||
    hasConflictingPrecedents ||
    stakes === 'high'
  ) {
    return 'pro';
  }

  // Layer 2 (GPT-4) triggers
  if (
    queryComplexity === 'high' ||
    documentCount > 5 ||
    stakes === 'medium' ||
    ['criminal', 'constitutional', 'corporate'].includes(legalDomain)
  ) {
    return 'standard';
  }

  // Default to Layer 1 (mini)
  return 'mini';
}

// Create embeddings for text chunks
export async function createEmbeddings(texts) {
  try {
    const response = await openai.embeddings.create({
      model: MODEL_CONFIG.embeddings.model,
      input: texts,
    });

    return response.data.map(item => item.embedding);
  } catch (error) {
    console.error('Error creating embeddings:', error);
    throw error;
  }
}

// Generate chat completion with streaming
export async function generateChatCompletion(messages, modelTier = 'mini', options = {}) {
  const config = MODEL_CONFIG[modelTier];

  const params = {
    model: config.model,
    messages,
    max_tokens: options.maxTokens || config.maxTokens,
    stream: options.stream || false,
  };

  // Only add temperature for non-o1 models
  if (modelTier !== 'pro') {
    params.temperature = options.temperature || config.temperature;
  }

  try {
    const response = await openai.chat.completions.create(params);
    return response;
  } catch (error) {
    console.error(`Error generating completion with ${modelTier}:`, error);
    throw error;
  }
}

// Verify answer against source documents (Layer 2 verification)
export async function verifyAnswer(answer, sourceChunks) {
  const verificationPrompt = `You are a legal fact-checker. Verify if the following answer is grounded in the provided source documents.

Answer to verify:
${answer}

Source documents:
${sourceChunks.map((chunk, idx) => `[${idx + 1}] ${chunk.content}`).join('\n\n')}

Check for:
1. Factual accuracy against sources
2. Unsupported claims or hallucinations
3. Citation correctness
4. Internal contradictions

Return JSON:
{
  "is_verified": true/false,
  "confidence": 0.0-1.0,
  "issues": ["list of issues found"],
  "warnings": ["list of warnings"]
}`;

  try {
    const response = await generateChatCompletion([
      { role: 'system', content: 'You are a legal verification expert.' },
      { role: 'user', content: verificationPrompt }
    ], 'standard', { temperature: 0.1 });

    const result = JSON.parse(response.choices[0].message.content);
    return result;
  } catch (error) {
    console.error('Error verifying answer:', error);
    return {
      is_verified: false,
      confidence: 0,
      issues: ['Verification failed'],
      warnings: ['Could not verify answer']
    };
  }
}

export default openai;
