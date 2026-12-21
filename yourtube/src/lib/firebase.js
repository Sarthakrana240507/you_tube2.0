import { initializeApp, getApps, getApp } from "firebase/app";
import { getAuth, GoogleAuthProvider } from "firebase/auth";

// A Firebase web config only identifies the project; it is not a secret.
// The variables let another project be used without editing code.
const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || "AIzaSyD3anC_HLNYsqTqIVJO-VtsrlOlzQWGd6U",
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || "yourtube-f5eb8.firebaseapp.com",
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "yourtube-f5eb8",
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || "1:248406226951:web:48a9fa96df41784d27d2a2",
};

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);
const provider = new GoogleAuthProvider();
export { auth, provider };
