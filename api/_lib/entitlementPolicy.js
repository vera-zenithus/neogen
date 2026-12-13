// Pure entitlement policy, independent of Firebase and external services.
export const PLATFORM_FIELDS = ['web_entitlement','ios_entitlement','android_entitlement'];
export function expiryMillis(value) {
    if (value == null) return 0;
    try {
        const ms = typeof value.toDate === 'function' ? value.toDate().getTime()
            : value instanceof Date ? value.getTime()
            : typeof value === 'number' ? value : 0;
        return Number.isFinite(ms) && ms > 0 ? ms : 0;
    } catch { return 0; }
}
export function isActiveStatus(status) {
    return ['active','cancel_scheduled','billing_issue'].includes(status);
}
export function activeExpiry(ent, now = Date.now()) {
    const ms = expiryMillis(ent?.expires_at);
    return isActiveStatus(ent?.status) && ms > now ? ms : 0;
}
export function resolveEntitlement(data = {}, now = Date.now()) {
    const hasPlatform = PLATFORM_FIELDS.some(field => Object.hasOwn(data,field));
    const max = Math.max(0,...PLATFORM_FIELDS.map(field=>activeExpiry(data[field],now)));
    // Legacy paid accounts are accepted only with a valid future expiry and no platform records.
    const legacy = !hasPlatform && data.plan === 'pro' ? expiryMillis(data.plan_expires_at) : 0;
    const expiry = Math.max(max,legacy > now ? legacy : 0);
    return {plan:expiry ? 'pro':'free', expiresMs:expiry};
}
