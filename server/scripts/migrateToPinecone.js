require('dotenv').config();
const fs = require('fs').promises;
const path = require('path');
const { Pinecone } = require('@pinecone-database/pinecone');
const {
    EMBEDDING_DIMENSIONS,
    PINECONE_DEFAULT_INDEX,
} = require('../config/embeddings');

const EMBEDDINGS_FILE = path.join(__dirname, '../data/vectors/nutrition_embeddings.json');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function createIndexIfNeeded(pinecone, indexName) {
    const existingIndexes = (await pinecone.listIndexes()).indexes || [];
    const existing = existingIndexes.find((idx) => idx.name === indexName);

    if (existing) {
        if (existing.dimension === EMBEDDING_DIMENSIONS) {
            console.log(`Index ${indexName} already exists with the correct dimension.`);
            return;
        }

        console.log(
            `Index ${indexName} has dimension ${existing.dimension}, expected ${EMBEDDING_DIMENSIONS}. Recreating...`
        );
        await pinecone.deleteIndex(indexName);
        await sleep(10000);
    }

    console.log(`Creating index ${indexName} with dimension ${EMBEDDING_DIMENSIONS}...`);
    await pinecone.createIndex({
        name: indexName,
        dimension: EMBEDDING_DIMENSIONS,
        metric: 'cosine',
        spec: { serverless: { cloud: 'aws', region: 'us-east-1' } },
    });
    console.log('Waiting for index to be ready...');
    await sleep(15000);
}

async function migrate() {
    console.log('Starting migration to Pinecone...');
    if (!process.env.PINECONE_API_KEY) {
        throw new Error('PINECONE_API_KEY is missing in .env');
    }

    const indexName = process.env.PINECONE_INDEX_NAME || PINECONE_DEFAULT_INDEX;
    const pinecone = new Pinecone({ apiKey: process.env.PINECONE_API_KEY });

    await createIndexIfNeeded(pinecone, indexName);

    const index = pinecone.Index(indexName);

    console.log('Loading JSON file...');
    let data;
    try {
        data = await fs.readFile(EMBEDDINGS_FILE, 'utf-8');
    } catch (err) {
        throw new Error(
            `Could not read ${EMBEDDINGS_FILE}. Run "npm run embed" first.`
        );
    }
    const records = JSON.parse(data);

    const pineconeRecords = records
        .filter((record) => Array.isArray(record.embedding) && record.embedding.length === EMBEDDING_DIMENSIONS)
        .map((record) => ({
            id: record.id || Math.random().toString(36).substring(7),
            values: record.embedding,
            metadata: {
                text: record.text || '',
                source: record.source || 'unknown',
            },
        }));

    const skipped = records.length - pineconeRecords.length;
    if (skipped > 0) {
        console.warn(`Skipped ${skipped} records with an unexpected embedding dimension.`);
    }

    console.log(`Uploading ${pineconeRecords.length} vectors to Pinecone in batches...`);

    const batchSize = 100;
    for (let i = 0; i < pineconeRecords.length; i += batchSize) {
        const batch = pineconeRecords.slice(i, i + batchSize);
        if (batch.length === 0) continue;

        try {
            // Newest SDK shape
            await index.upsert({ records: batch });
        } catch (err) {
            // Older SDK shape
            await index.upsert(batch);
        }
        console.log(`Uploaded batch ${i / batchSize + 1} / ${Math.ceil(pineconeRecords.length / batchSize)}`);
    }

    console.log('Migration complete!');
}

migrate().catch((err) => {
    console.error('Migration failed:', err.message);
    process.exit(1);
});
