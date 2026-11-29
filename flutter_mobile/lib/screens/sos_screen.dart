import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../models.dart';
import '../services/api_client.dart';
import '../services/location_service.dart';
import 'incidents_screen.dart';

class SosScreen extends StatefulWidget {
  const SosScreen({
    super.key,
    required this.api,
    required this.locationService,
  });

  final AegisApi api;
  final LocationService locationService;

  @override
  State<SosScreen> createState() => _SosScreenState();
}

class _SosScreenState extends State<SosScreen> {
  final _descriptionController = TextEditingController();
  final _nameController = TextEditingController();
  final _phoneController = TextEditingController();
  String _type = 'MEDICAL_EMERGENCY';
  int _severity = 5;
  LocationPoint? _location;
  bool _loadingLocation = false;
  bool _submitting = false;

  @override
  void dispose() {
    _descriptionController.dispose();
    _nameController.dispose();
    _phoneController.dispose();
    super.dispose();
  }

  Future<void> _getLocation() async {
    setState(() => _loadingLocation = true);
    try {
      final location = await widget.locationService.currentPosition();
      if (!mounted) return;
      setState(() => _location = location);
      _showMessage('Current location acquired.');
    } catch (error) {
      if (mounted) _showMessage('$error');
    } finally {
      if (mounted) setState(() => _loadingLocation = false);
    }
  }

