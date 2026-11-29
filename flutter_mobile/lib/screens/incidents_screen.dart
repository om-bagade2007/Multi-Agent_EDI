import 'package:flutter/material.dart';

import '../models.dart';
import '../services/api_client.dart';

class IncidentsScreen extends StatefulWidget {
  const IncidentsScreen({super.key, required this.api});

  final AegisApi api;

  @override
  State<IncidentsScreen> createState() => _IncidentsScreenState();
}

class _IncidentsScreenState extends State<IncidentsScreen> {
  late Future<List<Incident>> _incidents;

  @override
  void initState() {
    super.initState();
    _incidents = widget.api.getIncidents();
  }

  Future<void> _refresh() async {
    final future = widget.api.getIncidents();
    setState(() => _incidents = future);
    await future;
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        leading: Padding(
          padding: const EdgeInsets.all(8),
          child: Image.asset('assets/aegis-crest.png', fit: BoxFit.contain),
        ),
        title: const Text('Incidents'),
        actions: [
          IconButton(
            tooltip: 'Refresh incidents',
            onPressed: _refresh,
            icon: const Icon(Icons.refresh),
          ),
        ],
      ),
      body: FutureBuilder<List<Incident>>(
        future: _incidents,
        builder: (context, snapshot) {
          if (snapshot.connectionState == ConnectionState.waiting &&
              !snapshot.hasData) {
            return const Center(child: CircularProgressIndicator());
          }
          if (snapshot.hasError) {
            return _ErrorPanel(message: '${snapshot.error}', onRetry: _refresh);
          }
          final incidents = snapshot.data ?? const <Incident>[];
          if (incidents.isEmpty) {
            return RefreshIndicator(
              onRefresh: _refresh,
              child: ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                children: const [
                  SizedBox(height: 180),
                  Icon(
                    Icons.assignment_outlined,
                    size: 42,
                    color: Colors.white54,
                  ),
                  SizedBox(height: 12),
                  Center(child: Text('No incidents reported yet.')),
                ],
              ),
            );
          }
          return RefreshIndicator(
            onRefresh: _refresh,
            child: ListView.separated(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.all(16),
              itemCount: incidents.length,
              separatorBuilder: (_, _) => const SizedBox(height: 8),
              itemBuilder: (context, index) {
                final incident = incidents[index];
                return Card(
                  child: ListTile(
                    leading: CircleAvatar(
                      backgroundColor: _severityColor(incident.severity),
                      child: Text(
                        '${incident.severity}',
                        style: const TextStyle(fontWeight: FontWeight.bold),
                      ),
                    ),
                    title: Text(
                      incident.title,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                    subtitle: Text(
                      '${incident.trackingNumber} · ${incident.status}\n'
                      '${incident.address}',
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                    ),
                    isThreeLine: true,
                    trailing: const Icon(Icons.chevron_right),
                    onTap: () => Navigator.of(context).push(
                      MaterialPageRoute<void>(
                        builder: (_) => IncidentDetailScreen(
                          api: widget.api,
                          incidentId: incident.id,
                          initialIncident: incident,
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
  late Future<Incident> _incident;

  @override
  void initState() {
    super.initState();
    _incident = widget.api.getIncident(widget.incidentId);
  }

  Future<void> _refresh() async {
    final future = widget.api.getIncident(widget.incidentId);
    setState(() => _incident = future);
    await future;
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text(
          widget.initialIncident?.trackingNumber ?? 'Incident detail',
        ),
        actions: [
          IconButton(
            tooltip: 'Refresh incident',
            onPressed: _refresh,
            icon: const Icon(Icons.refresh),
          ),
        ],
      ),
      body: FutureBuilder<Incident>(
        future: _incident,
        builder: (context, snapshot) {
          final incident = snapshot.data ?? widget.initialIncident;
          if (snapshot.hasError && incident == null) {
            return _ErrorPanel(message: '${snapshot.error}', onRetry: _refresh);
          }
          if (incident == null) {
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
                          incident.trackingNumber,
                          style: Theme.of(context).textTheme.titleLarge,
                        ),
                        const SizedBox(height: 8),
                        Text(
                          '${incident.status} · Severity ${incident.severity}/5',
                        ),
                        const Divider(height: 24),
                        Text(
                          incident.title,
                          style: Theme.of(context).textTheme.titleMedium,
                        ),
                        const SizedBox(height: 8),
                        Text(incident.description),
                        const SizedBox(height: 14),
                        const Text('Reported location'),
                        Text(incident.address),
                        Text(
                          '${incident.latitude.toStringAsFixed(5)}, '
                          '${incident.longitude.toStringAsFixed(5)}',
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 12),
                Text(
                  'Assigned responders',
                  style: Theme.of(context).textTheme.titleMedium,
                ),
                if (incident.allocations.isEmpty)
                  const Card(
                    child: ListTile(
                      leading: Icon(Icons.info_outline),
                      title: Text(
                        'No responder allocations are available yet.',
                      ),
                    ),
                  )
                else
                  ...incident.allocations.map(
                    (allocation) => Card(
                      child: ListTile(
                        leading: const Icon(Icons.emergency),
                        title: Text(
                          jsonString(
                            allocation['resourceId'],
                            jsonString(allocation['resourceKind'], 'Responder'),
                          ),
                        ),
                        subtitle: Text(
                          '${jsonString(allocation['resourceKind'])} · '
                          '${jsonString(allocation['status'])}',
                        ),
                      ),
                    ),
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
          const Text('Could not load data from the Aegis server.'),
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
