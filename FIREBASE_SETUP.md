# Firebase Configuration & Multiplayer Setup Guide

**PEN FIGHT** uses real Firebase cloud infrastructure for cross-device, cross-network online multiplayer — never simulated local state.

## Out-of-the-Box Multiplayer (Already Provisioned)
Your project is provisioned with **Cloud Firestore (real-time `onSnapshot` sync)** and **Firebase Authentication (Google Sign-In)** via `firebase-applet-config.json`. Hardened turn-ownership security rules are defined in `firestore.rules`.

## Optional: Switch Sync Transport to Firebase Realtime Database
If you prefer Firebase Realtime Database (`firebase/database`) with native `onDisconnect()` presence:
1. In the Firebase Console, open **Build -> Realtime Database -> Create Database**.
2. Deploy the rules from `database.rules.json` in the **Rules** tab.
3. Add your Realtime Database URL to `.env` as:
   ```bash
   VITE_FIREBASE_DATABASE_URL="https://<your-project-id>-default-rtdb.firebaseio.com"
   ```
4. Restart the app — PEN FIGHT automatically detects `VITE_FIREBASE_DATABASE_URL` and routes room synchronization through Firebase Realtime Database!

## Security Rules Summary
- **`firestore.rules`**: Deployed automatically for Firestore. Enforces 6-character room codes, 2-player membership, immutable host ownership, bounded shot velocities, and strict turn-ownership validation (`p1` = host only, `p2` = guest only).
- **`database.rules.json`**: Matching security rules for Firebase Realtime Database.
