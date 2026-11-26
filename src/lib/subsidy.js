// A positive central or state amount makes the subsidy applicable. Every save path clears both amounts when the
// subsidy option is switched off, so the amounts are the reliable source of truth for previews and generated PDFs.
export function subsidyOf(subsidy) {
  const central = Math.max(0, Number(subsidy?.central) || 0);
  const state = Math.max(0, Number(subsidy?.state) || 0);
  const total = Math.round((central + state) * 100) / 100;
  return { on: total > 0, central, state, total };
}

/** What is left to pay once the subsidy is claimed (never below zero). */
export const netAfterSubsidy = (total, subsidy) => Math.max(0, Math.round(((Number(total) || 0) - subsidyOf(subsidy).total) * 100) / 100);
