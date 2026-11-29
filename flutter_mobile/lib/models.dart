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
    this.allocations = const [],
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
  final List<JsonMap> allocations;

  factory Incident.fromJson(JsonMap json) {
    final location = asJsonMap(json['location']);
    final rawAllocations = json['allocations'];
    return Incident(
      id: jsonString(json['id']),
      trackingNumber: jsonString(json['trackingNumber'], 'INCIDENT'),
      type: jsonString(json['type'], 'OTHER'),
      title: jsonString(json['title'], 'Emergency report'),
      description: jsonString(json['description']),
      status: jsonString(json['status'], 'REPORTED'),
      severity: jsonInt(json['severity'], 1),
      latitude: jsonDouble(location['latitude']),
      longitude: jsonDouble(location['longitude']),
      address: jsonString(location['address'], 'Location provided'),
      createdAt: jsonString(json['createdAt']),
      allocations: rawAllocations is List
          ? rawAllocations.map((item) => asJsonMap(item)).toList()
          : const [],
    );
  }
}

class Hospital {
  const Hospital({
    required this.id,
    required this.name,
    required this.address,
    required this.availableBeds,
    required this.totalBeds,
    required this.icuAvailableBeds,
    required this.emergencyAvailableBeds,
    required this.traumaLevel,
    required this.contactPhone,
  });

  final String id;
  final String name;
  final String address;
  final int availableBeds;
  final int totalBeds;
  final int icuAvailableBeds;
  final int emergencyAvailableBeds;
  final int traumaLevel;
  final String contactPhone;

  factory Hospital.fromJson(JsonMap json) => Hospital(
    id: jsonString(json['id']),
    name: jsonString(json['name'], 'Hospital'),
    address: jsonString(json['address']),
    availableBeds: jsonInt(json['availableBeds']),
    totalBeds: jsonInt(json['totalBeds']),
    icuAvailableBeds: jsonInt(json['icuAvailableBeds']),
    emergencyAvailableBeds: jsonInt(json['emergencyAvailableBeds']),
    traumaLevel: jsonInt(json['traumaLevel']),
    contactPhone: jsonString(json['contactPhone']),
  );
}

class ResponderSession {
  const ResponderSession({
    required this.unitId,
    required this.callSign,
    required this.role,
    required this.token,
  });

  final String unitId;
  final String callSign;
  final String role;
  final String token;

  factory ResponderSession.fromJson(JsonMap json) => ResponderSession(
    unitId: jsonString(json['unitId']),
    callSign: jsonString(json['callSign'], jsonString(json['unitId'])),
    role: jsonString(json['role'], 'RESPONDER'),
    token: jsonString(json['token']),
  );
}
