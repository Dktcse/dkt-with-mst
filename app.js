import { initializeApp } from "https://www.gstatic.com/firebasejs/12.0.0/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/12.0.0/firebase-auth.js";
import { getDatabase, ref, push, set, get, remove, onValue, onDisconnect, onChildAdded, onChildChanged, onChildRemoved, query, limitToLast, serverTimestamp } from "https://www.gstatic.com/firebasejs/12.0.0/firebase-database.js";

const app = initializeApp({
  apiKey: "AIzaSyBeJxchxyxvN3O1EeXPfVyOhgiA71bsCCM",
  authDomain: "dkt-with-mst.firebaseapp.com",
  // Realtime Database > Data tab wale URL se milaiye
  databaseURL: "https://dkt-with-mst-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "dkt-with-mst",
  appId: "1:662551113734:web:4d40cc66715e8b53f6d387"
});

const UIDS = ["isDURZSeTPbU32d1bPsBPbpzMJ93", "lwZRAjUgUmdKb9z5Obql2P3cpUs1"];
const auth = getAuth(app);
const db = getDatabase(app);
const $ = id => document.getElementById(id);
let listeners = [];

$("loginForm").addEventListener("submit", async e => {
  e.preventDefault();
  $("loginError").textContent = "";
  try {
    // Username box mein Firebase wala poora email likhna hai
    await signInWithEmailAndPassword(auth, $("username").value.trim(), $("password").value);
    $("password").value = "";
  } catch (err) {
    $("loginError").textContent = "Login nahi hua (" + err.code + ")";
  }
});

$("logoutBtn").addEventListener("click", async () => {
  if (auth.currentUser) {
    await set(ref(db, "presence/" + auth.currentUser.uid), false).catch(() => {});
  }
  if (recorder?.state === "recording") { recorder.onstop = null; stopRecording(); }
  await endCall(true);
  await signOut(auth);
});

// ---------- Seen ke baad delete ----------
const DELETE_AFTER = 10000; // text aur photo: dekhne ke 10 second baad
const bubbles = new Map();

function markSeen(key) {
  set(ref(db, "messages/" + key + "/seen"), true).catch(console.warn);
}
const deleteMessage = key => remove(ref(db, "messages/" + key)).catch(console.warn);

const observer = new IntersectionObserver(() => checkSeen(), { threshold: 0.5 });

// Sirf tab "seen" jab message screen par ho aur app khuli ho
function checkSeen() {
  if (document.visibilityState !== "visible") return;
  const area = $("messages").getBoundingClientRect();
  bubbles.forEach((b, key) => {
    if (b.mine || b.media || b.timer) return;
    const r = b.box.getBoundingClientRect();
    const shown = Math.min(r.bottom, area.bottom) - Math.max(r.top, area.top);
    if (r.height && shown >= Math.min(r.height, area.height) / 2) {
      markSeen(key);
      b.timer = setTimeout(() => deleteMessage(key), DELETE_AFTER);
    }
  });
}
document.addEventListener("visibilitychange", checkSeen);

function removeBubble(key) {
  const b = bubbles.get(key);
  if (!b) return;
  clearTimeout(b.timer);
  observer.unobserve(b.box);
  b.box.remove();
  bubbles.delete(key);
}

function showSeen(key, m) {
  const b = bubbles.get(key);
  if (b?.mine && m.seen && !b.time.textContent.includes("Seen")) b.time.textContent += " ✓ Seen";
}

