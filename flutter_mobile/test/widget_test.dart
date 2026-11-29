import 'package:aegis_emergency_mobile/app.dart';
import 'package:aegis_emergency_mobile/models.dart';
import 'package:aegis_emergency_mobile/services/api_client.dart';
import 'package:aegis_emergency_mobile/services/location_service.dart';
import 'package:flutter/material.dart' show TextField;
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('server settings saves a physical-device backend address', (
    tester,
  ) async {
    final api = _FakeApi();
    await tester.pumpWidget(
      AegisApp(api: api, locationService: _FakeLocationService()),
    );

    await tester.tap(find.text('Server'));
    await tester.pumpAndSettle();
    await tester.enterText(
      find.byWidgetPredicate(
        (widget) =>
            widget is TextField &&
            widget.decoration?.labelText == 'Backend URL',
      ),
      'http://127.0.0.1:5000',
    );
    await tester.tap(find.text('Save and test connection'));
    await tester.pumpAndSettle();

    expect(api.apiBaseUrl, 'http://127.0.0.1:5000');
    expect(find.text('Connected to the Aegis backend.'), findsOneWidget);
  });

  testWidgets(
    'SOS confirmation submits a report and opens its tracking detail',
    (tester) async {
      final api = _FakeApi();
      await tester.pumpWidget(
        AegisApp(api: api, locationService: _FakeLocationService()),
      );

      await tester.tap(find.text('SEND EMERGENCY SOS'));
      await tester.pumpAndSettle();
      expect(find.text('Send emergency SOS?'), findsOneWidget);

      await tester.tap(find.text('Send SOS'));
      await tester.pumpAndSettle();

      expect(api.submitted, isTrue);
      expect(find.text('TEST-001'), findsOneWidget);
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
  String apiBaseUrl = 'http://10.0.2.2:5000';

  final _incident = const Incident(
    id: 'incident-1',
    trackingNumber: 'TEST-001',
    type: 'MEDICAL_EMERGENCY',
    title: 'Emergency report',
    description: 'Emergency SOS requested from the Aegis mobile app.',
    status: 'REPORTED',
    severity: 5,
    latitude: 18.52,
    longitude: 73.85,
    address: 'Location provided',
    createdAt: '',
  );

  @override
  Future<Incident> submitIncident({
    required String type,
    required String description,
    required int severity,
    required LocationPoint location,
    String? reporterName,
    String? reporterPhone,
  }) async {
    submitted = true;
    return _incident;
  }

  @override
  Future<List<Incident>> getIncidents() async => const [];

  @override
  Future<Incident> getIncident(String id) async => _incident;

  @override
  Future<List<Hospital>> getHospitals() async => const [];

  @override
  Future<String> getApiBaseUrl() async => apiBaseUrl;

  @override
  Future<void> setApiBaseUrl(String value) async => apiBaseUrl = value;

  @override
  Future<void> checkServer() async {}

  @override
  Future<ResponderSession> loginResponder(
    String identifier,
    String password,
  ) async => const ResponderSession(
    unitId: 'unit-1',
    callSign: 'MEDIC-101',
    role: 'AMBULANCE',
    token: 'test-token',
  );

  @override
  Future<JsonMap?> getResponderAssignment(String unitId) async => null;

  @override
  Future<void> updateAssignmentStatus(
    String allocationId,
    String status,
    LocationPoint? location,
  ) async {}

  @override
  Future<void> logoutResponder() async {}
}
