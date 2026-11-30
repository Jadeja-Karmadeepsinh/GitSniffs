import type { CodeChunk } from "@/features/reviews/types/review";
import { getPineconeIndex } from "@/features/pinecone/client";

//TODO: Learn about all these
const CONTEXT_RESULTS = 10;

export function buildPrNamespace(repoFullName: string, prNumber: number) {
    return `${repoFullName.replace("/", "--")}--pr-${prNumber}`;
}

const UPSERT_BATCH_SIZE = 90;

export async function saveChunksToPinecone(
    namespace: string,
    chunks: CodeChunk[]
) {
    const index = getPineconeIndex();
    const nonEmptyChunks = chunks.filter((chunk) => chunk.text.trim().length > 0);

    for (let start = 0; start < nonEmptyChunks.length; start += UPSERT_BATCH_SIZE) {
        const batch = nonEmptyChunks.slice(start, start + UPSERT_BATCH_SIZE);

        const documents = batch.map((chunk) => ({
            _id: chunk.id,
            chunk_text: chunk.text,
            filePath: chunk.filePath,
        }));

        // namespace() scopes documents so this PR never mixes with repo-wide sync data
        await index.namespace(namespace).documents.upsert({ documents });
    }
}

export async function searchPrContext(namespace: string, query: string) {
    if (!query.trim()) {
        return [];
    }

    const index = getPineconeIndex();

    const response = await index.namespace(namespace).documents.search({
        scoreBy: [{ type: "embed", field: "chunk_text", query }],
        topK: CONTEXT_RESULTS,
        includeFields: ["chunk_text", "filePath"],
    });

    const snippets: string[] = [];

    for (const match of response.matches) {
        const chunkText =
            typeof match.chunk_text === "string" ? match.chunk_text : undefined;
        const filePath =
            typeof match.filePath === "string" ? match.filePath : undefined;

        if (!chunkText) {
            continue;
        }

        snippets.push(`File: ${filePath}\n${chunkText}`);
    }

    return snippets;
}
