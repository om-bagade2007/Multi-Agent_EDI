import 'dart:async';

import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../models.dart';
import '../sample_data.dart';
import '../services/api_client.dart';
import '../services/location_service.dart';
import '../utils/coverage_boundary.dart';
import '../widgets/marco_branding.dart';
import 'incidents_screen.dart';

class SosScreen extends StatefulWidget {
  const SosScreen({
    super.key,
    required this.api,
    required this.locationService,
    required this.session,
    this.onComplaintSubmitted,
  });

  final AegisApi api;
  final LocationService locationService;
  final CitizenSession session;
  final VoidCallback? onComplaintSubmitted;

  @override
  State<SosScreen> createState() => _SosScreenState();
}

class _SosScreenState extends State<SosScreen> {
  final _titleController = TextEditingController();
  final _descriptionController = TextEditingController();
  final _addressController = TextEditingController();
  final _nameController = TextEditingController();
  final _phoneController = TextEditingController();
  String _type = 'MEDICAL_EMERGENCY';
  int _severity = 5;
  LocationPoint? _location;
  bool _usingSampleLocation = false;
  bool _loadingLocation = false;
  bool _submitting = false;

  @override
  void initState() {
    super.initState();
    _nameController.text = widget.session.user.fullName;
    _phoneController.text = widget.session.user.phone;
    unawaited(_autoAcquireDeviceLocation());
  }

  Future<void> _autoAcquireDeviceLocation() async {
    try {
      final location = await widget.locationService.currentPosition();
      if (!mounted) return;
      setState(() {
        _location = location;
        _usingSampleLocation = false;
        if (_addressController.text.trim().isEmpty) {
          _addressController.text =
              'Device GPS (${location.latitude.toStringAsFixed(4)}, ${location.longitude.toStringAsFixed(4)})';
        }
      });
    } catch (_) {
      // Silently wait for user to grant location or choose sample location.
    }
  }

  @override
  void dispose() {
    _titleController.dispose();
    _descriptionController.dispose();
    _addressController.dispose();
    _nameController.dispose();
    _phoneController.dispose();
    super.dispose();
  }

  void _applySampleComplaint(SampleComplaintPreset preset) {
    setState(() {
      _type = preset.type;
      _titleController.text = preset.title;
      _descriptionController.text = preset.description;
      _severity = preset.severity;
      // Preserve live device GPS location if already acquired; only fall back to sample location if none exists.
      if (_location == null) {
        _location = preset.location;
        _usingSampleLocation = true;
      }
      if (_addressController.text.trim().isEmpty || _usingSampleLocation) {
        _addressController.text = preset.address;
      }
    });
    _showMessage(
      _usingSampleLocation
          ? 'Loaded sample complaint: ${preset.label}'
          : 'Loaded "${preset.label}" using your current GPS location.',
    );
  }

  void _useSamplePuneLocation() {
    setState(() {
      _location = samplePuneCenter;
      _usingSampleLocation = true;
      if (_addressController.text.trim().isEmpty) {
        _addressController.text = samplePuneAddress;
      }
    });
    _showMessage('Applied sample Pune location ($samplePuneAddress).');
  }

