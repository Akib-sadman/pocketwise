import { pool, systemPool } from '../config/postgres.js'

function householdToJSON(row) {
  return {
    id: row.id,
    name: row.name,
    ownerId: row.owner_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function memberToJSON(row) {
  return {
    id: row.id,
    householdId: row.household_id,
    userId: row.user_id,
    role: row.role,
    joinedAt: row.joined_at,
    name: row.name ?? undefined,
    email: row.email ?? undefined,
    avatar: row.avatar_url ?? undefined,
  }
}

function invitationToJSON(row) {
  return {
    id: row.id,
    householdId: row.household_id,
    invitedEmail: row.invited_email,
    invitedBy: row.invited_by,
    role: row.role,
    status: row.status,
    createdAt: row.created_at,
    respondedAt: row.responded_at || undefined,
  }
}

export async function createHousehold(name, ownerId) {
  const client = await pool.connect()
  try {
    await client.query('begin')
    const { rows } = await client.query(
      'insert into public.households (name, owner_id) values ($1, $2) returning *',
      [name, ownerId]
    )
    const household = rows[0]
    await client.query(
      `insert into public.household_members (household_id, user_id, role) values ($1, $2, 'owner')`,
      [household.id, ownerId]
    )
    await client.query('commit')
    return householdToJSON(household)
  } catch (err) {
    await client.query('rollback')
    throw err
  } finally {
    client.release()
  }
}

export async function findHouseholdById(id) {
  const { rows } = await pool.query('select * from public.households where id = $1', [id])
  return rows[0] ? householdToJSON(rows[0]) : null
}

export async function listHouseholdsForUser(userId) {
  const { rows } = await pool.query(
    `select h.* from public.households h
     join public.household_members hm on hm.household_id = h.id
     where hm.user_id = $1
     order by h.created_at desc`,
    [userId]
  )
  return rows.map(householdToJSON)
}

export async function listAllHouseholdIds() {
  const { rows } = await systemPool.query('select id as household_id, owner_id from public.households')
  return rows.map((r) => ({ householdId: r.household_id, ownerId: r.owner_id }))
}

// One page of households in id order, starting after `afterId` (null for the first page).
export async function listHouseholdIdsPage(afterId, limit) {
  const { rows } = await systemPool.query(
    'select id as household_id, owner_id from public.households where ($1::uuid is null or id > $1::uuid) order by id limit $2',
    [afterId, limit]
  )
  return rows.map((r) => ({ householdId: r.household_id, ownerId: r.owner_id }))
}

export async function updateHouseholdName(id, name) {
  const { rows } = await pool.query(
    'update public.households set name = $1, updated_at = now() where id = $2 returning *',
    [name, id]
  )
  return rows[0] ? householdToJSON(rows[0]) : null
}

export async function deleteHousehold(id) {
  const { rowCount } = await pool.query('delete from public.households where id = $1', [id])
  return rowCount > 0
}

export async function findMembership(householdId, userId) {
  const { rows } = await pool.query(
    'select * from public.household_members where household_id = $1 and user_id = $2',
    [householdId, userId]
  )
  return rows[0] || null
}

export async function listMembers(householdId) {
  const { rows } = await pool.query(
    `select hm.*, p.name, p.email, p.avatar_url from public.household_members hm
     join public.profiles p on p.id = hm.user_id
     where hm.household_id = $1
     order by hm.joined_at asc`,
    [householdId]
  )
  return rows.map(memberToJSON)
}

export async function addMember(householdId, userId, role) {
  const { rows } = await pool.query(
    `insert into public.household_members (household_id, user_id, role) values ($1, $2, $3)
     on conflict (household_id, user_id) do nothing
     returning *`,
    [householdId, userId, role]
  )
  return rows[0] ? memberToJSON(rows[0]) : null
}

export async function updateMemberRole(householdId, userId, role) {
  const { rows } = await pool.query(
    `update public.household_members set role = $1
     where household_id = $2 and user_id = $3
     returning *`,
    [role, householdId, userId]
  )
  return rows[0] ? memberToJSON(rows[0]) : null
}

export async function removeMember(householdId, userId) {
  const { rowCount } = await pool.query(
    'delete from public.household_members where household_id = $1 and user_id = $2',
    [householdId, userId]
  )
  return rowCount > 0
}

export async function createInvitation(householdId, invitedEmail, invitedBy, role) {
  const { rows } = await pool.query(
    `insert into public.household_invitations (household_id, invited_email, invited_by, role)
     values ($1, $2, $3, $4)
     returning *`,
    [householdId, invitedEmail, invitedBy, role]
  )
  return invitationToJSON(rows[0])
}

export async function findInvitationById(id) {
  const { rows } = await pool.query('select * from public.household_invitations where id = $1', [id])
  return rows[0] || null
}

export async function listPendingInvitationsForHousehold(householdId) {
  const { rows } = await pool.query(
    `select * from public.household_invitations where household_id = $1 and status = 'pending' order by created_at desc`,
    [householdId]
  )
  return rows.map(invitationToJSON)
}

export async function listPendingInvitationsForEmail(email) {
  const { rows } = await pool.query(
    `select hi.*, h.name as household_name
     from public.household_invitations hi
     join public.households h on h.id = hi.household_id
     where hi.invited_email = $1 and hi.status = 'pending'
     order by hi.created_at desc`,
    [email]
  )
  return rows.map((row) => ({ ...invitationToJSON(row), householdName: row.household_name }))
}

export async function setInvitationStatusIfPending(id, status) {
  const { rows } = await pool.query(
    `update public.household_invitations set status = $1, responded_at = now()
     where id = $2 and status = 'pending'
     returning *`,
    [status, id]
  )
  return rows[0] ? invitationToJSON(rows[0]) : null
}

export async function revokePendingInvitationsBy(householdId, userId) {
  await pool.query(
    `delete from public.household_invitations where household_id = $1 and invited_by = $2 and status = 'pending'`,
    [householdId, userId]
  )
}

export async function revokeInvitation(householdId, invitationId) {
  const { rowCount } = await pool.query(
    `delete from public.household_invitations where id = $1 and household_id = $2 and status = 'pending'`,
    [invitationId, householdId]
  )
  return rowCount > 0
}
