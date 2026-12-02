import 'package:flutter/material.dart';

import 'app.dart';
import 'services/api_client.dart';
import 'services/location_service.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  const apiBaseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'https://aegis-backend-s1fu.onrender.com',
  );
  runApp(
    AegisApp(
      api: ApiClient(baseUrl: apiBaseUrl),
      locationService: GeolocatorLocationService(),
    ),
  );
}
