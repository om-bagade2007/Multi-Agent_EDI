import 'package:flutter/material.dart';

import 'app.dart';
import 'services/api_client.dart';
import 'services/location_service.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(
    AegisApp(
      api: ApiClient(baseUrl: ApiClient.defaultRenderBaseUrl),
      locationService: GeolocatorLocationService(),
    ),
  );
}
