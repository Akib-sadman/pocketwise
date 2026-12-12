import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest'
import request from 'supertest'
import { startTestEnv, stopTestEnv, clearCollections, verifyAllEmails } from './setup.js'

let app

beforeAll(async () => {
  app = await startTestEnv()
})

afterAll(async () => {
  await stopTestEnv()
})

afterEach(async () => {
  await clearCollections()
})

async function registerAndLogin(email) {
  const agent = request.agent(app)
  const res = await agent.post('/api/v1/auth/register').send({ email, password: 'a-strong-enough-password', name: 'Test User' })
  return { agent, userId: res.body.data.user.id }
}

describe('household creation and membership', () => {
  it('creating a household makes the creator its owner', async () => {
    const { agent, userId } = await registerAndLogin('owner1@example.com')
    const create = await agent.post('/api/v1/households').send({ name: 'Test Family' })
    expect(create.status).toBe(201)
    expect(create.body.data.name).toBe('Test Family')
    expect(create.body.data.ownerId).toBe(userId)

    const detail = await agent.get(`/api/v1/households/${create.body.data.id}`)
    expect(detail.status).toBe(200)
    expect(detail.body.data.members).toHaveLength(1)
    expect(detail.body.data.members[0].role).toBe('owner')
  })

  it('a non-member cannot view household details', async () => {
    const { agent: owner } = await registerAndLogin('owner2@example.com')
    const { agent: outsider } = await registerAndLogin('outsider@example.com')
    const create = await owner.post('/api/v1/households').send({ name: 'Private Family' })

    const res = await outsider.get(`/api/v1/households/${create.body.data.id}`)
    expect(res.status).toBe(403)
  })

  it('GET /households lists only households the user belongs to', async () => {
    const { agent: owner } = await registerAndLogin('owner3@example.com')
    const { agent: outsider } = await registerAndLogin('outsider2@example.com')
    await owner.post('/api/v1/households').send({ name: 'Family A' })

    const ownerList = await owner.get('/api/v1/households')
    expect(ownerList.body.data).toHaveLength(1)

    const outsiderList = await outsider.get('/api/v1/households')
    expect(outsiderList.body.data).toHaveLength(0)
  })
})

