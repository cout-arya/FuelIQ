/**
 * Single source of truth for the embedding pipeline.
 *
 * The offline indexing scripts and the runtime query path MUST use the same
 * model and dimensions. A mismatch makes Pinecone reject every query with a
 * dimension error (which used to be swallowed silently, so RAG always looked
 * "empty" and macros fell back to the LLM's imagination).
 */
const EMBEDDING_MODEL = 'gemini-embedding-001';
const EMBEDDING_DIMENSIONS = 3072;
const PINECONE_DEFAULT_INDEX = 'fueliq-nutrition';

// Gemini task types improve retrieval quality when the same model is used for
// both the stored chunks and the incoming search query.
const EMBEDDING_TASK_TYPES = {
    document: 'RETRIEVAL_DOCUMENT',
    query: 'RETRIEVAL_QUERY',
};

module.exports = {
    EMBEDDING_MODEL,
    EMBEDDING_DIMENSIONS,
    PINECONE_DEFAULT_INDEX,
    EMBEDDING_TASK_TYPES,
};
