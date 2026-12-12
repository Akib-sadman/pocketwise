import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest'
import { startTestEnv, stopTestEnv } from './setup.js'

vi.mock('../src/lib/groqClient.js', async () => {
  const actual = await vi.importActual('../src/lib/groqClient.js')
  return { ...actual, createChatCompletion: vi.fn() }
})
vi.mock('../src/lib/geminiClient.js', async () => {
  const actual = await vi.importActual('../src/lib/geminiClient.js')
  return { ...actual, createChatCompletion: vi.fn() }
})

beforeAll(async () => {
  await startTestEnv()
})

afterAll(async () => {
  await stopTestEnv()
})

describe('aiProviderRouter: Gemini not configured', () => {
  beforeEach(() => {
    process.env.GEMINI_API_KEY = ''
    vi.resetModules()
  })

  it('only ever tries Groq, and its error propagates unmodified on failure', async () => {
    const { GroqProviderError } = await import('../src/lib/groqClient.js')
    const { createChatCompletion: groqCreate } = await import('../src/lib/groqClient.js')
    const { createChatCompletion: geminiCreate } = await import('../src/lib/geminiClient.js')
    const groqError = new GroqProviderError('rate limited', 429)
    groqCreate.mockRejectedValueOnce(groqError)

    const { createChatCompletion } = await import('../src/lib/aiProviderRouter.js')
    await expect(createChatCompletion([{ role: 'user', content: 'hi' }])).rejects.toBe(groqError)
    expect(geminiCreate).not.toHaveBeenCalled()
  })

  it('returns Groq\'s result directly on success', async () => {
    const { createChatCompletion: groqCreate } = await import('../src/lib/groqClient.js')
    groqCreate.mockResolvedValueOnce({ role: 'assistant', content: 'hello' })

    const { createChatCompletion } = await import('../src/lib/aiProviderRouter.js')
    const result = await createChatCompletion([{ role: 'user', content: 'hi' }])
    expect(result).toEqual({ role: 'assistant', content: 'hello' })
  })
})

describe('aiProviderRouter: Gemini configured as fallback', () => {
  beforeEach(() => {
    process.env.GEMINI_API_KEY = 'test-gemini-key-not-real'
    vi.resetModules()
  })

  it('fails over to Gemini when Groq is rate-limited, and returns Gemini\'s answer', async () => {
    const { GroqProviderError } = await import('../src/lib/groqClient.js')
    const { createChatCompletion: groqCreate } = await import('../src/lib/groqClient.js')
    const { createChatCompletion: geminiCreate } = await import('../src/lib/geminiClient.js')
    groqCreate.mockRejectedValueOnce(new GroqProviderError('rate limited', 429))
    geminiCreate.mockResolvedValueOnce({ role: 'assistant', content: 'answered by gemini' })

    const { createChatCompletion } = await import('../src/lib/aiProviderRouter.js')
    const result = await createChatCompletion([{ role: 'user', content: 'hi' }])
    expect(result).toEqual({ role: 'assistant', content: 'answered by gemini' })
    expect(groqCreate).toHaveBeenCalledTimes(1)
    expect(geminiCreate).toHaveBeenCalledTimes(1)
  })

  it('does not call Gemini at all when Groq succeeds', async () => {
    const { createChatCompletion: groqCreate } = await import('../src/lib/groqClient.js')
    const { createChatCompletion: geminiCreate } = await import('../src/lib/geminiClient.js')
    groqCreate.mockResolvedValueOnce({ role: 'assistant', content: 'answered by groq' })

    const { createChatCompletion } = await import('../src/lib/aiProviderRouter.js')
    const result = await createChatCompletion([{ role: 'user', content: 'hi' }])
    expect(result).toEqual({ role: 'assistant', content: 'answered by groq' })
    expect(geminiCreate).not.toHaveBeenCalled()
  })

  it('propagates Gemini\'s error when BOTH providers fail (last error in the chain)', async () => {
    const { GroqProviderError } = await import('../src/lib/groqClient.js')
    const { GeminiProviderError } = await import('../src/lib/geminiClient.js')
    const { createChatCompletion: groqCreate } = await import('../src/lib/groqClient.js')
    const { createChatCompletion: geminiCreate } = await import('../src/lib/geminiClient.js')
    groqCreate.mockRejectedValueOnce(new GroqProviderError('groq down', 502))
    const geminiError = new GeminiProviderError('gemini down too', 502)
    geminiCreate.mockRejectedValueOnce(geminiError)

    const { createChatCompletion } = await import('../src/lib/aiProviderRouter.js')
    await expect(createChatCompletion([{ role: 'user', content: 'hi' }])).rejects.toBe(geminiError)
  })
})

