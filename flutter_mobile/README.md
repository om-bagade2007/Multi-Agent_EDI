# MARCO Citizen Flutter App

This Flutter client is a citizens-only login and complaint-reporting mobile app maintained beside the React Native/Expo client in `mobile/`. It connects to the MARCO backend API and focuses strictly on citizen sign-in, complaint/SOS filing with sample templates, complaint status tracking, and adaptive System/Light/Dark theming.

## Requirements

- Flutter SDK and Dart (the project requires Dart 3.13 or newer)
- Android Studio with Android SDK for Android builds, or Xcode on macOS for iOS builds
- The MARCO backend running and reachable from the device

## Cloud Backend & Registration

The Flutter app connects exclusively to the live Render cloud backend (`https://aegis-backend-s1fu.onrender.com`) backed by Neon PostgreSQL—no server selection or manual URL configuration is required.

- **Citizen Sign-In & Registration:** Switch between **Sign In** and **Register** on the portal screen to create a citizen account (`POST /api/auth/register`). Newly registered citizens can submit SOS complaints right away while Admin Portal operators verify citizen profiles (`Verified Citizen` / `Pending Verification`).
- **Live Device GPS & Nearest Help ETA:** Automatically detects device GPS on startup, preserves live GPS even when loading quick complaint presets, and displays **Nearest Help ETA (`~X min · Y km`)** right after submitting an SOS/complaint and inside **My Complaints**.

To run the app from source:

```powershell
Set-Location flutter_mobile
flutter pub get
flutter run
```

## Sample citizen account

Seeded backend databases (`npm run seed`) include the sample citizen account pre-filled on the login screen:

- **Email:** `citizen.user@aegis.gov`
- **Password:** `emergency123`
- **Name:** `Priya Sharma (Citizen)`

## Included citizen features

- Citizen-only email/password sign-in via `/api/auth/login` (non-citizen and 2FA accounts are rejected)
- Sample citizen credentials card with one-tap **Fill Sample Data** and **Demo Sign In**
- Emergency SOS & complaint filing with quick sample complaint presets (Medical SOS, Road Accident, Fire Alert)
- Foreground GPS acquisition with optional sample Pune coordinates fallback for emulators
- **My Complaints** list (`/api/incidents?mine=true`) and live dispatch status tracking
- Direct 112 call and SMS fallback actions
- Theme selector in **Settings** (**System** default, **Light**, and **Dark**) with adaptive MARCO light/dark logos and hex badge
- Secure credential, theme, and URL storage via `flutter_secure_storage`
