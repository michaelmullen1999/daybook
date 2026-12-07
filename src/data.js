// Shared data layer (Firebase). Both Brian's app and the family page use this.
import { initializeApp } from "firebase/app";
import { getAuth, onAuthStateChanged, signInAnonymously, signOut as fbSignOut, GoogleAuthProvider,
         signInWithPopup, signInWithRedirect, getRedirectResult,
         setPersistence, indexedDBLocalPersistence, browserLocalPersistence } from "firebase/auth";
import { initializeFirestore, persistentLocalCache, persistentSingleTabManager,
         collection, doc, setDoc, getDoc, getDocFromCache, getDocs, deleteDoc, onSnapshot, query, where, orderBy } from "firebase/firestore";
import { firebaseConfig, VAPID_KEY } from "./config.js";
import { getMessaging, getToken, deleteToken, isSupported } from "firebase/messaging";

export const configured = !String(firebaseConfig.apiKey).includes("PASTE_HERE");
let app, auth, db;
if (configured) {
  app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  setPersistence(auth, indexedDBLocalPersistence).catch(() => setPersistence(auth, browserLocalPersistence).catch(() => {}));
  try { db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentSingleTabManager() }) }); }
  catch (e) { db = initializeFirestore(app, {}); }
}

export const newId = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36));
export function onUser(cb) { if (!configured) { cb(null); return () => {}; } return onAuthStateChanged(auth, cb); }
export const signInAnon = () => signInAnonymously(auth);
export async function signInGoogle() {
  const p = new GoogleAuthProvider(); p.setCustomParameters({ prompt: "select_account" });
  try { await signInWithPopup(auth, p); }
  catch (e) { if (String(e.code).includes("popup")) await signInWithRedirect(auth, p); else throw e; }
}
if (configured) getRedirectResult(auth).catch(() => {});
export const signOut = () => fbSignOut(auth);

// watch("settings"|"appts"|"logs"|"hobbies"|"todos"|"devices"|"family", cb, onError) -> unsubscribe
export function watch(name, cb, onError) {
  let q;
  if (name === "settings") {
    return onSnapshot(doc(db, "settings", "main"), s => cb(s.exists() ? s.data() : null), onError);
  }
  if (name === "private") {
    return onSnapshot(doc(db, "private", "calendar"), s => cb(s.exists() ? s.data() : null), onError);
  }
  if (name === "logs") {
    const since = new Date(Date.now() - 45 * 864e5).toISOString();
    q = query(collection(db, "logs"), where("at", ">=", since), orderBy("at", "desc"));
  } else if (name === "medLogs") {
    // the last 31 days of medicine ticks (doc ids are date_med_slot); older days are fetched when someone looks at them
    const since = new Date(Date.now() - 31 * 864e5).toISOString().slice(0, 10);
    q = query(collection(db, "medLogs"), where("date", ">=", since));
  } else {
    q = collection(db, name);
  }
  return onSnapshot(q, { includeMetadataChanges: false }, s =>
    cb(s.docs.map(d => ({ ...d.data(), id: d.id, pending: d.metadata.hasPendingWrites }))), onError);
}

// Writes are not awaited for the server, so they work offline and sync later.
const put = (col, obj) => { const { id, pending, ...rest } = obj; return setDoc(doc(db, col, id), rest); };
const quiet = p => { p.catch(err => console.error(err)); };
export const saveSettings = obj => quiet(setDoc(doc(db, "settings", "main"), obj));
export const addLog      = obj => quiet(put("logs", obj));
export const deleteLog   = id  => quiet(deleteDoc(doc(db, "logs", id)));
export const saveAppt    = obj => quiet(put("appts", obj));
export const deleteAppt  = id  => quiet(deleteDoc(doc(db, "appts", id)));
export const saveHobby   = obj => quiet(put("hobbies", obj));
export const deleteHobby = id  => quiet(deleteDoc(doc(db, "hobbies", id)));
export const saveTodo    = obj => quiet(put("todos", obj));
export const deleteTodo  = id  => quiet(deleteDoc(doc(db, "todos", id)));

// Device pairing
export const createPairing = (code, uid) => setDoc(doc(db, "pairing", code), { uid, created: new Date().toISOString() });
export const watchDevice = (uid, cb) => onSnapshot(doc(db, "devices", uid), s => cb(s.exists()), () => cb(false));
export async function connectDevice(code, name, by) {
  const s = await getDoc(doc(db, "pairing", code));
  if (!s.exists()) return false;
  const { uid } = s.data();
  await setDoc(doc(db, "devices", uid), { name, by, added: new Date().toISOString() });
  await deleteDoc(doc(db, "pairing", code)).catch(() => {});
  return true;
}
export const removeDevice = uid => quiet(deleteDoc(doc(db, "devices", uid)));
export const addFamily = (email, by) => quiet(setDoc(doc(db, "family", email.trim().toLowerCase()), { by, added: new Date().toISOString() }));
export const removeFamily = email => quiet(deleteDoc(doc(db, "family", email)));
// Everything in one collection, once (for the backup file)
// one-off read of a collection between two values of a field (for older medicine logs)
export async function getRange(col, field, from, to) { const s = await getDocs(query(collection(db, col), where(field, ">=", from), where(field, "<=", to))); return s.docs.map(x => ({ ...x.data(), id: x.id })); }
// one note photo, only when a note is shown (the device keeps a copy, so it's usually read from there, not Firebase)
export async function getPhoto(id) {
  try { const c = await getDocFromCache(doc(db, "photos", id)); if (c.exists()) return { ...c.data(), id }; } catch (e) { /* not on this device yet */ }
  const s = await getDoc(doc(db, "photos", id)); return s.exists() ? { ...s.data(), id } : null;
}
export async function getAll(col) { const s = await getDocs(collection(db, col)); return s.docs.map(d => ({ ...d.data(), id: d.id })); }
export const savePrivate = obj => quiet(setDoc(doc(db, "private", "calendar"), obj, { merge: true }));
// Generic documents (meds, health, shopping, calendar tags…)
export const saveDoc = (col, obj) => quiet(put(col, obj));
export const removeDoc = (col, id) => quiet(deleteDoc(doc(db, col, id)));

// Reminders: register this device for push messages and remember it in Firestore
export const pushReady = () => configured && !String(VAPID_KEY).includes("PASTE");
export async function pushSupported() { try { return pushReady() && "serviceWorker" in navigator && "Notification" in window && "PushManager" in window && await isSupported(); } catch { return false; } }
const sha = async s => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, "0")).join("").slice(0, 40);
export async function enablePush(info) {
  const reg = await navigator.serviceWorker.register("sw.js"); await navigator.serviceWorker.ready;
  const token = await getToken(getMessaging(app), { vapidKey: VAPID_KEY, serviceWorkerRegistration: reg });
  if (!token) throw new Error("no token");
  const id = await sha(token);
  await setDoc(doc(db, "pushTokens", id), { token, ...info, updated: new Date().toISOString() });
  return id;
}
export async function disablePush(id) {
  try { await deleteToken(getMessaging(app)); } catch {}
  if (id) await deleteDoc(doc(db, "pushTokens", id)).catch(() => {});
}
