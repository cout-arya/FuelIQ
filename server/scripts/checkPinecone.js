require('dotenv').config();
const { Pinecone } = require('@pinecone-database/pinecone');
const {
    PINECONE_DEFAULT_INDEX,
    EMBEDDING_TASK_TYPES,
} = require('../config/embeddings');

async function checkPinecone() {
    try {
        console.log('Connecting to Pinecone...');
        const pinecone = new Pinecone({ apiKey: process.env.PINECONE_API_KEY });
        const indexName = process.env.PINECONE_INDEX_NAME || PINECONE_DEFAULT_INDEX;
        const index = pinecone.Index(indexName);

        console.log('\n--- 📊 Index Statistics ---');
        const stats = await index.describeIndexStats();
        console.log(`Total Vectors Stored: ${stats.totalRecordCount}`);
        console.log(`Dimension: ${stats.dimension}`);
        console.log(`Index Fullness: ${stats.indexFullness}`);

        if (stats.totalRecordCount === 0) {
            console.log('❌ No vectors found in Pinecone!');
            return;
        }

        console.log('\n--- 🔍 Running Test Similarity Search ---');

        // Use the same embedding path as the application so this also verifies
        // that the query model/dimension matches the index.
        const vectorStore = require('../utils/vectorStore');
        const queryEmbedding = await vectorStore.generateEmbedding(
            'aloo paratha',
            EMBEDDING_TASK_TYPES.query
        );

        const queryResponse = await index.query({
            vector: queryEmbedding,
            topK: 2,
            includeMetadata: true,
        });

        console.log(`Successfully retrieved ${queryResponse.matches.length} matches.`);

        if (queryResponse.matches.length > 0) {
            console.log('\nTop Match Data:');
            console.log(`ID: ${queryResponse.matches[0].id}`);
            console.log(`Score: ${queryResponse.matches[0].score}`);
            console.log(`Source: ${queryResponse.matches[0].metadata?.source}`);
            console.log(`Text Preview: ${queryResponse.matches[0].metadata?.text?.substring(0, 100)}...`);
            console.log('\n✅ Pinecone integration is working.');
        }
    } catch (error) {
        console.error('Error checking Pinecone:', error.message);
        process.exitCode = 1;
    }
}

checkPinecone();
