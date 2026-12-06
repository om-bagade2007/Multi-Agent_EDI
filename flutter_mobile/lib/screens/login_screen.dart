import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../models.dart';
import '../sample_data.dart';
import '../services/api_client.dart';
import '../widgets/marco_branding.dart';
import 'server_settings_screen.dart';

class CitizenLoginScreen extends StatefulWidget {
  const CitizenLoginScreen({
    super.key,
    required this.api,
    required this.onLoggedIn,
    this.themeMode = ThemeMode.system,
    this.onThemeModeChanged,
  });

  final AegisApi api;
  final ValueChanged<CitizenSession> onLoggedIn;
  final ThemeMode themeMode;
  final ValueChanged<ThemeMode>? onThemeModeChanged;

  @override
  State<CitizenLoginScreen> createState() => _CitizenLoginScreenState();
}

class _CitizenLoginScreenState extends State<CitizenLoginScreen> {
  final _emailController = TextEditingController();
  final _passwordController = TextEditingController();
  bool _obscurePassword = true;
  bool _loading = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    final sample = sampleCitizenAccounts.first;
    _emailController.text = sample.email;
    _passwordController.text = sample.password;
  }

  @override
  void dispose() {
    _emailController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  void _fillSampleAccount(SampleCitizenAccount account) {
    setState(() {
      _emailController.text = account.email;
      _passwordController.text = account.password;
      _error = null;
    });
  }

  Future<void> _signIn([SampleCitizenAccount? sample]) async {
    if (sample != null) {
      _fillSampleAccount(sample);
    }
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final session = await widget.api.loginCitizen(
        _emailController.text,
        _passwordController.text,
      );
      if (!mounted) return;
      widget.onLoggedIn(session);
    } catch (error) {
      if (!mounted) return;
      setState(() => _error = '$error');
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _openServerSettings() async {
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => ServerSettingsScreen(
          api: widget.api,
          themeMode: widget.themeMode,
          onThemeModeChanged: widget.onThemeModeChanged,
          onUrlChanged: () {},
        ),
      ),
    );
  }

  Future<void> _callEmergency() async {
    final launched = await launchUrl(
      Uri(scheme: 'tel', path: '112'),
      mode: LaunchMode.externalApplication,
    );
    if (!launched && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Could not open the phone dialer.')),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final sample = sampleCitizenAccounts.first;
    return Scaffold(
      appBar: AppBar(
        leading: const Padding(
          padding: EdgeInsets.all(8),
          child: MarcoBadge(),
        ),
        title: const Text('MARCO Citizen Portal'),
        actions: [
          TextButton.icon(
            onPressed: _loading ? null : _openServerSettings,
            icon: const Icon(Icons.tune_outlined),
            label: const Text('Server'),
          ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          const Center(child: MarcoLogo(size: 84)),
          const SizedBox(height: 12),
          const Text(
            'MARCO Citizen',
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800),
          ),
          const SizedBox(height: 4),
          Text(
            'Multi-Agent Response & Crisis Operations',
            textAlign: TextAlign.center,
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w600,
              color: Theme.of(context).colorScheme.primary,
            ),
          ),
          const SizedBox(height: 12),
          const Text(
            'Citizen Sign In',
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: 20, fontWeight: FontWeight.w700),
          ),
          const SizedBox(height: 6),
          Text(
            'Sign in to file emergency complaints and track live response dispatch.',
            textAlign: TextAlign.center,
            style: TextStyle(
              color: Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.72),
            ),
          ),
          const SizedBox(height: 20),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  TextField(
                    controller: _emailController,
                    enabled: !_loading,
                    keyboardType: TextInputType.emailAddress,
                    autocorrect: false,
                    textInputAction: TextInputAction.next,
                    decoration: const InputDecoration(
                      labelText: 'Citizen Email',
                      prefixIcon: Icon(Icons.email_outlined),
                    ),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: _passwordController,
                    enabled: !_loading,
                    obscureText: _obscurePassword,
                    textInputAction: TextInputAction.done,
                    onSubmitted: (_) => _loading ? null : _signIn(),
                    decoration: InputDecoration(
                      labelText: 'Password',
                      prefixIcon: const Icon(Icons.lock_outline),
                      suffixIcon: IconButton(
                        tooltip: _obscurePassword
                            ? 'Show password'
                            : 'Hide password',
                        onPressed: () => setState(
                          () => _obscurePassword = !_obscurePassword,
                        ),
                        icon: Icon(
                          _obscurePassword
                              ? Icons.visibility_outlined
                              : Icons.visibility_off_outlined,
                        ),
                      ),
                    ),
                  ),
                  if (_error != null) ...[
                    const SizedBox(height: 12),
                    Text(
                      _error!,
                      style: const TextStyle(color: Colors.redAccent),
                    ),
                  ],
                  const SizedBox(height: 16),
                  SizedBox(
                    height: 48,
                    child: FilledButton.icon(
                      onPressed: _loading ? null : () => _signIn(),
                      icon: _loading
                          ? const SizedBox(
                              width: 18,
                              height: 18,
                              child: CircularProgressIndicator(strokeWidth: 2),
                            )
                          : const Icon(Icons.login),
                      label: Text(
                        _loading ? 'Signing in...' : 'Sign In as Citizen',
                      ),
                    ),
                  ),
                ],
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
                  Row(
                    children: [
                      const Icon(
                        Icons.badge_outlined,
                        color: Colors.lightBlueAccent,
                      ),
                      const SizedBox(width: 8),
                      Text(
                        'Sample Citizen Credentials',
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  Text('Name: ${sample.fullName}'),
                  Text('Email: ${sample.email}'),
                  Text('Password: ${sample.password}'),
                  Text('Phone: ${sample.phone}'),
                  const SizedBox(height: 12),
                  Wrap(
                    spacing: 10,
                    runSpacing: 8,
                    children: [
                      OutlinedButton.icon(
                        onPressed: _loading
                            ? null
                            : () => _fillSampleAccount(sample),
                        icon: const Icon(Icons.edit_note),
                        label: const Text('Fill Sample Data'),
                      ),
                      FilledButton.tonalIcon(
                        onPressed: _loading ? null : () => _signIn(sample),
                        icon: const Icon(Icons.flash_on),
                        label: const Text('Demo Sign In'),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 12),
          OutlinedButton.icon(
            onPressed: _callEmergency,
            icon: const Icon(Icons.phone_in_talk, color: Colors.redAccent),
            label: const Text('Emergency Call 112 (No Login Needed)'),
          ),
        ],
      ),
    );
  }
}
