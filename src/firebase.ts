import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore, initializeFirestore, doc, getDocFromServer } from "firebase/firestore";
import firebaseConfig from "../firebase-applet-config.json";

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = initializeFirestore(app, {
  experimentalForceLongPolling: true,
}, firebaseConfig.firestoreDatabaseId);

async function testConnection() {
  try {
    // Attempt to fetch something that might exist or at least use a path we have some access to
    // In this case, we'll try a generic path.
    // Note: 'Missing or insufficient permissions' often happens if the collection doesn't exist and we have no 'list' permission.
    await getDocFromServer(doc(db, "users", "connection_test"));
    console.log("Firestore connection check performed.");
  } catch (error: any) {
    if (error.message?.includes("insufficient permissions")) {
      // This is actually a good sign! It means we REACHED Firestore and it rejected us based on rules.
      console.log("Firestore reachability confirmed (Rules-enforced restriction).");
    } else if (error.message?.includes("the client is offline")) {
      console.error("Firestore Error: Connection timed out. Please check if the Firestore API is enabled.");
    } else {
      console.error("Firestore connection error:", error);
    }
  }
}

testConnection();
