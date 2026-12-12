import { pool } from '../config/postgres.js'

function conversationToJSON(row) {
  return {
    id: row.id,
    userId: row.user_id,
    title: row.title || undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function messageToJSON(row) {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    role: row.role,
    content: row.content || undefined,
    toolCalls: row.tool_calls || undefined,
    toolCallId: row.tool_call_id || undefined,
    createdAt: row.created_at,
  }
}

export async function createConversation(userId, title) {
  const { rows } = await pool.query(
    `insert into public.ai_conversations (user_id, title) values ($1, $2) returning *`,
    [userId, title ?? null]
  )
  return conversationToJSON(rows[0])
}

export async function findConversationById(id) {
  const { rows } = await pool.query('select * from public.ai_conversations where id = $1', [id])
  return rows[0] ? conversationToJSON(rows[0]) : null
}

// The conversation list is a sidebar of recent chats, so it stops at the newest few hundred.
export const CONVERSATION_LIST_LIMIT = 200

export async function listConversationsForUser(userId) {
  const { rows } = await pool.query(
    'select * from public.ai_conversations where user_id = $1 order by updated_at desc limit $2',
    [userId, CONVERSATION_LIST_LIMIT]
  )
  return rows.map(conversationToJSON)
}

export async function touchConversation(id) {
  await pool.query('update public.ai_conversations set updated_at = now() where id = $1', [id])
}

export async function setConversationTitle(id, title) {
  await pool.query('update public.ai_conversations set title = $1 where id = $2', [title, id])
}

export async function deleteConversation(id) {
  const { rowCount } = await pool.query('delete from public.ai_conversations where id = $1', [id])
  return rowCount > 0
}

export async function deleteAllConversationsForUser(userId) {
  const { rowCount } = await pool.query('delete from public.ai_conversations where user_id = $1', [userId])
  return rowCount
}

export async function listMessagesForConversation(conversationId) {
  const { rows } = await pool.query(
    'select * from public.ai_messages where conversation_id = $1 order by created_at asc',
    [conversationId]
  )
  return rows.map(messageToJSON)
}

export async function addMessage(conversationId, { role, content, toolCalls, toolCallId }) {
  const { rows } = await pool.query(
    `insert into public.ai_messages (conversation_id, role, content, tool_calls, tool_call_id)
     values ($1, $2, $3, $4, $5)
     returning *`,
    [conversationId, role, content ?? null, toolCalls ? JSON.stringify(toolCalls) : null, toolCallId ?? null]
  )
  return messageToJSON(rows[0])
}
