import 'package:aegis_emergency_mobile/app.dart';
import 'package:aegis_emergency_mobile/models.dart';
import 'package:aegis_emergency_mobile/screens/server_settings_screen.dart';
import 'package:aegis_emergency_mobile/screens/sos_screen.dart';
import 'package:aegis_emergency_mobile/services/api_client.dart';
import 'package:aegis_emergency_mobile/services/location_service.dart';
import 'package:flutter/material.dart'
    show AxisDirection, Brightness, Scrollable, TextField, Theme;
import 'package:flutter_test/flutter_test.dart';

void main() {
  final verticalScrollable = find.byWidgetPredicate(
    (widget) =>
        widget is Scrollable && widget.axisDirection == AxisDirection.down,
  );

  testWidgets(
    'login page displays sample citizen data, server setup, and citizen-only navigation',
    (tester) async {
      final api = _FakeApi();
      await tester.pumpWidget(
        AegisApp(api: api, locationService: _FakeLocationService()),
      );
      await tester.pumpAndSettle();

      // Login page renders MARCO branding, sample citizen credentials & no responder UI
      expect(find.text('MARCO Citizen Portal'), findsOneWidget);
      expect(find.text('Citizen Sign In'), findsOneWidget);
      expect(find.text('Email: citizen.user@aegis.gov'), findsOneWidget);
      expect(find.text('Responder'), findsNothing);

      // Server & Theme settings are accessible from login screen before signing in
      await tester.tap(find.text('Server'));
      await tester.pumpAndSettle();
      expect(find.text('Appearance & Theme'), findsOneWidget);
      expect(find.text('System'), findsOneWidget);
      await tester.tap(find.text('Light'));
      await tester.pumpAndSettle();
      expect(api.themePreference, 'light');
      expect(
        Theme.of(tester.element(find.text('Appearance & Theme'))).brightness,
        Brightness.light,
      );
      await tester.tap(find.text('Dark'));
      await tester.pumpAndSettle();
      expect(api.themePreference, 'dark');
      expect(
        Theme.of(tester.element(find.text('Appearance & Theme'))).brightness,
        Brightness.dark,
      );

      await tester.enterText(
        find.byWidgetPredicate(
          (widget) =>
              widget is TextField &&
              widget.decoration?.labelText == 'Backend URL',
        ),
        'http://127.0.0.1:5000',
      );
      final serverScrollable = find
          .descendant(
            of: find.byType(ServerSettingsScreen),
            matching: find.byType(Scrollable),
          )
          .first;
      await tester.scrollUntilVisible(
        find.text('Save and test connection'),
        150,
        scrollable: serverScrollable,
      );
      await tester.tap(find.text('Save and test connection'));
      await tester.pumpAndSettle();
      expect(api.apiBaseUrl, 'http://127.0.0.1:5000');
      await tester.scrollUntilVisible(
        find.text('Connected to the MARCO backend.'),
        150,
        scrollable: serverScrollable,
      );
      expect(find.text('Connected to the MARCO backend.'), findsOneWidget);

      await tester.pageBack();
      await tester.pumpAndSettle();

      // Demo sign-in navigates to citizen-only tabs (no Responder or Hospitals tabs)
      await tester.scrollUntilVisible(
        find.text('Demo Sign In'),
        200,
        scrollable: verticalScrollable,
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Demo Sign In'));
      await tester.pumpAndSettle();

      expect(api.loggedInEmail, 'citizen.user@aegis.gov');
      expect(find.text('Complain'), findsOneWidget);
      expect(find.text('My Complaints'), findsOneWidget);
      expect(find.text('Account'), findsOneWidget);
      expect(find.text('Responder'), findsNothing);
      expect(find.text('Hospitals'), findsNothing);
    },
  );

  testWidgets(
    'sample complaint preset + SOS confirmation submits complaint and allows sign out',
    (tester) async {
      final api = _FakeApi();
      await tester.pumpWidget(
        AegisApp(api: api, locationService: _FakeLocationService()),
      );
      await tester.pumpAndSettle();

      await tester.scrollUntilVisible(
        find.text('Sign In as Citizen'),
        200,
        scrollable: verticalScrollable,
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Sign In as Citizen'));
      await tester.pumpAndSettle();

      final sosScrollable = find
          .descendant(of: find.byType(SosScreen), matching: verticalScrollable)
          .first;

      // Apply a sample complaint preset
      await tester.scrollUntilVisible(
        find.text('Road Accident'),
        200,
        scrollable: sosScrollable,
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Road Accident'));
      await tester.pumpAndSettle();

      // Scroll back up to SOS button and confirm
      await tester.scrollUntilVisible(
        find.text('SEND EMERGENCY SOS'),
        -200,
        scrollable: sosScrollable,
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('SEND EMERGENCY SOS'));
      await tester.pumpAndSettle();
      expect(find.text('Send emergency SOS?'), findsOneWidget);

      await tester.tap(find.text('Send SOS'));
      await tester.pumpAndSettle();

      expect(api.submitted, isTrue);
      expect(find.text('TEST-001'), findsOneWidget);

      await tester.pageBack();
      await tester.pumpAndSettle();

      // Account tab displays signed-in citizen profile and allows sign out
      await tester.tap(find.text('Account'));
      await tester.pumpAndSettle();
      expect(find.text('Priya Sharma (Citizen)'), findsOneWidget);

      final accountScrollable = find
          .descendant(
            of: find.byType(ServerSettingsScreen),
            matching: verticalScrollable,
          )
          .first;
      await tester.scrollUntilVisible(
        find.text('Sign out'),
        150,
        scrollable: accountScrollable,
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Sign out'));
      await tester.pumpAndSettle();
      expect(find.text('Citizen Sign In'), findsOneWidget);
    },
  );
}

class _FakeLocationService implements LocationService {
  @override
  Future<LocationPoint> currentPosition() async =>
      const LocationPoint(latitude: 18.52, longitude: 73.85, accuracyMeters: 8);
}

class _FakeApi implements AegisApi {
  bool submitted = false;
  String? loggedInEmail;
  String apiBaseUrl = 'http://10.0.2.2:5000';
  String themePreference = 'system';
  CitizenSession? _session;

  final _incident = const Incident(
    id: 'incident-1',
    trackingNumber: 'TEST-001',
    type: 'TRAFFIC_ACCIDENT',
    title: 'Multi-Vehicle Road Collision',
    description: 'Emergency SOS complaint requested from the Aegis citizen app.',
    status: 'REPORTED',
    severity: 4,
    latitude: 18.52,
    longitude: 73.85,
    address: 'Fergusson College Road, Pune (PMC)',
    createdAt: '',
  );

  @override
  Future<CitizenSession?> restoreCitizenSession() async => _session;

  @override
  Future<CitizenSession> loginCitizen(String email, String password) async {
    loggedInEmail = email;
    _session = CitizenSession(
      accessToken: 'test-token',
      refreshToken: 'refresh-token',
      user: CitizenUser(
        id: 'u-citizen-001',
        email: email,
        fullName: 'Priya Sharma (Citizen)',
        phone: '+91-9800000007',
        role: 'CITIZEN',
      ),
    );
    return _session!;
  }

  @override
  Future<void> logoutCitizen() async {
    _session = null;
  }

  @override
  Future<Incident> submitComplaint({
    required String type,
    String? title,
    required String description,
    required int severity,
    required LocationPoint location,
    String? address,
    String? reporterName,
    String? reporterPhone,
  }) async {
    submitted = true;
    return _incident;
  }

  @override
  Future<List<Incident>> getMyComplaints() async => submitted ? [_incident] : const [];

  @override
  Future<Incident> getIncident(String id) async => _incident;

  @override
  Future<String> getApiBaseUrl() async => apiBaseUrl;

  @override
  Future<void> setApiBaseUrl(String value) async => apiBaseUrl = value;

  @override
  Future<void> checkServer() async {}

  @override
  Future<String> getThemePreference() async => themePreference;

  @override
  Future<void> setThemePreference(String mode) async => themePreference = mode;
}
