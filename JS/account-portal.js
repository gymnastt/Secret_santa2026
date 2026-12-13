import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js';
import { getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js';
import { getFirestore, doc, setDoc, getDoc, collection, query, where, onSnapshot, updateDoc, serverTimestamp } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js';
import { firebaseConfig } from './firebase-config.js';
const $=id=>document.getElementById(id);
const say=text=>$('message').textContent=text;
let auth,db,stopInbox=null;
const ready=Object.values(firebaseConfig).every(v=>v&&!v.includes('REPLACE_ME'));
if(!ready){say('Firebase is not configured yet. Follow SETUP-FIREBASE.md first.');$('signup').querySelector('button').disabled=true;$('login').querySelector('button').disabled=true;}
else {
 const app=initializeApp(firebaseConfig);auth=getAuth(app);db=getFirestore(app);
 onAuthStateChanged(auth,async user=>{
  if(stopInbox){stopInbox();stopInbox=null}
  $('inbox').classList.add('hidden');$('count').classList.add('hidden');$('signedOut').classList.toggle('hidden',!!user);$('signedIn').classList.toggle('hidden',!user);
  if(!user){say('Sign in or request an account.');return}
  $('identity').textContent='Signed in as '+user.email;
  try {
   const profile=await getDoc(doc(db,'members',user.uid));
   if(!profile.exists()){$('accountStatus').textContent='Account setup incomplete. Contact the organizer.';return}
   const p=profile.data();$('accountStatus').textContent=p.status==='approved'?'✅ Approved! Your account is ready.':p.status==='rejected'?'❌ Request rejected. Contact the organizer.':'⏳ Waiting for organizer approval.';
   say('Welcome, '+p.name+' ♡');
   const admin=await getDoc(doc(db,'organizers',user.uid));
   if(admin.exists()&&admin.data().active===true){$('inbox').classList.remove('hidden');listenInbox()}
  }catch(e){say('Unable to load account: '+e.message)}
 });
}
$('signup').addEventListener('submit',async e=>{e.preventDefault();if(!ready)return;const button=e.submitter;button.disabled=true;try{const name=$('name').value.trim(),email=$('email').value.trim(),password=$('password').value,year=Number($('year').value);if(!name||password.length<8||!Number.isInteger(year)||year<2026||year>2100)throw Error('Check your name, password, and year.');const cred=await createUserWithEmailAndPassword(auth,email,password);await setDoc(doc(db,'members',cred.user.uid),{name,email,year,status:'pending',createdAt:serverTimestamp()});say('🎀 Request sent! Your account is waiting for organizer approval.')}catch(err){say('Could not submit request: '+err.message)}finally{button.disabled=false}});
$('login').addEventListener('submit',async e=>{e.preventDefault();const button=e.submitter;button.disabled=true;try{await signInWithEmailAndPassword(auth,$('loginEmail').value,$('loginPassword').value)}catch(err){say('Sign in failed: '+err.message)}finally{button.disabled=false}});
$('logout').addEventListener('click',()=>signOut(auth));
function listenInbox(){const q=query(collection(db,'members'),where('status','==','pending'));stopInbox=onSnapshot(q,snap=>{const pending=snap.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>(a.name||'').localeCompare(b.name||''));$('count').textContent=pending.length;$('inboxCount').textContent=pending.length;$('count').classList.toggle('hidden',!pending.length);$('requests').replaceChildren();if(!pending.length){const p=document.createElement('p');p.textContent='✨ All caught up! No requests waiting.';$('requests').append(p)}for(const request of pending){const card=document.createElement('div');card.className='request';const heading=document.createElement('h3');heading.textContent='🎀 '+request.name;const info=document.createElement('p');info.textContent=request.email+' • Christmas '+request.year;card.append(heading,info);for(const [label,status] of [['✅ Approve','approved'],['❌ Reject','rejected']]){const button=document.createElement('button');button.type='button';button.textContent=label;button.addEventListener('click',async()=>{if(!confirm(label+' '+request.name+'?'))return;button.disabled=true;try{await updateDoc(doc(db,'members',request.id),{status,reviewedAt:serverTimestamp(),reviewedBy:auth.currentUser.uid});say(request.name+' was '+status+'.')}catch(e){say('Could not update request: '+e.message)}finally{button.disabled=false}});card.append(button)}$('requests').append(card)}},err=>say('Inbox error: '+err.message))}
