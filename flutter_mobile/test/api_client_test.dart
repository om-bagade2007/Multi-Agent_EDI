import 'dart:convert';

import 'package:aegis_emergency_mobile/models.dart';
import 'package:aegis_emergency_mobile/services/api_client.dart';
import 'package:aegis_emergency_mobile/utils/coverage_boundary.dart';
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

    test('registers citizen account with PENDING verification and stores session', () async {
      final sessionStore = _MemorySessionStore();
      late http.Request capturedRequest;
      final client = ApiClient(
        baseUrl: ApiClient.defaultRenderBaseUrl,
        client: MockClient((request) async {
          capturedRequest = request;
          return http.Response(
            jsonEncode({
              'require2FA': false,
              'accessToken': 'new-cit-jwt',
              'refreshToken': 'new-cit-refresh',
              'user': {
                'id': 'usr-cit-999',
                'email': 'ananya.patil@example.com',
                'fullName': 'Ananya Patil',
                'phone': '+91-9822001122',
                'role': 'CITIZEN',
                'isVerified': false,
                'verificationStatus': 'PENDING',
              },
            }),
            201,
          );
        }),
        sessionStore: sessionStore,
      );

      final session = await client.registerCitizen(
        fullName: 'Ananya Patil',
        email: 'ananya.patil@example.com',
        phone: '+91-9822001122',
        password: 'Password123',
      );

      expect(capturedRequest.url.path, '/api/auth/register');
      expect(session.user.fullName, 'Ananya Patil');
      expect(session.user.role, 'CITIZEN');
      expect(session.user.isVerified, isFalse);
      expect(session.user.verificationStatus, 'PENDING');
      expect(sessionStore.token, 'new-cit-jwt');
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

    test('parses dispatchSummary nearest-help ETA on incident submission', () async {
      final sessionStore = _MemorySessionStore(token: 'citizen-jwt-123');
      final client = ApiClient(
        baseUrl: ApiClient.defaultRenderBaseUrl,
        client: MockClient((_) async {
          return http.Response(
            jsonEncode({
              'incident': {
                'id': 'inc-katraj-1',
                'trackingNumber': 'AEGIS-2026-88888',
                'type': 'MEDICAL_EMERGENCY',
                'title': 'Emergency near Katraj',
                'description': 'Medical aid at Katraj Chowk',
                'status': 'VERIFIED',
                'severity': 4,
                'location': {
                  'latitude': 18.445,
                  'longitude': 73.857,
                  'address': 'Katraj Chowk, Pune',
                },
                'createdAt': '2026-12-06T11:00:00.000Z',
              },
              'allocations': [
                {
                  'id': 'alloc-1',
                  'resource_kind': 'AMBULANCE',
                  'call_sign': 'MEDIC-301',
                  'station_name': 'Bharati Vidyapeeth Hospital',
                  'estimated_arrival_minutes': 4,
                  'distance_km': 1.8,
                  'status': 'DISPATCHED',
                },
              ],
              'dispatchSummary': {
                'nearestUnit': 'MEDIC-301',
                'nearestKind': 'AMBULANCE',
                'stationName': 'Bharati Vidyapeeth Hospital',
                'etaMinutes': 4,
                'distanceKm': 1.8,
                'totalUnitsDispatched': 1,
                'isEstimated': false,
              },
            }),
            201,
          );
        }),
        sessionStore: sessionStore,
      );

      final created = await client.submitComplaint(
        type: 'MEDICAL_EMERGENCY',
        description: 'Medical aid at Katraj Chowk',
        severity: 4,
        location: const LocationPoint(latitude: 18.445, longitude: 73.857),
        address: 'Katraj Chowk, Pune',
      );
      expect(created.etaMinutes, 4);
      expect(created.distanceKm, 1.8);
      expect(created.nearestUnit, 'MEDIC-301');
      expect(created.nearestStation, 'Bharati Vidyapeeth Hospital');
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

    test('refreshes expired token on 401 and retries getMyComplaints', () async {
      final sessionStore = _MemorySessionStore(
        token: 'expired-jwt-token',
        sessionJson: jsonEncode({
          'accessToken': 'expired-jwt-token',
          'refreshToken': 'refresh-valid-123',
          'user': {
            'id': 'u-citizen-001',
            'email': 'citizen.user@aegis.gov',
            'fullName': 'Priya Sharma (Citizen)',
            'phone': '+91-9800000007',
            'role': 'CITIZEN',
          },
        }),
      );

      var getCalls = 0;
      var refreshed = false;
      final client = ApiClient(
        baseUrl: ApiClient.defaultRenderBaseUrl,
        client: MockClient((request) async {
          if (request.url.path == '/api/auth/refresh') {
            refreshed = true;
            return http.Response(
              jsonEncode({
                'accessToken': 'fresh-jwt-456',
                'refreshToken': 'refresh-valid-456',
              }),
              200,
            );
          }
          if (request.url.path == '/api/incidents') {
            getCalls++;
            if (request.headers['authorization'] == 'Bearer expired-jwt-token') {
              return http.Response(jsonEncode({'error': 'Token expired'}), 401);
            }
            expect(request.headers['authorization'], 'Bearer fresh-jwt-456');
            return http.Response(
              jsonEncode({
                'incidents': [
                  {
                    'id': 'inc-99',
                    'trackingNumber': 'AEGIS-2026-99999',
                    'type': 'MEDICAL_EMERGENCY',
                    'title': 'VIT Bibwewadi Medical Emergency',
                    'description': 'Medical aid requested',
                    'status': 'VERIFIED',
                    'severity': 4,
                    'location': {
                      'latitude': 18.4637,
                      'longitude': 73.8683,
                      'address': 'VIT Pune Bibwewadi',
                    },
                    'reporter': {'userId': 'u-citizen-001'},
                    'createdAt': '2026-12-04T09:00:00.000Z',
                  },
                ],
              }),
              200,
            );
          }
          return http.Response('{}', 404);
        }),
        sessionStore: sessionStore,
      );

      final items = await client.getMyComplaints();
      expect(refreshed, isTrue);
      expect(getCalls, 2);
      expect(items, hasLength(1));
      expect(items.first.trackingNumber, 'AEGIS-2026-99999');
      expect(sessionStore.token, 'fresh-jwt-456');
    });

    test('automatically ignores stale local URLs and defaults to Render cloud', () async {
      final sessionStore = _MemorySessionStore(
        token: 'citizen-jwt-123',
        apiBaseUrl: 'http://10.0.2.2:5000',
      );
      late http.Request capturedRequest;
      final client = ApiClient(
        baseUrl: ApiClient.defaultRenderBaseUrl,
        client: MockClient((request) async {
          capturedRequest = request;
          return http.Response(jsonEncode({'incidents': []}), 200);
        }),
        sessionStore: sessionStore,
      );

      await client.getMyComplaints();
      expect(await client.getApiBaseUrl(), ApiClient.defaultRenderBaseUrl);
      expect(capturedRequest.url.host, 'aegis-backend-s1fu.onrender.com');
    });

    test('defaults theme preference to system and persists overrides', () async {
      final sessionStore = _MemorySessionStore();
      final client = ApiClient(
        baseUrl: ApiClient.defaultRenderBaseUrl,
        sessionStore: sessionStore,
      );

      expect(await client.getThemePreference(), 'system');
      await client.setThemePreference('light');
      expect(await client.getThemePreference(), 'light');
      await client.setThemePreference('dark');
      expect(await client.getThemePreference(), 'dark');
    });

    test('coverage boundary allows any inside PMC+PCMC point and rejects outside region', () {
      expect(isWithinServiceRegion(18.5204, 73.8567), isTrue); // Shivajinagar
      expect(isWithinServiceRegion(18.4450, 73.8570), isTrue); // Katraj Chowk
      expect(isWithinServiceRegion(18.4200, 73.8550), isTrue); // Southern Katraj / Ambegaon
      expect(isWithinServiceRegion(18.6298, 73.7997), isTrue); // PCMC Pimpri
      expect(isWithinServiceRegion(19.0760, 72.8777), isFalse); // Mumbai (outside)
      expect(isWithinServiceRegion(18.7546, 73.4062), isFalse); // Lonavala (outside)
      expect(isWithinServiceRegion(17.6805, 74.0183), isFalse); // Satara (outside)
    });
  });
}

class _MemorySessionStore implements SessionStore {
  _MemorySessionStore({
    this.token,
    this.sessionJson,
    this.apiBaseUrl,
  });

  String? token;
  String? sessionJson;
  String? apiBaseUrl;
  String? themePreference;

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

  @override
  Future<String?> readThemePreference() async => themePreference;

  @override
  Future<void> writeThemePreference(String mode) async => themePreference = mode;
}
