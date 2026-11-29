import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;

import '../models.dart';

abstract interface class AegisApi {
  Future<Incident> submitIncident({
    required String type,
    required String description,
    required int severity,
    required LocationPoint location,
    String? reporterName,
    String? reporterPhone,
  });

  Future<List<Incident>> getIncidents();
  Future<Incident> getIncident(String id);
  Future<List<Hospital>> getHospitals();
  Future<String> getApiBaseUrl();
  Future<void> setApiBaseUrl(String value);
  Future<void> checkServer();
  Future<ResponderSession> loginResponder(String identifier, String password);
  Future<JsonMap?> getResponderAssignment(String unitId);
  Future<void> updateAssignmentStatus(
    String allocationId,
    String status,
    LocationPoint? location,
  );
  Future<void> logoutResponder();
}

abstract interface class SessionStore {
  Future<String?> readToken();
  Future<void> writeToken(String token);
  Future<void> clearToken();
  Future<String?> readApiBaseUrl();
  Future<void> writeApiBaseUrl(String value);
}

class SecureSessionStore implements SessionStore {
  const SecureSessionStore();

  static const _storage = FlutterSecureStorage();
  static const _tokenKey = 'aegis_responder_token';
  static const _apiBaseUrlKey = 'aegis_api_base_url';

  @override
  Future<String?> readToken() => _storage.read(key: _tokenKey);

  @override
  Future<void> writeToken(String token) =>
      _storage.write(key: _tokenKey, value: token);

  @override
  Future<void> clearToken() => _storage.delete(key: _tokenKey);

  @override
  Future<String?> readApiBaseUrl() => _storage.read(key: _apiBaseUrlKey);

  @override
  Future<void> writeApiBaseUrl(String value) =>
      _storage.write(key: _apiBaseUrlKey, value: value);
}

class ApiException implements Exception {
  const ApiException(this.message, {this.statusCode});

  final String message;
  final int? statusCode;

  @override
  String toString() => message;
}

class ApiClient implements AegisApi {
  ApiClient({
    required String baseUrl,
    http.Client? client,
    SessionStore? sessionStore,
  }) : _baseUrl = _normalizeBaseUrl(baseUrl),
       _client = client ?? http.Client(),
       _sessionStore = sessionStore ?? const SecureSessionStore() {
    _configurationLoaded = _restoreBaseUrl();
  }

  String _baseUrl;
  final http.Client _client;
  final SessionStore _sessionStore;
  late final Future<void> _configurationLoaded;

  static String _normalizeBaseUrl(String value) {
    final trimmed = value.trim().replaceFirst(RegExp(r'/+$'), '');
    final uri = Uri.tryParse(trimmed);
    if (uri == null ||
        !{'http', 'https'}.contains(uri.scheme) ||
        uri.host.isEmpty ||
        uri.userInfo.isNotEmpty ||
        uri.hasQuery ||
        uri.hasFragment) {
      throw const ApiException(
        'Enter a valid server URL, such as http://192.168.1.20:5000.',
      );
    }
    return trimmed;
  }

  Future<void> _restoreBaseUrl() async {
    final savedUrl = await _sessionStore.readApiBaseUrl();
    if (savedUrl != null && savedUrl.trim().isNotEmpty) {
      _baseUrl = _normalizeBaseUrl(savedUrl);
    }
  }

  @override
  Future<String> getApiBaseUrl() async {
    await _configurationLoaded;
    return _baseUrl;
  }

  @override
  Future<void> setApiBaseUrl(String value) async {
    await _configurationLoaded;
    final normalized = _normalizeBaseUrl(value);
    await _sessionStore.writeApiBaseUrl(normalized);
    _baseUrl = normalized;
  }

  @override
  Future<void> checkServer() async {
    await _request('/api/health');
  }

  Future<JsonMap> _request(
    String path, {
    String method = 'GET',
    JsonMap? body,
    bool authenticated = false,
  }) async {
    await _configurationLoaded;
    final headers = <String, String>{'Content-Type': 'application/json'};
    if (authenticated) {
      final token = await _sessionStore.readToken();
      if (token == null || token.isEmpty) {
        throw const ApiException('Please sign in again to continue.');
      }
      headers['Authorization'] = 'Bearer $token';
    }

    final uri = Uri.parse('$_baseUrl$path');
    final request = http.Request(method, uri)..headers.addAll(headers);
    if (body != null) {
      request.body = jsonEncode(body);
    }

    try {
      final response = await _client
          .send(request)
          .then(http.Response.fromStream)
          .timeout(const Duration(seconds: 15));
      final Object? decoded = response.body.isEmpty
          ? <String, dynamic>{}
          : jsonDecode(response.body);
      if (decoded is! Map<String, dynamic>) {
        throw const ApiException(
          'The server returned an unexpected response format.',
        );
      }
      final data = decoded;
      if (response.statusCode < 200 || response.statusCode >= 300) {
        throw ApiException(
          jsonString(data['error'], 'Request failed (${response.statusCode}).'),
          statusCode: response.statusCode,
        );
      }
      return data;
    } on ApiException {
      rethrow;
    } on TimeoutException {
      throw ApiException(
        'Connection to $_baseUrl timed out. Check that the backend is running '
        'and the phone can reach this address. Change it in the Server tab if '
        'you are using a physical phone.',
      );
    } on SocketException {
      throw ApiException(
        'Cannot connect to $_baseUrl. Start the backend and use your computer’s '
        'LAN IP on a physical phone (10.0.2.2 only works in an Android emulator).',
      );
    } on http.ClientException {
      throw ApiException(
        'Cannot connect to $_baseUrl. Start the backend. On a physical phone, '
        '10.0.2.2 is not your computer; set the computer’s LAN IP or use '
        'adb reverse in the Server tab instructions.',
      );
    } on FormatException {
      throw const ApiException('The server returned an invalid response.');
    } catch (error) {
      throw ApiException('Could not reach the Aegis server: $error');
    }
  }

