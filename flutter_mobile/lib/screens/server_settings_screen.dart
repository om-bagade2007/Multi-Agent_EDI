import 'package:flutter/material.dart';

import '../models.dart';
import '../services/api_client.dart';
import '../widgets/marco_branding.dart';

class ServerSettingsScreen extends StatefulWidget {
  const ServerSettingsScreen({
    super.key,
    required this.api,
    required this.onUrlChanged,
    this.session,
    this.onSignedOut,
    this.themeMode = ThemeMode.system,
    this.onThemeModeChanged,
  });

  final AegisApi api;
  final VoidCallback onUrlChanged;
  final CitizenSession? session;
  final VoidCallback? onSignedOut;
  final ThemeMode themeMode;
  final ValueChanged<ThemeMode>? onThemeModeChanged;

  @override
  State<ServerSettingsScreen> createState() => _ServerSettingsScreenState();
}

class _ServerSettingsScreenState extends State<ServerSettingsScreen> {
  final _urlController = TextEditingController();
  bool _loading = true;
  bool _checking = false;
  bool _signingOut = false;
  String? _message;
  bool _connected = false;

  late ThemeMode _selectedThemeMode;

  @override
  void initState() {
    super.initState();
    _selectedThemeMode = widget.themeMode;
    _loadUrl();
  }

  @override
  void didUpdateWidget(covariant ServerSettingsScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.themeMode != widget.themeMode) {
      _selectedThemeMode = widget.themeMode;
    }
  }

  @override
  void dispose() {
    _urlController.dispose();
    super.dispose();
  }

  Future<void> _loadUrl() async {
    try {
      final url = await widget.api.getApiBaseUrl();
      if (!mounted) return;
      _urlController.text = url;
      setState(() {
        _loading = false;
        _message = 'Checking connection to $url…';
      });
      try {
        await widget.api.checkServer();
        if (!mounted) return;
        setState(() {
          _connected = true;
          _message = 'Automatically connected to MARCO Cloud ($url).';
        });
      } catch (_) {
        if (!mounted) return;
        setState(() {
          _connected = false;
          _message = 'Waking up $url (Render free tier may take ~30s)…';
        });
      }
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _message = 'Could not load server address: $error';
      });
    }
  }

  Future<void> _saveAndCheck() async {
    setState(() {
      _checking = true;
      _message = null;
      _connected = false;
    });
    try {
      await widget.api.setApiBaseUrl(_urlController.text);
      widget.onUrlChanged();
      if (!mounted) return;
      setState(() => _message = 'Server address saved. Checking connection…');
      try {
        await widget.api.checkServer();
        if (!mounted) return;
        setState(() {
          _connected = true;
          _message = 'Connected to the MARCO backend.';
        });
      } catch (error) {
        if (!mounted) return;
        setState(
          () => _message = 'Address saved, but connection failed: $error',
        );
      }
    } catch (error) {
      if (!mounted) return;
      setState(() => _message = '$error');
    } finally {
      if (mounted) setState(() => _checking = false);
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
        title: Text(session == null ? 'Settings & Server' : 'Account & Settings'),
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
                        const Chip(label: Text('CITIZEN')),
                      ],
                    ),
                    if (session.user.phone.isNotEmpty) ...[
                      const SizedBox(height: 10),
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
            const SizedBox(height: 20),
          ],
          const Text(
            'Cloud Backend (Auto-Connected)',
            style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800),
          ),
          const SizedBox(height: 8),
          const Text(
            'The app connects automatically to the live Render cloud backend on startup. Use the options below only if switching to a local test server.',
          ),
          const SizedBox(height: 12),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              ActionChip(
                avatar: const Icon(Icons.cloud_done_outlined, size: 16),
                label: const Text('Live Cloud (Render)'),
                onPressed: _loading || _checking
                    ? null
                    : () => setState(
                          () => _urlController.text =
                              'https://aegis-backend-s1fu.onrender.com',
                        ),
              ),
              ActionChip(
                avatar: const Icon(Icons.phone_android, size: 16),
                label: const Text('Emulator (10.0.2.2)'),
                onPressed: _loading || _checking
                    ? null
                    : () => setState(
                          () => _urlController.text = 'http://10.0.2.2:5000',
                        ),
              ),
              ActionChip(
                avatar: const Icon(Icons.usb, size: 16),
                label: const Text('USB (127.0.0.1)'),
                onPressed: _loading || _checking
                    ? null
                    : () => setState(
                          () => _urlController.text = 'http://127.0.0.1:5000',
                        ),
              ),
            ],
          ),
          const SizedBox(height: 16),
          TextField(
            controller: _urlController,
            enabled: !_loading && !_checking,
            keyboardType: TextInputType.url,
            autocorrect: false,
            textInputAction: TextInputAction.done,
            onSubmitted: (_) => _checking ? null : _saveAndCheck(),
            decoration: const InputDecoration(
              labelText: 'Backend URL',
              hintText: 'http://192.168.1.20:5000',
              prefixIcon: Icon(Icons.link),
            ),
          ),
          const SizedBox(height: 12),
          FilledButton.icon(
            onPressed: _loading || _checking ? null : _saveAndCheck,
            icon: _checking
                ? const SizedBox(
                    width: 18,
                    height: 18,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : const Icon(Icons.wifi_tethering),
            label: Text(_checking ? 'Checking…' : 'Save and test connection'),
          ),
          if (_message != null) ...[
            const SizedBox(height: 14),
            Card(
              child: ListTile(
                leading: Icon(
                  _connected ? Icons.check_circle : Icons.info_outline,
                  color: _connected ? Colors.greenAccent : Colors.amber,
                ),
                title: Text(_message!),
              ),
            ),
          ],
          const SizedBox(height: 24),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Using a USB-connected Android phone',
                    style: Theme.of(context).textTheme.titleMedium,
                  ),
                  const SizedBox(height: 8),
                  const Text(
                    'Start the backend on your computer, then run this in another PowerShell window:',
                  ),
                  const SizedBox(height: 8),
                  const SelectableText('adb reverse tcp:5000 tcp:5000'),
                  const SizedBox(height: 8),
                  const Text(
                    'Set the URL above to http://127.0.0.1:5000 and tap “Save and test connection”.',
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 12),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Using the same Wi-Fi network',
                    style: Theme.of(context).textTheme.titleMedium,
                  ),
                  const SizedBox(height: 8),
                  const Text(
                    'Use your computer’s Wi-Fi IPv4 address and port 5000, for example http://192.168.1.20:5000. Do not use 10.0.2.2 on a physical phone; that address is only for the Android emulator. Allow port 5000 through the computer firewall if prompted.',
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
