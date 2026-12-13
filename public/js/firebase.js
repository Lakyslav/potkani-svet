import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.0/firebase-app.js";
import {
    getAuth,
    GoogleAuthProvider,
    signInWithPopup,
    signOut,
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.5.0/firebase-auth.js";

const firebaseConfig = {
    apiKey: "AIzaSyC_aaYJi75ixxHm8SgIxjmgU1iXXyPKR-Q",
    authDomain: "potkani-svet.firebaseapp.com",
    projectId: "potkani-svet",
    storageBucket: "potkani-svet.firebasestorage.app",
    messagingSenderId: "226035369182",
    appId: "1:226035369182:web:2abaafb71e0448298eae4f"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);    
const provider = new GoogleAuthProvider();

export function loginWithGoogle() {
    return signInWithPopup(auth, provider);
}

export function logout() {
    return signOut(auth);
}

export function onUserChange(callback) {
    return onAuthStateChanged(auth, callback);
}