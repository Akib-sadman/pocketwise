import { env } from '../config/env.js'

const GROQ_CHAT_URL = 'https://api.groq.com/openai/v1/chat/completions'

export class GroqProviderError extends Error {
  constructor(message, status = 502, cause) {
    super(message, cause !== undefined ? { cause } : undefined)
    this.name = 'GroqProviderError'
    this.status = status
  }
}

export async function createChatCompletion(messages, { tools } = {}) {
  let response
  try {
    response = await fetch(GROQ_CHAT_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.GROQ_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: env.GROQ_MODEL,
        messages,
        ...(tools ? { tools, tool_choice: 'auto' } : {}),
        max_tokens: 1024,
      }),
      signal: AbortSignal.timeout(45000),
    })
  } catch (err) {
    throw new GroqProviderError('The AI assistant is temporarily unavailable', 502, err)
  }

  if (response.status === 429) {
    throw new GroqProviderError('The AI assistant is receiving too many requests right now - try again in a moment.', 429, new Error('Groq rate limit'))
  }
  if (!response.ok) {
    const bodyText = await response.text().catch(() => '')
    throw new GroqProviderError('The AI assistant is temporarily unavailable', 502, new Error(`Groq returned HTTP ${response.status}: ${bodyText}`))
  }

  const json = await response.json()
  const message = json.choices?.[0]?.message
  if (!message) {
    throw new GroqProviderError('The AI assistant is temporarily unavailable', 502, new Error('Groq returned an unexpected response shape'))
  }
  return message
}