describe('geminiClient message translation (round-trip against a hand-built mock response)', () => {
  beforeEach(() => {
    vi.resetModules()
  })

  it('uses Gemini\'s own function-call id and carries thoughtSignature through, when present', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [{
          content: {
            role: 'model',
            parts: [{ functionCall: { name: 'get_accounts', args: {}, id: 'call_real_123' }, thoughtSignature: 'opaque-sig-abc' }],
          },
        }],
      }),
    })))
    process.env.GEMINI_API_KEY = 'test-key'
    const geminiActual = await vi.importActual('../src/lib/geminiClient.js')
    const result = await geminiActual.createChatCompletion([
      { role: 'system', content: 'You are a helpful assistant.' },
      { role: 'user', content: 'What are my accounts?' },
    ])
    expect(result.tool_calls).toHaveLength(1)
    expect(result.tool_calls[0].function.name).toBe('get_accounts')
    expect(result.tool_calls[0].id).toBe('call_real_123')
    expect(result.tool_calls[0]._geminiThoughtSignature).toBe('opaque-sig-abc')
    vi.unstubAllGlobals()
  })

  it('synthesizes a fallback id when Gemini omits one', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'get_accounts', args: {} } }] } }],
      }),
    })))
    process.env.GEMINI_API_KEY = 'test-key'
    const geminiActual = await vi.importActual('../src/lib/geminiClient.js')
    const result = await geminiActual.createChatCompletion([{ role: 'user', content: 'What are my accounts?' }])
    expect(result.tool_calls[0].id).toMatch(/^gemini-synthetic-/)
    vi.unstubAllGlobals()
  })

  it('echoes thoughtSignature back on a replayed function-call turn (required by the real API)', async () => {
    let capturedBody
    vi.stubGlobal('fetch', vi.fn(async (_url, init) => {
      capturedBody = JSON.parse(init.body)
      return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { role: 'model', parts: [{ text: 'Your balance is 1500.' }] } }] }) }
    }))
    process.env.GEMINI_API_KEY = 'test-key'
    const geminiActual = await vi.importActual('../src/lib/geminiClient.js')
    await geminiActual.createChatCompletion([
      { role: 'user', content: 'What is my balance?' },
      {
        role: 'assistant',
        content: null,
        tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'get_accounts', arguments: '{}' }, _geminiThoughtSignature: 'sig-xyz' }],
      },
      { role: 'tool', content: JSON.stringify({ accounts: [{ balance: 1500 }] }), tool_call_id: 'call_1' },
    ])
    const modelTurn = capturedBody.contents.find((c) => c.role === 'model')
    expect(modelTurn.parts[0].thoughtSignature).toBe('sig-xyz')
    const functionResponseTurn = capturedBody.contents.find((c) => c.parts[0]?.functionResponse)
    expect(functionResponseTurn.parts[0].functionResponse.name).toBe('get_accounts')
    vi.unstubAllGlobals()
  })

  it('translates a plain text Gemini response with no function call', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ candidates: [{ content: { role: 'model', parts: [{ text: 'Your balance is 1500.' }] } }] }),
    })))
    process.env.GEMINI_API_KEY = 'test-key'
    const geminiActual = await vi.importActual('../src/lib/geminiClient.js')
    const result = await geminiActual.createChatCompletion([{ role: 'user', content: 'balance?' }])
    expect(result).toEqual({ role: 'assistant', content: 'Your balance is 1500.' })
    vi.unstubAllGlobals()
  })
})
