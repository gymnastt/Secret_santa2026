import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from '../supabase-config.js';

const $ = id => document.getElementById(id);
const ready = SUPABASE_URL.startsWith('https://') &&
    !SUPABASE_URL.includes('REPLACE_') &&
    !SUPABASE_PUBLISHABLE_KEY.includes('REPLACE_');

let supabase;
let user = null;
let profile = null;
let people = [];
let chats = [];
let activeChatId = null;
let unreadCounts = {};
let channel = null;
let refreshTimer = null;

function showNotice(message) {
    $('notice').textContent = message;
}

function setSignedIn(isSignedIn) {
    $('signedOut').classList.toggle('hidden', isSignedIn);
    $('signedIn').classList.toggle('hidden', !isSignedIn);
    $('create').classList.toggle('hidden', !isSignedIn || profile?.status !== 'approved');
    $('chatSection').classList.toggle('hidden', !isSignedIn || profile?.status !== 'approved');
}

function showError(message) {
    showNotice('Unable to complete that action: ' + message);
}

async function refreshSession() {
    if (channel) {
        await supabase.removeChannel(channel);
        channel = null;
    }
    clearInterval(refreshTimer);
    refreshTimer = null;

    const { data: sessionData, error: authError } = await supabase.auth.getSession();
    if (authError) {
        showError(authError.message);
        return;
    }
    user = sessionData.session?.user || null;
    profile = null;
    activeChatId = null;
    chats = [];
    unreadCounts = {};
    $('messages').replaceChildren();
    $('chatList').replaceChildren();
    setSignedIn(!!user);

    if (!user) {
        showNotice('Sign in to see your chats.');
        return;
    }

    const { data, error } = await supabase
        .from('profiles')
        .select('display_name,status')
        .eq('id', user.id)
        .single();
    if (error) {
        showError(error.message);
        return;
    }
    profile = data;
    setSignedIn(true);
    $('identity').textContent = data.display_name + ' · ' + user.email;

    if (data.status !== 'approved') {
        showNotice(data.status === 'pending'
            ? 'Your account is waiting for organizer approval.'
            : 'Your account request was not approved.');
        return;
    }

    showNotice('Welcome, ' + data.display_name + ' ♡');
    await loadPeople();
    await loadChats();
    refreshTimer = setInterval(async () => {
        await loadChats();
        const activeChat = chats.find(chat => chat.id === activeChatId);
        if (activeChat) await openChat(activeChat);
    }, 15000);
    channel = supabase
        .channel('santa-chat-page')
        .on('postgres_changes', {
            event: 'INSERT',
            schema: 'public',
            table: 'messages'
        }, async payload => {
            const chat = chats.find(item => item.id === payload.new.chat_id);
            if (!chat || payload.new.sender_id === user.id) return;
            showNotice('🔔 New message in ' + chat.title);
            if ($('notifyToggle').checked && document.hidden &&
                'Notification' in window && Notification.permission === 'granted') {
                new Notification('🎀 Secret Santa', {
                    body: 'New message in ' + chat.title
                });
            }
            await loadChats();
            if (activeChatId === chat.id) await openChat(chat);
        })
        .subscribe();
}

async function loadPeople() {
    const { data, error } = await supabase
        .from('profiles')
        .select('id,display_name')
        .eq('status', 'approved')
        .neq('id', user.id)
        .order('display_name');
    if (error) {
        showError(error.message);
        return;
    }

    people = data;
    $('choices').replaceChildren(...people.map(person => {
        const label = document.createElement('label');
        label.className = 'memberChoice';
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.value = person.id;
        label.append(checkbox, document.createTextNode(' ' + person.display_name));
        return label;
    }));
    $('choices').hidden = people.length === 0;
    if (people.length === 0) {
        $('choices').textContent = 'No other approved members yet.';
    }
}

