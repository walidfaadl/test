const token = localStorage.getItem("token");
const me = JSON.parse(localStorage.getItem("me") || "null");
if (!token || !me) window.location.href = "/login/";

const authHeaders = (extra = {}) => ({ Authorization: `Token ${token}`, ...extra });

const $ = (id) => document.getElementById(id);
$("meName").textContent = me.display_name || me.email;
$("meEmail").textContent = me.email;

const state = {
  conversations: [],
  activeId: null,
  socket: null,
  users: [],
  picker: { mode: null, selected: new Set() },
};

async function api(path, opts = {}) {
  const res = await fetch(path, {
    ...opts,
    headers: {
      ...(opts.body && !(opts.body instanceof FormData) ? { "Content-Type": "application/json" } : {}),
      ...authHeaders(opts.headers || {}),
    },
  });
  if (res.status === 401) { localStorage.clear(); window.location.href = "/login/"; return; }
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).detail || res.statusText);
  if (res.status === 204) return null;
  return res.json();
}

async function loadConversations() {
  state.conversations = await api("/api/chat/conversations/");
  renderConversations();
}

function conversationTitle(c) {
  if (c.type === "group") return c.title || "مجموعة";
  const other = (c.participants_info || []).find(u => u.id !== me.id);
  return other ? (other.display_name || other.email) : "محادثة";
}

function renderConversations() {
  const ul = $("conversations");
  ul.innerHTML = "";
  for (const c of state.conversations) {
    const li = document.createElement("li");
    if (c.id === state.activeId) li.classList.add("active");
    li.innerHTML = `
      <span class="conv-title">${escapeHtml(conversationTitle(c))}</span>
      <span class="conv-preview">${escapeHtml(c.last_message?.preview || "")}</span>`;
    li.onclick = () => openConversation(c.id);
    ul.appendChild(li);
  }
}

async function openConversation(id) {
  state.activeId = id;
  renderConversations();
  const conv = state.conversations.find(c => c.id === id);
  $("convTitle").textContent = conv ? conversationTitle(conv) : "";
  $("messageInput").disabled = false;
  $("sendBtn").disabled = false;

  const messages = await api(`/api/chat/conversations/${id}/messages/`);
  $("messages").innerHTML = "";
  for (const m of messages) appendMessage(m);
  scrollMessagesToBottom();
  await api(`/api/chat/conversations/${id}/read/`, { method: "POST" });
  connectSocket(id);
}

function appendMessage(m) {
  const div = document.createElement("div");
  const isMe = m.sender_id === me.id;
  div.className = `msg ${isMe ? "me" : "them"}`;
  const senderName = isMe ? "" : senderLabel(m.sender_id);
  const senderHtml = senderName ? `<div class="sender">${escapeHtml(senderName)}</div>` : "";
  let body = "";
  if (m.type === "text") {
    body = `<div>${escapeHtml(m.text).replace(/\n/g, "<br>")}</div>`;
  } else if (m.type === "image") {
    body = `<img src="${m.attachment.url}" alt="" />`;
  } else if (m.type === "video") {
    body = `<video controls src="${m.attachment.url}"></video>`;
  } else if (m.type === "audio") {
    body = `<audio controls src="${m.attachment.url}"></audio>`;
  } else {
    body = `<a class="file-link" href="${m.attachment.url}" target="_blank" rel="noopener">📎 ${escapeHtml(m.attachment.name || "ملف")}</a>`;
  }
  const time = new Date(m.created_at).toLocaleTimeString("ar", { hour: "2-digit", minute: "2-digit" });
  div.innerHTML = `${senderHtml}${body}<div class="meta">${time}</div>`;
  $("messages").appendChild(div);
}

function senderLabel(senderId) {
  const conv = state.conversations.find(c => c.id === state.activeId);
  const u = (conv?.participants_info || []).find(x => x.id === senderId);
  return u ? (u.display_name || u.email) : "";
}

function scrollMessagesToBottom() {
  const el = $("messages");
  el.scrollTop = el.scrollHeight;
}

function connectSocket(conversationId) {
  if (state.socket) state.socket.close();
  const proto = location.protocol === "https:" ? "wss" : "ws";
  const url = `${proto}://${location.host}/ws/chat/${conversationId}/?token=${encodeURIComponent(token)}`;
  const ws = new WebSocket(url);
  state.socket = ws;
  ws.onmessage = (ev) => {
    const data = JSON.parse(ev.data);
    if (data.type === "message" && state.activeId === conversationId) {
      appendMessage(data.data);
      scrollMessagesToBottom();
      loadConversations();
    } else if (data.type === "typing" && data.user_id !== me.id) {
      const name = senderLabel(data.user_id);
      $("typingIndicator").textContent = `${name} يكتب…`;
      clearTimeout(window.__typingTimer);
      window.__typingTimer = setTimeout(() => $("typingIndicator").textContent = "", 2000);
    }
  };
}

