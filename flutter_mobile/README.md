# Aegis Flutter Mobile App

This Flutter client is maintained beside the existing React Native/Expo app in `mobile/`. It uses the existing backend API and does not replace or alter either web client.

## Requirements

- Flutter SDK and Dart (the project currently requires Dart 3.13 or newer)
- Android Studio with Android SDK for Android builds, or Xcode on macOS for iOS builds
- The Aegis backend running and reachable from the device

## Run on an Android emulator

From the repository root:

```powershell
Set-Location flutter_mobile
flutter pub get
flutter run --dart-define=API_BASE_URL=http://10.0.2.2:5000
```

`10.0.2.2` maps to the host computer from the Android emulator. The app also has a **Server** tab where you can set and test the backend URL; the setting is saved on the device.

Start the backend from a second terminal at the repository root:

```powershell
npm run dev:backend
```

For a USB-connected physical Android device, forward the backend port from another terminal:

```powershell
adb reverse tcp:5000 tcp:5000
```

In the app's **Server** tab, set the URL to `http://127.0.0.1:5000` and tap **Save and test connection**. Alternatively, when both devices are on the same Wi-Fi, set the URL to your computer's Wi-Fi IPv4 address, for example:

```powershell
flutter run --dart-define=API_BASE_URL=http://192.168.1.20:5000
```

`10.0.2.2` does not work on a physical phone. The backend must be running, and the computer firewall must allow the connection. For release builds, configure an HTTPS backend URL.

## Included client features

- Citizen SOS/report submission with current foreground device location and server response tracking
- Aegis Metropolis Emergency Crest branding and launcher icons
- In-app backend address configuration with a connection check
- Incident list and detail retrieval
- Nearby hospital and bed-capacity listing
- Responder sign-in, assignment retrieval, and dispatch status updates
- Responder position is requested only when reporting a status milestone
- Phone and SMS actions open the device dialer/message composer; the user confirms before any call or message
- Responder tokens are stored with `flutter_secure_storage`

The app does not queue reports for offline delivery. It clearly reports failed submissions and offers direct call/SMS actions instead. Backend availability and authorization remain required for server-backed functionality.

The responder flow is not production-ready against the current backend: its legacy call-sign login does not verify the supplied password, and the token role does not match the role required by protected assignment endpoints. Those backend authentication/authorization issues must be fixed before operational responder use.

## Android build notes

The `android/` directory is Flutter's Android host project and is required to build/install the Flutter app; it is not disposable Android Studio metadata. The debug manifest permits HTTP for local emulator testing. Release builds should use HTTPS and should not rely on that debug-only allowance.
