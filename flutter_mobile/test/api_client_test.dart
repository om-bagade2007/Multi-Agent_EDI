import 'dart:convert';

import 'package:aegis_emergency_mobile/models.dart';
import 'package:aegis_emergency_mobile/services/api_client.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  group('ApiClient', () {
    test('signs in citizen account and stores session cleanly', () async {
      final sessionStore = _MemorySessionStore();
      final client = ApiClient(
        baseUrl: 'http://localhost:5000/',
        client: MockClient((request) async {
          expect(request.method, 'POST');
          expect(request.url.path, '/api/auth/login');
          return http.Response(
            jsonEncode({
              'require2FA': false,
              'accessToken': 'citizen-jwt-123',
              'refreshToken': 'refresh-123',
              'user': {
                'id': 'u-citizen-001',
                'email': 'citizen.user@aegis.gov',
                'fullName': 'Priya Sharma (Citizen)',
                'phone': '+91-9800000007',
                'role': 'CITIZEN',
              },
            }),
            200,
          );
        }),
        sessionStore: sessionStore,
      );

      final session = await client.loginCitizen(
        'citizen.user@aegis.gov',
        'emergency123',
      );
      expect(session.user.email, 'citizen.user@aegis.gov');
      expect(session.user.role, 'CITIZEN');
      expect(sessionStore.token, 'citizen-jwt-123');

      final restored = await client.restoreCitizenSession();
      expect(restored?.user.fullName, 'Priya Sharma (Citizen)');
    });

    test('rejects non-citizen account logins in citizen app', () async {
      final sessionStore = _MemorySessionStore();
      final client = ApiClient(
        baseUrl: 'http://localhost:5000',
        client: MockClient(
          (_) async => http.Response(
            jsonEncode({
              'require2FA': false,
              'accessToken': 'resp-token',
              'user': {
                'id': 'u-resp-001',
                'email': 'responder.medic1@aegis.gov',
                'fullName': 'Paramedic Ravi',
                'role': 'RESPONDER',
              },
            }),
            200,
          ),
        ),
        sessionStore: sessionStore,
      );

      await expectLater(
        client.loginCitizen('responder.medic1@aegis.gov', 'emergency123'),
        throwsA(isA<ApiException>()),
      );
      expect(sessionStore.token, isNull);
    });

    test(
      'submits complaint contract with bearer token and validation error details',
      () async {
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
                  'title': 'Sudden Cardiac Emergency',
                  'description': 'Need urgent assistance',
                  'severity': 5,
                  'status': 'REPORTED',
                  'location': {
                    'latitude': 18.5,
                    'longitude': 73.8,
                    'address': 'Shivajinagar, Pune',
                  },
                  'reporter': {
                    'name': 'Priya Sharma (Citizen)',
                    'userId': 'u-citizen-001',
                  },
                },
              }),
              201,
            );
          }),
          sessionStore: _MemorySessionStore(token: 'citizen-jwt-123'),
        );

        final incident = await client.submitComplaint(
          type: 'MEDICAL_EMERGENCY',
          title: 'Sudden Cardiac Emergency',
          description: 'Need urgent assistance',
          severity: 5,
          location: const LocationPoint(
            latitude: 18.5,
            longitude: 73.8,
            accuracyMeters: 6,
          ),
          address: 'Shivajinagar, Pune',
          reporterName: 'Priya Sharma (Citizen)',
          reporterPhone: '+91-9800000007',
        );

        final body = jsonDecode(capturedRequest.body) as Map<String, dynamic>;
        expect(capturedRequest.method, 'POST');
        expect(capturedRequest.url.path, '/api/incidents');
        expect(capturedRequest.headers['authorization'], 'Bearer citizen-jwt-123');
        expect(body['submittedVia'], 'MOBILE_APP');
        expect(body['title'], 'Sudden Cardiac Emergency');
        expect(body['location']['latitude'], 18.5);
        expect(body['location']['address'], 'Shivajinagar, Pune');
        expect(body['reporter']['isRegisteredUser'], isTrue);
        expect(incident.trackingNumber, 'AEGIS-123');
      },
    );

    test('fetches only signed-in citizen complaints with bearer token', () async {
      late http.Request capturedRequest;
      final client = ApiClient(
        baseUrl: 'http://localhost:5000',
        client: MockClient((request) async {
          capturedRequest = request;
          return http.Response(jsonEncode({'incidents': []}), 200);
        }),
        sessionStore: _MemorySessionStore(token: 'citizen-jwt-123'),
      );

      final items = await client.getMyComplaints();
      expect(items, isEmpty);
      expect(capturedRequest.url.path, '/api/incidents');
      expect(capturedRequest.url.queryParameters['mine'], 'true');
      expect(capturedRequest.headers['authorization'], 'Bearer citizen-jwt-123');
    });

    test('surfaces field-level validation issues on HTTP 400 responses', () {
      final client = ApiClient(
        baseUrl: 'http://localhost:5000',
        client: MockClient(
          (_) async => http.Response(
            jsonEncode({
              'error': 'Validation failed',
              'issues': [
                {'field': 'description', 'message': 'Description too short'},
              ],
            }),
            400,
          ),
        ),
        sessionStore: _MemorySessionStore(),
      );

      expect(
        client.loginCitizen('citizen.user@aegis.gov', 'x'),
        throwsA(
          isA<ApiException>().having(
            (e) => e.message,
            'message',
            'Description too short',
          ),
        ),
      );
    });

    test('rejects a successful response with an invalid complaints shape', () {
      final client = ApiClient(
        baseUrl: 'http://localhost:5000',
        client: MockClient(
          (_) async => http.Response(jsonEncode({'incidents': 'invalid'}), 200),
        ),
        sessionStore: _MemorySessionStore(token: 'citizen-jwt-123'),
      );

      expect(client.getMyComplaints(), throwsA(isA<ApiException>()));
    });

    test('persists and uses a configured physical-device server URL', () async {
      final sessionStore = _MemorySessionStore(token: 'citizen-jwt-123');
      late http.Request capturedRequest;
      final client = ApiClient(
        baseUrl: 'http://10.0.2.2:5000',
        client: MockClient((request) async {
          capturedRequest = request;
          return http.Response(jsonEncode({'incidents': []}), 200);
        }),
        sessionStore: sessionStore,
      );

      await client.setApiBaseUrl('http://127.0.0.1:5000/');
      await client.getMyComplaints();

      expect(sessionStore.apiBaseUrl, 'http://127.0.0.1:5000');
      expect(await client.getApiBaseUrl(), 'http://127.0.0.1:5000');
      expect(capturedRequest.url.host, '127.0.0.1');
      expect(capturedRequest.url.path, '/api/incidents');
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
  String? sessionJson;
  String? apiBaseUrl;

  @override
  Future<String?> readToken() async => token;

  @override
  Future<void> writeToken(String value) async => token = value;

  @override
  Future<String?> readSessionJson() async => sessionJson;

  @override
  Future<void> writeSessionJson(String value) async => sessionJson = value;

  @override
  Future<void> clearSession() async {
    token = null;
    sessionJson = null;
  }

  @override
  Future<String?> readApiBaseUrl() async => apiBaseUrl;

  @override
  Future<void> writeApiBaseUrl(String value) async => apiBaseUrl = value;
}
