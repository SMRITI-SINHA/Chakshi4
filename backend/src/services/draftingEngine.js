import { generateChatCompletion, calculateCost, selectModel } from '../config/openai.js';
import { trackCost } from '../utils/costTracker.js';
import { pool } from '../config/database.js';

/**
 * Legal drafting engine with template-based generation
 */
export async function generateLegalDraft(request) {
  const {
    draftType,
    facts = {},
    parties = [],
    jurisdiction = 'India',
    templateId = null,
    userId = null,
    stakes = 'medium',
  } = request;

  console.log(`📝 Generating ${draftType} draft...`);

  try {
    // Step 1: Load template if provided
    let template = null;
    if (templateId) {
      template = await loadTemplate(templateId);
    }

    // Step 2: Determine model based on draft complexity
    const modelTier = selectDraftModel(draftType, stakes);

    // Step 3: Generate draft
    const { draft, cost, metadata } = await generateDraftContent(
      draftType,
      facts,
      parties,
      jurisdiction,
      template,
      modelTier
    );

    // Step 4: Format the draft
    const formattedDraft = formatLegalDraft(draft, draftType, parties);

    // Step 5: Track cost
    if (userId) {
      await trackCost({
        userId,
        operationType: 'drafting',
        model: modelTier,
        cost,
        metadata: { draftType, stakes }
      });
    }

    console.log(`✅ Draft generated successfully (₹${cost.toFixed(2)})`);

    return {
      draft: formattedDraft,
      draftType,
      model: modelTier,
      cost,
      metadata,
    };
  } catch (error) {
    console.error('❌ Error generating draft:', error);
    throw error;
  }
}

/**
 * Select appropriate model for drafting
 */
function selectDraftModel(draftType, stakes) {
  const highStakesDrafts = [
    'supreme_court_petition',
    'high_court_petition',
    'constitutional_petition',
    'complex_contract'
  ];

  const mediumComplexityDrafts = [
    'written_statement',
    'appeal',
    'revision_petition',
    'contract',
    'agreement'
  ];

  if (stakes === 'high' || highStakesDrafts.includes(draftType)) {
    return 'pro'; // o1-pro for high-stakes judicial drafts
  } else if (mediumComplexityDrafts.includes(draftType)) {
    return 'standard'; // GPT-4 for fact-heavy drafts
  } else {
    return 'mini'; // GPT-4o-mini for basic drafts
  }
}

/**
 * Generate draft content
 */
async function generateDraftContent(draftType, facts, parties, jurisdiction, template, modelTier) {
  const systemPrompt = `You are an expert legal drafting assistant specializing in Indian law.

DRAFTING RULES:
1. Follow proper legal format and structure
2. Use appropriate legal terminology
3. Include all necessary sections and clauses
4. Ensure factual accuracy based on provided information
5. Cite relevant statutes and precedents
6. Maintain professional tone
7. Number all sections and paragraphs correctly`;

  let userPrompt = `Generate a ${draftType} for ${jurisdiction} jurisdiction.

`;

  if (template) {
    userPrompt += `BASE TEMPLATE:\n${template.content}\n\n`;
  }

  userPrompt += `PARTIES:
${parties.map((p, idx) => `${idx + 1}. ${p.role}: ${p.name} - ${p.details || 'N/A'}`).join('\n')}

FACTS:
${Object.entries(facts).map(([key, value]) => `${key}: ${value}`).join('\n')}

REQUIREMENTS FOR ${draftType.toUpperCase()}:
${getDraftRequirements(draftType)}

Generate a complete, ready-to-file draft following all legal formalities.`;

  const response = await generateChatCompletion([
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userPrompt }
  ], modelTier, { maxTokens: 4000 });

  const draft = response.choices[0].message.content;
  const usage = response.usage;
  const cost = calculateCost(modelTier, usage.prompt_tokens, usage.completion_tokens);

  return {
    draft,
    cost,
    metadata: {
      inputTokens: usage.prompt_tokens,
      outputTokens: usage.completion_tokens,
      templateUsed: template !== null,
    }
  };
}

