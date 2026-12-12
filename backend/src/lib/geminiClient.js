import { env } from '../config/env.js'

const GEMINI_MODEL = env.GEMINI_MODEL
const GEMINI_URL = () => `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`

export class GeminiProviderError extends Error {
  constructor(message, status = 502, cause) {
    super(message, cause !== undefined ? { cause } : undefined)
    this.name = 'GeminiProviderError'
    this.status = status
  }
}

function toGeminiTools(tools) {
  if (!tools || tools.length === 0) return undefined
  return [{ functionDeclarations: tools.map((t) => ({ name: t.function.name, description: t.function.description, parameters: t.function.parameters })) }]
}

function toGeminiContents(messages) {
  const systemMessage = messages.find((m) => m.role === 'system')
  const callIdToName = new Map()
  for (const m of messages) {
    if (m.role === 'assistant') {
      for (const call of m.tool_calls || []) callIdToName.set(call.id, call.function.name)
    }
  }

  const contents = []
  for (const m of messages) {
    if (m.role === 'system') continue
    if (m.role === 'user') {
      contents.push({ role: 'user', parts: [{ text: m.content ?? '' }] })
    } else if (m.role === 'assistant') {
      const parts = []
      if (m.content) parts.push({ text: m.content })
      for (const call of m.tool_calls || []) {
        let args = {}
        try {
          args = call.function.arguments ? JSON.parse(call.function.arguments) : {}
        } catch {
        }
        parts.push({
          functionCall: { name: call.function.name, args },
          ...(call._geminiThoughtSignature ? { thoughtSignature: call._geminiThoughtSignature } : {}),
        })
      }
      contents.push({ role: 'model', parts })
    } else if (m.role === 'tool') {
      const name = callIdToName.get(m.tool_call_id) || m.tool_call_id
      let response
      try {
        response = JSON.parse(m.content)
      } catch {
        response = { result: m.content }
      }
      contents.push({ role: 'user', parts: [{ functionResponse: { name, response } }] })
    }
  }
  return { systemInstruction: systemMessage ? { parts: [{ text: systemMessage.content }] } : undefined, contents }
}

let syntheticIdCounter = 0

function fromGeminiCandidate(candidate) {
  const parts = candidate?.content?.parts || []
  const textParts = parts.filter((p) => typeof p.text === 'string').map((p) => p.text)
  const functionCallParts = parts.filter((p) => p.functionCall)

  if (functionCallParts.length === 0) {
    return { role: 'assistant', content: textParts.join('') || null }
  }

  return {
    role: 'assistant',
    content: textParts.join('') || null,
    tool_calls: functionCallParts.map((p) => ({
      id: p.functionCall.id || `gemini-synthetic-${Date.now()}-${syntheticIdCounter++}`,
      type: 'function',
      function: { name: p.functionCall.name, arguments: JSON.stringify(p.functionCall.args || {}) },
      ...(p.thoughtSignature ? { _geminiThoughtSignature: p.thoughtSignature } : {}),
    })),
  }
}

export async function createChatCompletion(messages, { tools } = {}) {
  const { systemInstruction, contents } = toGeminiContents(messages)

  let response
  try {
    response = await fetch(GEMINI_URL(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
      body: JSON.stringify({
        contents,
        ...(systemInstruction ? { systemInstruction } : {}),
        ...(tools ? { tools: toGeminiTools(tools) } : {}),
        generationConfig: { maxOutputTokens: 1024 },
      }),
      signal: AbortSignal.timeout(45000),
    })
  } catch (err) {
    throw new GeminiProviderError('The AI assistant is temporarily unavailable', 502, err)
  }

  if (response.status === 429) {
    throw new GeminiProviderError('The AI assistant is receiving too many requests right now - try again in a moment.', 429, new Error('Gemini rate limit'))
  }
  if (!response.ok) {
    const bodyText = await response.text().catch(() => '')
    throw new GeminiProviderError('The AI assistant is temporarily unavailable', 502, new Error(`Gemini returned HTTP ${response.status}: ${bodyText}`))
  }

  const json = await response.json()
  const candidate = json.candidates?.[0]
  if (!candidate) {
    throw new GeminiProviderError('The AI assistant is temporarily unavailable', 502, new Error('Gemini returned an unexpected response shape'))
  }
  return fromGeminiCandidate(candidate)
}
