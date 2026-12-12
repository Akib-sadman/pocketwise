import { env } from '../config/env.js'
import { createChatCompletion as groqCreateChatCompletion } from './groqClient.js'
import { createChatCompletion as geminiCreateChatCompletion } from './geminiClient.js'
import { logger } from '../lib/logger.js'

function buildProviderChain() {
  const chain = [{ name: 'groq', createChatCompletion: groqCreateChatCompletion }]
  if (env.GEMINI_API_KEY) {
    chain.push({ name: 'gemini', createChatCompletion: geminiCreateChatCompletion })
  }
  return chain
}

export async function createChatCompletion(messages, options = {}) {
  const chain = buildProviderChain()
  let lastError

  for (let i = 0; i < chain.length; i++) {
    const provider = chain[i]
    try {
      return await provider.createChatCompletion(messages, options)
    } catch (err) {
      lastError = err
      const hasNext = i < chain.length - 1
      logger.warn('ai provider call failed', { provider: provider.name, status: err?.status, willFailover: hasNext })
      if (!hasNext) throw err
    }
  }

  throw lastError
}
