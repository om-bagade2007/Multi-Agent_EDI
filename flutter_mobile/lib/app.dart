import 'dart:async' show unawaited;

import 'package:flutter/material.dart';

import 'models.dart';
import 'screens/incidents_screen.dart';
import 'screens/login_screen.dart';
import 'screens/server_settings_screen.dart';
import 'screens/sos_screen.dart';
import 'services/api_client.dart';
import 'services/location_service.dart';

class AegisApp extends StatefulWidget {
  const AegisApp({super.key, required this.api, required this.locationService});

  final AegisApi api;
  final LocationService locationService;

  @override
  State<AegisApp> createState() => _AegisAppState();
}

class _AegisAppState extends State<AegisApp> {
  CitizenSession? _session;
  bool _restoringSession = true;

  @override
  void initState() {
    super.initState();
    // Automatically warm up Render cloud connection on startup without manual steps.
    unawaited(widget.api.checkServer().catchError((_) {}));
    _restoreSession();
  }

  Future<void> _restoreSession() async {
    try {
      final saved = await widget.api.restoreCitizenSession();
      if (!mounted) return;
      setState(() {
        _session = saved;
        _restoringSession = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() => _restoringSession = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    const background = Color(0xFF090D16);
    final Widget homeScreen;
    if (_restoringSession) {
      homeScreen = const Scaffold(
        body: Center(child: CircularProgressIndicator()),
      );
    } else if (_session == null) {
      homeScreen = CitizenLoginScreen(
        api: widget.api,
        onLoggedIn: (session) => setState(() => _session = session),
      );
    } else {
      homeScreen = AegisHome(
        api: widget.api,
        locationService: widget.locationService,
        session: _session!,
        onSignedOut: () => setState(() => _session = null),
      );
    }

    return MaterialApp(
      title: 'Aegis Citizen',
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
      home: homeScreen,
    );
  }
}

class AegisHome extends StatefulWidget {
  const AegisHome({
    super.key,
    required this.api,
    required this.locationService,
    required this.session,
    required this.onSignedOut,
  });

  final AegisApi api;
  final LocationService locationService;
  final CitizenSession session;
  final VoidCallback onSignedOut;

  @override
  State<AegisHome> createState() => _AegisHomeState();
}

class _AegisHomeState extends State<AegisHome> {
  int _selectedIndex = 0;
  int _dataRevision = 0;

  @override
  Widget build(BuildContext context) {
    final pages = [
      SosScreen(
        api: widget.api,
        locationService: widget.locationService,
        session: widget.session,
        onComplaintSubmitted: () => setState(() => _dataRevision++),
      ),
      IncidentsScreen(
        key: ValueKey('complaints-$_dataRevision'),
        api: widget.api,
      ),
      ServerSettingsScreen(
        api: widget.api,
        session: widget.session,
        onUrlChanged: () => setState(() => _dataRevision++),
        onSignedOut: widget.onSignedOut,
      ),
    ];

    return Scaffold(
      body: IndexedStack(index: _selectedIndex, children: pages),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _selectedIndex,
        onDestinationSelected: (index) {
          setState(() {
            _selectedIndex = index;
            if (index == 1) {
              _dataRevision++;
            }
          });
        },
        destinations: const [
          NavigationDestination(
            icon: Icon(Icons.report_problem_outlined),
            selectedIcon: Icon(Icons.report_problem),
            label: 'Complain',
          ),
          NavigationDestination(
            icon: Icon(Icons.assignment_outlined),
            selectedIcon: Icon(Icons.assignment),
            label: 'My Complaints',
          ),
          NavigationDestination(
            icon: Icon(Icons.person_outline),
            selectedIcon: Icon(Icons.person),
            label: 'Account',
          ),
        ],
      ),
    );
  }
}