async function loadChats() {
    if (!user || profile?.status !== 'approved') return;

    const { data: memberships, error: membershipError } = await supabase
        .from('chat_members')
        .select('chat_id,last_read_at')
        .eq('user_id', user.id);
    if (membershipError) {
        showError(membershipError.message);
        return;
    }
    if (memberships.length === 0) {
        chats = [];
        unreadCounts = {};
        renderChats();
        return;
    }

    const chatIds = memberships.map(item => item.chat_id);
    const { data, error } = await supabase
        .from('chats')
        .select('id,title,christmas_year,created_at')
        .in('id', chatIds)
        .order('created_at', { ascending: false });
    if (error) {
        showError(error.message);
        return;
    }
    chats = data;
    unreadCounts = {};
    const results = await Promise.all(memberships.map(async membership => {
        const { count, error: countError } = await supabase
            .from('messages')
            .select('id', { count: 'exact', head: true })
            .eq('chat_id', membership.chat_id)
            .neq('sender_id', user.id)
            .gt('created_at', membership.last_read_at);
        return { chatId: membership.chat_id, count, error: countError };
    }));
    const failedCount = results.find(result => result.error);
    if (failedCount) {
        showError(failedCount.error.message);
        return;
    }
    results.forEach(result => {
        unreadCounts[result.chatId] = result.count || 0;
    });
    renderChats();
}

function renderChats() {
    const selectedYear = Number($('yearFilter').value);
    const query = $('chatSearch').value.trim().toLocaleLowerCase();
    const visibleChats = chats.filter(chat =>
        chat.christmas_year === selectedYear &&
        chat.title.toLocaleLowerCase().includes(query)
    );
    const unreadTotal = chats
        .filter(chat => chat.christmas_year === selectedYear)
        .reduce((total, chat) => total + (unreadCounts[chat.id] || 0), 0);
    $('unread').textContent = unreadTotal
        ? '· ' + unreadTotal + ' unread'
        : '· All caught up';

    $('chatList').replaceChildren(...visibleChats.map(chat => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'chatbutton' + (activeChatId === chat.id ? ' active' : '');
        button.setAttribute('aria-current', activeChatId === chat.id ? 'true' : 'false');
        button.textContent = '💌 ' + chat.title +
            (unreadCounts[chat.id] ? ' (' + unreadCounts[chat.id] + ' unread)' : '');
        button.addEventListener('click', () => openChat(chat));
        return button;
    }));
    if (visibleChats.length === 0) {
        const empty = document.createElement('p');
        empty.className = 'subtle';
        empty.textContent = chats.length
            ? 'No conversations match this year or search.'
            : 'No conversations yet. Start one above!';
        $('chatList').append(empty);
    }
}

async function openChat(chat) {
    activeChatId = chat.id;
    $('activeTitle').textContent = chat.title + ' · Christmas ' + chat.christmas_year;
    $('chatMembers').textContent = 'Messages are only visible to people in this conversation.';
    $('messageText').disabled = false;
    const { data, error } = await supabase
        .from('messages')
        .select('sender_id,body,created_at')
        .eq('chat_id', chat.id)
        .order('created_at', { ascending: false })
        .limit(100);
    if (error) {
        showError(error.message);
        return;
    }

    const messages = data.reverse();
    $('messages').replaceChildren(...messages.map(message => {
        const bubble = document.createElement('p');
        bubble.className = 'bubble' + (message.sender_id === user.id ? ' mine' : '');
        const senderName = message.sender_id === user.id
            ? 'You'
            : people.find(person => person.id === message.sender_id)?.display_name || 'Member';
        const time = new Date(message.created_at).toLocaleString();
        bubble.textContent = senderName + ' · ' + time + '\n' + message.body;
        return bubble;
    }));
    $('messages').scrollTop = $('messages').scrollHeight;

    const { error: readError } = await supabase.rpc('mark_chat_read', {
        p_chat: chat.id
    });
    if (readError) {
        showError(readError.message);
        return;
    }
    unreadCounts[chat.id] = 0;
    renderChats();
    $('messageText').focus();
}

