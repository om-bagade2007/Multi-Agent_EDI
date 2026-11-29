import 'package:flutter/material.dart';

import '../services/api_client.dart';

class ServerSettingsScreen extends StatefulWidget {
  const ServerSettingsScreen({
    super.key,
    required this.api,
    required this.onUrlChanged,
  });

  final AegisApi api;
  final VoidCallback onUrlChanged;

  @override
  State<ServerSettingsScreen> createState() => _ServerSettingsScreenState();
}

class _ServerSettingsScreenState extends State<ServerSettingsScreen> {
  final _urlController = TextEditingController();
  bool _loading = true;
  bool _checking = false;
  String? _message;
  bool _connected = false;

  @override
  void initState() {
    super.initState();
    _loadUrl();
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
    } catch (error) {
      if (!mounted) return;
      setState(() => _message = 'Could not load saved server address: $error');
    } finally {
      if (mounted) setState(() => _loading = false);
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
          _message = 'Connected to the Aegis backend.';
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

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      leading: Padding(
        padding: const EdgeInsets.all(8),
        child: Image.asset('assets/aegis-crest.png', fit: BoxFit.contain),
      ),
      title: const Text('Server connection'),
    ),
    body: ListView(
      padding: const EdgeInsets.all(20),
      children: [
        const Text(
          'Connect this app to your Aegis backend',
          style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800),
        ),
        const SizedBox(height: 8),
        const Text(
          'The backend must be running, and the phone must be able to reach the computer hosting it.',
        ),
        const SizedBox(height: 20),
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
