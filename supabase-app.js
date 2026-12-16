import {createClient} from 'https://esm.sh/@supabase/supabase-js@2';
import {SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY} from './supabase-config.js';
const $=id=>document.getElementById(id),say=t=>$('status').textContent=t;
let sb,user,profile,people=[],chats=[],active=null,channel=null,timer=null,year=2027,unreads={};
for(let y=2026;y<=2100;y++){const o=document.createElement('option');o.value=y;o.textContent=y;$('yearFilter').append(o)}$('yearFilter').value=year;
const ready=SUPABASE_URL.startsWith('https://')&&!SUPABASE_URL.includes('REPLACE_')&&!SUPABASE_PUBLISHABLE_KEY.includes('REPLACE_');
if(!ready)say('🎀 First configure Supabase in supabase-config.js. See SETUP-SUPABASE.md.');
else{sb=createClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY);sb.auth.onAuthStateChange(()=>setTimeout(refreshSession,0));refreshSession()}
async function refreshSession(){const {data:{user:u}}=await sb.auth.getUser();user=u;profile=null;$('loggedOut').classList.toggle('hidden',!!u);$('loggedIn').classList.toggle('hidden',!u);$('messages').classList.add('hidden');$('wishlists').classList.add('hidden');$('approvals').classList.add('hidden');if(channel){sb.removeChannel(channel);channel=null}clearInterval(timer);if(!u){say('Sign in or request an account ♡');return}const {data,error}=await sb.from('profiles').select('*').eq('id',u.id).single();if(error){say('Profile error: '+error.message);return}profile=data;$('who').textContent=data.display_name+' · '+u.email;$('approval').textContent=data.status==='approved'?'✅ Approved account':data.status==='pending'?'⏳ Waiting for organizer approval':'❌ Request rejected';say('Welcome, '+data.display_name+' ♡');if(data.is_owner){$('approvals').classList.remove('hidden');await loadRequests()}if(data.status==='approved'){$('messages').classList.remove('hidden');
    await loadPeople();await loadChats();await loadWishlists();timer=setInterval(async()=>{await loadChats();if(profile?.is_owner)await loadRequests()},15000);channel=sb.channel('santa-messages').on('postgres_changes',{event:'INSERT',schema:'public',table:'messages'},async payload=>{if(payload.new.sender_id===user.id)return;const belongs=chats.some(c=>c.id===payload.new.chat_id);if(!belongs)return;const c=chats.find(c=>c.id===payload.new.chat_id);say('🔔 New message in '+c.title);if($('notifications').checked&&document.hidden&&'Notification'in window&&Notification.permission==='granted')new Notification('🎀 Secret Santa',{body:'New message in '+c.title});await loadChats();if(active===c.id)await openChat(c)},).subscribe()}}