/**
 * Get specific requirements for each draft type
 */
function getDraftRequirements(draftType) {
  const requirements = {
    'notice': `- Clear subject line
- Proper addressing
- Statement of facts
- Legal basis
- Demand/request
- Timeline for compliance
- Consequences of non-compliance`,

    'petition': `- Title and case details
- Jurisdiction statement
- Parties description
- Statement of facts (chronological)
- Grounds/prayers
- Legal provisions cited
- Affidavit
- Verification clause`,

    'written_statement': `- Title with case number
- Statement of jurisdiction
- Admission/denial of facts (paragraph-wise)
- Counter-claims (if any)
- Legal defenses
- Prayer
- Verification`,

    'contract': `- Title and date
- Parties with full details
- Recitals/whereas clauses
- Definitions
- Terms and conditions
- Rights and obligations
- Termination clause
- Dispute resolution
- Governing law
- Signatures and witnesses`,

    'application': `- Court/authority details
- Case details (if applicable)
- Subject
- Facts
- Grounds
- Prayer
- Verification`,

    'appeal': `- Appellate court details
- Lower court order details
- Grounds of appeal
- Points for determination
- Arguments
- Prayer
- Verification`,

    'default': `- Proper heading
- All necessary sections
- Legal citations
- Proper formatting
- Verification/affidavit`
  };

  return requirements[draftType] || requirements['default'];
}

/**
 * Format legal draft with proper structure
 */
function formatLegalDraft(draft, draftType, parties) {
  // Add header
  let formatted = `IN THE ${getCourtName(draftType)}\n`;
  formatted += `AT ${getCityName()}\n\n`;
  formatted += `${draftType.toUpperCase().replace(/_/g, ' ')}\n\n`;

  // Add parties section for court documents
  if (['petition', 'written_statement', 'appeal'].includes(draftType)) {
    formatted += formatParties(parties);
    formatted += '\n\n';
  }

  // Add main content
  formatted += draft;

  // Add footer
  formatted += `\n\n`;
  formatted += `Date: ${new Date().toLocaleDateString('en-IN')}\n`;
  formatted += `Place: _________________\n\n`;
  formatted += `(Signature of Counsel/Party)\n`;

  return formatted;
}

/**
 * Format parties section
 */
function formatParties(parties) {
  let formatted = '';

  const petitioners = parties.filter(p => ['petitioner', 'plaintiff', 'appellant'].includes(p.role?.toLowerCase()));
  const respondents = parties.filter(p => ['respondent', 'defendant', 'opposite party'].includes(p.role?.toLowerCase()));

  if (petitioners.length > 0) {
    formatted += petitioners.map((p, idx) =>
      `${idx + 1}. ${p.name}\n    ${p.details || ''}`
    ).join('\n');
    formatted += '\n... Petitioner(s)\n\n';
  }

  formatted += 'VERSUS\n\n';

  if (respondents.length > 0) {
    formatted += respondents.map((p, idx) =>
      `${idx + 1}. ${p.name}\n    ${p.details || ''}`
    ).join('\n');
    formatted += '\n... Respondent(s)\n';
  }

  return formatted;
}

/**
 * Get court name based on draft type
 */
function getCourtName(draftType) {
  if (draftType.includes('supreme')) return 'SUPREME COURT OF INDIA';
  if (draftType.includes('high')) return 'HIGH COURT';
  if (draftType.includes('district')) return 'DISTRICT COURT';
  return 'COURT';
}

/**
 * Get city name (placeholder)
 */
function getCityName() {
  return 'NEW DELHI';
}

/**
 * Load template from database
 */
async function loadTemplate(templateId) {
  const result = await pool.query(
    'SELECT * FROM documents WHERE id = $1 AND category = $2',
    [templateId, 'Templates']
  );

  if (result.rows.length === 0) {
    return null;
  }

  return {
    id: result.rows[0].id,
    title: result.rows[0].title,
    content: result.rows[0].content_text,
  };
}

export default generateLegalDraft;
