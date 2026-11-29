import 'package:flutter/material.dart';

import 'app.dart';
import 'services/api_client.dart';
import 'services/location_service.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  const apiBaseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'http://10.0.2.2:5000',
  );
  runApp(
    AegisApp(
      api: ApiClient(baseUrl: apiBaseUrl),
      locationService: GeolocatorLocationService(),
    ),
  );
}