describe('invitations', () => {
  it('inviting an existing account notifies them, and they can accept and become a member', async () => {
    const { agent: owner } = await registerAndLogin('inviter1@example.com')
    const { agent: invitee, userId: inviteeId } = await registerAndLogin('invitee1@example.com')
    const create = await owner.post('/api/v1/households').send({ name: 'Invite Family' })
    const householdId = create.body.data.id

    const invite = await owner.post(`/api/v1/households/${householdId}/invitations`).send({
      email: 'invitee1@example.com',
      role: 'adult_member',
    })
    expect(invite.status).toBe(201)

    const notifs = await invitee.get('/api/v1/notifications')
    expect(notifs.body.data.some((n) => n.title === 'Household invitation')).toBe(true)

    await verifyAllEmails()

    const accept = await invitee.post(`/api/v1/households/invitations/${invite.body.data.id}/accept`)
    expect(accept.status).toBe(200)
    expect(accept.body.data.status).toBe('accepted')

    const detail = await owner.get(`/api/v1/households/${householdId}`)
    expect(detail.body.data.members.find((m) => m.userId === inviteeId).role).toBe('adult_member')
  })

  it('does not notify an invitee who has disabled the family notification channel', async () => {
    const { agent: owner } = await registerAndLogin('inviter-nofamily@example.com')
    const { agent: invitee, userId: inviteeId } = await registerAndLogin('invitee-nofamily@example.com')
    await invitee.put(`/api/v1/users/${inviteeId}`).send({ preferences: { notificationChannels: { family: false } } })

    const create = await owner.post('/api/v1/households').send({ name: 'No Family Notifs' })
    const householdId = create.body.data.id
    const invite = await owner.post(`/api/v1/households/${householdId}/invitations`).send({
      email: 'invitee-nofamily@example.com',
      role: 'adult_member',
    })
    expect(invite.status).toBe(201)

    const notifs = await invitee.get('/api/v1/notifications')
    expect(notifs.body.data.some((n) => n.title === 'Household invitation')).toBe(false)
  })

  it('GET /households/invitations/mine lists an invitation addressed to the caller, with the invitationId needed to act on it', async () => {
    const { agent: owner } = await registerAndLogin('mine-inviter@example.com')
    const { agent: invitee } = await registerAndLogin('mine-invitee@example.com')
    const create = await owner.post('/api/v1/households').send({ name: 'Mine Family' })
    const householdId = create.body.data.id

    const before = await invitee.get('/api/v1/households/invitations/mine')
    expect(before.body.data).toHaveLength(0)

    const invite = await owner.post(`/api/v1/households/${householdId}/invitations`).send({
      email: 'mine-invitee@example.com',
      role: 'limited_member',
    })

    const mine = await invitee.get('/api/v1/households/invitations/mine')
    expect(mine.status).toBe(200)
    expect(mine.body.data).toHaveLength(1)
    expect(mine.body.data[0].id).toBe(invite.body.data.id)
    expect(mine.body.data[0].householdName).toBe('Mine Family')
    expect(mine.body.data[0].role).toBe('limited_member')

    await verifyAllEmails()

    await invitee.post(`/api/v1/households/invitations/${invite.body.data.id}/accept`)
    const after = await invitee.get('/api/v1/households/invitations/mine')
    expect(after.body.data).toHaveLength(0)
  })

  it('GET /households/invitations/mine never surfaces another account\'s invitation', async () => {
    const { agent: owner } = await registerAndLogin('mine-inviter2@example.com')
    const { agent: invitee } = await registerAndLogin('mine-invitee2@example.com')
    const { agent: outsider } = await registerAndLogin('mine-outsider2@example.com')
    const create = await owner.post('/api/v1/households').send({ name: 'Mine Family 2' })
    await owner.post(`/api/v1/households/${create.body.data.id}/invitations`).send({
      email: 'mine-invitee2@example.com',
      role: 'limited_member',
    })

    const res = await outsider.get('/api/v1/households/invitations/mine')
    expect(res.body.data).toHaveLength(0)
  })

  it('a non-admin/owner member cannot invite anyone', async () => {
    const { agent: owner } = await registerAndLogin('inviter2@example.com')
    const { agent: member, userId: memberId } = await registerAndLogin('member1@example.com')
    const create = await owner.post('/api/v1/households').send({ name: 'Family B' })
    const householdId = create.body.data.id

    const invite = await owner.post(`/api/v1/households/${householdId}/invitations`).send({
      email: 'member1@example.com',
      role: 'limited_member',
    })
    await verifyAllEmails()
    await member.post(`/api/v1/households/invitations/${invite.body.data.id}/accept`)

    const res = await member.post(`/api/v1/households/${householdId}/invitations`).send({
      email: 'someoneelse@example.com',
      role: 'limited_member',
    })
    expect(res.status).toBe(403)
    void memberId
  })

  it('cannot accept an invitation addressed to a different email', async () => {
    const { agent: owner } = await registerAndLogin('inviter3@example.com')
    const { agent: attacker } = await registerAndLogin('attacker@example.com')
    const create = await owner.post('/api/v1/households').send({ name: 'Family C' })
    const invite = await owner.post(`/api/v1/households/${create.body.data.id}/invitations`).send({
      email: 'someone-else-entirely@example.com',
      role: 'limited_member',
    })

    await verifyAllEmails()

    const res = await attacker.post(`/api/v1/households/invitations/${invite.body.data.id}/accept`)
    expect(res.status).toBe(404)
  })

  it('a brand-new account is notified of invitations sent before it existed', async () => {
    const { agent: owner } = await registerAndLogin('inviter4@example.com')
    const create = await owner.post('/api/v1/households').send({ name: 'Family D' })
    await owner.post(`/api/v1/households/${create.body.data.id}/invitations`).send({
      email: 'future-user@example.com',
      role: 'adult_member',
    })

    const { agent: newUser } = await registerAndLogin('future-user@example.com')
    const notifs = await newUser.get('/api/v1/notifications')
    expect(notifs.body.data.some((n) => n.title === 'Household invitation')).toBe(true)
  })

  it('rejects a duplicate pending invitation to the same email', async () => {
    const { agent: owner } = await registerAndLogin('inviter5@example.com')
    const create = await owner.post('/api/v1/households').send({ name: 'Family E' })
    const householdId = create.body.data.id
    await owner.post(`/api/v1/households/${householdId}/invitations`).send({ email: 'dup@example.com', role: 'limited_member' })
    const res = await owner.post(`/api/v1/households/${householdId}/invitations`).send({ email: 'dup@example.com', role: 'admin' })
    expect(res.status).toBe(409)
  })

  it('rejects inviting someone who is already a member instead of silently no-op-ing their role on accept', async () => {
    const { agent: owner } = await registerAndLogin('inviter6@example.com')
    const { agent: member } = await registerAndLogin('already-member@example.com')
    const create = await owner.post('/api/v1/households').send({ name: 'Family I' })
    const householdId = create.body.data.id
    const firstInvite = await owner.post(`/api/v1/households/${householdId}/invitations`).send({ email: 'already-member@example.com', role: 'limited_member' })
    await verifyAllEmails()
    await member.post(`/api/v1/households/invitations/${firstInvite.body.data.id}/accept`)

    const res = await owner.post(`/api/v1/households/${householdId}/invitations`).send({ email: 'already-member@example.com', role: 'read_only_member' })
    expect(res.status).toBe(400)
  })

  it('cannot accept an already-accepted invitation twice', async () => {
    const { agent: owner } = await registerAndLogin('inviter7@example.com')
    const { agent: invitee } = await registerAndLogin('twice@example.com')
    const create = await owner.post('/api/v1/households').send({ name: 'Family J' })
    const invite = await owner.post(`/api/v1/households/${create.body.data.id}/invitations`).send({ email: 'twice@example.com', role: 'limited_member' })
    const invitationId = invite.body.data.id

    await verifyAllEmails()

    const first = await invitee.post(`/api/v1/households/invitations/${invitationId}/accept`)
    expect(first.status).toBe(200)
    await verifyAllEmails()
    const second = await invitee.post(`/api/v1/households/invitations/${invitationId}/accept`)
    expect(second.status).toBe(400)
  })

  it('cannot accept an invitation after it has been revoked', async () => {
    const { agent: owner } = await registerAndLogin('inviter8@example.com')
    const { agent: invitee } = await registerAndLogin('revoked-target@example.com')
    const create = await owner.post('/api/v1/households').send({ name: 'Family K' })
    const householdId = create.body.data.id
    const invite = await owner.post(`/api/v1/households/${householdId}/invitations`).send({ email: 'revoked-target@example.com', role: 'limited_member' })

    const revoke = await owner.delete(`/api/v1/households/${householdId}/invitations/${invite.body.data.id}`)
    expect(revoke.status).toBe(200)

    await verifyAllEmails()

    const accept = await invitee.post(`/api/v1/households/invitations/${invite.body.data.id}/accept`)
    expect(accept.status).toBe(404)

    const detail = await owner.get(`/api/v1/households/${householdId}`)
    expect(detail.body.data.members).toHaveLength(1) 
  })

  it('cannot decline an invitation addressed to a different email', async () => {
    const { agent: owner } = await registerAndLogin('inviter9@example.com')
    const { agent: attacker } = await registerAndLogin('decline-attacker@example.com')
    const create = await owner.post('/api/v1/households').send({ name: 'Family L' })
    const invite = await owner.post(`/api/v1/households/${create.body.data.id}/invitations`).send({ email: 'not-the-attacker@example.com', role: 'limited_member' })

    const res = await attacker.post(`/api/v1/households/invitations/${invite.body.data.id}/decline`)
    expect(res.status).toBe(404)
  })
})

