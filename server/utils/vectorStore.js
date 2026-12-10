const { GoogleGenerativeAI } = require('@google/generative-ai');
const { Pinecone } = require('@pinecone-database/pinecone');
const {
    EMBEDDING_MODEL,
    EMBEDDING_DIMENSIONS,
    PINECONE_DEFAULT_INDEX,
    EMBEDDING_TASK_TYPES,
} = require('../config/embeddings');

let cachedIndex = null;
let hasWarnedAboutMissingKey = false;

function getIndex() {
    if (cachedIndex) return cachedIndex;

    if (!process.env.PINECONE_API_KEY) {
        if (!hasWarnedAboutMissingKey) {
            console.warn('⚠️  PINECONE_API_KEY is not set — vector search is disabled.');
            hasWarnedAboutMissingKey = true;
        }
        throw new Error('PINECONE_API_KEY is missing');
    }

    const pinecone = new Pinecone({ apiKey: process.env.PINECONE_API_KEY });
    cachedIndex = pinecone.Index(process.env.PINECONE_INDEX_NAME || PINECONE_DEFAULT_INDEX);
    return cachedIndex;
}

/**
 * Generate an embedding with the exact model used by the indexing scripts.
 * `taskType` should be RETRIEVAL_DOCUMENT when storing chunks and
 * RETRIEVAL_QUERY when embedding a search query.
 */
async function generateEmbedding(text, taskType = EMBEDDING_TASK_TYPES.query) {
    const apiKey = process.env.GEMINI_API_KEY || process.env.gemini_key;
    if (!apiKey) throw new Error('GEMINI_API_KEY / gemini_key not configured');

    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({ model: EMBEDDING_MODEL });
    const result = await model.embedContent({
        content: { role: 'user', parts: [{ text }] },
        taskType,
    });

    const values = result.embedding?.values || [];
    if (values.length && values.length !== EMBEDDING_DIMENSIONS) {
        console.warn(
            `[VectorStore] Embedding dimension ${values.length} does not match the configured ${EMBEDDING_DIMENSIONS}. ` +
            'Check PINECONE_INDEX_NAME and the embed_knowledge.js output.'
        );
    }

    return values;
}

/**
 * Perform similarity search using Pinecone.
 */
async function similaritySearch(queryEmbedding, topK = 3) {
    try {
        const index = getIndex();
        const response = await index.query({
            vector: queryEmbedding,
            topK,
            includeMetadata: true,
        });

        if (!response.matches) return [];

        return response.matches.map((match) => ({
            id: match.id,
            source: match.metadata?.source,
            text: match.metadata?.text,
            score: match.score,
        }));
    } catch (error) {
        console.error('[VectorStore] Pinecone search failed:', error.message);
        return [];
    }
}

async function retrieveContext(queryText, topK = 3) {
    try {
        const queryEmbedding = await generateEmbedding(queryText, EMBEDDING_TASK_TYPES.query);
        return await similaritySearch(queryEmbedding, topK);
    } catch (error) {
        console.error('[VectorStore] Context retrieval failed:', error.message);
        return [];
    }
}

function formatContextForPrompt(documents) {
    if (!documents || documents.length === 0) return '';
    return documents
        .map((doc, i) => `[Source ${i + 1}: ${doc.source || 'unknown'}]\n${doc.text || ''}`)
        .join('\n\n---\n\n');
}

module.exports = {
    generateEmbedding,
    similaritySearch,
    retrieveContext,
    formatContextForPrompt,
    EMBEDDING_MODEL,
    EMBEDDING_DIMENSIONS,
    PINECONE_DEFAULT_INDEX,
    EMBEDDING_TASK_TYPES,
};