for (let year = 2026; year <= 2100; year++) {
    const option = document.createElement('option');
    option.value = year;
    option.textContent = year;
    $('yearFilter').append(option);
}
$('yearFilter').value = '2027';

$('login').addEventListener('submit', async event => {
    event.preventDefault();
    const button = event.submitter;
    button.disabled = true;
    const { error } = await supabase.auth.signInWithPassword({
        email: $('email').value.trim(),
        password: $('password').value
    });
    button.disabled = false;
    if (error) {
        showError(error.message);
        return;
    }
    $('password').value = '';
    await refreshSession();
});

$('logout').addEventListener('click', async () => {
    const { error } = await supabase.auth.signOut();
    if (error) {
        showError(error.message);
        return;
    }
    await refreshSession();
});

$('createChat').addEventListener('click', async () => {
    const year = Number($('chatYear').value);
    const members = [...document.querySelectorAll('#choices input:checked')]
        .map(input => input.value);
    if (!Number.isInteger(year) || year < 2026 || year > 2100) {
        showNotice('Choose a valid Christmas year.');
        $('chatYear').focus();
        return;
    }
    if (members.length === 0) {
        showNotice('Choose at least one approved member to start a conversation.');
        return;
    }
    const title = [profile.display_name, ...people
        .filter(person => members.includes(person.id))
        .map(person => person.display_name)]
        .sort((a, b) => a.localeCompare(b))
        .join(', ')
        .slice(0, 80);

    const button = $('createChat');
    button.disabled = true;
    const { error } = await supabase.rpc('make_chat', {
        p_title: title,
        p_year: year,
        p_members: members
    });
    button.disabled = false;
    if (error) {
        showError(error.message);
        return;
    }
    document.querySelectorAll('#choices input').forEach(input => {
        input.checked = false;
    });
    showNotice('Conversation created ♡');
    $('yearFilter').value = String(year);
    await loadChats();
});

$('selectAll').addEventListener('click', () => {
    document.querySelectorAll('#choices input').forEach(input => {
        input.checked = true;
    });
});
$('selectNone').addEventListener('click', () => {
    document.querySelectorAll('#choices input').forEach(input => {
        input.checked = false;
    });
});

$('yearFilter').addEventListener('change', () => {
    activeChatId = null;
    $('activeTitle').textContent = 'Choose a chat';
    $('chatMembers').textContent = 'Messages are only visible to people in the conversation.';
    $('messages').replaceChildren();
    renderChats();
});
$('chatSearch').addEventListener('input', renderChats);

$('sendForm').addEventListener('submit', async event => {
    event.preventDefault();
    if (!activeChatId) {
        showNotice('Choose a conversation first.');
        return;
    }
    const body = $('messageText').value.trim();
    if (!body) return;

    const button = event.submitter;
    button.disabled = true;
    const { error } = await supabase.from('messages').insert({
        chat_id: activeChatId,
        sender_id: user.id,
        body
    });
    button.disabled = false;
    if (error) {
        showError(error.message);
        return;
    }
    $('messageText').value = '';
    const chat = chats.find(item => item.id === activeChatId);
    if (chat) await openChat(chat);
});

$('notifyToggle').addEventListener('change', async () => {
    if (!$('notifyToggle').checked || !('Notification' in window)) return;
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
        $('notifyToggle').checked = false;
        showNotice('Browser notifications were not enabled. Chats still refresh while the page is open.');
    }
});

if (!ready) {
    showNotice('Configure Supabase in supabase-config.js first. See SETUP-SUPABASE.md.');
    $('login').querySelector('button').disabled = true;
} else {
    supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
    supabase.auth.onAuthStateChange(() => {
        setTimeout(refreshSession, 0);
    });
    refreshSession();
}
