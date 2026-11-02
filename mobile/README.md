# Aegis Emergency Response - Mobile Client

## Mobile Stack Recommendation: React Native (Expo)

We recommend **React Native with Expo** over Flutter for this project for the following key architectural reasons:

1. **Direct Code & Type Sharing across Monorepo**:
   - The entire inter-agent message protocol, data schemas (`Incident`, `Allocation`, `Hospital`, `PoliceUnit`, `FireTruck`, `DisasterTeam`), and validation models in `@emergency/shared` can be directly imported without rewriting them in Dart.
   - Eliminates type drift between web, mobile, and backend.

2. **Unified WebSocket & Real-Time Event Bus**:
   - The same `socket.io-client` library connects seamlessly to the backend real-time event pipeline for live vehicle movement, dispatch updates, and bed availability changes.

3. **Background Location & Battery-Optimized Geofencing**:
   - Expo Location and TaskManager provide background location streaming when responders are en route to an incident.

4. **Secure Storage for JWT Credentials**:
   - Uses `expo-secure-store` to keep access and refresh tokens strictly inside the hardware iOS Keychain / Android Keystore (meeting Phase 9 security criteria).

## Structure
- Citizen Mode: 1-Tap SOS, auto GPS detection, live incident tracker with moving emergency vehicles, nearby hospital bed counts.
- Responder Mode: Role-based assignments, shortest route navigation, status updates (`EN_ROUTE`, `ON_SCENE`, `COMPLETED`), and live responder GPS broadcast.

