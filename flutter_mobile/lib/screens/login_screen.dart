import 'dart:async';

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

enum _AuthMode { signIn, register }

class _CitizenLoginScreenState extends State<CitizenLoginScreen> {
  final _nameController = TextEditingController();
  final _emailController = TextEditingController();
  final _phoneController = TextEditingController();
  final _passwordController = TextEditingController();
  final _confirmPasswordController = TextEditingController();

  _AuthMode _authMode = _AuthMode.signIn;
  bool _obscurePassword = true;
  bool _loading = false;
  String? _error;

  bool _checkingCloud = true;
  bool _cloudOnline = false;

  @override
  void initState() {
    super.initState();
    final sample = sampleCitizenAccounts.first;
    _emailController.text = sample.email;
    _passwordController.text = sample.password;
    _phoneController.text = '+91-';
    unawaited(_warmUpCloud());
  }

  @override
  void dispose() {
    _nameController.dispose();
    _emailController.dispose();
    _phoneController.dispose();
    _passwordController.dispose();
    _confirmPasswordController.dispose();
    super.dispose();
  }

  Future<void> _warmUpCloud() async {
    if (mounted) {
      setState(() => _checkingCloud = true);
    }
    try {
      await widget.api.checkServer();
      if (!mounted) return;
      setState(() {
        _checkingCloud = false;
        _cloudOnline = true;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _checkingCloud = false;
        _cloudOnline = false;
      });
    }
  }

  void _switchAuthMode(_AuthMode mode) {
    if (_authMode == mode) return;
    setState(() {
      _authMode = mode;
      _error = null;
      if (mode == _AuthMode.register) {
        if (_emailController.text == sampleCitizenAccounts.first.email) {
          _emailController.clear();
          _passwordController.clear();
        }
      } else {
        final sample = sampleCitizenAccounts.first;
        if (_emailController.text.isEmpty) {
          _emailController.text = sample.email;
          _passwordController.text = sample.password;
        }
      }
    });
  }

