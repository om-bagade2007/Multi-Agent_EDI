import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../models.dart';
import '../services/api_client.dart';

class HospitalsScreen extends StatefulWidget {
  const HospitalsScreen({super.key, required this.api});

  final AegisApi api;

  @override
  State<HospitalsScreen> createState() => _HospitalsScreenState();
}

class _HospitalsScreenState extends State<HospitalsScreen> {
  late Future<List<Hospital>> _hospitals;

  @override
  void initState() {
    super.initState();
    _hospitals = widget.api.getHospitals();
  }

  Future<void> _refresh() async {
    final future = widget.api.getHospitals();
    setState(() => _hospitals = future);
    await future;
  }

  Future<void> _callHospital(Hospital hospital) async {
    if (hospital.contactPhone.isEmpty) return;
    final launched = await launchUrl(
      Uri(scheme: 'tel', path: hospital.contactPhone),
      mode: LaunchMode.externalApplication,
    );
    if (!launched && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Could not open the phone dialer.')),
      );
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      leading: Padding(
        padding: const EdgeInsets.all(8),
        child: Image.asset('assets/aegis-crest.png', fit: BoxFit.contain),
      ),
      title: const Text('Hospitals & bed availability'),
      actions: [
        IconButton(
          tooltip: 'Refresh hospitals',
          onPressed: _refresh,
          icon: const Icon(Icons.refresh),
        ),
      ],
    ),
    body: FutureBuilder<List<Hospital>>(
      future: _hospitals,
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting &&
            !snapshot.hasData) {
          return const Center(child: CircularProgressIndicator());
        }
        if (snapshot.hasError) {
          return _HospitalError(
            message: '${snapshot.error}',
            onRetry: _refresh,
          );
        }
        final hospitals = snapshot.data ?? const <Hospital>[];
        if (hospitals.isEmpty) {
          return RefreshIndicator(
            onRefresh: _refresh,
            child: ListView(
              physics: const AlwaysScrollableScrollPhysics(),
              children: const [
                SizedBox(height: 180),
                Center(child: Text('No hospitals are available.')),
              ],
            ),
          );
        }
        return RefreshIndicator(
          onRefresh: _refresh,
          child: ListView.builder(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.all(16),
            itemCount: hospitals.length,
            itemBuilder: (context, index) {
              final hospital = hospitals[index];
              return Card(
                margin: const EdgeInsets.only(bottom: 12),
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Icon(
                            Icons.local_hospital,
                            color: Colors.lightBlueAccent,
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  hospital.name,
                                  style: Theme.of(context)
                                      .textTheme
                                      .titleMedium,
                                ),
                                if (hospital.address.isNotEmpty)
                                  Text(
                                    hospital.address,
                                    style: Theme.of(context)
                                        .textTheme
                                        .bodySmall,
                                  ),
                              ],
                            ),
                          ),
                          if (hospital.traumaLevel > 0)
                            Chip(label: Text('Level ${hospital.traumaLevel}')),
                        ],
                      ),
                      const SizedBox(height: 14),
                      Row(
                        children: [
                          _BedMetric(
                            label: 'Available',
                            value: hospital.availableBeds,
                          ),
                          _BedMetric(
                            label: 'ICU',
                            value: hospital.icuAvailableBeds,
                            color: Colors.amber,
                          ),
                          _BedMetric(
                            label: 'Emergency',
                            value: hospital.emergencyAvailableBeds,
                            color: Colors.redAccent,
                          ),
                        ],
                      ),
                      if (hospital.totalBeds > 0) ...[
                        const SizedBox(height: 12),
                        LinearProgressIndicator(
                          value: (hospital.availableBeds / hospital.totalBeds)
                              .clamp(0, 1)
                              .toDouble(),
                          minHeight: 5,
                        ),
                        const SizedBox(height: 4),
                        Text(
                          '${hospital.availableBeds} of ${hospital.totalBeds} beds available',
                          style: Theme.of(context).textTheme.bodySmall,
                        ),
                      ],
                      if (hospital.contactPhone.isNotEmpty) ...[
                        const SizedBox(height: 8),
                        Align(
                          alignment: Alignment.centerRight,
                          child: TextButton.icon(
                            onPressed: () => _callHospital(hospital),
                            icon: const Icon(Icons.phone),
                            label: const Text('Call hospital'),
                          ),
                        ),
                      ],
                    ],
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

class _BedMetric extends StatelessWidget {
  const _BedMetric({
    required this.label,
    required this.value,
    this.color = Colors.greenAccent,
  });

  final String label;
  final int value;
  final Color color;

  @override
  Widget build(BuildContext context) => Expanded(
    child: Column(
      children: [
        Text(
          '$value',
          style: Theme.of(context).textTheme.titleLarge
              ?.copyWith(color: color, fontWeight: FontWeight.w800),
        ),
        Text(label, style: Theme.of(context).textTheme.bodySmall),
      ],
    ),
  );
}

class _HospitalError extends StatelessWidget {
  const _HospitalError({required this.message, required this.onRetry});

  final String message;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) => Center(
    child: Padding(
      padding: const EdgeInsets.all(24),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const Text('Could not load hospital data.'),
          const SizedBox(height: 8),
          Text(message, textAlign: TextAlign.center),
          const SizedBox(height: 12),
          OutlinedButton(onPressed: onRetry, child: const Text('Try again')),
        ],
      ),
    ),
  );
}
