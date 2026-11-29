import 'package:flutter/material.dart';

import '../models.dart';
import '../services/api_client.dart';
import '../services/location_service.dart';

class ResponderScreen extends StatefulWidget {
  const ResponderScreen({
    super.key,
    required this.api,
    required this.locationService,
  });

  final AegisApi api;
  final LocationService locationService;

  @override
  State<ResponderScreen> createState() => _ResponderScreenState();
}

class _ResponderScreenState extends State<ResponderScreen> {
  final _identifierController = TextEditingController();
  final _passwordController = TextEditingController();
  ResponderSession? _session;
  JsonMap? _assignment;
  bool _loading = false;
  String? _error;

  @override
  void dispose() {
    _identifierController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  Future<void> _login() async {
    if (_identifierController.text.trim().isEmpty ||
        _passwordController.text.isEmpty) {
      setState(() => _error = 'Enter your responder ID and password.');
      return;
    }
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final session = await widget.api.loginResponder(
        _identifierController.text,
        _passwordController.text,
      );
      if (!mounted) return;
      setState(() => _session = session);
      await _loadAssignment();
    } catch (error) {
      if (mounted) setState(() => _error = '$error');
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _loadAssignment() async {
    final session = _session;
    if (session == null) return;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final assignment = await widget.api.getResponderAssignment(
        session.unitId,
      );
      if (mounted) setState(() => _assignment = assignment);
    } catch (error) {
      if (mounted) setState(() => _error = '$error');
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _updateStatus(String status) async {
    final assignment = _assignment;
    if (assignment == null) return;
    final allocationId = jsonString(assignment['allocationId']);
    if (allocationId.isEmpty) {
      setState(
        () => _error = 'The assignment did not include an allocation ID.',
      );
      return;
    }

    setState(() {
      _loading = true;
      _error = null;
    });
    LocationPoint? location;
    if (status == 'EN_ROUTE' || status == 'ON_SCENE') {
      try {
        location = await widget.locationService.currentPosition();
      } catch (error) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text('Updating status without GPS: $error')),
          );
        }
      }
    }

