import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;

import '../models.dart';

abstract interface class AegisApi {
  Future<CitizenSession?> restoreCitizenSession();
  Future<CitizenSession> loginCitizen(String email, String password);
  Future<CitizenSession> registerCitizen({
    required String fullName,
    required String email,
    required String phone,
    required String password,
  });
  Future<CitizenSession?> refreshCurrentProfile();
  Future<void> logoutCitizen();

  Future<Incident> submitComplaint({
    required String type,
    String? title,
    required String description,
    required int severity,
    required LocationPoint location,
    String? address,
    String? reporterName,
    String? reporterPhone,
  });

  Future<List<Incident>> getMyComplaints();
  Future<Incident> getIncident(String id);
  Future<String> getApiBaseUrl();
  Future<void> setApiBaseUrl(String value);
  Future<void> checkServer();
  Future<String> getThemePreference();
  Future<void> setThemePreference(String mode);
}

abstract interface class SessionStore {
  Future<String?> readToken();
  Future<void> writeToken(String token);
  Future<String?> readSessionJson();
  Future<void> writeSessionJson(String value);
  Future<void> clearSession();
  Future<String?> readApiBaseUrl();
  Future<void> writeApiBaseUrl(String value);
  Future<String?> readThemePreference();
  Future<void> writeThemePreference(String mode);
}

class SecureSessionStore implements SessionStore {
  const SecureSessionStore();

  static const _storage = FlutterSecureStorage();
  static const _tokenKey = 'aegis_citizen_token';
  static const _sessionKey = 'aegis_citizen_session';
  static const _apiBaseUrlKey = 'aegis_api_base_url';
  static const _themePreferenceKey = 'marco_theme_mode';

  @override
  Future<String?> readToken() => _storage.read(key: _tokenKey);

  @override
  Future<void> writeToken(String token) =>
      _storage.write(key: _tokenKey, value: token);

  @override
  Future<String?> readSessionJson() => _storage.read(key: _sessionKey);

  @override
  Future<void> writeSessionJson(String value) =>
      _storage.write(key: _sessionKey, value: value);

  @override
  Future<void> clearSession() async {
    await _storage.delete(key: _tokenKey);
    await _storage.delete(key: _sessionKey);
  }

  @override
  Future<String?> readApiBaseUrl() => _storage.read(key: _apiBaseUrlKey);

  @override
  Future<void> writeApiBaseUrl(String value) =>
      _storage.write(key: _apiBaseUrlKey, value: value);

  @override
  Future<String?> readThemePreference() =>
      _storage.read(key: _themePreferenceKey);

