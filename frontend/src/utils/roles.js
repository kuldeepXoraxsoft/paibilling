// Single role normaliser used by ProtectedRoute, navigation and any role check.
// "View Only", "view_only" and "view-only" all become "view-only".
export const normalizeRole = (role) =>
  String(role || "")
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "-");

export const canAccess = (userRole, allowedRoles) => {
  if (!allowedRoles || allowedRoles.length === 0) return true;
  const role = normalizeRole(userRole);
  return allowedRoles.some((r) => normalizeRole(r) === role);
};