$('signup').addEventListener('submit',async e=>{e.preventDefault();if(!ready)return;const button=e.submitter;button.disabled=true;try{const {error}=await sb.auth.signUp({email:$('email').value.trim(),password:$('password').value,options:{data:{display_name:$('name').value.trim(),requested_year:Number($('signupYear').value)}}});if(error)throw error;say('💌 Account request submitted! Check your email for a confirmation link, then wait for approval.')}catch(err){say(err.message)}finally{button.disabled=false}});
$('login').addEventListener('submit',async e=>{e.preventDefault();if(!ready)return;const b=e.submitter;b.disabled=true;try{const {error}=await sb.auth.signInWithPassword({email:$('loginEmail').value,password:$('loginPassword').value});if(error)throw error;await refreshSession()}catch(err){say(err.message)}finally{b.disabled=false}});
$('logout').addEventListener('click',()=>sb.auth.signOut());
async function loadRequests(){const {data,error}=await sb.from('profiles').select('id,display_name,email,requested_year').eq('status','pending').order('created_at');if(error){say(error.message);return}$('pendingCount').textContent='('+data.length+')';$('requests').replaceChildren(...data.map(p=>{const card=document.createElement('div');card.className='card';const label=document.createElement('p');label.textContent=p.display_name+' · '+p.email+' · Christmas '+p.requested_year;card.append(label);for(const [text,approve] of [['✅ Approve',true],['❌ Reject',false]]){const b=document.createElement('button');b.textContent=text;b.addEventListener('click',async()=>{if(!confirm(text+' '+p.display_name+'?'))return;const {error}=await sb.rpc('review_account',{p_user:p.id,p_approve:approve});if(error)say(error.message);else{say('Request reviewed ♡');await loadRequests()}});card.append(b)}return card}))}
async function loadPeople(){const {data,error}=await sb.from('profiles').select('id,display_name').eq('status','approved').neq('id',user.id);if(error){say(error.message);return}people=data;$('choices').replaceChildren(...people.map(p=>{const label=document.createElement('label');label.className='check';const input=document.createElement('input');input.type='checkbox';input.value=p.id;label.append(input,document.createTextNode(' '+p.display_name));return label}))}
$('makeChat').addEventListener('click',async()=>{const title=$('chatName').value.trim(),ids=[...document.querySelectorAll('#choices input:checked')].map(x=>x.value);if(!title||!ids.length)return say('Enter a chat name and choose at least one other member.');const {error}=await sb.rpc('make_chat',{p_title:title,p_year:year,p_members:ids});if(error)say(error.message);else{$('chatName').value='';say('Chat created! ♡');await loadChats()}});
$('yearFilter').addEventListener('change',()=>{year=Number($('yearFilter').value);active=null;$('chatTitle').textContent='Choose a chat';$('thread').replaceChildren();renderChats()});$('search').addEventListener('input',renderChats);
async function loadChats(){if(!user)return;const {data:members,error}=await sb.from('chat_members').select('chat_id,last_read_at').eq('user_id',user.id);if(error){say(error.message);return}if(!members.length){chats=[];unreads={};renderChats();return}const ids=members.map(m=>m.chat_id);const {data:rows,error:err}=await sb.from('chats').select('id,title,christmas_year,created_at').in('id',ids);if(err){say(err.message);return}chats=rows.sort((a,b)=>b.created_at.localeCompare(a.created_at));unreads={};await Promise.all(members.map(async m=>{const {count}=await sb.from('messages').select('id',{count:'exact',head:true}).eq('chat_id',m.chat_id).neq('sender_id',user.id).gt('created_at',m.last_read_at);unreads[m.chat_id]=count||0}));renderChats()}
function renderChats(){const list=chats.filter(c=>c.christmas_year===year&&c.title.toLowerCase().includes($('search').value.toLowerCase()));$('unread').textContent='🔔 '+chats.filter(c=>c.christmas_year===year).reduce((a,c)=>a+(unreads[c.id]||0),0)+' unread';$('chatList').replaceChildren(...list.map(c=>{const b=document.createElement('button');b.className='chatbutton'+(active===c.id?' active':'');b.textContent='💌 '+c.title+(unreads[c.id]?' ('+unreads[c.id]+')':'');b.addEventListener('click',()=>openChat(c));return b}))}
async function openChat(c){active=c.id;$('chatTitle').textContent=c.title+' · '+c.christmas_year;const {data,error}=await sb.from('messages').select('sender_id,body,created_at').eq('chat_id',c.id).order('created_at',{ascending:false}).limit(100);if(error){say(error.message);return}$('thread').replaceChildren(...data.reverse().map(m=>{const p=document.createElement('p');p.textContent=(m.sender_id===user.id?'You':'Member')+': '+m.body;return p}));$('thread').scrollTop=$('thread').scrollHeight;await sb.rpc('mark_chat_read',{p_chat:c.id});unreads[c.id]=0;renderChats()}
$('send').addEventListener('submit',async e=>{e.preventDefault();if(!active)return say('Choose a conversation first.');const text=$('text').value.trim();if(!text)return;const b=e.submitter;b.disabled=true;const {error}=await sb.from('messages').insert({chat_id:active,sender_id:user.id,body:text});b.disabled=false;if(error)say(error.message);else{$('text').value='';await openChat(chats.find(c=>c.id===active))}});
$('notifications').addEventListener('change',async()=>{if($('notifications').checked&&'Notification'in window){if(await Notification.requestPermission()!=='granted'){$('notifications').checked=false;say('Notifications were not enabled. In-app alerts still work.')}}});

// 🎀 CHRISTMAS WISH LISTS

async function loadWishlists() {
    if (!user || profile?.status !== 'approved') return;

    $('wishlists').classList.remove('hidden');

    const { data: lists, error } = await sb
        .from('wishlists')
        .select('user_id, wishes');

    if (error) {
        say('Wishlist error: ' + error.message);
        return;
    }

    const myList = lists.find(list => list.user_id === user.id);

    $('myWishes').value = myList?.wishes || '';

    const { data: members, error: membersError } = await sb
        .from('profiles')
        .select('id, display_name')
        .eq('status', 'approved');

    if (membersError) {
        say(membersError.message);
        return;
    }

    const directory = $('wishlistDirectory');
    directory.replaceChildren();

    members.forEach(member => {
        const card = document.createElement('div');
        card.className = 'card';

        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = '🎀 ' + member.display_name;

        const wishes = document.createElement('p');
        wishes.hidden = true;
        wishes.style.whiteSpace = 'pre-wrap';

        const list = lists.find(l => l.user_id === member.id);

        wishes.textContent = list?.wishes || 'No wishes added yet! ♡';

        button.addEventListener('click', () => {
            wishes.hidden = !wishes.hidden;
        });

        card.append(button, wishes);
        directory.append(card);
    });
}

$('saveWishlist').addEventListener('click', async () => {
    if (!user || profile?.status !== 'approved') return;

    const { error } = await sb
        .from('wishlists')
        .upsert({
            user_id: user.id,
            wishes: $('myWishes').value,
            updated_at: new Date().toISOString()
        });

    if (error) {
        say('Could not save wishlist: ' + error.message);
        return;
    }

    say('🎀 Your Christmas wish list was saved!');

    await loadWishlists();
});

