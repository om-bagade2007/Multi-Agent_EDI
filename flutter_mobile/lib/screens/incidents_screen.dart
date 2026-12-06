import 'package:flutter/material.dart';

import '../models.dart';
import '../services/api_client.dart';
import '../widgets/marco_branding.dart';

class IncidentsScreen extends StatefulWidget {
  const IncidentsScreen({super.key, required this.api});

  final AegisApi api;

  @override
  State<IncidentsScreen> createState() => _IncidentsScreenState();
}

class _IncidentsScreenState extends State<IncidentsScreen> {
  late Future<List<Incident>> _complaints;

  @override
  void initState() {
    super.initState();
    _complaints = widget.api.getMyComplaints();
  }

  Future<void> _refresh() async {
    final future = widget.api.getMyComplaints();
    setState(() => _complaints = future);
    await future;
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        leading: const Padding(
          padding: EdgeInsets.all(8),
          child: MarcoBadge(),
        ),
        title: const Text('My Complaints'),
        actions: [
          IconButton(
            tooltip: 'Refresh complaints',
            onPressed: _refresh,
            icon: const Icon(Icons.refresh),
          ),
        ],
      ),
      body: FutureBuilder<List<Incident>>(
        future: _complaints,
        builder: (context, snapshot) {
          if (snapshot.connectionState == ConnectionState.waiting &&
              !snapshot.hasData) {
            return const Center(child: CircularProgressIndicator());
          }
          if (snapshot.hasError) {
            return _ErrorPanel(message: '${snapshot.error}', onRetry: _refresh);
          }
          final complaints = snapshot.data ?? const <Incident>[];
          if (complaints.isEmpty) {
            return RefreshIndicator(
              onRefresh: _refresh,
              child: ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                children: [
                  const SizedBox(height: 160),
                  Icon(
                    Icons.assignment_outlined,
                    size: 42,
                    color: Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.54),
                  ),
                  const SizedBox(height: 12),
                  const Center(
                    child: Padding(
                      padding: EdgeInsets.symmetric(horizontal: 24),
                      child: Text(
                        'No complaints filed under your account yet. Submit a complaint from the Complain tab.',
                        textAlign: TextAlign.center,
                      ),
                    ),
                  ),
                ],
              ),
            );
          }
          return RefreshIndicator(
            onRefresh: _refresh,
            child: ListView.separated(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.all(16),
              itemCount: complaints.length,
              separatorBuilder: (_, _) => const SizedBox(height: 8),
              itemBuilder: (context, index) {
                final complaint = complaints[index];
                return Card(
                  child: ListTile(
                    leading: CircleAvatar(
                      backgroundColor: _severityColor(complaint.severity),
                      child: Text(
                        '${complaint.severity}',
                        style: const TextStyle(fontWeight: FontWeight.bold),
                      ),
                    ),
                    title: Text(
                      complaint.title,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                    subtitle: Text(
                      '${complaint.trackingNumber} · ${complaint.status}'
                      '${complaint.etaMinutes != null && complaint.status != 'RESOLVED' ? ' · ETA ~${complaint.etaMinutes} min' : ''}\n'
                      '${complaint.address}',
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                    ),
                    isThreeLine: true,
                    trailing: const Icon(Icons.chevron_right),
                    onTap: () => Navigator.of(context).push(
                      MaterialPageRoute<void>(
                        builder: (_) => IncidentDetailScreen(
                          api: widget.api,
                          incidentId: complaint.id,
                          initialIncident: complaint,
                        ),
                      ),
                    ),
                  ),
                );
              },
            ),
          );
        },
      ),
    );
  }
}

class IncidentDetailScreen extends StatefulWidget {
  const IncidentDetailScreen({
    super.key,
    required this.api,
    required this.incidentId,
    this.initialIncident,
  });

  final AegisApi api;
  final String incidentId;
  final Incident? initialIncident;

  @override
  State<IncidentDetailScreen> createState() => _IncidentDetailScreenState();
}

class _IncidentDetailScreenState extends State<IncidentDetailScreen> {
  late Future<Incident> _complaint;

  @override
  void initState() {
    super.initState();
    _complaint = widget.api.getIncident(widget.incidentId);
  }