function sendCurrentMessage() {
  const input = $("messageInput");
  const text = input.value.trim();
  if (!text || !state.socket) return;
  state.socket.send(JSON.stringify({ action: "message", type: "text", text }));
  input.value = "";
}

$("sendBtn").onclick = sendCurrentMessage;
$("messageInput").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendCurrentMessage(); }
  else if (state.socket) state.socket.send(JSON.stringify({ action: "typing" }));
});

$("logoutBtn").onclick = async () => {
  try { await api("/api/accounts/logout/", { method: "POST" }); } catch {}
  localStorage.clear();
  window.location.href = "/login/";
};

// File attachment
$("attachBtn").onclick = () => $("fileInput").click();
$("fileInput").onchange = async (e) => {
  const file = e.target.files[0];
  if (!file || !state.activeId) return;
  await uploadAndSend(file);
  e.target.value = "";
};

async function uploadAndSend(file) {
  const fd = new FormData();
  fd.append("file", file);
  let info;
  try {
    info = await api("/api/media/upload/", { method: "POST", body: fd });
  } catch (err) {
    alert("فشل رفع الملف: " + err.message);
    return;
  }
  state.socket.send(JSON.stringify({
    action: "message",
    type: info.kind,
    attachment: { key: info.key, url: info.url, name: info.name, content_type: info.content_type, size: info.size },
  }));
}

// Audio recording
let mediaRecorder = null;
let recordedChunks = [];
$("recordBtn").onclick = async () => {
  if (mediaRecorder && mediaRecorder.state === "recording") {
    mediaRecorder.stop();
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    recordedChunks = [];
    mediaRecorder = new MediaRecorder(stream, { mimeType: "audio/webm" });
    mediaRecorder.ondataavailable = (e) => e.data.size && recordedChunks.push(e.data);
    mediaRecorder.onstop = async () => {
      stream.getTracks().forEach(t => t.stop());
      $("recordBtn").classList.remove("recording");
      $("recordBtn").textContent = "🎤";
      const blob = new Blob(recordedChunks, { type: "audio/webm" });
      const file = new File([blob], `voice-${Date.now()}.webm`, { type: "audio/webm" });
      await uploadAndSend(file);
    };
    mediaRecorder.start();
    $("recordBtn").classList.add("recording");
    $("recordBtn").textContent = "⏹";
  } catch (err) {
    alert("تعذّر الوصول إلى الميكروفون");
  }
};

// New direct / group dialogs
async function loadUsers() {
  state.users = await api("/api/accounts/users/");
}

function openPicker(mode) {
  state.picker.mode = mode;
  state.picker.selected.clear();
  $("pickerTitle").textContent = mode === "group" ? "إنشاء مجموعة" : "اختر مستخدمًا";
  $("groupTitleRow").style.display = mode === "group" ? "block" : "none";
  $("groupTitle").value = "";
  renderUserList("");
  $("userSearch").value = "";
  $("userPickerDialog").showModal();
}

function renderUserList(query) {
  const ul = $("userList");
  ul.innerHTML = "";
  const q = query.toLowerCase();
  for (const u of state.users) {
    const label = `${u.display_name || ""} ${u.email}`.toLowerCase();
    if (q && !label.includes(q)) continue;
    const li = document.createElement("li");
    li.textContent = u.display_name ? `${u.display_name} (${u.email})` : u.email;
    if (state.picker.selected.has(u.id)) li.classList.add("selected");
    li.onclick = () => {
      if (state.picker.mode === "direct") {
        state.picker.selected = new Set([u.id]);
      } else {
        if (state.picker.selected.has(u.id)) state.picker.selected.delete(u.id);
        else state.picker.selected.add(u.id);
      }
      renderUserList(query);
    };
    ul.appendChild(li);
  }
}

$("userSearch").addEventListener("input", (e) => renderUserList(e.target.value));
$("newDirectBtn").onclick = async () => { await loadUsers(); openPicker("direct"); };
$("newGroupBtn").onclick = async () => { await loadUsers(); openPicker("group"); };

$("pickerConfirm").addEventListener("click", async (e) => {
  e.preventDefault();
  const ids = [...state.picker.selected];
  if (!ids.length) { $("userPickerDialog").close(); return; }
  try {
    if (state.picker.mode === "direct") {
      const c = await api("/api/chat/conversations/direct/", {
        method: "POST", body: JSON.stringify({ user_id: ids[0] }),
      });
      $("userPickerDialog").close();
      await loadConversations();
      openConversation(c.id);
    } else {
      const title = $("groupTitle").value.trim() || "مجموعة";
      const c = await api("/api/chat/conversations/group/", {
        method: "POST", body: JSON.stringify({ title, participant_ids: ids }),
      });
      $("userPickerDialog").close();
      await loadConversations();
      openConversation(c.id);
    }
  } catch (err) {
    alert(err.message);
  }
});

function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}

loadConversations();
