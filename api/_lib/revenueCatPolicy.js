import {activeExpiry,expiryMillis} from './entitlementPolicy.js';

// Explicit per-store allowlist: no implicit product aliases or sandbox grants.
export function validateRcEvent(ev,env=process.env,now=Date.now()) {
    if(!ev || typeof ev.id!=='string' || !/^[A-Za-z0-9_-]{1,200}$/.test(ev.id)) return 'invalid_event_id';
    if(!['APP_STORE','PLAY_STORE'].includes(ev.store)) return 'unsupported_store';
    const expected=env.REVENUECAT_EVENT_ENVIRONMENT || 'PRODUCTION';
    if(!['PRODUCTION','SANDBOX'].includes(expected) || ev.environment!==expected ||
        (expected==='SANDBOX' && env.VERCEL_ENV==='production') ||
        (expected==='PRODUCTION' && env.VERCEL_ENV==='preview')) return 'environment_mismatch';
    const allowed=(env[ev.store==='APP_STORE'?'REVENUECAT_IOS_PRODUCTS':'REVENUECAT_ANDROID_PRODUCTS']||'').split(',').map(x=>x.trim()).filter(Boolean);
    if(!allowed.length) return 'products_not_configured';
    if(!allowed.includes(ev.product_id)) return 'unknown_product';
    if(typeof ev.app_user_id!=='string'||!ev.app_user_id||ev.app_user_id.length>128||ev.app_user_id.includes('/')||ev.app_user_id.startsWith('$RCAnonymousID')) return 'unverified_uid';
    if(!Number.isSafeInteger(ev.event_timestamp_ms)||ev.event_timestamp_ms<=0||ev.event_timestamp_ms>now+300000) return 'invalid_event_time';
    return null;
}
export function rcTransition(ev,current={},now=Date.now()) {
    const time=ev.event_timestamp_ms;
    if(time<= (current.rc_event_ms||0)) return null;
    const expiry=Number(ev.expiration_at_ms);
    const type=ev.type;
    const grant=['INITIAL_PURCHASE','RENEWAL','UNCANCELLATION','SUBSCRIPTION_EXTENDED','REFUND_REVERSED'];
    if(grant.includes(type)) {
        if(!Array.isArray(ev.entitlement_ids)||!ev.entitlement_ids.includes('pro')||!Number.isSafeInteger(expiry)||expiry<=now||expiry<activeExpiry(current,now)) return null;
        return {status:'active',expiresMs:expiry,rc_event_ms:time,product_id:ev.product_id,cancellation_pending:false};
    }
    // Do not reactivate an expired entitlement on cancellation or billing issues.
    if(['CANCELLATION','BILLING_ISSUE'].includes(type)) {
        if(!activeExpiry(current,now)||current.product_id!==ev.product_id) return null;
        if(type==='CANCELLATION' && ev.cancel_reason==='CUSTOMER_SUPPORT') return {status:'expired',rc_event_ms:time};
        return {status:type==='CANCELLATION'?'cancel_scheduled':'billing_issue',rc_event_ms:time,cancellation_pending:type==='CANCELLATION'};
    }
    if(['EXPIRATION','REFUND'].includes(type)) {
        if(current.product_id!==ev.product_id) return null;
        if(type==='EXPIRATION'&&(!Number.isSafeInteger(expiry)||expiry<expiryMillis(current.expires_at))) return null;
        return {status:'expired',rc_event_ms:time};
    }
    // Pause and product change are not immediate revocations or grants.
    return null;
}
