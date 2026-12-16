'use strict';
const KEY='cozy-santa-demo-v1';
let data=JSON.parse(localStorage.getItem(KEY)||'{"people":[],"wishes":{},"assignments":{},"pin":null}');
data.requests ||= [];
let unlocked=false;
const $=id=>document.getElementById(id);
const save=()=>localStorage.setItem(KEY,JSON.stringify(data));
const option=(name)=>{const el=document.createElement('option');el.value=name;el.textContent=name;return el};
function fillSelect(id,names){const el=$(id),previous=el.value;el.replaceChildren(...names.map(option));if(names.includes(previous))el.value=previous}
function message(text){$('drawStatus').textContent=text}
function render(){
 const names=data.people;
 $('peopleList').replaceChildren(...names.map(name=>{const card=document.createElement('div');card.className='card';card.textContent='🎀 '+name;return card}));
 for(const id of ['listOwner','giver','recipient'])fillSelect(id,names);
 const cards=names.map(name=>{const card=document.createElement('div');card.className='card';const b=document.createElement('button');b.textContent='💌 '+name;const details=document.createElement('p');details.hidden=true;details.style.whiteSpace='pre-wrap';details.textContent=data.wishes[name]||'No wishes added yet.';b.addEventListener('click',()=>details.hidden=!details.hidden);card.append(b,details);return card});$('wishCards').replaceChildren(...cards);
 $('wishes').value=data.wishes[$('listOwner').value]||'';
 renderEmergency();
}
function renderEmergency(){if(!unlocked)return;
 const pending=data.requests.filter(r=>r.status==='pending');
 $('pendingRequests').replaceChildren(...pending.map(r=>{const card=document.createElement('div');card.className='card';const title=document.createElement('p');title.textContent=r.name+' • Christmas '+r.year;const approve=document.createElement('button');approve.textContent='Approve';approve.addEventListener('click',()=>{if(data.people.some(p=>p.toLowerCase()===r.name.toLowerCase())){alert('Name already in use. Ask for a unique nickname.');return;}r.status='approved';data.people.push(r.name);save();render();});const reject=document.createElement('button');reject.textContent='Reject';reject.addEventListener('click',()=>{r.status='rejected';save();renderEmergency()});card.append(title,approve,reject);return card}));const cards=data.people.map(name=>{const card=document.createElement('div');card.className='card';const b=document.createElement('button');b.textContent='🎁 '+name;const result=document.createElement('p');result.hidden=true;result.textContent=data.assignments[name]||'Not assigned yet';b.addEventListener('click',()=>result.hidden=!result.hidden);card.append(b,result);return card});$('assignmentCards').replaceChildren(...cards)}
$('addForm').addEventListener('submit',e=>{e.preventDefault();const name=$('person').value.trim();if(!name)return;if(data.people.some(p=>p.toLowerCase()===name.toLowerCase())){alert('That name is already in the group. Use a unique nickname.');return}data.people.push(name);save();$('person').value='';render()});
$('listOwner').addEventListener('change',()=>{$('wishes').value=data.wishes[$('listOwner').value]||''});
$('saveWishes').addEventListener('click',()=>{const name=$('listOwner').value;if(!name)return alert('Add people first.');data.wishes[name]=$('wishes').value;save();render();alert('Wish list saved on this device!')});
$('saveExisting').addEventListener('click',()=>{const giver=$('giver').value,recipient=$('recipient').value;if(!giver||!recipient)return message('Add participants first.');if(giver===recipient)return message('Nobody can draw themselves.');if(data.assignments[giver])return message('This person already has an assignment.');if(Object.values(data.assignments).includes(recipient))return message('That recipient has already been assigned.');if(!confirm('IMPORTANT: Only confirm the person '+giver+' ACTUALLY drew. Wrong entries can ruin the exchange. Confirm '+giver+' → '+recipient+'?'))return;data.assignments[giver]=recipient;save();message('Existing assignment recorded.');renderEmergency()});
// Randomized backtracking preserves fixed matches and avoids repeats within the current year.
function assignRemaining(){const people=data.people;if(people.length<2)return message('Add at least two people.');const fixed=data.assignments;const givers=people.filter(p=>!fixed[p]);const recipients=people.filter(p=>!Object.values(fixed).includes(p));if(givers.length!==recipients.length)return message('Assignments are inconsistent.');function search(remaining,available,out){if(!remaining.length)return out;const candidates=remaining.map(g=>({g,choices:available.filter(r=>r!==g)})).sort((a,b)=>a.choices.length-b.choices.length);const {g,choices}=candidates[0];for(let i=choices.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[choices[i],choices[j]]=[choices[j],choices[i]]}for(const r of choices){const result=search(remaining.filter(x=>x!==g),available.filter(x=>x!==r),{...out,[g]:r});if(result)return result}return null}const result=search(givers,recipients,{});if(!result)return message('No valid matching is possible with the existing assignments. Ask the organizer to correct them.');Object.assign(data.assignments,result);save();message('All remaining people have been assigned!');renderEmergency()}
$('drawRemaining').addEventListener('click',()=>{if(confirm('Assign all remaining people randomly?'))assignRemaining()});
$('unlock').addEventListener('click',()=>{const pin=$('pin').value;if(pin.length<4)return alert('Enter at least 4 characters.');if(data.pin===null){if(!confirm('Set this as the organizer DEMO PIN on this device? This is NOT secure authentication.'))return;data.pin=pin;save()}if(pin!==data.pin)return alert('Incorrect PIN.');unlocked=true;$('pin').value='';$('locked').hidden=true;$('unlocked').hidden=false;renderEmergency()});
$('lock').addEventListener('click',()=>{unlocked=false;$('locked').hidden=false;$('unlocked').hidden=true;$('assignmentCards').replaceChildren()});
$('reset').addEventListener('click',()=>{if(!confirm('Delete ALL assignments from this prototype? Wish lists and people will stay.'))return;data.assignments={};save();render();message('Assignments reset.')});
render();
