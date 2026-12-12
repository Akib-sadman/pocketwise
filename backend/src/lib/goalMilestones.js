const MILESTONE_THRESHOLDS = [25, 50, 75, 100]

export function crossedMilestones(percentBefore, percentAfter) {
  return MILESTONE_THRESHOLDS.filter((t) => percentBefore < t && percentAfter >= t)
}
