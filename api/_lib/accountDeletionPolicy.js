import {resolveEntitlement,PLATFORM_FIELDS} from './entitlementPolicy.js';
export function recentAuthentication(authTime, now=Date.now()) {
    return Number.isFinite(authTime) && authTime>0 && authTime*1000<=now && now-authTime*1000<=300000;
}
export function deletionBlockReason(data={},now=Date.now()) {
    if (resolveEntitlement(data,now).plan==='pro') return 'subscription_active';
    const recurring = ['active','trialing','past_due','paused','billing_issue','cancel_scheduled'];
    if (recurring.includes(data.paddle_subscription_status)) return 'subscription_active';
    for (const key of PLATFORM_FIELDS) {
        const ent=data[key];
        if (ent && ['paddle','app_store','play_store'].includes(ent.payment_provider) && recurring.includes(ent.status)) return 'subscription_active';
    }
    return null;
}
