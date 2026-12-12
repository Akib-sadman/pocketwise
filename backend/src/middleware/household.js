import { requireHouseholdRole, HouseholdAuthError } from '../services/householdAuthService.js'
import { respondError } from '../lib/respond.js'

export function requireHouseholdRoleMiddleware(minRole) {
  return async (req, res, next) => {
    try {
      const householdId = req.params.householdId || req.params.id
      req.householdMembership = await requireHouseholdRole(req.user.id, householdId, minRole)
      next()
    } catch (err) {
      if (err instanceof HouseholdAuthError) return respondError(req, res, err.status, err.message)
      next(err)
    }
  }
}
