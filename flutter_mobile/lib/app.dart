import 'package:flutter/material.dart';

import 'screens/hospitals_screen.dart';
import 'screens/incidents_screen.dart';
import 'screens/responder_screen.dart';
import 'screens/server_settings_screen.dart';
import 'screens/sos_screen.dart';
import 'services/api_client.dart';
import 'services/location_service.dart';

class AegisApp extends StatelessWidget {
  const AegisApp({super.key, required this.api, required this.locationService});

  final AegisApi api;
  final LocationService locationService;

  @override
  Widget build(BuildContext context) {
    const background = Color(0xFF090D16);
    return MaterialApp(
      title: 'Aegis Emergency',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        useMaterial3: true,
        brightness: Brightness.dark,
        scaffoldBackgroundColor: background,
        colorScheme: ColorScheme.fromSeed(
          seedColor: const Color(0xFFDC2626),
          brightness: Brightness.dark,
          surface: const Color(0xFF111827),
        ),
        appBarTheme: const AppBarTheme(
          backgroundColor: Color(0xFF0F172A),
          foregroundColor: Colors.white,
          centerTitle: false,
        ),
        cardTheme: CardThemeData(
          color: const Color(0xFF111827),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(16),
            side: const BorderSide(color: Color(0xFF253047)),
          ),
        ),
        inputDecorationTheme: InputDecorationTheme(
          filled: true,
          fillColor: const Color(0xFF111827),
          border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
        ),
      ),
      home: AegisHome(api: api, locationService: locationService),
    );
  }
}

class AegisHome extends StatefulWidget {
  const AegisHome({
    super.key,
    required this.api,
    required this.locationService,
  });

  final AegisApi api;
  final LocationService locationService;

  @override
  State<AegisHome> createState() => _AegisHomeState();
}

class _AegisHomeState extends State<AegisHome> {
  int _selectedIndex = 0;
  int _dataRevision = 0;

  @override
  Widget build(BuildContext context) {
    final pages = [
      SosScreen(api: widget.api, locationService: widget.locationService),
      IncidentsScreen(
        key: ValueKey('incidents-$_dataRevision'),
        api: widget.api,
      ),
      HospitalsScreen(
        key: ValueKey('hospitals-$_dataRevision'),
        api: widget.api,
      ),
      ResponderScreen(
        key: ValueKey('responder-$_dataRevision'),
        api: widget.api,
        locationService: widget.locationService,
      ),
      ServerSettingsScreen(
        api: widget.api,
        onUrlChanged: () => setState(() => _dataRevision++),
      ),
    ];

    return Scaffold(
      body: IndexedStack(index: _selectedIndex, children: pages),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _selectedIndex,
        onDestinationSelected: (index) {
          setState(() => _selectedIndex = index);
        },
        destinations: const [
          NavigationDestination(
            icon: Icon(Icons.sos_outlined),
            selectedIcon: Icon(Icons.sos),
            label: 'SOS',
          ),
          NavigationDestination(
            icon: Icon(Icons.assignment_outlined),
            selectedIcon: Icon(Icons.assignment),
            label: 'Incidents',
          ),
          NavigationDestination(
            icon: Icon(Icons.local_hospital_outlined),
            selectedIcon: Icon(Icons.local_hospital),
            label: 'Hospitals',
          ),
          NavigationDestination(
            icon: Icon(Icons.badge_outlined),
            selectedIcon: Icon(Icons.badge),
            label: 'Responder',
          ),
          NavigationDestination(
            icon: Icon(Icons.dns_outlined),
            selectedIcon: Icon(Icons.dns),
            label: 'Server',
          ),
        ],
      ),
    );
  }
}
