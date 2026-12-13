// Server-only account deletion. Billing records are not deleted here.
import { db, admin, applyCors } from './_lib/firebaseAdmin.js';
import { recentAuthentication, deletionBlockReason } from './_lib/accountDeletionPolicy.js';

export default async function handler(req,res) {
    applyCors(req,res);
    if(req.method==='OPTIONS') return res.status(204).end();
    if(req.method!=='POST') return res.status(405).end();
    const header=req.headers.authorization || '';
    let user;
    try {
        if(!header.startsWith('Bearer ')) return res.status(401).json({error:'unauthorized'});
        user=await admin.auth().verifyIdToken(header.slice(7),true);
    } catch {return res.status(401).json({error:'unauthorized'});}
    if(!recentAuthentication(user.auth_time)) return res.status(403).json({error:'recent_login_required'});
    const uid=user.uid;
    const userRef=db.collection('users').doc(uid);
    const dataRef=db.collection('userData').doc(uid);
    try {
        // Preserve a server-owned deletion marker to prevent stale clients restoring data.
        const outcome=await db.runTransaction(async tx=>{
            const snap=await tx.get(userRef);
            const data=snap.exists?snap.data():{};
            const blocked=deletionBlockReason(data);
            if(blocked) return blocked;
            tx.delete(dataRef);
            tx.set(userRef,{
                email:admin.firestore.FieldValue.delete(),
                displayName:admin.firestore.FieldValue.delete(),
                photoURL:admin.firestore.FieldValue.delete(),
                deleted:true,
                deletionState:'pending_auth',
                deletedAt:admin.firestore.FieldValue.serverTimestamp()
            },{merge:true});
            return null;
        });
        if(outcome) return res.status(409).json({error:outcome});
        try {await admin.auth().deleteUser(uid);}
        catch(e) {
            if(e?.code!=='auth/user-not-found') {
                console.error('[delete-account] auth cleanup failed:',e?.code);
                return res.status(503).json({error:'deletion_pending'});
            }
        }
        // Core deletion already succeeded. The pending marker remains fail-closed if final bookkeeping fails.
        await userRef.set({deletionState:'completed'},{merge:true}).catch(e=>console.error('[delete-account] marker update failed:',e?.code));
        return res.status(200).json({ok:true});
    } catch(e) {
        console.error('[delete-account] processing failed:',e?.code);
        return res.status(500).json({error:'deletion_failed'});
    }
}
