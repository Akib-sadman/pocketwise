import { pool } from '../config/postgres.js'

function settlementToJSON(row) {
  return {
    id: row.id,
    groupId: row.group_id,
    fromMemberId: row.from_member_id,
    toMemberId: row.to_member_id,
    amount: row.amount_cents / 100,
    note: row.note || undefined,
    settledAt: row.settled_at,
    createdBy: row.created_by,
    createdAt: row.created_at,
  }
}

export async function createGroupSettlement(groupId, userId, { fromMemberId, toMemberId, amountCents, note, settledAt }) {
  const { rows } = await pool.query(
    `insert into public.group_settlements (group_id, from_member_id, to_member_id, amount_cents, note, settled_at, created_by)
     values ($1, $2, $3, $4, $5, coalesce($6, now()), $7)
     returning *`,
    [groupId, fromMemberId, toMemberId, amountCents, note ?? null, settledAt ?? null, userId]
  )
  return settlementToJSON(rows[0])
}

export async function listSettlementsForGroup(groupId) {
  const { rows } = await pool.query(
    `select * from public.group_settlements where group_id = $1 order by settled_at desc, created_at desc`,
    [groupId]
  )
  return rows.map(settlementToJSON)
}

export async function listSettlementsForBalances(groupId) {
  const { rows } = await pool.query(
    `select * from public.group_settlements where group_id = $1 order by settled_at asc, created_at asc`,
    [groupId]
  )
  return rows.map(settlementToJSON)
}

export async function findGroupSettlementById(id) {
  const { rows } = await pool.query('select * from public.group_settlements where id = $1', [id])
  return rows[0] ? settlementToJSON(rows[0]) : null
}

export async function deleteGroupSettlement(id) {
  const { rowCount } = await pool.query('delete from public.group_settlements where id = $1', [id])
  return rowCount > 0
}
