# MARCO Citizen Flutter App

This Flutter client is a citizens-only login and complaint-reporting mobile app maintained beside the React Native/Expo client in `mobile/`. It connects to the MARCO backend API and focuses strictly on citizen sign-in, complaint/SOS filing with sample templates, complaint status tracking, and adaptive System/Light/Dark theming.

## Requirements

- Flutter SDK and Dart (the project requires Dart 3.13 or newer)
- Android Studio with Android SDK for Android builds, or Xcode on macOS for iOS builds
- The MARCO backend running and reachable from the device

## Run against Live Cloud or Android Emulator

By default, the Flutter app connects to the live Render backend (`https://aegis-backend-s1fu.onrender.com`). You can switch between **Live Cloud (Render)**, **Emulator (10.0.2.2)**, and **USB (127.0.0.1)** anytime from the **Server** button on the Login screen or in the **Account** tab.

To run against a local backend on an Android emulator from the repository root:

```powershell
Set-Location flutter_mobile
flutter pub get
flutter run --dart-define=API_BASE_URL=http://10.0.2.2:5000
```

`10.0.2.2` maps to the host computer from the Android emulator. You can change and test the backend URL directly from the **Server** button on the Login screen or in the **Account** tab after signing in.

Start the backend from a second terminal at the repository root:

```powershell
npm run dev:backend
```

For a USB-connected physical Android device, forward the backend port from another terminal:

```powershell
adb reverse tcp:5000 tcp:5000
```

Set the server URL in the app to `http://127.0.0.1:5000` and tap **Save and test connection**. Alternatively, when both devices are on the same Wi-Fi, set the URL to your computer's Wi-Fi IPv4 address (for example `http://192.168.1.20:5000`).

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
