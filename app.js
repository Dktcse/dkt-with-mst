import { initializeApp } from "https://www.gstatic.com/firebasejs/12.0.0/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/12.0.0/firebase-auth.js";
import { getDatabase, ref, push, set, onValue, onDisconnect, onChildAdded, query, limitToLast, serverTimestamp } from "https://www.gstatic.com/firebasejs/12.0.0/firebase-database.js";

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
  await signOut(auth);
});

function showMessage(m, myUid) {
  $("messages").querySelector(".empty-chat")?.remove();
  const box = document.createElement("div");
  box.className = "message " + (m.uid === myUid ? "sent" : "received");
  box.textContent = m.text;
  const time = document.createElement("small");
  time.textContent = " " + new Date(m.time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  box.append(time);
  $("messages").append(box);
  $("messages").scrollTop = $("messages").scrollHeight;
}

onAuthStateChanged(auth, user => {
  listeners.forEach(stop => stop());
  listeners = [];
  $("messages").innerHTML = '<p class="empty-chat">Your private conversation starts here.</p>';
  $("loginScreen").hidden = !!user;
  $("chatScreen").hidden = !user;
  if (!user) return;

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
      snap => showMessage(snap.val(), user.uid),
      err => alert("Chat load nahi hui: " + err.message))
  );
});

$("messageForm").addEventListener("submit", e => {
  e.preventDefault();
  const text = $("messageInput").value.trim();
  if (!text || !auth.currentUser) return;
  $("messageInput").value = "";
  push(ref(db, "messages"), { uid: auth.currentUser.uid, text, time: serverTimestamp() })
    .catch(err => alert("Message nahi gaya: " + err.message));
});

const soon = () => alert("Ye feature agle step mein jodenge.");
["audioCallBtn", "videoCallBtn", "voiceBtn"].forEach(id => $(id).addEventListener("click", soon));
["photoInput", "videoInput"].forEach(id => $(id).addEventListener("change", e => {
  e.target.value = "";
  soon();
}));
