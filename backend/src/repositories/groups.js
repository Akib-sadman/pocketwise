import { pool } from '../config/postgres.js'

function groupToJSON(row) {
  return {
    id: row.id,
    createdBy: row.created_by,
    name: row.name,
    groupType: row.group_type,
    currency: row.currency,
    isActive: row.is_active,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function memberToJSON(row) {
  return {
    id: row.id,
    groupId: row.group_id,
    userId: row.user_id,
    displayName: row.display_name,
    isActive: row.is_active,
    createdAt: row.created_at,
  }
}

export async function createGroup(userId, { name, groupType, currency }) {
  const { rows } = await pool.query(
    `insert into public.expense_groups (created_by, name, group_type, currency)
     values ($1, $2, $3, coalesce($4, 'BDT'))
     returning *`,
    [userId, name, groupType, currency ?? null]
  )
  return groupToJSON(rows[0])
}

export async function findGroupById(id) {
  const { rows } = await pool.query('select * from public.expense_groups where id = $1', [id])
  return rows[0] ? groupToJSON(rows[0]) : null
}

export async function listGroupsForUser(userId) {
  const { rows } = await pool.query(
    `select distinct g.* from public.expense_groups g
     left join public.group_members m on m.group_id = g.id and m.user_id = $1 and m.is_active
     where g.created_by = $1 or m.id is not null
     order by g.is_active desc, g.created_at desc`,
    [userId]
  )
  return rows.map(groupToJSON)
}

export async function isGroupMember(groupId, userId) {
  const { rows } = await pool.query(
    `select 1 from public.expense_groups where id = $1 and created_by = $2
     union
     select 1 from public.group_members where group_id = $1 and user_id = $2 and is_active`,
    [groupId, userId]
  )
  return rows.length > 0
}

export async function updateGroup(id, data) {
  const { name, groupType, currency, isActive } = data
  const { rows } = await pool.query(
    `update public.expense_groups
     set name = coalesce($1, name),
         group_type = coalesce($2, group_type),
         currency = coalesce($3, currency),
         is_active = coalesce($4, is_active),
         updated_at = now()
     where id = $5
     returning *`,
    [name ?? null, groupType ?? null, currency ?? null, isActive ?? null, id]
  )
  return rows[0] ? groupToJSON(rows[0]) : null
}

export async function deleteGroup(id) {
  const { rowCount } = await pool.query('delete from public.expense_groups where id = $1', [id])
  return rowCount > 0
}

export async function listMembersForGroup(groupId) {
  const { rows } = await pool.query(
    `select * from public.group_members where group_id = $1 order by created_at asc`,
    [groupId]
  )
  return rows.map(memberToJSON)
}

export async function findMemberById(id) {
  const { rows } = await pool.query('select * from public.group_members where id = $1', [id])
  return rows[0] ? memberToJSON(rows[0]) : null
}

export async function addMember(groupId, { userId, displayName }) {
  const { rows } = await pool.query(
    `insert into public.group_members (group_id, user_id, display_name)
     values ($1, $2, $3)
     returning *`,
    [groupId, userId ?? null, displayName]
  )
  return memberToJSON(rows[0])
}

export async function updateMemberDisplayName(id, displayName) {
  const { rows } = await pool.query(
    `update public.group_members set display_name = $1 where id = $2 returning *`,
    [displayName, id]
  )
  return rows[0] ? memberToJSON(rows[0]) : null
}

export async function deactivateMember(id) {
  const { rows } = await pool.query(
    `update public.group_members set is_active = false where id = $1 returning *`,
    [id]
  )
  return rows[0] ? memberToJSON(rows[0]) : null
}

export async function findMemberByUser(groupId, userId) {
  const { rows } = await pool.query('select * from public.group_members where group_id = $1 and user_id = $2', [groupId, userId])
  return rows[0] ? memberToJSON(rows[0]) : null
}

export async function reactivateMember(id, displayName) {
  const { rows } = await pool.query(
    `update public.group_members set is_active = true, display_name = $1 where id = $2 returning *`,
    [displayName, id]
  )
  return rows[0] ? memberToJSON(rows[0]) : null
}
