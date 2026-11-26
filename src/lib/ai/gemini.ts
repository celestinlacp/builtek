import { GoogleGenerativeAI, TaskType } from '@google/generative-ai'

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!)

const embeddingModel = genAI.getGenerativeModel({ model: 'text-embedding-004' })

/**
 * Genera embeddings de 768 dimensiones para un array de textos.
 * Usa Gemini text-embedding-004 con batchEmbedContents.
 * Retorna un array de vectores, uno por texto de entrada.
 */
export async function embedTexts(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return []

  const result = await embeddingModel.batchEmbedContents({
    requests: texts.map(text => ({
      content: { parts: [{ text }], role: 'user' },
      taskType: TaskType.RETRIEVAL_DOCUMENT,
    })),
  })

  return result.embeddings.map(e => e.values)
}