  Future<void> _confirmSos() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Send emergency SOS?'),
        content: const Text(
          'This sends an emergency report to the Aegis response system. '
          'Use this only for a real emergency.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: Colors.red),
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Send SOS'),
          ),
        ],
      ),
    );
    if (confirmed == true) await _submitIncident(isSos: true);
  }

  Future<void> _submitIncident({bool isSos = false}) async {
    final description = _descriptionController.text.trim();
    if (!isSos && description.length < 5) {
      _showMessage('Add at least five characters describing the emergency.');
      return;
    }

    setState(() => _submitting = true);
    try {
      var location = _location;
      location ??= await widget.locationService.currentPosition();
      if (!mounted) return;
      setState(() => _location = location);

      final incident = await widget.api.submitIncident(
        type: _type,
        description: isSos && description.isEmpty
            ? 'Emergency SOS requested from the Aegis mobile app.'
            : description,
        severity: _severity,
        location: location,
        reporterName: _nameController.text,
        reporterPhone: _phoneController.text,
      );
      if (!mounted) return;

      _showMessage('Report received: ${incident.trackingNumber}');
      await Navigator.of(context).push(
        MaterialPageRoute<void>(
          builder: (_) =>
              IncidentDetailScreen(api: widget.api, incidentId: incident.id),
        ),
      );
    } catch (error) {
      if (mounted) {
        _showMessage('Report was not confirmed by the server: $error');
      }
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  Future<void> _openDialer() async {
    final launched = await launchUrl(
      Uri(scheme: 'tel', path: '112'),
      mode: LaunchMode.externalApplication,
    );
    if (!launched && mounted) {
      _showMessage('Could not open the phone dialer.');
    }
  }

  Future<void> _prepareSmsFallback() async {
    final location = _location;
    final coordinates = location == null
        ? 'LOCATION UNAVAILABLE'
        : '${location.latitude.toStringAsFixed(5)},'
              '${location.longitude.toStringAsFixed(5)}';
    final description = _descriptionController.text.trim().isEmpty
        ? 'Emergency assistance requested'
        : _descriptionController.text.trim();
    final uri = Uri(
      scheme: 'sms',
      path: '112',
      queryParameters: {
        'body':
            'AEGIS SOS | $_type | SEV:$_severity | LOC:$coordinates | '
            '${description.substring(0, description.length.clamp(0, 100))}',
      },
    );
    final launched = await launchUrl(uri, mode: LaunchMode.externalApplication);
    if (!launched && mounted) {
      _showMessage('Could not open the SMS app.');
    }
  }

  void _showMessage(String message) {
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(message)));
  }

  @override
  Widget build(BuildContext context) {
    final location = _location;
    return Scaffold(
      appBar: AppBar(
        leading: Padding(
          padding: const EdgeInsets.all(8),
          child: Image.asset('assets/aegis-crest.png', fit: BoxFit.contain),
        ),
        title: const Text('AEGIS EMERGENCY'),
        actions: [
          IconButton(
            tooltip: 'Call emergency services',
            onPressed: _openDialer,
            icon: const Icon(Icons.call),
          ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          const Text(
            'Citizen emergency support',
            style: TextStyle(fontSize: 24, fontWeight: FontWeight.w800),
          ),
          const SizedBox(height: 8),
          Text(
            'Submit a report to the response system or call 112 directly.',
            style: TextStyle(color: Colors.white.withValues(alpha: 0.72)),
          ),
          const SizedBox(height: 20),
          SizedBox(
            height: 66,
            child: FilledButton.icon(
              onPressed: _submitting ? null : _confirmSos,
              style: FilledButton.styleFrom(
                backgroundColor: const Color(0xFFB91C1C),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(16),
                ),
              ),
              icon: const Icon(Icons.sos, size: 30),
              label: Text(
                _submitting ? 'SENDING REPORT...' : 'SEND EMERGENCY SOS',
                style: const TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.w800,
                ),
              ),
            ),
          ),
          const SizedBox(height: 12),
          OutlinedButton.icon(
            onPressed: _openDialer,
            icon: const Icon(Icons.phone_in_talk),
            label: const Text('Call 112'),
          ),
          TextButton.icon(
            onPressed: _prepareSmsFallback,
            icon: const Icon(Icons.sms_outlined),
            label: const Text('Prepare SMS fallback'),
          ),
          const SizedBox(height: 22),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Incident details',
                    style: Theme.of(context).textTheme.titleMedium,
                  ),
                  const SizedBox(height: 14),
                  DropdownButtonFormField<String>(
                    initialValue: _type,
                    decoration: const InputDecoration(labelText: 'Category'),
                    items: const [
                      DropdownMenuItem(
                        value: 'MEDICAL_EMERGENCY',
                        child: Text('Medical emergency'),
                      ),
                      DropdownMenuItem(
                        value: 'TRAFFIC_ACCIDENT',
                        child: Text('Traffic accident'),
                      ),
                      DropdownMenuItem(
                        value: 'FIRE_STRUCTURE',
                        child: Text('Structure fire'),
                      ),
                      DropdownMenuItem(
                        value: 'BUILDING_COLLAPSE',
                        child: Text('Building collapse'),
                      ),
                      DropdownMenuItem(
                        value: 'HAZMAT_SPILL',
                        child: Text('Hazmat spill'),
                      ),
                      DropdownMenuItem(value: 'FLOOD', child: Text('Flood')),
                      DropdownMenuItem(
                        value: 'CRIME_VIOLENT',
                        child: Text('Violent crime'),
                      ),
                      DropdownMenuItem(value: 'OTHER', child: Text('Other')),
                    ],
                    onChanged: _submitting
                        ? null
                        : (value) {
                            if (value != null) setState(() => _type = value);
                          },
                  ),
                  const SizedBox(height: 14),
                  TextField(
                    controller: _descriptionController,
                    minLines: 2,
                    maxLines: 4,
                    maxLength: 2000,
                    decoration: const InputDecoration(
                      labelText: 'What is happening?',
                      hintText:
                          'Describe the emergency and any immediate risks',
                    ),
                  ),
                  const SizedBox(height: 8),
                  Text('Severity: $_severity / 5'),
                  Slider(
                    value: _severity.toDouble(),
                    min: 1,
                    max: 5,
                    divisions: 4,
                    label: '$_severity',
                    onChanged: _submitting
                        ? null
                        : (value) => setState(() => _severity = value.round()),
                  ),
                  TextField(
                    controller: _nameController,
                    textCapitalization: TextCapitalization.words,
                    decoration: const InputDecoration(
                      labelText: 'Your name (optional)',
                    ),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: _phoneController,
                    keyboardType: TextInputType.phone,
                    decoration: const InputDecoration(
                      labelText: 'Contact phone (optional)',
                    ),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 16),
          Card(
            child: ListTile(
              leading: Icon(
                location == null ? Icons.location_searching : Icons.my_location,
                color: location == null ? Colors.amber : Colors.greenAccent,
              ),
              title: Text(
                location == null
                    ? 'Location not acquired'
                    : '${location.latitude.toStringAsFixed(5)}, '
                          '${location.longitude.toStringAsFixed(5)}',
              ),
              subtitle: Text(
                location == null
                    ? 'The app requests foreground location before sending.'
                    : 'GPS accuracy: ${location.accuracyMeters?.round() ?? 'unknown'} m',
              ),
              trailing: IconButton(
                tooltip: 'Refresh location',
                onPressed: _loadingLocation || _submitting
                    ? null
                    : _getLocation,
                icon: _loadingLocation
                    ? const SizedBox(
                        width: 20,
                        height: 20,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : const Icon(Icons.refresh),
              ),
            ),
          ),
          const SizedBox(height: 8),
          Text(
            'SOS is sent only after the backend confirms receipt. If you cannot '
            'connect, call 112 directly.',
            style: Theme.of(context).textTheme.bodySmall
                ?.copyWith(color: Colors.white60),
          ),
        ],
      ),
    );
  }
}
