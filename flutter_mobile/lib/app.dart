import 'dart:async';

import 'package:flutter/material.dart';

import 'models.dart';
import 'screens/incidents_screen.dart';
import 'screens/login_screen.dart';
import 'screens/server_settings_screen.dart';
import 'screens/sos_screen.dart';
import 'services/api_client.dart';
import 'services/location_service.dart';

ThemeMode themeModeFromString(String value) {
  switch (value) {
    case 'light':
      return ThemeMode.light;
    case 'dark':
      return ThemeMode.dark;
    default:
      return ThemeMode.system;
  }
}

String themeModeToString(ThemeMode mode) {
  switch (mode) {
    case ThemeMode.light:
      return 'light';
    case ThemeMode.dark:
      return 'dark';
    case ThemeMode.system:
      return 'system';
  }
}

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
  ThemeMode _themeMode = ThemeMode.system;

  @override
  void initState() {
    super.initState();
    _restoreInitialState();
  }

  Future<void> _restoreInitialState() async {
    try {
      final results = await Future.wait<Object?>([
        widget.api.restoreCitizenSession(),
        widget.api.getThemePreference(),
      ]);
      if (!mounted) return;
      setState(() {
        _session = results[0] as CitizenSession?;
        _themeMode = themeModeFromString(results[1] as String? ?? 'system');
        _restoringSession = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() => _restoringSession = false);
    }
  }

  void _updateThemeMode(ThemeMode mode) {
    setState(() => _themeMode = mode);
    unawaited(widget.api.setThemePreference(themeModeToString(mode)));
  }

  @override
  Widget build(BuildContext context) {
    final Widget homeScreen;
    if (_restoringSession) {
      homeScreen = const Scaffold(
        body: Center(child: CircularProgressIndicator()),
      );
    } else if (_session == null) {
      homeScreen = CitizenLoginScreen(
        api: widget.api,
        themeMode: _themeMode,
        onThemeModeChanged: _updateThemeMode,
        onLoggedIn: (session) => setState(() => _session = session),
      );
    } else {
      homeScreen = AegisHome(
        api: widget.api,
        locationService: widget.locationService,
        session: _session!,
        themeMode: _themeMode,
        onThemeModeChanged: _updateThemeMode,
        onSessionUpdated: (updated) => setState(() => _session = updated),
        onSignedOut: () => setState(() => _session = null),
      );
    }

    return MaterialApp(
      title: 'MARCO Citizen',
      debugShowCheckedModeBanner: false,
      themeMode: _themeMode,
      theme: ThemeData(
        useMaterial3: true,
        brightness: Brightness.light,
        scaffoldBackgroundColor: const Color(0xFFF8FAFC),
        colorScheme: ColorScheme.fromSeed(
          seedColor: const Color(0xFFDC2626),
          brightness: Brightness.light,
          surface: Colors.white,
        ),
        appBarTheme: const AppBarTheme(
          backgroundColor: Colors.white,
          foregroundColor: Color(0xFF0F172A),
          elevation: 0,
          scrolledUnderElevation: 1,
          centerTitle: false,
        ),
        cardTheme: CardThemeData(
          color: Colors.white,
          elevation: 0,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(16),
            side: const BorderSide(color: Color(0xFFE2E8F0)),
          ),
        ),
        inputDecorationTheme: InputDecorationTheme(
          filled: true,
          fillColor: Colors.white,
          border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
        ),
      ),
      darkTheme: ThemeData(
        useMaterial3: true,
        brightness: Brightness.dark,
        scaffoldBackgroundColor: const Color(0xFF090D16),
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
    this.onSessionUpdated,
    this.themeMode = ThemeMode.system,
    this.onThemeModeChanged,
  });

  final AegisApi api;
  final LocationService locationService;
  final CitizenSession session;
  final VoidCallback onSignedOut;
  final ValueChanged<CitizenSession>? onSessionUpdated;
  final ThemeMode themeMode;
  final ValueChanged<ThemeMode>? onThemeModeChanged;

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
        themeMode: widget.themeMode,
        onThemeModeChanged: widget.onThemeModeChanged,
        onSessionUpdated: widget.onSessionUpdated,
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
            icon: Icon(Icons.settings_outlined),
            selectedIcon: Icon(Icons.settings),
            label: 'Account',
          ),
        ],
      ),
    );
  }
}
