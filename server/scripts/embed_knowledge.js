/**
 * FuelIQ Knowledge Base Embedder
 *
 * Reads all text files from the knowledge base and Indian food database,
 * chunks them, generates Gemini embeddings, and saves to the JSON vector store.
 * Run `npm run pinecone:migrate` afterwards to push the vectors to Pinecone.
 *
 * Usage: node scripts/embed_knowledge.js
 */

const fs = require('fs').promises;
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const { GoogleGenerativeAI } = require('@google/generative-ai');
const {
    EMBEDDING_MODEL,
    EMBEDDING_DIMENSIONS,
    EMBEDDING_TASK_TYPES,
} = require('../config/embeddings');

const KNOWLEDGE_DIR = path.join(__dirname, '../../knowledge/nutrition');
const FOOD_DB_DIR = path.join(__dirname, '../data');
const OUTPUT_DIR = path.join(__dirname, '../data/vectors');
const OUTPUT_FILE = path.join(OUTPUT_DIR, 'nutrition_embeddings.json');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function generateEmbedding(text) {
    const apiKey = process.env.GEMINI_API_KEY || process.env.gemini_key;
    if (!apiKey) throw new Error('GEMINI_API_KEY or gemini_key not set in .env');

    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({ model: EMBEDDING_MODEL });
    const result = await model.embedContent({
        content: { role: 'user', parts: [{ text }] },
        taskType: EMBEDDING_TASK_TYPES.document,
    });

    return result.embedding.values;
}

function chunkText(text, source, maxChunkSize = 1500) {
    // Split by section headers (═══ lines) or double newlines
    const sections = text.split(/═{3,}/).filter((s) => s.trim());
    const chunks = [];

    for (const section of sections) {
        const trimmed = section.trim();
        if (trimmed.length === 0) continue;

        if (trimmed.length <= maxChunkSize) {
            chunks.push({ text: trimmed, source });
        } else {
            const subSections = trimmed.split(/\n\n+/);
            let current = '';

            for (const sub of subSections) {
                if ((current + '\n\n' + sub).length > maxChunkSize && current.length > 0) {
                    chunks.push({ text: current.trim(), source });
                    current = sub;
                } else {
                    current = current ? current + '\n\n' + sub : sub;
                }
            }
            if (current.trim()) {
                chunks.push({ text: current.trim(), source });
            }
        }
    }

    return chunks;
}

async function loadTextFiles(directory, label) {
    const chunks = [];
    try {
        const files = await fs.readdir(directory);
        for (const file of files) {
            if (!file.endsWith('.txt')) continue;
            const filePath = path.join(directory, file);
            const stat = await fs.stat(filePath);
            if (!stat.isFile()) continue;

            const content = await fs.readFile(filePath, 'utf-8');
            const fileChunks = chunkText(content, file);
            console.log(`  📄 ${file}: ${fileChunks.length} chunks`);
            chunks.push(...fileChunks);
        }
    } catch (err) {
        console.warn(`  ⚠ ${label} directory not found, skipping (${directory})`);
    }
    return chunks;
}

async function main() {
    console.log('═══════════════════════════════════════');
    console.log('  FuelIQ Knowledge Base Embedder');
    console.log('═══════════════════════════════════════\n');
    console.log(`  Model: ${EMBEDDING_MODEL} (${EMBEDDING_DIMENSIONS}-dim)\n`);

    const allChunks = [
        ...(await loadTextFiles(KNOWLEDGE_DIR, 'Knowledge')),
        ...(await loadTextFiles(FOOD_DB_DIR, 'Food database')),
    ];

    console.log(`\n  Total chunks to embed: ${allChunks.length}\n`);

    if (allChunks.length === 0) {
        console.log('  No content to embed. Exiting.');
        return;
    }

    const embeddings = [];
    for (let i = 0; i < allChunks.length; i++) {
        const chunk = allChunks[i];
        const id = `${chunk.source.replace('.txt', '')}_chunk_${i}`;

        try {
            process.stdout.write(`  Embedding ${i + 1}/${allChunks.length}: ${id}...`);
            const embedding = await generateEmbedding(chunk.text);

            if (embedding.length !== EMBEDDING_DIMENSIONS) {
                throw new Error(
                    `Expected ${EMBEDDING_DIMENSIONS} dimensions but received ${embedding.length}`
                );
            }

            embeddings.push({ id, source: chunk.source, text: chunk.text, embedding });
            console.log(` ✓ (${embedding.length}-dim)`);

            // Stay comfortably under the free tier quota.
            if (i < allChunks.length - 1) {
                await sleep(250);
            }
        } catch (err) {
            console.log(` ✗ ERROR: ${err.message}`);
            if (err.message?.includes('429') || err.message?.includes('quota')) {
                console.log('  ⏳ Rate limited. Waiting 10s...');
                await sleep(10000);
                i--; // Retry this chunk
            }
        }
    }

    await fs.mkdir(OUTPUT_DIR, { recursive: true });
    console.log(`\n  💾 Saving ${embeddings.length} embeddings to ${OUTPUT_FILE}...`);
    await fs.writeFile(OUTPUT_FILE, JSON.stringify(embeddings, null, 2));
    console.log('  ✅ Done! Vector store updated.\n');

    const sources = [...new Set(embeddings.map((e) => e.source))];
    console.log('  Sources embedded:');
    sources.forEach((s) => {
        const count = embeddings.filter((e) => e.source === s).length;
        console.log(`    - ${s}: ${count} chunks`);
    });
}

main().catch((err) => {
    console.error('\n  ❌ Fatal error:', err.message);
    process.exit(1);
});
