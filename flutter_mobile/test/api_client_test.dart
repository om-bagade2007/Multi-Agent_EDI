import 'dart:convert';

import 'package:aegis_emergency_mobile/models.dart';
import 'package:aegis_emergency_mobile/services/api_client.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  group('ApiClient', () {
    test('submits the incident contract expected by the backend', () async {
      late http.Request capturedRequest;
      final client = ApiClient(
        baseUrl: 'http://localhost:5000/',
        client: MockClient((request) async {
          capturedRequest = request;
          return http.Response(
            jsonEncode({
              'incident': {
                'id': 'inc-123',
                'trackingNumber': 'AEGIS-123',
                'type': 'MEDICAL_EMERGENCY',
                'title': 'Mobile emergency report',
                'description': 'Need urgent assistance',
                'severity': 5,
                'status': 'REPORTED',
                'location': {'latitude': 18.5, 'longitude': 73.8},
              },
            }),
            201,
          );
        }),
        sessionStore: _MemorySessionStore(),
      );

      final incident = await client.submitIncident(
        type: 'MEDICAL_EMERGENCY',
        description: 'Need urgent assistance',
        severity: 5,
        location: const LocationPoint(
          latitude: 18.5,
          longitude: 73.8,
          accuracyMeters: 6,
        ),
        reporterName: 'Test Citizen',
      );

      final body = jsonDecode(capturedRequest.body) as Map<String, dynamic>;
      expect(capturedRequest.method, 'POST');
      expect(capturedRequest.url.path, '/api/incidents');
      expect(body['submittedVia'], 'MOBILE_APP');
      expect(body['location']['latitude'], 18.5);
      expect(body['reporter']['name'], 'Test Citizen');
      expect(incident.trackingNumber, 'AEGIS-123');
    });

    test('uses the saved bearer token for responder assignments', () async {
      final client = ApiClient(
        baseUrl: 'http://localhost:5000',
        client: MockClient((request) async {
          expect(request.headers['authorization'], 'Bearer saved-token');
          return http.Response(
            jsonEncode({
              'assignment': {'allocationId': 'allocation-1'},
            }),
            200,
          );
        }),
        sessionStore: _MemorySessionStore(token: 'saved-token'),
      );

      final assignment = await client.getResponderAssignment('unit-1');
      expect(assignment?['allocationId'], 'allocation-1');
    });

    test('rejects a successful response with an invalid incidents shape', () {
      final client = ApiClient(
        baseUrl: 'http://localhost:5000',
        client: MockClient(
          (_) async => http.Response(jsonEncode({'incidents': 'invalid'}), 200),
        ),
        sessionStore: _MemorySessionStore(),
      );

      expect(client.getIncidents(), throwsA(isA<ApiException>()));
    });

    test(
      'rejects a non-object API response instead of returning empty data',
      () {
        final client = ApiClient(
          baseUrl: 'http://localhost:5000',
          client: MockClient((_) async => http.Response('[]', 200)),
          sessionStore: _MemorySessionStore(),
        );

        expect(client.getHospitals(), throwsA(isA<ApiException>()));
      },
    );

    test('persists and uses a configured physical-device server URL', () async {
      final sessionStore = _MemorySessionStore();
      late http.Request capturedRequest;
      final client = ApiClient(
        baseUrl: 'http://10.0.2.2:5000',
        client: MockClient((request) async {
          capturedRequest = request;
          return http.Response(jsonEncode({'hospitals': []}), 200);
        }),
        sessionStore: sessionStore,
      );

      await client.setApiBaseUrl('http://127.0.0.1:5000/');
      await client.getHospitals();

      expect(sessionStore.apiBaseUrl, 'http://127.0.0.1:5000');
      expect(await client.getApiBaseUrl(), 'http://127.0.0.1:5000');
      expect(capturedRequest.url.host, '127.0.0.1');
      expect(capturedRequest.url.path, '/api/hospitals');
    });

    test('rejects invalid backend URLs without saving them', () async {
      final sessionStore = _MemorySessionStore();
      final client = ApiClient(
        baseUrl: 'http://10.0.2.2:5000',
        sessionStore: sessionStore,
      );

      await expectLater(
        client.setApiBaseUrl('not-a-url'),
        throwsA(isA<ApiException>()),
      );
      expect(sessionStore.apiBaseUrl, isNull);
    });
  });
}

class _MemorySessionStore implements SessionStore {
  _MemorySessionStore({this.token});

  String? token;
  String? apiBaseUrl;

  @override
  Future<String?> readToken() async => token;

  @override
  Future<void> writeToken(String value) async => token = value;

  @override
  Future<void> clearToken() async => token = null;

  @override
  Future<String?> readApiBaseUrl() async => apiBaseUrl;

  @override
  Future<void> writeApiBaseUrl(String value) async => apiBaseUrl = value;
}
