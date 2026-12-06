import 'package:flutter/material.dart';

import '../models.dart';
import '../services/api_client.dart';
import '../widgets/marco_branding.dart';

class ServerSettingsScreen extends StatefulWidget {
  const ServerSettingsScreen({
    super.key,
    required this.api,
    this.session,
    this.onSignedOut,
    this.onSessionUpdated,
    this.themeMode = ThemeMode.system,
    this.onThemeModeChanged,
  });

  final AegisApi api;
  final CitizenSession? session;
  final VoidCallback? onSignedOut;
  final ValueChanged<CitizenSession>? onSessionUpdated;
  final ThemeMode themeMode;
  final ValueChanged<ThemeMode>? onThemeModeChanged;

  @override
  State<ServerSettingsScreen> createState() => _ServerSettingsScreenState();
}

class _ServerSettingsScreenState extends State<ServerSettingsScreen> {
  bool _checking = false;
  bool _refreshingProfile = false;
  bool _signingOut = false;
  bool _connected = false;
  String _statusMessage = 'Checking MARCO Cloud connection...';

  late ThemeMode _selectedThemeMode;

  @override
  void initState() {
    super.initState();
    _selectedThemeMode = widget.themeMode;
    _checkCloudConnection();
  }

  @override
  void didUpdateWidget(covariant ServerSettingsScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.themeMode != widget.themeMode) {
      _selectedThemeMode = widget.themeMode;
    }
  }

  Future<void> _checkCloudConnection() async {
    setState(() {
      _checking = true;
      _statusMessage = 'Checking MARCO Cloud connection...';
    });
    try {
      await widget.api.checkServer();
      if (!mounted) return;
      setState(() {
        _connected = true;
        _statusMessage = 'Connected to MARCO Cloud Backend.';
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _connected = false;
        _statusMessage =
            'Waking MARCO Cloud (Render free tier may take ~30s). Tap retry if needed.';
      });
    } finally {
      if (mounted) setState(() => _checking = false);
    }
  }

  Future<void> _refreshVerificationStatus() async {
    setState(() => _refreshingProfile = true);
    try {
      final updated = await widget.api.refreshCurrentProfile();
      if (updated != null && mounted) {
        widget.onSessionUpdated?.call(updated);
      }
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Could not refresh profile: $error')),
        );
      }
    } finally {
      if (mounted) setState(() => _refreshingProfile = false);
    }
  }

  Future<void> _signOut() async {
    setState(() => _signingOut = true);
    try {
      await widget.api.logoutCitizen();
      if (!mounted) return;
      widget.onSignedOut?.call();
    } finally {
      if (mounted) setState(() => _signingOut = false);
    }
  }

  Widget _buildVerificationBadge(CitizenUser user) {
    switch (user.verificationStatus) {
      case 'VERIFIED':
        return const Chip(
          avatar: Icon(Icons.verified, size: 16, color: Colors.green),
          label: Text('Verified Citizen'),
          visualDensity: VisualDensity.compact,
        );
      case 'REJECTED':
        return const Chip(
          avatar: Icon(Icons.cancel, size: 16, color: Colors.redAccent),
          label: Text('Verification Rejected'),
          visualDensity: VisualDensity.compact,
        );
      default:
        return const Chip(
          avatar: Icon(Icons.hourglass_top, size: 16, color: Colors.amber),
          label: Text('Pending Verification'),
          visualDensity: VisualDensity.compact,
        );
    }
  }

  @override
  Widget build(BuildContext context) {
    final session = widget.session;
    return Scaffold(
      appBar: AppBar(
        leading: Navigator.of(context).canPop()
            ? null
            : const Padding(
                padding: EdgeInsets.all(8),
                child: MarcoBadge(),
              ),
        title: Text(session == null ? 'Theme & Settings' : 'Account & Settings'),
      ),
      body: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      const MarcoLogo(size: 36),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'Appearance & Theme',
                              style: Theme.of(context).textTheme.titleMedium,
                            ),
                            Text(
                              'Follows system by default and switches MARCO light/dark logos.',
                              style: Theme.of(context).textTheme.bodySmall,
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  SegmentedButton<ThemeMode>(
                    segments: const [
                      ButtonSegment<ThemeMode>(
                        value: ThemeMode.system,
                        icon: Icon(Icons.brightness_auto_outlined, size: 16),
                        label: Text('System'),
                      ),
                      ButtonSegment<ThemeMode>(
                        value: ThemeMode.light,
                        icon: Icon(Icons.light_mode_outlined, size: 16),
                        label: Text('Light'),
                      ),
                      ButtonSegment<ThemeMode>(
                        value: ThemeMode.dark,
                        icon: Icon(Icons.dark_mode_outlined, size: 16),
                        label: Text('Dark'),
                      ),
                    ],
                    selected: <ThemeMode>{_selectedThemeMode},
                    onSelectionChanged: (selection) {
                      final nextMode = selection.first;
                      setState(() => _selectedThemeMode = nextMode);
                      widget.onThemeModeChanged?.call(nextMode);
                    },
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 16),
          if (session != null) ...[
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        const CircleAvatar(
                          backgroundColor: Color(0xFF1E3A8A),
                          child: Icon(Icons.person, color: Colors.white),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                session.user.fullName,
                                style: Theme.of(context).textTheme.titleMedium,
                              ),
                              Text(
                                session.user.email,
                                style: Theme.of(context).textTheme.bodySmall,
                              ),
                            ],
                          ),
                        ),
                        IconButton(
                          tooltip: 'Refresh verification status',
                          onPressed: _refreshingProfile
                              ? null
                              : _refreshVerificationStatus,
                          icon: _refreshingProfile
                              ? const SizedBox(
                                  width: 18,
                                  height: 18,
                                  child: CircularProgressIndicator(
                                    strokeWidth: 2,
                                  ),
                                )
                              : const Icon(Icons.refresh),
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    Wrap(
                      spacing: 8,
                      runSpacing: 6,
                      children: [
                        const Chip(
                          label: Text('CITIZEN'),
                          visualDensity: VisualDensity.compact,
                        ),
                        _buildVerificationBadge(session.user),
                      ],
                    ),
                    if (session.user.phone.isNotEmpty) ...[
                      const SizedBox(height: 8),
                      Text('Phone: ${session.user.phone}'),
                    ],
                    const SizedBox(height: 14),
                    SizedBox(
                      width: double.infinity,
                      child: OutlinedButton.icon(
                        onPressed: _signingOut ? null : _signOut,
                        icon: const Icon(Icons.logout),
                        label: Text(
                          _signingOut ? 'Signing out...' : 'Sign out',
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 16),
          ],
          Card(
            child: ListTile(
              leading: _checking
                  ? const SizedBox(
                      width: 22,
                      height: 22,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : Icon(
                      _connected ? Icons.cloud_done : Icons.cloud_sync,
                      color: _connected ? Colors.green : Colors.amber,
                    ),
              title: Text(_statusMessage),
              subtitle: const Text(ApiClient.defaultRenderBaseUrl),
              trailing: IconButton(
                tooltip: 'Check cloud connection',
                onPressed: _checking ? null : _checkCloudConnection,
                icon: const Icon(Icons.refresh),
              ),
            ),
          ),
          const SizedBox(height: 16),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'About MARCO Citizen',
                    style: Theme.of(context).textTheme.titleMedium,
                  ),
                  const SizedBox(height: 6),
                  const Text(
                    'MARCO connects directly to the cloud emergency gateway (Render + Neon PostgreSQL) to deliver real-time SOS alerts, multi-agent dispatch updates, and citizen account verification.',
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