    try {
      await widget.api.updateAssignmentStatus(allocationId, status, location);
      if (status == 'COMPLETED' || status == 'DECLINED') {
        setState(() => _assignment = null);
      } else {
        await _loadAssignment();
      }
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Assignment updated to $status.')),
        );
      }
    } catch (error) {
      if (mounted) setState(() => _error = '$error');
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _logout() async {
    await widget.api.logoutResponder();
    if (!mounted) return;
    setState(() {
      _session = null;
      _assignment = null;
      _error = null;
    });
  }

  @override
  Widget build(BuildContext context) {
    final session = _session;
    return Scaffold(
      appBar: AppBar(
        leading: Padding(
          padding: const EdgeInsets.all(8),
          child: Image.asset('assets/aegis-crest.png', fit: BoxFit.contain),
        ),
        title: const Text('Responder portal'),
        actions: [
          if (session != null)
            IconButton(
              tooltip: 'Refresh assignment',
              onPressed: _loading ? null : _loadAssignment,
              icon: const Icon(Icons.refresh),
            ),
        ],
      ),
      body: session == null
          ? _buildLogin(context)
          : _buildDashboard(context, session),
    );
  }

  Widget _buildLogin(BuildContext context) => ListView(
    padding: const EdgeInsets.all(20),
    children: [
      const Icon(Icons.badge_outlined, size: 54, color: Colors.redAccent),
      const SizedBox(height: 10),
      Text(
        'Responder sign in',
        style: Theme.of(context).textTheme.headlineSmall,
        textAlign: TextAlign.center,
      ),
      const SizedBox(height: 8),
      const Text(
        'Use the credentials issued by your emergency response organization.',
        textAlign: TextAlign.center,
      ),
      const SizedBox(height: 24),
      TextField(
        controller: _identifierController,
        autocorrect: false,
        textInputAction: TextInputAction.next,
        decoration: const InputDecoration(
          labelText: 'Call sign or email',
          hintText: 'Responder ID',
        ),
      ),
      const SizedBox(height: 12),
      TextField(
        controller: _passwordController,
        obscureText: true,
        onSubmitted: (_) => _login(),
        decoration: const InputDecoration(labelText: 'Password'),
      ),
      if (_error != null) ...[
        const SizedBox(height: 12),
        Text(_error!, style: const TextStyle(color: Colors.redAccent)),
      ],
      const SizedBox(height: 18),
      FilledButton(
        onPressed: _loading ? null : _login,
        child: _loading
            ? const SizedBox(
                width: 20,
                height: 20,
                child: CircularProgressIndicator(strokeWidth: 2),
              )
            : const Text('Sign in'),
      ),
      const SizedBox(height: 12),
      Text(
        'Responder access uses the existing backend login endpoint. Its '
        'credential and role checks need hardening before production use.',
        style: Theme.of(context).textTheme.bodySmall,
        textAlign: TextAlign.center,
      ),
    ],
  );

  Widget _buildDashboard(BuildContext context, ResponderSession session) {
    final assignment = _assignment;
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Card(
          child: ListTile(
            leading: const CircleAvatar(child: Icon(Icons.person)),
            title: Text(session.callSign),
            subtitle: Text('${session.role} · ${session.unitId}'),
            trailing: TextButton(
              onPressed: _loading ? null : _logout,
              child: const Text('Log out'),
            ),
          ),
        ),
        if (_error != null) ...[
          const SizedBox(height: 8),
          Text(_error!, style: const TextStyle(color: Colors.redAccent)),
        ],
        const SizedBox(height: 12),
        if (_loading && assignment == null)
          const Center(child: CircularProgressIndicator())
        else if (assignment == null)
          Card(
            child: Padding(
              padding: const EdgeInsets.all(18),
              child: Column(
                children: [
                  const Icon(Icons.wifi_tethering, size: 36),
                  const SizedBox(height: 8),
                  const Text('No active assignment'),
                  const SizedBox(height: 12),
                  OutlinedButton.icon(
                    onPressed: _loading ? null : _loadAssignment,
                    icon: const Icon(Icons.refresh),
                    label: const Text('Check dispatch queue'),
                  ),
                ],
              ),
            ),
          )
        else
          _assignmentCard(context, assignment),
      ],
    );
  }

  Widget _assignmentCard(BuildContext context, JsonMap assignment) {
    final status = jsonString(assignment['status'], 'DISPATCHED');
    final nextStatus = switch (status) {
      'DISPATCHED' => 'ACCEPTED',
      'ACCEPTED' => 'EN_ROUTE',
      'EN_ROUTE' => 'ON_SCENE',
      'ON_SCENE' => 'COMPLETED',
      _ => null,
    };
    final location = asJsonMap(assignment['sceneLocation']);
    final route = assignment['routeWaypoints'];
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(18),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              jsonString(assignment['trackingNumber'], 'Active assignment'),
              style: Theme.of(context).textTheme.titleLarge,
            ),
            const SizedBox(height: 6),
            Text(
              '${jsonString(assignment['incidentType'])} · '
              'Severity ${jsonInt(assignment['severity'])}/5',
            ),
            const Divider(height: 24),
            Text(
              jsonString(assignment['title'], 'Emergency response'),
              style: Theme.of(context).textTheme.titleMedium,
            ),
            const SizedBox(height: 6),
            Text(jsonString(assignment['description'])),
            const SizedBox(height: 16),
            const Text('Scene location'),
            Text(jsonString(location['address'], 'Address unavailable')),
            Text(
              '${jsonDouble(location['latitude']).toStringAsFixed(5)}, '
              '${jsonDouble(location['longitude']).toStringAsFixed(5)}',
            ),
            if (route is List && route.isNotEmpty) ...[
              const SizedBox(height: 16),
              const Text('Route waypoints'),
              for (final (index, item) in route.indexed)
                Text(
                  '${index + 1}. '
                  '${jsonDouble(asJsonMap(item)['lat']).toStringAsFixed(5)}, '
                  '${jsonDouble(asJsonMap(item)['lng']).toStringAsFixed(5)}',
                ),
            ],
            const SizedBox(height: 16),
            Text('Current status: $status'),
            if (nextStatus != null) ...[
              const SizedBox(height: 10),
              SizedBox(
                width: double.infinity,
                child: FilledButton(
                  onPressed: _loading ? null : () => _updateStatus(nextStatus),
                  child: Text('Mark $nextStatus'),
                ),
              ),
            ],
            if (status == 'DISPATCHED') ...[
              const SizedBox(height: 8),
              SizedBox(
                width: double.infinity,
                child: OutlinedButton(
                  onPressed: _loading ? null : () => _updateStatus('DECLINED'),
                  child: const Text('Decline assignment'),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
