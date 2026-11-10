# Aegis Emergency Response - Mobile Application (React Native / Expo)

## Architecture Overview

Built using the **exact same backend and multi-agent system** as the web portal and admin command center:
- **No logic duplication**: The mobile client communicates directly with existing REST endpoints and the real-time `socket.io` event bus.
- **Shared Data Models**: Direct imports from `@emergency/shared` for incident schemas, allocation milestones, hospital beds, and geospatial routing waypoints.

---

## Capabilities

### 1. Citizen Mode
- **One-Tap SOS Button**: Giant, pulsating emergency trigger for instant multi-agency mobilization.
- **Full Incident Reporting Form**: Category selection (Medical, Fire, Crime, Collapse, Hazmat, Flood), Severity rating (1–5), GPS coordinate auto-detection with refresh, photo attachment simulation, and voice note audio recorder.
- **Live Incident Tracking**: Tracking number lookup, real-time milestone progress (`REPORTED` $\rightarrow$ `VERIFIED` $\rightarrow$ `DISPATCHED` $\rightarrow$ `EN_ROUTE` $\rightarrow$ `ON_SCENE` $\rightarrow$ `RESOLVED`), assigned emergency units with live ETA countdowns, and receiving hospital bed reservation.
- **Emergency Helplines & Nearby Hospitals**: Live list of municipal hospitals with available bed & ICU capacity meters, and 1-tap dial for 112, 108, 100, 101, and 1077.
- **Offline Fallback & Emergency SMS**: Automatically queues reports if offline and formats 1-tap standardized SMS strings to national emergency services (`AEGIS SOS [TYPE] [LAT,LNG] [DESC] to 112`).
- **Push Notifications**: Live in-app toast alerts for incident verification and unit arrivals.

### 2. Responder Mode (Role-Based Field CAD)
- **Role-Based Login**: Support for Paramedics (Ambulances), Police Officers (Patrol/Traffic), Firefighters (Engines/Ladders), and Disaster Battalions (NDRF/SDRF) with one-tap quick demo credentials.
- **Active Assignment CAD**: Live incident card with severity rating, scene location, distance, and ETA.
- **Accept / Decline & Status Milestones**: Workflow transitions (`ACCEPTED` $\rightarrow$ `EN_ROUTE` $\rightarrow$ `ON_SCENE` $\rightarrow$ `COMPLETED`).
- **Turn-by-Turn Waypoints**: Step-by-step waypoint navigation connecting station $\rightarrow$ scene $\rightarrow$ destination hospital.
- **Live Responder GPS Telemetry Broadcast**: Background/toggle GPS streaming every 3 seconds to `/api/responder/telemetry`, moving the vehicle on the web map and admin command dashboard in real time.
- **Mobile Hospital Bed Manager**: Allows ER doctors and staff to increment/decrement available beds and ICU beds directly from the app.

---

## How to Run & Build

### Prerequisites
- Node.js v18+ (tested on Node v22)
- npm or pnpm
- Expo CLI (`npm install -g expo-cli` or `npx expo`)
- Expo Go app on physical iOS/Android device OR Android Studio / Xcode simulator

### 1. Development Mode (Expo Go or Web Preview)
```bash
# Navigate to mobile directory
cd mobile

# Start Expo development server
npm start
# or
npx expo start
```
- Press `w` to run the mobile client in your desktop web browser.
- Scan the QR code with **Expo Go** on Android or the Camera app on iOS.
- Press `a` to run in the Android emulator.
- Press `i` to run in the iOS simulator (macOS required).

### 2. Configuration for Physical Devices
If testing on a physical phone connected to local Wi-Fi, update `.env` or set `EXPO_PUBLIC_API_URL`:
```bash
# Set your host machine's local IP address
EXPO_PUBLIC_API_URL=http://192.168.1.100:5000
```
*(On Android Emulator, `http://10.0.2.2:5000` is used automatically).*

### 3. Production Build Instructions

#### Android APK / AAB (Standalone Native Build):
```bash
# Install EAS CLI
npm install -g eas-cli

# Login to Expo account
eas login

# Configure project
eas build:configure

# Build Android APK for direct installation
eas build --platform android --profile preview

# Build Android App Bundle (AAB) for Google Play Store
eas build --platform android --profile production
```

#### iOS IPA (Apple App Store / TestFlight):
```bash
# Build iOS IPA (Requires Apple Developer Account)
eas build --platform ios --profile production
```
