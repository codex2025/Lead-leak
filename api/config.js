// GET /api/config  ->  the public settings the browser needs, such as the Firebase web app settings.
// Firebase web settings are public by design (they identify the project, they grant nothing); the
// owner keeps them in .env.local or the Vercel project, so they are never written into the code.
import { send } from './scan.js';

export function publicConfig(env = process.env) {
  const firebase = env.FIREBASE_API_KEY && env.FIREBASE_PROJECT_ID
    ? {
        apiKey: env.FIREBASE_API_KEY,
        authDomain: env.FIREBASE_AUTH_DOMAIN || `${env.FIREBASE_PROJECT_ID}.firebaseapp.com`,
        projectId: env.FIREBASE_PROJECT_ID,
        appId: env.FIREBASE_APP_ID || undefined,
      }
    : null;
  return { firebase };
}

export default function handler(req, res) {
  if (req.method !== 'GET') return send(res, 405, { error: 'Use GET.' });
  return send(res, 200, publicConfig());
}