function showMessage(key, m, myUid) {
  $("messages").querySelector(".empty-chat")?.remove();
  const box = document.createElement("div");
  box.className = "message " + (m.uid === myUid ? "sent" : "received");
  if (m.image) {
    const img = document.createElement("img");
    img.src = m.image;
    img.alt = "Photo";
    img.style.cssText = "display:block;max-width:100%;border-radius:10px";
    img.onload = () => { $("messages").scrollTop = $("messages").scrollHeight; };
    box.append(img);
  } else if (m.audio || m.video) {
    const media = document.createElement(m.audio ? "audio" : "video");
    media.src = m.audio || m.video;
    media.controls = true;
    media.style.cssText = "display:block;max-width:100%";
    box.append(media);
    if (m.uid !== myUid) {
      media.addEventListener("play", () => markSeen(key), { once: true });
      media.addEventListener("ended", () => deleteMessage(key), { once: true });
    }
  } else {
    box.textContent = m.text;
  }
  const time = document.createElement("small");
  time.textContent = " " + new Date(m.time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  box.append(time);
  $("messages").append(box);
  bubbles.set(key, { box, time, mine: m.uid === myUid, media: !!(m.locked || m.audio || m.video) });
  showSeen(key, m);
  $("messages").scrollTop = $("messages").scrollHeight;
  observer.observe(box);
}

onAuthStateChanged(auth, async user => {
  listeners.forEach(stop => stop());
  listeners = [];
  [...bubbles.keys()].forEach(removeBubble);
  $("messages").innerHTML = '<p class="empty-chat">Your private conversation starts here.</p>';
  $("loginScreen").hidden = !!user;
  $("chatScreen").hidden = !user;
  secretKey = null;
  if (!user) return;
  if (!await unlock(user)) return;

  const myPresence = ref(db, "presence/" + user.uid);
  const otherUid = UIDS.find(id => id !== user.uid);

  listeners.push(
    onValue(ref(db, ".info/connected"), snap => {
      if (snap.val() !== true) return;
      onDisconnect(myPresence).set(false).then(() => set(myPresence, true));
    }),
    onValue(ref(db, "presence/" + otherUid), snap => {
      $("onlineStatus").textContent = snap.val() ? "Online" : "Offline";
    }),
    onChildAdded(query(ref(db, "messages"), limitToLast(100)),
      snap => inOrder(async () => showMessage(snap.key, await openMessage(snap.val()), user.uid)),
      err => alert("Chat load nahi hui: " + err.message)),
    onChildChanged(query(ref(db, "messages"), limitToLast(100)), snap => inOrder(() => showSeen(snap.key, snap.val()))),
    onChildRemoved(query(ref(db, "messages"), limitToLast(100)), snap => inOrder(() => removeBubble(snap.key))),
    onValue(callRef(), snap => handleCall(snap.val()))
  );
});

$("messageForm").addEventListener("submit", e => {
  e.preventDefault();
  const text = $("messageInput").value.trim();
  if (!text || !auth.currentUser) return;
  $("messageInput").value = "";
  sendSecure({ text })
    .catch(err => alert("Message nahi gaya: " + err.message));
});

// ---------- Voice aur video message ----------
let recorder = null;

const toDataUrl = blob => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(blob);
});

async function sendMedia(key, blob) {
  if (blob.size > 3 * 1024 * 1024) return alert("File 3 MB se chhoti honi chahiye.");
  try {
    await sendSecure({ [key]: await toDataUrl(blob) });
  } catch (err) {
    alert("Nahi gaya: " + err.message);
  }
}

$("videoInput").addEventListener("change", e => {
  const file = e.target.files[0];
  e.target.value = "";
  if (file && auth.currentUser) sendMedia("video", file);
});

function stopRecording() {
  if (recorder?.state === "recording") recorder.stop();
  $("voiceBtn").textContent = "🎙 Voice";
}

$("voiceBtn").addEventListener("click", async () => {
  if (recorder?.state === "recording") return stopRecording();
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const chunks = [];
    recorder = new MediaRecorder(stream, { audioBitsPerSecond: 32000 });
    recorder.ondataavailable = e => chunks.push(e.data);
    recorder.onstop = () => {
      stream.getTracks().forEach(t => t.stop());
      sendMedia("audio", new Blob(chunks, { type: recorder.mimeType }));
    };
    recorder.start();
    $("voiceBtn").textContent = "⏹ Bhejein";
    const current = recorder;
    setTimeout(() => { if (recorder === current) stopRecording(); }, 60000);
  } catch (err) {
    alert("Mic nahi chala: " + err.message);
  }
});

// ---------- Audio aur video call (WebRTC) ----------
let call = null;
const callRef = (path = "") => ref(db, "calls/current" + path);

function makePeer(c) {
  const pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
  c.pc = pc;
  c.stream.getTracks().forEach(t => pc.addTrack(t, c.stream));
  pc.ontrack = e => { $("remoteVideo").srcObject = e.streams[0]; };
  pc.onicecandidate = e => {
    if (e.candidate && call === c) push(callRef("/ice/" + auth.currentUser.uid), e.candidate.toJSON());
  };
  pc.onconnectionstatechange = () => {
    if (call !== c) return;
    if (pc.connectionState === "connected") $("callStatus").textContent = "Connected";
    if (pc.connectionState === "failed") {
      alert("Call connect nahi hui. Dono phones ko WiFi par try karein.");
      endCall(true);
    }
  };
}

function listenIce(c) {
  const otherUid = UIDS.find(id => id !== auth.currentUser.uid);
  c.stopIce = onChildAdded(callRef("/ice/" + otherUid), snap => {
    c.pc.addIceCandidate(snap.val()).catch(console.warn);
  });
}

async function openMedia(c, video) {
  $("callScreen").hidden = false;
  c.stream = await navigator.mediaDevices.getUserMedia({ audio: true, video });
  if (call !== c) {
    c.stream.getTracks().forEach(t => t.stop());
    return false;
  }
  $("localVideo").srcObject = c.stream;
  return true;
}

async function startCall(video) {
  if (call || !auth.currentUser) return;
  const c = call = { id: push(ref(db, "calls")).key };
  $("callStatus").textContent = "Calling...";
  try {
    if (!await openMedia(c, video)) return;
    makePeer(c);
    const offer = await c.pc.createOffer();
    if (call !== c) return;
    onDisconnect(callRef()).remove();
    await set(callRef(), { id: c.id, from: auth.currentUser.uid, video, time: serverTimestamp(), offer: { type: offer.type, sdp: offer.sdp } });
    await c.pc.setLocalDescription(offer);
  } catch (err) {
    alert("Call nahi lagi: " + err.message);
    endCall(true);
  }
}