describe('invitation hijacking', () => {
  async function inviteTo(email, role = 'adult_member', ownerEmail = 'hijackowner@example.com') {
    const { agent: owner, userId: ownerId } = await registerAndLogin(ownerEmail)
    const create = await owner.post('/api/v1/households').send({ name: 'Hijack Family' })
    const householdId = create.body.data.id
    const invite = await owner.post(`/api/v1/households/${householdId}/invitations`).send({ email, role })
    return { owner, ownerId, householdId, invitationId: invite.body.data.id }
  }

  it('an account whose email is not verified cannot accept an invitation to that address', async () => {
    const { invitationId } = await inviteTo('claimed@example.com', 'admin')
    const { agent: squatter } = await registerAndLogin('claimed@example.com')
    const res = await squatter.post(`/api/v1/households/invitations/${invitationId}/accept`)
    expect(res.status).toBe(403)
  })

  it('an invitation older than 14 days can no longer be accepted', async () => {
    const { invitationId } = await inviteTo('late@example.com')
    const { agent: invitee } = await registerAndLogin('late@example.com')
    await verifyAllEmails()
    const { pool } = await import('../src/config/postgres.js')
    await pool.query(`update public.household_invitations set created_at = now() - interval '15 days' where id = $1`, [invitationId])
    const res = await invitee.post(`/api/v1/households/invitations/${invitationId}/accept`)
    expect(res.status).toBe(400)
  })

  it('removing an admin also withdraws the invitations they sent', async () => {
    const { owner, householdId } = await inviteTo('someone@example.com', 'adult_member', 'ownerrevoke@example.com')
    const { agent: admin, userId: adminId } = await registerAndLogin('exadmin@example.com')
    const adminInvite = await owner.post(`/api/v1/households/${householdId}/invitations`).send({ email: 'exadmin@example.com', role: 'admin' })
    await verifyAllEmails()
    await admin.post(`/api/v1/households/invitations/${adminInvite.body.data.id}/accept`)
    const accomplice = await admin.post(`/api/v1/households/${householdId}/invitations`).send({ email: 'accomplice@example.com', role: 'admin' })
    expect(accomplice.status).toBe(201)

    await owner.delete(`/api/v1/households/${householdId}/members/${adminId}`)

    const pending = await owner.get(`/api/v1/households/${householdId}/invitations`)
    const emails = pending.body.data.map((i) => i.invitedEmail)
    expect(emails).not.toContain('accomplice@example.com')
    expect(emails).toContain('someone@example.com')
  })
})