  @override
  Future<Incident> submitIncident({
    required String type,
    required String description,
    required int severity,
    required LocationPoint location,
    String? reporterName,
    String? reporterPhone,
  }) async {
    final data = await _request(
      '/api/incidents',
      method: 'POST',
      body: {
        'type': type,
        'title': 'Mobile emergency report',
        'description': description,
        'severity': severity,
        'location': {
          'latitude': location.latitude,
          'longitude': location.longitude,
          'accuracyMeters': location.accuracyMeters,
        },
        'reporter': {
          if (reporterName?.trim().isNotEmpty ?? false)
            'name': reporterName!.trim(),
          if (reporterPhone?.trim().isNotEmpty ?? false)
            'phone': reporterPhone!.trim(),
          'isRegisteredUser': false,
        },
        'submittedVia': 'MOBILE_APP',
      },
    );
    final incident = asJsonMap(data['incident']);
    if (incident.isEmpty || jsonString(incident['id']).isEmpty) {
      throw const ApiException('The server did not return an incident ID.');
    }
    return Incident.fromJson(incident);
  }

  @override
  Future<List<Incident>> getIncidents() async {
    final data = await _request('/api/incidents?limit=50');
    final incidents = data['incidents'];
    if (incidents is! List) {
      throw const ApiException(
        'The server returned an invalid incidents list.',
      );
    }
    return incidents.map((item) {
      if (item is! Map<String, dynamic>) {
        throw const ApiException(
          'The server returned an invalid incident item.',
        );
      }
      return Incident.fromJson(item);
    }).toList();
  }

  @override
  Future<Incident> getIncident(String id) async {
    final data = await _request('/api/incidents/${Uri.encodeComponent(id)}');
    final incident = asJsonMap(data['incident']);
    if (data['allocations'] is List && incident['allocations'] == null) {
      incident['allocations'] = data['allocations'];
    }
    if (incident.isEmpty) {
      throw const ApiException('Incident details were not returned.');
    }
    return Incident.fromJson(incident);
  }

  @override
  Future<List<Hospital>> getHospitals() async {
    final data = await _request('/api/hospitals');
    final hospitals = data['hospitals'];
    if (hospitals is! List) {
      throw const ApiException(
        'The server returned an invalid hospitals list.',
      );
    }
    return hospitals.map((item) {
      if (item is! Map<String, dynamic>) {
        throw const ApiException(
          'The server returned an invalid hospital item.',
        );
      }
      return Hospital.fromJson(item);
    }).toList();
  }

  @override
  Future<ResponderSession> loginResponder(
    String identifier,
    String password,
  ) async {
    final data = await _request(
      '/api/responder/login',
      method: 'POST',
      body: {'identifier': identifier.trim(), 'password': password},
    );
    final session = ResponderSession.fromJson(asJsonMap(data['session']));
    if (session.token.isEmpty || session.unitId.isEmpty) {
      throw const ApiException(
        'The server returned an invalid responder session.',
      );
    }
    await _sessionStore.writeToken(session.token);
    return session;
  }

  @override
  Future<JsonMap?> getResponderAssignment(String unitId) async {
    final data = await _request(
      '/api/responder/assignments/${Uri.encodeComponent(unitId)}',
      authenticated: true,
    );
    if (!data.containsKey('assignment')) {
      throw const ApiException(
        'The server returned an invalid assignment response.',
      );
    }
    final assignment = data['assignment'];
    if (assignment == null) return null;
    if (assignment is! Map<String, dynamic>) {
      throw const ApiException('The server returned an invalid assignment.');
    }
    return assignment;
  }

  @override
  Future<void> updateAssignmentStatus(
    String allocationId,
    String status,
    LocationPoint? location,
  ) async {
    await _request(
      '/api/responder/assignments/${Uri.encodeComponent(allocationId)}/status',
      method: 'POST',
      authenticated: true,
      body: {
        'status': status,
        if (location != null)
          'responderGps': {
            'latitude': location.latitude,
            'longitude': location.longitude,
          },
      },
    );
  }

  @override
  Future<void> logoutResponder() => _sessionStore.clearToken();
}