async function handleCall(data) {
  const me = auth.currentUser?.uid;
  if (!me) return;
  if (call) {
    if (!data || data.id !== call.id) return endCall(false);
    if (data.answer && data.from === me && !call.answered) {
      const c = call;
      c.answered = true;
      await c.pc.setRemoteDescription(data.answer);
      if (call === c) listenIce(c);
    }
    return;
  }
  if (!data?.offer || data.from === me || data.answer || Date.now() - data.time > 120000) return;
  const c = call = { id: data.id };
  const ok = confirm(data.video ? "Video call aa rahi hai. Uthayein?" : "Audio call aa rahi hai. Uthayein?");
  try {
    const latest = (await get(callRef())).val();
    if (call !== c || latest?.id !== c.id) return endCall(false);
    if (!ok) return endCall(true);
    $("callStatus").textContent = "Connecting...";
    if (!await openMedia(c, data.video)) return;
    onDisconnect(callRef()).remove();
    makePeer(c);
    await c.pc.setRemoteDescription(data.offer);
    listenIce(c);
    const answer = await c.pc.createAnswer();
    await c.pc.setLocalDescription(answer);
    if (call === c) await set(callRef("/answer"), { type: answer.type, sdp: answer.sdp });
  } catch (err) {
    alert("Call nahi judi: " + err.message);
    endCall(true);
  }
}

async function endCall(removeFromDb) {
  const c = call;
  if (!c) return;
  call = null;
  c.stopIce?.();
  c.pc?.close();
  c.stream?.getTracks().forEach(t => t.stop());
  $("localVideo").srcObject = null;
  $("remoteVideo").srcObject = null;
  $("callScreen").hidden = true;
  await onDisconnect(callRef()).cancel();
  if (removeFromDb) await remove(callRef()).catch(console.warn);
}

$("audioCallBtn").addEventListener("click", () => startCall(false));
$("videoCallBtn").addEventListener("click", () => startCall(true));
$("endCallBtn").addEventListener("click", () => endCall(true));

// ---------- Photo ----------
$("photoInput").addEventListener("change", async e => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file || !auth.currentUser) return;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1000 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const image = canvas.toDataURL("image/jpeg", 0.7);
    await sendSecure({ image });
  } catch (err) {
    alert("Photo nahi gayi: " + err.message);
  }
});

// ---------- End-to-end encryption ----------
// Secret code sirf phone ki memory mein rehta hai, Firebase par kabhi nahi jaata
var secretKey = null;
var queue = Promise.resolve();

function inOrder(task) {
  queue = queue.then(task).catch(console.warn);
}

function toBase64(bytes) {
  let text = "";
  for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(text);
}
const fromBase64 = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));

async function makeKey(code) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(code), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: new TextEncoder().encode("dkt-with-mst"), iterations: 310000, hash: "SHA-256" },
    base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

async function encrypt(data, key) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  const enc = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, bytes);
  return { iv: toBase64(iv), enc: toBase64(new Uint8Array(enc)) };
}

async function decrypt(box, key) {
  const bytes = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromBase64(box.iv) }, key, fromBase64(box.enc));
  return JSON.parse(new TextDecoder().decode(bytes));
}

async function sendSecure(data) {
  if (!secretKey) throw new Error("Pehle secret code daaliye (page reload karein).");
  await push(ref(db, "messages"), { uid: auth.currentUser.uid, time: serverTimestamp(), ...await encrypt(data, secretKey) });
}

async function openMessage(m) {
  if (!m.enc) return m; // purane bina encryption wale message
  try {
    return { ...m, ...await decrypt(m, secretKey), uid: m.uid, time: m.time };
  } catch {
    return { uid: m.uid, time: m.time, text: "🔒 Ye message khul nahi paya", locked: true };
  }
}

// Galat code par dobara poochhta hai
async function unlock(user) {
  while (auth.currentUser?.uid === user.uid) {
    const code = prompt("Secret code daaliye (dono phones par same, kam se kam 8 akshar)");
    if (code === null) break;
    if (code.length < 8) continue;
    try {
      const key = await makeKey(code);
      const saved = (await get(ref(db, "keycheck"))).val();
      if (saved) await decrypt(saved, key);
      else await set(ref(db, "keycheck"), await encrypt("ok", key));
      if (auth.currentUser?.uid !== user.uid) return false;
      secretKey = key;
      return true;
    } catch (err) {
      alert(err.name === "OperationError" ? "Secret code galat hai." : "Error: " + err.message);
      if (err.name !== "OperationError") break;
    }
  }
  if (auth.currentUser?.uid === user.uid) await signOut(auth);
  return false;
}