  @override
  Future<void> writeThemePreference(String mode) =>
      _storage.write(key: _themePreferenceKey, value: mode);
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
  }) : _defaultBaseUrl = _normalizeBaseUrl(baseUrl),
       _baseUrl = _normalizeBaseUrl(baseUrl),
       _client = client ?? http.Client(),
       _sessionStore = sessionStore ?? const SecureSessionStore() {
    _configurationLoaded = _restoreBaseUrl();
  }

  static const String defaultRenderBaseUrl =
      'https://aegis-backend-s1fu.onrender.com';

  final String _defaultBaseUrl;
  String _baseUrl;
  final http.Client _client;
  final SessionStore _sessionStore;
  late final Future<void> _configurationLoaded;
  Future<bool>? _refreshInFlight;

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
    try {
      // Lock production builds to Render cloud and override any stale saved local URL
      if (_defaultBaseUrl == defaultRenderBaseUrl) {
        _baseUrl = defaultRenderBaseUrl;
        final savedUrl = await _sessionStore.readApiBaseUrl();
        if (savedUrl != defaultRenderBaseUrl) {
          await _sessionStore.writeApiBaseUrl(defaultRenderBaseUrl);
        }
        return;
      }
      final savedUrl = await _sessionStore.readApiBaseUrl();
      if (savedUrl != null && savedUrl.trim().isNotEmpty) {
        _baseUrl = _normalizeBaseUrl(savedUrl);
      }
    } catch (_) {
      // Keep default baseUrl if persisted URL is unavailable or unreadable.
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
    if (_defaultBaseUrl == defaultRenderBaseUrl) {
      _baseUrl = defaultRenderBaseUrl;
      await _sessionStore.writeApiBaseUrl(defaultRenderBaseUrl);
      return;
    }
    final normalized = _normalizeBaseUrl(value);
    await _sessionStore.writeApiBaseUrl(normalized);
    _baseUrl = normalized;
  }

  @override
  Future<String> getThemePreference() async {
    final stored = await _sessionStore.readThemePreference();
    if (stored == 'light' || stored == 'dark' || stored == 'system') {
      return stored!;
    }
    return 'system';
  }

  @override
  Future<void> setThemePreference(String mode) async {
    final normalized = (mode == 'light' || mode == 'dark') ? mode : 'system';
    await _sessionStore.writeThemePreference(normalized);
  }

  @override
  Future<void> checkServer() async {
    await _request('/api/health');
  }

  static bool _isJwtExpiredOrExpiringSoon(String token) {
    final parts = token.split('.');
    if (parts.length != 3) return false;
    try {
      final normalized = base64Url.normalize(parts[1]);
      final decoded = jsonDecode(utf8.decode(base64Url.decode(normalized)));
      if (decoded is! Map<String, dynamic>) return false;
      final exp = decoded['exp'];
      if (exp is! num) return false;
      final nowSec = DateTime.now().millisecondsSinceEpoch / 1000.0;
      return nowSec >= (exp.toDouble() - 45);
    } catch (_) {
      return false;
    }
  }

  Future<bool> _tryRefreshAccessToken() async {
    if (_refreshInFlight != null) {
      return _refreshInFlight!;
    }
    final completer = Completer<bool>();
    _refreshInFlight = completer.future;

    try {
      final rawJson = await _sessionStore.readSessionJson();
      if (rawJson == null || rawJson.isEmpty) {
        completer.complete(false);
        return false;
      }
      final parsed = jsonDecode(rawJson);
      if (parsed is! Map<String, dynamic>) {
        completer.complete(false);
        return false;
      }
      final refreshToken = jsonString(parsed['refreshToken']);
      if (refreshToken.isEmpty) {
        completer.complete(false);
        return false;
      }

      final uri = Uri.parse('$_baseUrl/api/auth/refresh');
      final response = await _client
          .post(
            uri,
            headers: const {'Content-Type': 'application/json'},
            body: jsonEncode({'refreshToken': refreshToken}),
          )
          .timeout(const Duration(seconds: 60));

      if (response.statusCode < 200 || response.statusCode >= 300 || response.body.isEmpty) {
        completer.complete(false);
        return false;
      }

      final data = jsonDecode(response.body);
      if (data is! Map<String, dynamic>) {
        completer.complete(false);
        return false;
      }

      final newAccess = jsonString(data['accessToken']);
      final newRefresh = jsonString(data['refreshToken'], refreshToken);
      if (newAccess.isEmpty) {
        completer.complete(false);
        return false;
      }

      await _sessionStore.writeToken(newAccess);
      await _sessionStore.writeSessionJson(
        jsonEncode({
          ...parsed,
          'accessToken': newAccess,
          'refreshToken': newRefresh,
        }),
      );
      completer.complete(true);
      return true;
    } catch (_) {
      completer.complete(false);
      return false;
    } finally {
      _refreshInFlight = null;
    }
  }

  Future<JsonMap> _request(
    String path, {
    String method = 'GET',
    JsonMap? body,
    bool authenticated = false,
    bool attachOptionalToken = false,
    bool allowRefreshRetry = true,
    bool allowRenderFallback = true,
    bool allowColdStartRetry = true,
  }) async {
    await _configurationLoaded;
    final headers = <String, String>{
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      'User-Agent': 'MARCO-Citizen-Android/1.0',
    };
    if (authenticated || attachOptionalToken) {
      String? token;
      try {
        token = await _sessionStore.readToken();
      } catch (_) {
        token = null;
      }
      if (token != null && token.isNotEmpty && _isJwtExpiredOrExpiringSoon(token)) {
        final refreshed = await _tryRefreshAccessToken();
        if (refreshed) {
          token = await _sessionStore.readToken();
        }
      }
      if (authenticated && (token == null || token.isEmpty)) {
        throw const ApiException('Please sign in again to continue.');
      }
      if (token != null && token.isNotEmpty) {
        headers['Authorization'] = 'Bearer $token';
      }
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
          .timeout(const Duration(seconds: 75));

      if (response.statusCode == 401 &&
          allowRefreshRetry &&
          (authenticated || attachOptionalToken)) {
        final refreshed = await _tryRefreshAccessToken();
        if (refreshed) {
          return await _request(
            path,
            method: method,
            body: body,
            authenticated: authenticated,
            attachOptionalToken: attachOptionalToken,
            allowRefreshRetry: false,
            allowRenderFallback: allowRenderFallback,
          );
        }
      }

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
        var message = jsonString(
          data['error'],
          jsonString(
            data['message'],
            'Request failed (${response.statusCode}).',
          ),
        );
        final issues = data['issues'];
        if (issues is List && issues.isNotEmpty) {
          final firstIssue = asJsonMap(issues.first);
          final issueMessage = jsonString(firstIssue['message']);
          if (issueMessage.isNotEmpty) {
            message = issueMessage;
          }
        }
        throw ApiException(message, statusCode: response.statusCode);
      }
      return data;
    } on ApiException {
      rethrow;
    } on TimeoutException {
      if (allowRenderFallback && _defaultBaseUrl == defaultRenderBaseUrl && _baseUrl != defaultRenderBaseUrl) {
        _baseUrl = defaultRenderBaseUrl;
        await _sessionStore.writeApiBaseUrl(defaultRenderBaseUrl);
        return _request(
          path,
          method: method,
          body: body,
          authenticated: authenticated,
          attachOptionalToken: attachOptionalToken,
          allowRefreshRetry: allowRefreshRetry,
          allowRenderFallback: false,
          allowColdStartRetry: allowColdStartRetry,
        );
      }
      if (allowColdStartRetry) {
        return _request(
          path,
          method: method,
          body: body,
          authenticated: authenticated,
          attachOptionalToken: attachOptionalToken,
          allowRefreshRetry: allowRefreshRetry,
          allowRenderFallback: false,
          allowColdStartRetry: false,
        );
      }
      throw ApiException(
        'Connection to $_baseUrl timed out while waking up the server. Please try again in a few seconds.',
      );
    } on SocketException {
      if (allowRenderFallback && _defaultBaseUrl == defaultRenderBaseUrl && _baseUrl != defaultRenderBaseUrl) {
        _baseUrl = defaultRenderBaseUrl;
        await _sessionStore.writeApiBaseUrl(defaultRenderBaseUrl);
        return _request(
          path,
          method: method,
          body: body,
          authenticated: authenticated,
          attachOptionalToken: attachOptionalToken,
          allowRefreshRetry: allowRefreshRetry,
          allowRenderFallback: false,
          allowColdStartRetry: allowColdStartRetry,
        );
      }
      if (allowColdStartRetry && method == 'GET') {
        await Future<void>.delayed(const Duration(seconds: 2));
        return _request(
          path,
          method: method,
          body: body,
          authenticated: authenticated,
          attachOptionalToken: attachOptionalToken,
          allowRefreshRetry: allowRefreshRetry,
          allowRenderFallback: false,
          allowColdStartRetry: false,
        );
      }
      throw ApiException(
        'Cannot reach $_baseUrl right now. Check your internet connection and retry.',
      );
    } on http.ClientException {
      if (allowRenderFallback && _defaultBaseUrl == defaultRenderBaseUrl && _baseUrl != defaultRenderBaseUrl) {
        _baseUrl = defaultRenderBaseUrl;
        await _sessionStore.writeApiBaseUrl(defaultRenderBaseUrl);
        return _request(
          path,
          method: method,
          body: body,
          authenticated: authenticated,
          attachOptionalToken: attachOptionalToken,
          allowRefreshRetry: allowRefreshRetry,
          allowRenderFallback: false,
          allowColdStartRetry: false,
        );
      }
      throw ApiException(
        'Cannot connect to $_baseUrl. Check your internet connection and try again.',
      );
    } on FormatException {
      throw const ApiException('The server returned an invalid response.');
    } catch (error) {
      throw ApiException('Could not reach the MARCO server: $error');
    }
  }

  @override
  Future<CitizenSession?> restoreCitizenSession() async {
    await _configurationLoaded;
    try {
      final token = await _sessionStore.readToken();
      final rawJson = await _sessionStore.readSessionJson();
      if (token == null ||
          token.isEmpty ||
          rawJson == null ||
          rawJson.isEmpty) {
        return null;
      }
      final parsed = jsonDecode(rawJson);
      if (parsed is! Map<String, dynamic>) return null;
      final session = CitizenSession.fromJson({
        ...parsed,
        'accessToken': token,
      });
      if (session.user.id.isEmpty || session.user.role != 'CITIZEN') {
        await _sessionStore.clearSession();
        return null;
      }
      return session;
    } catch (_) {
      return null;
    }
  }

  @override
  Future<CitizenSession> loginCitizen(String email, String password) async {
    final trimmedEmail = email.trim();
    if (trimmedEmail.isEmpty || password.isEmpty) {
      throw const ApiException('Enter your email and password to sign in.');
    }

    final data = await _request(
      '/api/auth/login',
      method: 'POST',
      body: {
        'email': trimmedEmail,
        'password': password,
        'deviceName': 'MARCO Citizen Flutter App',
      },
    );

    if (data['require2FA'] == true) {
      throw const ApiException(
        'This app is for citizens only. Operator/admin accounts with 2FA are not supported here.',
      );
    }

    final user = CitizenUser.fromJson(asJsonMap(data['user']));
    final accessToken = jsonString(data['accessToken']);
    final refreshToken = jsonString(data['refreshToken']);

    if (user.id.isEmpty || accessToken.isEmpty) {
      throw const ApiException(
        'The server returned an incomplete login response.',
      );
    }

    if (user.role != 'CITIZEN') {
      throw const ApiException(
        'This app is for citizens only. Please sign in with a citizen account.',
      );
    }

    final session = CitizenSession(
      user: user,
      accessToken: accessToken,
      refreshToken: refreshToken,
    );
    await _sessionStore.writeToken(accessToken);
    await _sessionStore.writeSessionJson(jsonEncode(session.toJson()));
    return session;
  }

  @override
  Future<CitizenSession> registerCitizen({
    required String fullName,
    required String email,
    required String phone,
    required String password,
  }) async {
    final trimmedName = fullName.trim();
    final trimmedEmail = email.trim();
    final trimmedPhone = phone.trim();
    if (trimmedName.length < 2) {
      throw const ApiException('Enter your full name (at least 2 characters).');
    }
    if (!trimmedEmail.contains('@')) {
      throw const ApiException('Enter a valid email address.');
    }
    if (trimmedPhone.length < 7) {
      throw const ApiException('Enter a valid phone number.');
    }
    if (password.length < 8) {
      throw const ApiException('Password must be at least 8 characters long.');
    }

    final data = await _request(
      '/api/auth/register',
      method: 'POST',
      body: {
        'fullName': trimmedName,
        'email': trimmedEmail,
        'phone': trimmedPhone,
        'password': password,
        'deviceName': 'MARCO Citizen Flutter App',
      },
    );

    final user = CitizenUser.fromJson(asJsonMap(data['user']));
    final accessToken = jsonString(data['accessToken']);
    final refreshToken = jsonString(data['refreshToken']);

    if (user.id.isEmpty || accessToken.isEmpty) {
      throw const ApiException(
        'The server returned an incomplete registration response.',
      );
    }

    final session = CitizenSession(
      user: user,
      accessToken: accessToken,
      refreshToken: refreshToken,
    );
    await _sessionStore.writeToken(accessToken);
    await _sessionStore.writeSessionJson(jsonEncode(session.toJson()));
    return session;
  }

  @override
  Future<CitizenSession?> refreshCurrentProfile() async {
    final rawJson = await _sessionStore.readSessionJson();
    if (rawJson == null || rawJson.isEmpty) return null;

    final data = await _request('/api/auth/me', authenticated: true);
    final freshUserMap = asJsonMap(data['user']);
    if (freshUserMap.isEmpty) return null;

    final freshUser = CitizenUser.fromJson(freshUserMap);
    final parsed = asJsonMap(jsonDecode(rawJson));
    final token = (await _sessionStore.readToken()) ?? '';
    final updatedSession = CitizenSession(
      user: freshUser,
      accessToken: token,
      refreshToken: jsonString(parsed['refreshToken']),
    );
    await _sessionStore.writeSessionJson(jsonEncode(updatedSession.toJson()));
    return updatedSession;
  }

  @override
  Future<void> logoutCitizen() async {
    try {
      final rawJson = await _sessionStore.readSessionJson();
      final refreshToken = rawJson == null || rawJson.isEmpty
          ? ''
          : jsonString(
              asJsonMap(jsonDecode(rawJson))['refreshToken'],
            );
      await _request(
        '/api/auth/logout',
        method: 'POST',
        attachOptionalToken: true,
        body: {
          if (refreshToken.isNotEmpty) 'refreshToken': refreshToken,
        },
      );
    } catch (_) {
      // Clear local credentials cleanly even if the backend is offline.
    } finally {
      await _sessionStore.clearSession();
    }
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
    String? token;
    String sessionUserId = '';
    try {
      token = await _sessionStore.readToken();
      final rawJson = await _sessionStore.readSessionJson();
      if (rawJson != null && rawJson.isNotEmpty) {
        final parsed = jsonDecode(rawJson);
        if (parsed is Map<String, dynamic>) {
          sessionUserId = jsonString(asJsonMap(parsed['user'])['id']);
        }
      }
    } catch (_) {
      token = null;
    }

    final cleanTitle = title?.trim() ?? '';
    final cleanAddress = address?.trim() ?? '';

    final data = await _request(
      '/api/incidents',
      method: 'POST',
      attachOptionalToken: true,
      body: {
        'type': type,
        'title': cleanTitle.isNotEmpty
            ? cleanTitle
            : 'Citizen emergency complaint',
        'description': description,
        'severity': severity,
        'location': {
          'latitude': location.latitude,
          'longitude': location.longitude,
          if (cleanAddress.isNotEmpty) 'address': cleanAddress,
          if (location.accuracyMeters != null)
            'accuracyMeters': location.accuracyMeters,
        },
        'reporter': {
          if (reporterName?.trim().isNotEmpty ?? false)
            'name': reporterName!.trim(),
          if (reporterPhone?.trim().isNotEmpty ?? false)
            'phone': reporterPhone!.trim(),
          if (sessionUserId.isNotEmpty) 'userId': sessionUserId,
          'isRegisteredUser': (token != null && token.isNotEmpty) || sessionUserId.isNotEmpty,
        },
        'submittedVia': 'MOBILE_APP',
      },
    );
    final incident = Map<String, dynamic>.from(asJsonMap(data['incident']));
    if (data['allocations'] is List && incident['allocations'] == null) {
      incident['allocations'] = data['allocations'];
    }
    if (data['dispatchSummary'] is Map && incident['dispatchSummary'] == null) {
      incident['dispatchSummary'] = data['dispatchSummary'];
    }
    if (incident.isEmpty || jsonString(incident['id']).isEmpty) {
      throw const ApiException('The server did not return a complaint ID.');
    }
    return Incident.fromJson(incident);
  }

  @override
  Future<List<Incident>> getMyComplaints() async {
    final data = await _request(
      '/api/incidents?mine=true&limit=50',
      authenticated: true,
    );
    final incidents = data['incidents'];
    if (incidents is! List) {
      throw const ApiException(
        'The server returned an invalid complaints list.',
      );
    }
    return incidents.map((item) {
      if (item is! Map<String, dynamic>) {
        throw const ApiException(
          'The server returned an invalid complaint item.',
        );
      }
      return Incident.fromJson(item);
    }).toList();
  }

  @override
  Future<Incident> getIncident(String id) async {
    final data = await _request('/api/incidents/${Uri.encodeComponent(id)}');
    final incident = Map<String, dynamic>.from(asJsonMap(data['incident']));
    if (data['allocations'] is List && incident['allocations'] == null) {
      incident['allocations'] = data['allocations'];
    }
    if (data['dispatchSummary'] is Map && incident['dispatchSummary'] == null) {
      incident['dispatchSummary'] = data['dispatchSummary'];
    }
    if (incident.isEmpty) {
      throw const ApiException('Complaint details were not returned.');
    }
    return Incident.fromJson(incident);
  }
}
