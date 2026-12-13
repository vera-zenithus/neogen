import crypto from 'node:crypto';
export function verifyPaddleSignature(header,body,secret,now=Date.now(),toleranceMs=300000) {
    if(!secret||typeof header!=='string') return false;
    const parts=header.split(';').map(x=>x.trim());
    const times=parts.filter(x=>x.startsWith('ts=')).map(x=>x.slice(3));
    if(times.length!==1||!/^\d{1,12}$/.test(times[0])) return false;
    const ts=times[0], ms=Number(ts)*1000;
    if(!Number.isSafeInteger(ms)||Math.abs(now-ms)>toleranceMs) return false;
    const expected=crypto.createHmac('sha256',secret).update(ts+':'+body).digest();
    return parts.filter(x=>x.startsWith('h1=')).some(x=>{
        const hex=x.slice(3);
        return /^[0-9a-f]{64}$/i.test(hex)&&crypto.timingSafeEqual(expected,Buffer.from(hex,'hex'));
    });
}
export function validPaddleEventId(id) {
    return typeof id==='string'&&/^[A-Za-z0-9_-]{1,200}$/.test(id);
}
export function validPaddleItems(items,allowed,sessionPrice=null) {
    if(!Array.isArray(items)||items.length!==1)return false;
    const item=items[0],price=item?.price?.id;
    return typeof price==='string'&&allowed.includes(price)&&(!sessionPrice||price===sessionPrice)&&item.quantity===1;
}
export function validPendingSession(session,txn,environment,occurredMs) {
    const expiry=session?.expires_at?.toMillis?.()??session?.expires_at?.toDate?.()?.getTime?.()??0;
    const created=session?.created_at?.toMillis?.()??session?.created_at?.toDate?.()?.getTime?.()??0;
    return !!session&&session.status==='pending'&&typeof txn==='string'&&/^txn_[a-zA-Z0-9]+$/.test(txn)&&session.paddle_txn_id===txn&&(!session.paddle_environment||session.paddle_environment===environment)&&Number.isFinite(occurredMs)&&occurredMs>0&&occurredMs<=expiry&&(!created||occurredMs>=created-5000);
}
