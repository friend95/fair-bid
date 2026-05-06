import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-auth.js";
import { getDatabase } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-database.js";

const firebaseConfig = {
  apiKey: "AIzaSyDeeWPaAeXrJ_PVO_Wh1wBwAuCNqYuyJ1U",
  authDomain: "fairbid-a09b1.firebaseapp.com",
  databaseURL: "https://fairbid-a09b1-default-rtdb.firebaseio.com",
  projectId: "fairbid-a09b1",
  storageBucket: "fairbid-a09b1.firebasestorage.app",
  messagingSenderId: "917674905287",
  appId: "1:917674905287:web:805df0f45e6a54b015f8e2"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getDatabase(app);