  void _fillSampleAccount(SampleCitizenAccount account) {
    setState(() {
      _authMode = _AuthMode.signIn;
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

  Future<void> _register() async {
    final fullName = _nameController.text.trim();
    final email = _emailController.text.trim();
    final phone = _phoneController.text.trim();
    final password = _passwordController.text;
    final confirmPassword = _confirmPasswordController.text;

    if (fullName.length < 2) {
      setState(() => _error = 'Enter your full name (at least 2 characters).');
      return;
    }
    if (!email.contains('@')) {
      setState(() => _error = 'Enter a valid email address.');
      return;
    }
    if (phone.length < 7) {
      setState(() => _error = 'Enter a valid phone number.');
      return;
    }
    if (password.length < 8) {
      setState(() => _error = 'Password must be at least 8 characters long.');
      return;
    }
    if (password != confirmPassword) {
      setState(() => _error = 'Passwords do not match.');
      return;
    }

    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final session = await widget.api.registerCitizen(
        fullName: fullName,
        email: email,
        phone: phone,
        password: password,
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

  Future<void> _openSettings() async {
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => ServerSettingsScreen(
          api: widget.api,
          themeMode: widget.themeMode,
          onThemeModeChanged: widget.onThemeModeChanged,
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
    final isRegister = _authMode == _AuthMode.register;

    return Scaffold(
      appBar: AppBar(
        leading: const Padding(
          padding: EdgeInsets.all(8),
          child: MarcoBadge(),
        ),
        title: const Text('MARCO Citizen Portal'),
        actions: [
          IconButton(
            tooltip: 'Theme & Settings',
            onPressed: _loading ? null : _openSettings,
            icon: const Icon(Icons.settings_outlined),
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
          const SizedBox(height: 10),
          Center(
            child: ActionChip(
              avatar: _checkingCloud
                  ? const SizedBox(
                      width: 14,
                      height: 14,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : Icon(
                      _cloudOnline ? Icons.cloud_done_outlined : Icons.sync,
                      size: 16,
                      color: _cloudOnline ? Colors.green : Colors.orange,
                    ),
              label: Text(
                _checkingCloud
                    ? 'Connecting to MARCO Cloud...'
                    : _cloudOnline
                        ? 'MARCO Cloud Connected'
                        : 'Waking MARCO Cloud — Tap to retry',
                style: const TextStyle(fontSize: 12),
              ),
              onPressed: _checkingCloud ? null : _warmUpCloud,
            ),
          ),
          const SizedBox(height: 14),
          SegmentedButton<_AuthMode>(
            segments: const [
              ButtonSegment<_AuthMode>(
                value: _AuthMode.signIn,
                icon: Icon(Icons.login, size: 16),
                label: Text('Sign In'),
              ),
              ButtonSegment<_AuthMode>(
                value: _AuthMode.register,
                icon: Icon(Icons.person_add_alt_1, size: 16),
                label: Text('Register'),
              ),
            ],
            selected: <_AuthMode>{_authMode},
            onSelectionChanged: _loading
                ? null
                : (selection) => _switchAuthMode(selection.first),
          ),
          const SizedBox(height: 16),
          Text(
            isRegister ? 'Create Citizen Account' : 'Citizen Sign In',
            textAlign: TextAlign.center,
            style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w700),
          ),
          const SizedBox(height: 6),
          Text(
            isRegister
                ? 'Register your MARCO citizen profile to report emergencies immediately. Admins review and verify registered citizens.'
                : 'Sign in to file emergency complaints and track live response dispatch.',
            textAlign: TextAlign.center,
            style: TextStyle(
              color: Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.72),
            ),
          ),
          const SizedBox(height: 18),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  if (isRegister) ...[
                    TextField(
                      controller: _nameController,
                      enabled: !_loading,
                      textCapitalization: TextCapitalization.words,
                      textInputAction: TextInputAction.next,
                      decoration: const InputDecoration(
                        labelText: 'Full Name',
                        prefixIcon: Icon(Icons.person_outline),
                      ),
                    ),
                    const SizedBox(height: 12),
                  ],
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
                  if (isRegister) ...[
                    const SizedBox(height: 12),
                    TextField(
                      controller: _phoneController,
                      enabled: !_loading,
                      keyboardType: TextInputType.phone,
                      textInputAction: TextInputAction.next,
                      decoration: const InputDecoration(
                        labelText: 'Phone Number',
                        prefixIcon: Icon(Icons.phone_outlined),
                      ),
                    ),
                  ],
                  const SizedBox(height: 12),
                  TextField(
                    controller: _passwordController,
                    enabled: !_loading,
                    obscureText: _obscurePassword,
                    textInputAction: isRegister ? TextInputAction.next : TextInputAction.done,
                    onSubmitted: (_) => _loading
                        ? null
                        : isRegister
                            ? null
                            : _signIn(),
                    decoration: InputDecoration(
                      labelText: isRegister ? 'Password (min 8 chars)' : 'Password',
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
                  if (isRegister) ...[
                    const SizedBox(height: 12),
                    TextField(
                      controller: _confirmPasswordController,
                      enabled: !_loading,
                      obscureText: _obscurePassword,
                      textInputAction: TextInputAction.done,
                      onSubmitted: (_) => _loading ? null : _register(),
                      decoration: const InputDecoration(
                        labelText: 'Confirm Password',
                        prefixIcon: Icon(Icons.lock_reset_outlined),
                      ),
                    ),
                  ],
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
                      onPressed: _loading
                          ? null
                          : () => isRegister ? _register() : _signIn(),
                      icon: _loading
                          ? const SizedBox(
                              width: 18,
                              height: 18,
                              child: CircularProgressIndicator(strokeWidth: 2),
                            )
                          : Icon(isRegister ? Icons.person_add : Icons.login),
                      label: Text(
                        _loading
                            ? (isRegister ? 'Creating account...' : 'Signing in...')
                            : (isRegister
                                ? 'Create Citizen Account'
                                : 'Sign In as Citizen'),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
          if (!isRegister) ...[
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
          ],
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