  Future<void> _getLocation() async {
    setState(() => _loadingLocation = true);
    try {
      final location = await widget.locationService.currentPosition();
      if (!mounted) return;
      setState(() {
        _location = location;
        _usingSampleLocation = false;
        if (_addressController.text.trim().isEmpty ||
            _addressController.text == samplePuneAddress ||
            _addressController.text.startsWith('Device GPS (')) {
          _addressController.text =
              'Device GPS (${location.latitude.toStringAsFixed(4)}, ${location.longitude.toStringAsFixed(4)})';
        }
      });
      _showMessage('Current GPS location acquired.');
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
          'This sends an emergency complaint to the MARCO response system. '
          'Use this only for a real emergency or demo test.',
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
    if (confirmed == true) await _submitComplaint(isSos: true);
  }

  Future<void> _submitComplaint({bool isSos = false}) async {
    final description = _descriptionController.text.trim();
    if (!isSos && description.length < 5) {
      _showMessage('Add at least five characters describing the complaint.');
      return;
    }

    setState(() => _submitting = true);
    try {
      var location = _location;
      if (location == null || _usingSampleLocation) {
        try {
          location = await widget.locationService.currentPosition();
          _usingSampleLocation = false;
        } catch (_) {
          if (location == null) rethrow;
        }
      }
      if (!mounted) return;
      setState(() => _location = location);

      if (!isWithinServiceRegion(location.latitude, location.longitude)) {
        await showDialog<void>(
          context: context,
          builder: (context) => AlertDialog(
            title: const Text('Outside Service Region'),
            content: const Text(
              'Your current location is outside the active MARCO Pune (PMC + PCMC) service boundary. '
              'Emergency dispatch from this app operates strictly inside the region. Please call 112 for local emergency services.',
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(context),
                child: const Text('OK'),
              ),
              FilledButton.icon(
                style: FilledButton.styleFrom(backgroundColor: Colors.red),
                onPressed: () {
                  Navigator.pop(context);
                  unawaited(_openDialer());
                },
                icon: const Icon(Icons.call),
                label: const Text('Call 112'),
              ),
            ],
          ),
        );
        return;
      }

      final incident = await widget.api.submitComplaint(
        type: _type,
        title: _titleController.text.trim().isNotEmpty
            ? _titleController.text.trim()
            : (isSos ? 'Citizen Emergency SOS' : 'Citizen Complaint'),
        description: isSos && description.isEmpty
            ? 'Emergency SOS complaint requested from the MARCO citizen app.'
            : description,
        severity: _severity,
        location: location,
        address: _addressController.text,
        reporterName: _nameController.text,
        reporterPhone: _phoneController.text,
      );
      if (!mounted) return;

      _titleController.clear();
      _descriptionController.clear();
      widget.onComplaintSubmitted?.call();
      final etaLabel = incident.etaMinutes != null
          ? ' · Nearest help ETA ~${incident.etaMinutes} min'
          : '';
      _showMessage('Complaint received: ${incident.trackingNumber}$etaLabel');
      await Navigator.of(context).push(
        MaterialPageRoute<void>(
          builder: (_) => IncidentDetailScreen(
            api: widget.api,
            incidentId: incident.id,
            initialIncident: incident,
          ),
        ),
      );
    } catch (error) {
      if (mounted) {
        _showMessage('Complaint could not be sent: $error');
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
            'MARCO SOS | $_type | SEV:$_severity | LOC:$coordinates | '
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
        leading: const Padding(
          padding: EdgeInsets.all(8),
          child: MarcoBadge(),
        ),
        title: const Text('File Complaint'),
        actions: [
          IconButton(
            tooltip: 'Call 112',
            onPressed: _openDialer,
            icon: const Icon(Icons.call),
          ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          Text(
            'Hello, ${widget.session.user.fullName}',
            style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800),
          ),
          const SizedBox(height: 4),
          Text(
            'Submit an emergency SOS or civic complaint. Responders are dispatched automatically.',
            style: TextStyle(
              color: Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.72),
            ),
          ),
          const SizedBox(height: 16),
          SizedBox(
            height: 62,
            child: FilledButton.icon(
              onPressed: _submitting ? null : _confirmSos,
              style: FilledButton.styleFrom(
                backgroundColor: const Color(0xFFB91C1C),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(16),
                ),
              ),
              icon: const Icon(Icons.sos, size: 28),
              label: Text(
                _submitting ? 'SENDING...' : 'SEND EMERGENCY SOS',
                style: const TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.w800,
                ),
              ),
            ),
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: _openDialer,
                  icon: const Icon(Icons.phone_in_talk),
                  label: const Text('Call 112'),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: TextButton.icon(
                  onPressed: _prepareSmsFallback,
                  icon: const Icon(Icons.sms_outlined),
                  label: const Text('SMS fallback'),
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Quick sample complaints',
                    style: Theme.of(context).textTheme.titleSmall,
                  ),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: sampleComplaintPresets
                        .map(
                          (preset) => ActionChip(
                            avatar: const Icon(Icons.auto_fix_high, size: 16),
                            label: Text(preset.label),
                            onPressed: _submitting
                                ? null
                                : () => _applySampleComplaint(preset),
                          ),
                        )
                        .toList(),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 14),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Complaint details',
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
                  const SizedBox(height: 12),
                  TextField(
                    controller: _titleController,
                    maxLength: 120,
                    decoration: const InputDecoration(
                      labelText: 'Complaint headline (optional)',
                      hintText: 'Brief summary of your complaint',
                    ),
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    controller: _descriptionController,
                    minLines: 2,
                    maxLines: 4,
                    maxLength: 2000,
                    decoration: const InputDecoration(
                      labelText: 'What is happening?',
                      hintText:
                          'Describe the complaint and any immediate risks',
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
                    controller: _addressController,
                    maxLength: 200,
                    decoration: const InputDecoration(
                      labelText: 'Landmark / Address (optional)',
                      hintText: 'e.g. Shivajinagar, Pune',
                    ),
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    controller: _nameController,
                    textCapitalization: TextCapitalization.words,
                    decoration: const InputDecoration(labelText: 'Your name'),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: _phoneController,
                    keyboardType: TextInputType.phone,
                    decoration: const InputDecoration(
                      labelText: 'Contact phone',
                    ),
                  ),
                  const SizedBox(height: 16),
                  SizedBox(
                    width: double.infinity,
                    height: 48,
                    child: FilledButton.icon(
                      onPressed: _submitting
                          ? null
                          : () => _submitComplaint(isSos: false),
                      icon: const Icon(Icons.send),
                      label: Text(
                        _submitting
                            ? 'Submitting complaint...'
                            : 'Submit Complaint',
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 14),
          Card(
            child: Column(
              children: [
                ListTile(
                  leading: Icon(
                    location == null
                        ? Icons.location_searching
                        : Icons.my_location,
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
                        ? 'Tap refresh for GPS or use sample Pune location below.'
                        : !isWithinServiceRegion(location.latitude, location.longitude)
                        ? 'Outside Pune (PMC + PCMC) service region — dispatch blocked (Call 112)'
                        : _usingSampleLocation
                        ? 'Inside service region · Sample fallback (tap refresh for GPS)'
                        : 'Inside service region · Live Device GPS (${location.accuracyMeters?.round() ?? 10} m accuracy)',
                  ),
                  trailing: IconButton(
                    tooltip: 'Acquire GPS location',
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
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
                  child: Align(
                    alignment: Alignment.centerLeft,
                    child: OutlinedButton.icon(
                      onPressed: _submitting ? null : _useSamplePuneLocation,
                      icon: const Icon(Icons.place_outlined),
                      label: const Text('Use sample Pune location'),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
