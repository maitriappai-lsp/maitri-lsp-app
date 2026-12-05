// ---------------------------------------------------------------------------
// Role helpers. 'Facilitator' is the full role (schedule + session records).
// The three programme-specific facilitator roles below only do attendance and
// uploads -- Schedule and Sessions (PSR) are not applicable to them.
// ---------------------------------------------------------------------------
export const NO_SESSION_ROLES = ['BLP Facilitator', 'LTS Facilitator', 'Other Facilitator'];
export const ROLE_OPTIONS = ['Facilitator', ...NO_SESSION_ROLES, 'Admin', 'Programme Admin'];

// 'Admin' is the full administrator. 'Programme Admin' gets the same admin
// screens with a few restrictions (view-only Resources / Geo / Beneficiaries,
// no Settings, no deleting attendance, sessions or from Search). The same
// rules are enforced on the server -- see backend/src/routes/tables.js.
export function isAdminRole(role) {
  return role === 'Admin' || role === 'Programme Admin';
}
export function isFullAdmin(role) {
  return role === 'Admin';
}

// True for 'Facilitator' and the three roles above (anyone who marks
// attendance in the field).
export function isFacilitatorRole(role) {
  return role === 'Facilitator' || NO_SESSION_ROLES.includes(role);
}

// True when Schedule and Sessions (PSR) apply to this role.
export function usesSessions(role) {
  return role === 'Facilitator';
}