  Future<void> _refresh() async {
    final future = widget.api.getIncident(widget.incidentId);
    setState(() => _complaint = future);
    await future;
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text(
          widget.initialIncident?.trackingNumber ?? 'Complaint detail',
        ),
        actions: [
          IconButton(
            tooltip: 'Refresh complaint',
            onPressed: _refresh,
            icon: const Icon(Icons.refresh),
          ),
        ],
      ),
      body: FutureBuilder<Incident>(
        future: _complaint,
        builder: (context, snapshot) {
          final complaint = snapshot.data ?? widget.initialIncident;
          if (snapshot.hasError && complaint == null) {
            return _ErrorPanel(message: '${snapshot.error}', onRetry: _refresh);
          }
          if (complaint == null) {
            return const Center(child: CircularProgressIndicator());
          }
          return RefreshIndicator(
            onRefresh: _refresh,
            child: ListView(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.all(16),
              children: [
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(18),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          complaint.trackingNumber,
                          style: Theme.of(context).textTheme.titleLarge,
                        ),
                        const SizedBox(height: 8),
                        Text(
                          '${complaint.status} · Severity ${complaint.severity}/5',
                        ),
                        const Divider(height: 24),
                        Text(
                          complaint.title,
                          style: Theme.of(context).textTheme.titleMedium,
                        ),
                        const SizedBox(height: 8),
                        Text(complaint.description),
                        const SizedBox(height: 14),
                        const Text('Reported location'),
                        Text(complaint.address),
                        Text(
                          '${complaint.latitude.toStringAsFixed(5)}, '
                          '${complaint.longitude.toStringAsFixed(5)}',
                        ),
                      ],
                    ),
                  ),
                ),
                if (complaint.etaMinutes != null &&
                    complaint.status != 'RESOLVED') ...[
                  const SizedBox(height: 12),
                  Card(
                    child: ListTile(
                      leading: const Icon(
                        Icons.timer_outlined,
                        color: Colors.green,
                      ),
                      title: Text(
                        'Nearest Help ETA: ~${complaint.etaMinutes} min',
                        style: const TextStyle(fontWeight: FontWeight.w700),
                      ),
                      subtitle: Text(
                        [
                          if (complaint.nearestUnit.isNotEmpty)
                            complaint.nearestUnit,
                          if (complaint.nearestStation.isNotEmpty)
                            complaint.nearestStation,
                          if (complaint.distanceKm != null)
                            '${complaint.distanceKm!.toStringAsFixed(1)} km away',
                        ].join(' · '),
                      ),
                    ),
                  ),
                ],
                const SizedBox(height: 12),
                Text(
                  'Emergency response status',
                  style: Theme.of(context).textTheme.titleMedium,
                ),
                if (complaint.allocations.isEmpty)
                  const Card(
                    child: ListTile(
                      leading: Icon(Icons.info_outline),
                      title: Text(
                        'Your complaint is queued for review and dispatch.',
                      ),
                    ),
                  )
                else
                  ...complaint.allocations.map(
                    (allocation) {
                      final unitName = jsonString(
                        allocation['call_sign'] ??
                            allocation['resourceKind'] ??
                            allocation['resource_kind'],
                        jsonString(
                          allocation['resourceId'] ?? allocation['resource_id'],
                          'Emergency Unit',
                        ),
                      );
                      final eta = allocation['estimatedArrivalMinutes'] ??
                          allocation['estimated_arrival_minutes'];
                      final dist = allocation['distanceKm'] ?? allocation['distance_km'];
                      final etaPart = eta != null && num.tryParse('$eta') != null
                          ? ' · ETA ~${num.tryParse('$eta')!.round()} min'
                          : '';
                      final distPart = dist != null && double.tryParse('$dist') != null
                          ? ' (${double.tryParse('$dist')!.toStringAsFixed(1)} km)'
                          : '';
                      final station = jsonString(allocation['station_name']);
                      return Card(
                        child: ListTile(
                          leading: const Icon(Icons.emergency),
                          title: Text(unitName),
                          subtitle: Text(
                            'Status: ${jsonString(allocation['status'], 'DISPATCHED')}$etaPart$distPart'
                            '${station.isNotEmpty ? '\n$station' : ''}',
                          ),
                        ),
                      );
                    },
                  ),
              ],
            ),
          );
        },
      ),
    );
  }
}

class _ErrorPanel extends StatelessWidget {
  const _ErrorPanel({required this.message, required this.onRetry});

  final String message;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) => Center(
    child: Padding(
      padding: const EdgeInsets.all(24),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const Icon(Icons.cloud_off, size: 42, color: Colors.amber),
          const SizedBox(height: 12),
          const Text('Could not load data from the MARCO server.'),
          const SizedBox(height: 6),
          Text(
            message,
            textAlign: TextAlign.center,
            style: Theme.of(context).textTheme.bodySmall,
          ),
          const SizedBox(height: 12),
          OutlinedButton.icon(
            onPressed: onRetry,
            icon: const Icon(Icons.refresh),
            label: const Text('Try again'),
          ),
        ],
      ),
    ),
  );
}

Color _severityColor(int severity) {
  if (severity >= 4) return Colors.red.shade800;
  if (severity == 3) return Colors.orange.shade800;
  return Colors.blueGrey.shade700;
}
