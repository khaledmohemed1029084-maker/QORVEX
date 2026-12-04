/**
 * Human-readable labels for machine status keys.
 *
 * The API returns stable keys (e.g. `requires_connection`) so clients can branch
 * on them. The UI must never show the raw key, so every status is rendered
 * through this helper, which falls back to a de-underscored key when a
 * translation is missing.
 */
export function featureStatusLabel(t, status) {
  const key = `features.status.${status}`;
  const text = t(key);
  if (text === key) return String(status || '').replace(/_/g, ' ');
  return text;
}
