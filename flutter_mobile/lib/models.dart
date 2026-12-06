typedef JsonMap = Map<String, dynamic>;

JsonMap asJsonMap(Object? value) =>
    value is Map<String, dynamic> ? value : <String, dynamic>{};

String jsonString(Object? value, [String fallback = '']) =>
    value == null ? fallback : value.toString();

int jsonInt(Object? value, [int fallback = 0]) =>
    value is num ? value.toInt() : int.tryParse('$value') ?? fallback;

double jsonDouble(Object? value, [double fallback = 0]) =>
    value is num ? value.toDouble() : double.tryParse('$value') ?? fallback;

class LocationPoint {
  const LocationPoint({
    required this.latitude,
    required this.longitude,
    this.accuracyMeters,
  });

  final double latitude;
  final double longitude;
  final double? accuracyMeters;
}

class CitizenUser {
  const CitizenUser({
    required this.id,
    required this.email,
    required this.fullName,
    required this.phone,
    required this.role,
    this.isVerified = false,
    this.verificationStatus = 'PENDING',
  });

  final String id;
  final String email;
  final String fullName;
  final String phone;
  final String role;
  final bool isVerified;
  final String verificationStatus;

  factory CitizenUser.fromJson(JsonMap json) {
    final verified = json['isVerified'] == true;
    final rawStatus = jsonString(json['verificationStatus']).trim().toUpperCase();
    final status = (rawStatus == 'VERIFIED' || rawStatus == 'REJECTED' || rawStatus == 'PENDING')
        ? rawStatus
        : (verified ? 'VERIFIED' : 'PENDING');
    return CitizenUser(
      id: jsonString(json['id']),
      email: jsonString(json['email']),
      fullName: jsonString(json['fullName'], 'Citizen User'),
      phone: jsonString(json['phone']),
      role: jsonString(json['role'], 'CITIZEN'),
      isVerified: verified || status == 'VERIFIED',
      verificationStatus: status,
    );
  }

  JsonMap toJson() => {
    'id': id,
    'email': email,
    'fullName': fullName,
    'phone': phone,
    'role': role,
    'isVerified': isVerified,
    'verificationStatus': verificationStatus,
  };
}

class CitizenSession {
  const CitizenSession({
    required this.user,
    required this.accessToken,
    this.refreshToken = '',
  });

  final CitizenUser user;
  final String accessToken;
  final String refreshToken;

  factory CitizenSession.fromJson(JsonMap json) => CitizenSession(
    user: CitizenUser.fromJson(asJsonMap(json['user'])),
    accessToken: jsonString(json['accessToken']),
    refreshToken: jsonString(json['refreshToken']),
  );

  JsonMap toJson() => {
    'user': user.toJson(),
    'accessToken': accessToken,
    'refreshToken': refreshToken,
  };
}

class Incident {
  const Incident({
    required this.id,
    required this.trackingNumber,
    required this.type,
    required this.title,
    required this.description,
    required this.status,
    required this.severity,
    required this.latitude,
    required this.longitude,
    required this.address,
    required this.createdAt,
    this.reporterName = '',
    this.reporterUserId = '',
    this.allocations = const [],
    this.etaMinutes,
    this.distanceKm,
    this.nearestUnit = '',
    this.nearestStation = '',
    this.etaEstimated = false,
  });

  final String id;
  final String trackingNumber;
  final String type;
  final String title;
  final String description;
  final String status;
  final int severity;
  final double latitude;
  final double longitude;
  final String address;
  final String createdAt;
  final String reporterName;
  final String reporterUserId;
  final List<JsonMap> allocations;
  final int? etaMinutes;
  final double? distanceKm;
  final String nearestUnit;
  final String nearestStation;
  final bool etaEstimated;

  factory Incident.fromJson(JsonMap json) {
    final location = asJsonMap(json['location']);
    final reporter = asJsonMap(json['reporter']);
    final rawAllocations = json['allocations'];
    final summary = asJsonMap(json['dispatchSummary']);
    final allocations = rawAllocations is List
        ? rawAllocations.map((item) => asJsonMap(item)).toList()
        : const <JsonMap>[];

    final rawEta = summary['etaMinutes'];
    final parsedEta = rawEta is num ? rawEta.toInt() : int.tryParse('$rawEta');
    final rawDist = summary['distanceKm'];
    final parsedDist =
        rawDist is num ? rawDist.toDouble() : double.tryParse('$rawDist');

    return Incident(
      id: jsonString(json['id']),
      trackingNumber: jsonString(json['trackingNumber'], 'INCIDENT'),
      type: jsonString(json['type'], 'OTHER'),
      title: jsonString(json['title'], 'Citizen emergency complaint'),
      description: jsonString(json['description']),
      status: jsonString(json['status'], 'REPORTED'),
      severity: jsonInt(json['severity'], 1),
      latitude: jsonDouble(location['latitude']),
      longitude: jsonDouble(location['longitude']),
      address: jsonString(location['address'], 'Location provided'),
      createdAt: jsonString(json['createdAt']),
      reporterName: jsonString(reporter['name']),
      reporterUserId: jsonString(reporter['userId']),
      allocations: allocations,
      etaMinutes: parsedEta,
      distanceKm: parsedDist,
      nearestUnit: jsonString(summary['nearestUnit']),
      nearestStation: jsonString(summary['stationName']),
      etaEstimated: summary['isEstimated'] == true,
    );
  }
}
