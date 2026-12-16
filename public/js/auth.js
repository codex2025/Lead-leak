// Google sign-in through Firebase. When the server has no Firebase settings (local work), sign-in is
// switched off and everything works as before. The Firebase code is loaded from Google only when
// it is needed, and the browser's sign-in token goes with every check so the server can verify it.
const SDK = 'https://www.gstatic.com/firebasejs/13.5.0';

let ready = null;

/** Resolves to { auth, fb } when sign-in is switched on, or null when it is not. */
export function authReady() {
  ready ||= (async () => {
    const cfg = await fetch('/api/config').then((r) => r.json()).catch(() => ({}));
    if (!cfg.firebase) return null;
    const [{ initializeApp }, fb] = await Promise.all([import(`${SDK}/firebase-app.js`), import(`${SDK}/firebase-auth.js`)]);
    const auth = fb.getAuth(initializeApp(cfg.firebase));
    await auth.authStateReady();
    return { auth, fb };
  })().catch((e) => { console.error('Sign-in could not start', e); return { error: e }; });
  return ready;
}

/** The signed-in user, null when signed out, or undefined when sign-in is switched off. */
export async function currentUser() {
  const a = await authReady();
  if (!a || a.error) return undefined;
  return a.auth.currentUser;
}

export async function onUserChange(cb) {
  const a = await authReady();
  if (!a || a.error) return cb(undefined);
  a.fb.onAuthStateChanged(a.auth, (u) => cb(u));
}

export async function signInWithGoogle() {
  const a = await authReady();
  if (!a) return undefined;
  if (a.error) throw new Error('Sign-in is not available right now. Please try again later.');
  const provider = new a.fb.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    return (await a.fb.signInWithPopup(a.auth, provider)).user;
  } catch (e) {
    if (e.code === 'auth/popup-closed-by-user' || e.code === 'auth/cancelled-popup-request') return null;
    if (e.code === 'auth/popup-blocked') throw new Error('Your browser blocked the sign-in window. Allow pop-ups for this site and try again.');
    if (e.code === 'auth/unauthorized-domain') throw new Error('Sign-in is not set up for this address yet.');
    throw new Error('Sign-in failed. Please try again.');
  }
}

export async function signOutUser() {
  const a = await authReady();
  if (a && !a.error) await a.fb.signOut(a.auth);
}

/** Where to send someone who must sign in first; they come back to the same place afterwards. */
export const signInUrl = () => `/?signin=1&next=${encodeURIComponent(location.pathname + location.search)}`;

/** fetch with the sign-in token attached. A refused sign-in sends the user to sign in again. */
export async function authFetch(url, options = {}) {
  const user = await currentUser();
  const headers = new Headers(options.headers || {});
  if (user) headers.set('Authorization', `Bearer ${await user.getIdToken()}`);
  const res = await fetch(url, { ...options, headers });
  if (res.status === 401) {
    const body = await res.clone().json().catch(() => ({}));
    if (body.code === 'signin') location.assign(signInUrl());
  }
  return res;
}

/** Only our own app pages are allowed as the place to return to after signing in. */
export function safeNext(next) {
  return typeof next === 'string' && /^\/app(?:[/?#]|$)/.test(next) ? next : '/app';
}