describe('IDOR: an outsider cannot exercise any mutating household route', () => {
  it('outsider gets 403 on invite, list-invitations, revoke-invitation, change-role, and remove-member', async () => {
    const { agent: owner } = await registerAndLogin('idor-owner@example.com')
    const { agent: member, userId: memberId } = await registerAndLogin('idor-member@example.com')
    const { agent: outsider } = await registerAndLogin('idor-outsider@example.com')
    const create = await owner.post('/api/v1/households').send({ name: 'Family M' })
    const householdId = create.body.data.id
    const invite = await owner.post(`/api/v1/households/${householdId}/invitations`).send({ email: 'idor-member@example.com', role: 'limited_member' })
    await verifyAllEmails()
    await member.post(`/api/v1/households/invitations/${invite.body.data.id}/accept`)

    const inviteAttempt = await outsider.post(`/api/v1/households/${householdId}/invitations`).send({ email: 'someone@example.com', role: 'limited_member' })
    expect(inviteAttempt.status).toBe(403)

    const listAttempt = await outsider.get(`/api/v1/households/${householdId}/invitations`)
    expect(listAttempt.status).toBe(403)

    const revokeAttempt = await outsider.delete(`/api/v1/households/${householdId}/invitations/${invite.body.data.id}`)
    expect(revokeAttempt.status).toBe(403)

    const roleAttempt = await outsider.put(`/api/v1/households/${householdId}/members/${memberId}`).send({ role: 'admin' })
    expect(roleAttempt.status).toBe(403)

    const removeAttempt = await outsider.delete(`/api/v1/households/${householdId}/members/${memberId}`)
    expect(removeAttempt.status).toBe(403)
  })
})

