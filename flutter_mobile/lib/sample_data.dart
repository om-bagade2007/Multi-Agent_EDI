import 'models.dart';

class SampleCitizenAccount {
  const SampleCitizenAccount({
    required this.label,
    required this.fullName,
    required this.email,
    required this.password,
    required this.phone,
  });

  final String label;
  final String fullName;
  final String email;
  final String password;
  final String phone;
}

class SampleComplaintPreset {
  const SampleComplaintPreset({
    required this.label,
    required this.type,
    required this.title,
    required this.description,
    required this.severity,
    required this.address,
    required this.location,
  });

  final String label;
  final String type;
  final String title;
  final String description;
  final int severity;
  final String address;
  final LocationPoint location;
}

const sampleCitizenAccounts = <SampleCitizenAccount>[
  SampleCitizenAccount(
    label: 'Priya Sharma (Seeded Citizen)',
    fullName: 'Priya Sharma (Citizen)',
    email: 'citizen.user@aegis.gov',
    password: 'emergency123',
    phone: '+91-9800000007',
  ),
];

const samplePuneCenter = LocationPoint(
  latitude: 18.52043,
  longitude: 73.856743,
  accuracyMeters: 15,
);

const samplePuneAddress = 'Shivajinagar, Pune (PMC)';

const sampleComplaintPresets = <SampleComplaintPreset>[
  SampleComplaintPreset(
    label: 'Medical SOS',
    type: 'MEDICAL_EMERGENCY',
    title: 'Sudden Cardiac Emergency',
    description:
        'Senior citizen experiencing severe chest pain and shortness of breath near Shivajinagar Bus Stand. Ambulance requested immediately.',
    severity: 5,
    address: 'Shivajinagar Bus Stand, Pune (PMC)',
    location: LocationPoint(
      latitude: 18.5308,
      longitude: 73.8475,
      accuracyMeters: 12,
    ),
  ),
  SampleComplaintPreset(
    label: 'Road Accident',
    type: 'TRAFFIC_ACCIDENT',
    title: 'Multi-Vehicle Road Collision',
    description:
        'Two-wheeler and car collision blocking main carriageway at FC Road intersection. Two people injured and require urgent medical help.',
    severity: 4,
    address: 'Fergusson College Road, Pune (PMC)',
    location: LocationPoint(
      latitude: 18.5284,
      longitude: 73.8414,
      accuracyMeters: 15,
    ),
  ),
  SampleComplaintPreset(
    label: 'Fire Alert',
    type: 'FIRE_STRUCTURE',
    title: 'Commercial Shop Fire & Smoke',
    description:
        'Thick smoke and electrical fire reported inside ground floor commercial shop near Pimpri Chowk. Fire brigade requested.',
    severity: 4,
    address: 'Pimpri Chowk, PCMC, Pune',
    location: LocationPoint(
      latitude: 18.6279,
      longitude: 73.8007,
      accuracyMeters: 18,
    ),
  ),
];