describe('role management and member removal', () => {
  async function makeHouseholdWithMember(ownerEmail, memberEmail, role) {
    const { agent: owner, userId: ownerId } = await registerAndLogin(ownerEmail)
    const { agent: member, userId: memberId } = await registerAndLogin(memberEmail)
    const create = await owner.post('/api/v1/households').send({ name: 'Role Test Family' })
    const householdId = create.body.data.id
    const invite = await owner.post(`/api/v1/households/${householdId}/invitations`).send({ email: memberEmail, role })
    await verifyAllEmails()
    await member.post(`/api/v1/households/invitations/${invite.body.data.id}/accept`)
    return { owner, ownerId, member, memberId, householdId }
  }

  it('owner can promote a member\'s role', async () => {
    const { owner, ownerId, memberId, householdId } = await makeHouseholdWithMember('owner4@example.com', 'promo@example.com', 'limited_member')
    const res = await owner.put(`/api/v1/households/${householdId}/members/${memberId}`).send({ role: 'admin' })
    expect(res.status).toBe(200)
    expect(res.body.data.role).toBe('admin')

    const auditRes = await owner.get(`/api/v1/users/${ownerId}/audit-log`)
    const event = auditRes.body.data.events.find((e) => e.action === 'household.member_role_changed')
    expect(event).toBeDefined()
    expect(event.metadata).toMatchObject({ householdId, newRole: 'admin' })
  })

  it('a limited_member cannot change another member\'s role (role-check bypass attempt)', async () => {
    const { agent: owner } = await registerAndLogin('owner4b@example.com')
    const { agent: limited } = await registerAndLogin('limited-roler@example.com')
    const { agent: victim, userId: victimId } = await registerAndLogin('role-victim@example.com')
    const create = await owner.post('/api/v1/households').send({ name: 'Family F-bis' })
    const householdId = create.body.data.id

    const inviteLimited = await owner.post(`/api/v1/households/${householdId}/invitations`).send({ email: 'limited-roler@example.com', role: 'limited_member' })
    await verifyAllEmails()
    await limited.post(`/api/v1/households/invitations/${inviteLimited.body.data.id}/accept`)
    const inviteVictim = await owner.post(`/api/v1/households/${householdId}/invitations`).send({ email: 'role-victim@example.com', role: 'adult_member' })
    await verifyAllEmails()
    await victim.post(`/api/v1/households/invitations/${inviteVictim.body.data.id}/accept`)

    const res = await limited.put(`/api/v1/households/${householdId}/members/${victimId}`).send({ role: 'admin' })
    expect(res.status).toBe(403)

    const detail = await owner.get(`/api/v1/households/${householdId}`)
    expect(detail.body.data.members.find((m) => m.userId === victimId).role).toBe('adult_member')
  })

  it('the owner\'s role cannot be changed', async () => {
    const { agent: owner, userId: ownerId } = await registerAndLogin('owner5@example.com')
    const create = await owner.post('/api/v1/households').send({ name: 'Family F' })
    const res = await owner.put(`/api/v1/households/${create.body.data.id}/members/${ownerId}`).send({ role: 'admin' })
    expect(res.status).toBe(400)
  })

  it('a member can remove themselves (leave) without admin rights', async () => {
    const { member, memberId, householdId } = await makeHouseholdWithMember('owner6@example.com', 'leaver@example.com', 'limited_member')
    const res = await member.delete(`/api/v1/households/${householdId}/members/${memberId}`)
    expect(res.status).toBe(200)
  })

  it('a limited_member cannot remove another member', async () => {
    const { agent: owner } = await registerAndLogin('owner7@example.com')
    const { agent: limited } = await registerAndLogin('limited@example.com')
    const { agent: victim, userId: victimId } = await registerAndLogin('victim@example.com')
    const create = await owner.post('/api/v1/households').send({ name: 'Family G' })
    const householdId = create.body.data.id

    const inviteLimited = await owner.post(`/api/v1/households/${householdId}/invitations`).send({ email: 'limited@example.com', role: 'limited_member' })
    await verifyAllEmails()
    await limited.post(`/api/v1/households/invitations/${inviteLimited.body.data.id}/accept`)
    const inviteVictim = await owner.post(`/api/v1/households/${householdId}/invitations`).send({ email: 'victim@example.com', role: 'adult_member' })
    await verifyAllEmails()
    await victim.post(`/api/v1/households/invitations/${inviteVictim.body.data.id}/accept`)

    const res = await limited.delete(`/api/v1/households/${householdId}/members/${victimId}`)
    expect(res.status).toBe(403)
  })

  it('the owner cannot be removed via the members endpoint', async () => {
    const { owner, householdId } = await makeHouseholdWithMember('owner8@example.com', 'admin1@example.com', 'admin')
    const { agent: adminAgent } = await (async () => {
      return { agent: owner }
    })()
    const ownerRes = await owner.get('/api/v1/households')
    const ownerId = ownerRes.body.data[0].ownerId
    const res = await owner.delete(`/api/v1/households/${householdId}/members/${ownerId}`)
    expect(res.status).toBe(400)
    void adminAgent
  })
})

describe('household deletion', () => {
  it('only the owner can delete the household', async () => {
    const { agent: owner } = await registerAndLogin('owner9@example.com')
    const { agent: admin } = await registerAndLogin('admin2@example.com')
    const create = await owner.post('/api/v1/households').send({ name: 'Family H' })
    const householdId = create.body.data.id
    const invite = await owner.post(`/api/v1/households/${householdId}/invitations`).send({ email: 'admin2@example.com', role: 'admin' })
    await verifyAllEmails()
    await admin.post(`/api/v1/households/invitations/${invite.body.data.id}/accept`)

    const deniedRes = await admin.delete(`/api/v1/households/${householdId}`)
    expect(deniedRes.status).toBe(403)

    const okRes = await owner.delete(`/api/v1/households/${householdId}`)
    expect(okRes.status).toBe(200)

    const gone = await owner.get(`/api/v1/households/${householdId}`)
    expect(gone.status).toBe(403) 
  })
})
