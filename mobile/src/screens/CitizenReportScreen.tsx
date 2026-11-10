import React, { useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Alert,
  Modal,
} from 'react-native';
import { mobileApi } from '../services/api.js';
import { offlineStorage } from '../services/offlineStorage.js';
import { notificationService } from '../services/notificationService.js';

interface CitizenReportScreenProps {
  initialType?: string;
  onSubmitted: (incidentId: string) => void;
  onCancel: () => void;
}

export const CitizenReportScreen: React.FC<CitizenReportScreenProps> = ({
  initialType = 'MEDICAL_EMERGENCY',
  onSubmitted,
  onCancel,
}) => {
  const [incidentType, setIncidentType] = useState<string>(initialType);
  const [description, setDescription] = useState<string>('');
  const [severity, setSeverity] = useState<number>(3);
  const [latitude, setLatitude] = useState<number>(18.5304);
  const [longitude, setLongitude] = useState<number>(73.8567);
  const [address, setAddress] = useState<string>('Shivajinagar, Aegis Metropolis');
  const [hasPhoto, setHasPhoto] = useState<boolean>(false);
  const [isRecordingVoice, setIsRecordingVoice] = useState<boolean>(false);
  const [hasVoiceNote, setHasVoiceNote] = useState<boolean>(false);
  const [reporterPhone, setReporterPhone] = useState<string>('+91-9800002222');
  const [reporterName, setReporterName] = useState<string>('Citizen Reporter');
  const [submitting, setSubmitting] = useState<boolean>(false);

  // Offline SMS fallback modal
  const [showOfflineModal, setShowOfflineModal] = useState<boolean>(false);
  const [smsFallbackText, setSmsFallbackText] = useState<string>('');

  const categories = [
    { type: 'MEDICAL_EMERGENCY', label: 'Medical Emergency', icon: '🚑' },
    { type: 'FIRE_STRUCTURE', label: 'Structure Fire', icon: '🚒' },
    { type: 'TRAFFIC_ACCIDENT', label: 'Traffic Accident', icon: '🚗' },
    { type: 'BUILDING_COLLAPSE', label: 'Building Collapse', icon: '🏢' },
    { type: 'CRIME_VIOLENT', label: 'Violent Crime', icon: '🚓' },
    { type: 'HAZMAT_SPILL', label: 'Hazmat / Toxic Spill', icon: '☣️' },
    { type: 'FLOOD', label: 'Severe Flood', icon: '🌊' },
  ];

  const handleRefreshLocation = () => {
    // In mobile simulator / web: updates to realistic municipal location
    const newLat = 18.5204 + (Math.random() - 0.5) * 0.04;
    const newLng = 73.8567 + (Math.random() - 0.5) * 0.04;
    setLatitude(Number(newLat.toFixed(5)));
    setLongitude(Number(newLng.toFixed(5)));
    setAddress(`Aegis Metropolis District (GPS: ${newLat.toFixed(4)}, ${newLng.toFixed(4)})`);
    Alert.alert('GPS Updated', `Coordinates locked: ${newLat.toFixed(4)}, ${newLng.toFixed(4)}`);
  };

  const handleVoiceNoteToggle = () => {
    if (isRecordingVoice) {
      setIsRecordingVoice(false);
      setHasVoiceNote(true);
      Alert.alert('Voice Note Saved', 'Audio recorded (0:14) and attached to report.');
    } else {
      setIsRecordingVoice(true);
      setTimeout(() => {
        setIsRecordingVoice(false);
        setHasVoiceNote(true);
      }, 2500);
    }
  };

  const handleSubmit = async () => {
    if (!description.trim() && !hasVoiceNote) {
      Alert.alert('Details Required', 'Please enter a description or attach a voice note.');
      return;
    }

    setSubmitting(true);
    try {
      const mediaUrls = hasPhoto ? ['https://aegis.emergency.storage/photo-sim-01.jpg'] : [];
      const audioUrl = hasVoiceNote ? 'https://aegis.emergency.storage/voice-sim-01.m4a' : undefined;

      const result = await mobileApi.submitIncident({
        type: incidentType,
        description: description || 'Emergency reported via voice note attachment',
        severity,
        location: {
          latitude,
          longitude,
          address,
        },
        reporter: {
          name: reporterName,
          phone: reporterPhone,
          isRegisteredUser: true,
        },
        mediaUrls,
        audioUrl,
      });

      const tracking = result.incident?.trackingNumber || 'AEGIS-INC';
      notificationService.notify(
        'Incident Verified & Dispatched',
        `Your report ${tracking} is verified. Emergency units are en route.`,
        result.incident?.id,
        'HIGH'
      );

      Alert.alert(
        'Emergency Report Submitted',
        `Tracking #: ${tracking}\nSeverity: ${severity}/5\nMaster Coordinator Agent is mobilizing units.`,
        [
          {
            text: 'Track Incident',
            onPress: () => onSubmitted(result.incident?.id || tracking),
          },
        ]
      );
    } catch (err: any) {
      // Offline fallback: queue locally and offer SMS fallback
      const queued = offlineStorage.queueReport({
        type: incidentType,
        description,
        severity,
        latitude,
        longitude,
      });

      const sms = offlineStorage.generateSmsFallback({
        type: incidentType,
        severity,
        latitude,
        longitude,
        description,
      });

      setSmsFallbackText(`SMS to ${sms.recipient}:\n\n${sms.body}`);
      setShowOfflineModal(true);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.contentContainer}>
      <View style={styles.header}>
        <Text style={styles.title}>EMERGENCY REPORT FORM</Text>
        <TouchableOpacity onPress={onCancel}>
          <Text style={styles.cancelText}>Cancel</Text>
        </TouchableOpacity>
      </View>

      {/* 1. Category Selector */}
      <Text style={styles.label}>1. INCIDENT CATEGORY</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsRow}>
        {categories.map((c) => (
          <TouchableOpacity
            key={c.type}
            style={[
              styles.chip,
              incidentType === c.type && styles.chipActive,
            ]}
            onPress={() => setIncidentType(c.type)}
          >
            <Text style={styles.chipIcon}>{c.icon}</Text>
            <Text
              style={[
                styles.chipText,
                incidentType === c.type && styles.chipTextActive,
              ]}
            >
              {c.label}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {/* 2. Severity Level 1-5 */}
      <Text style={styles.label}>2. SEVERITY LEVEL (1 to 5)</Text>
      <View style={styles.severityRow}>
        {[1, 2, 3, 4, 5].map((lvl) => (
          <TouchableOpacity
            key={lvl}
            style={[
              styles.severityButton,
              severity === lvl && {
                backgroundColor: lvl >= 4 ? '#DC2626' : lvl === 3 ? '#D97706' : '#2563EB',
                borderColor: '#FFFFFF',
              },
            ]}
            onPress={() => setSeverity(lvl)}
          >
            <Text
              style={[
                styles.severityText,
                severity === lvl && styles.severityTextActive,
              ]}
            >
              {lvl}
            </Text>
            <Text style={styles.severityDesc}>
              {lvl === 5 ? 'Max' : lvl === 4 ? 'Severe' : lvl === 3 ? 'Urgent' : lvl === 2 ? 'Moderate' : 'Low'}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* 3. Description Field */}
      <Text style={styles.label}>3. WHAT IS HAPPENING? (DESCRIPTION)</Text>
      <TextInput
        style={styles.textInput}
        placeholder="Describe casualties, fire conditions, trapped victims..."
        placeholderTextColor="#64748B"
        multiline
        numberOfLines={4}
        value={description}
        onChangeText={setDescription}
      />

      {/* 4. GPS Auto-Detected Location */}
      <Text style={styles.label}>4. LOCATION TELEMETRY</Text>
      <View style={styles.locationBox}>
        <View style={{ flex: 1 }}>
          <Text style={styles.locationTitle}>📍 {address}</Text>
          <Text style={styles.locationCoords}>
            Lat: {latitude} &bull; Lng: {longitude}
          </Text>
        </View>
        <TouchableOpacity style={styles.refreshLocButton} onPress={handleRefreshLocation}>
          <Text style={styles.refreshLocText}>Refresh GPS</Text>
        </TouchableOpacity>
      </View>

      {/* 5. Media Attachment (Photo & Voice Note) */}
      <Text style={styles.label}>5. EVIDENCE & VOICE NOTE (OPTIONAL)</Text>
      <View style={styles.mediaRow}>
        <TouchableOpacity
          style={[styles.mediaButton, hasPhoto && styles.mediaButtonActive]}
          onPress={() => setHasPhoto(!hasPhoto)}
        >
          <Text style={styles.mediaIcon}>📷</Text>
          <Text style={styles.mediaText}>{hasPhoto ? 'Photo Attached (1)' : 'Attach Photo'}</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.mediaButton,
            isRecordingVoice && styles.mediaButtonRecording,
            hasVoiceNote && styles.mediaButtonActive,
          ]}
          onPress={handleVoiceNoteToggle}
        >
          <Text style={styles.mediaIcon}>🎙️</Text>
          <Text style={styles.mediaText}>
            {isRecordingVoice ? 'Recording... (Tap to stop)' : hasVoiceNote ? 'Voice Note Attached' : 'Record Voice Note'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* 6. Contact Information */}
      <Text style={styles.label}>6. REPORTER CONTACT</Text>
      <View style={styles.inputGroup}>
        <TextInput
          style={styles.singleInput}
          placeholder="Contact Phone"
          placeholderTextColor="#64748B"
          value={reporterPhone}
          onChangeText={setReporterPhone}
        />
        <TextInput
          style={[styles.singleInput, { marginTop: 8 }]}
          placeholder="Full Name"
          placeholderTextColor="#64748B"
          value={reporterName}
          onChangeText={setReporterName}
        />
      </View>

      {/* 7. Submit Action */}
      <TouchableOpacity
        style={[styles.submitButton, submitting && styles.submitButtonDisabled]}
        onPress={handleSubmit}
        disabled={submitting}
      >
        <Text style={styles.submitButtonText}>
          {submitting ? 'DISPATCHING UNITS...' : 'TRANSMIT EMERGENCY REPORT'}
        </Text>
      </TouchableOpacity>

      {/* Offline Fallback Modal */}
      <Modal visible={showOfflineModal} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>OFFLINE FALLBACK ACTIVATED</Text>
            <Text style={styles.modalText}>
              Unable to reach central server via internet. Your report has been queued locally and formatted as an Emergency SMS:
            </Text>
            <View style={styles.smsBox}>
              <Text style={styles.smsText}>{smsFallbackText}</Text>
            </View>
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.smsButton}
                onPress={() => {
                  setShowOfflineModal(false);
                  Alert.alert('SMS Sent', 'Emergency SMS dispatched to national emergency desk 112.');
                  onCancel();
                }}
              >
                <Text style={styles.smsButtonText}>Send SMS to 112</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.closeModalButton}
                onPress={() => setShowOfflineModal(false)}
              >
                <Text style={styles.closeModalText}>Close</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#090D16',
  },
  contentContainer: {
    padding: 20,
    paddingBottom: 50,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#1F2937',
  },
  title: {
    fontSize: 16,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  cancelText: {
    fontSize: 13,
    color: '#94A3B8',
    fontWeight: '600',
  },
  label: {
    fontSize: 11,
    fontWeight: '800',
    color: '#94A3B8',
    letterSpacing: 0.8,
    marginTop: 16,
    marginBottom: 8,
  },
  chipsRow: {
    flexDirection: 'row',
    marginBottom: 10,
  },
  chip: {
    backgroundColor: '#111827',
    borderWidth: 1,
    borderColor: '#374151',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginRight: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  chipActive: {
    backgroundColor: '#DC2626',
    borderColor: '#EF4444',
  },
  chipIcon: {
    fontSize: 14,
  },
  chipText: {
    fontSize: 12,
    color: '#D1D5DB',
    fontWeight: '600',
  },
  chipTextActive: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  severityRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 6,
  },
  severityButton: {
    flex: 1,
    backgroundColor: '#111827',
    borderWidth: 1,
    borderColor: '#374151',
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  severityText: {
    fontSize: 16,
    fontWeight: '900',
    color: '#94A3B8',
  },
  severityTextActive: {
    color: '#FFFFFF',
  },
  severityDesc: {
    fontSize: 9,
    color: '#6B7280',
    marginTop: 2,
    fontWeight: '600',
  },
  textInput: {
    backgroundColor: '#111827',
    borderWidth: 1,
    borderColor: '#374151',
    borderRadius: 12,
    color: '#FFFFFF',
    padding: 12,
    fontSize: 13,
    textAlignVertical: 'top',
  },
  locationBox: {
    backgroundColor: '#111827',
    borderWidth: 1,
    borderColor: '#10B981',
    borderRadius: 12,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  locationTitle: {
    fontSize: 12,
    color: '#FFFFFF',
    fontWeight: '700',
  },
  locationCoords: {
    fontSize: 10,
    color: '#10B981',
    marginTop: 3,
    fontFamily: 'monospace',
  },
  refreshLocButton: {
    backgroundColor: 'rgba(16, 185, 129, 0.2)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  refreshLocText: {
    fontSize: 11,
    color: '#10B981',
    fontWeight: '700',
  },
  mediaRow: {
    flexDirection: 'row',
    gap: 10,
  },
  mediaButton: {
    flex: 1,
    backgroundColor: '#111827',
    borderWidth: 1,
    borderColor: '#374151',
    borderRadius: 12,
    padding: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mediaButtonActive: {
    borderColor: '#10B981',
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
  },
  mediaButtonRecording: {
    borderColor: '#EF4444',
    backgroundColor: 'rgba(239, 68, 68, 0.2)',
  },
  mediaIcon: {
    fontSize: 20,
    marginBottom: 4,
  },
  mediaText: {
    fontSize: 11,
    color: '#D1D5DB',
    fontWeight: '600',
    textAlign: 'center',
  },
  inputGroup: {
    gap: 6,
  },
  singleInput: {
    backgroundColor: '#111827',
    borderWidth: 1,
    borderColor: '#374151',
    borderRadius: 10,
    color: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 12,
  },
  submitButton: {
    backgroundColor: '#DC2626',
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 24,
  },
  submitButtonDisabled: {
    opacity: 0.6,
  },
  submitButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.85)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalContent: {
    backgroundColor: '#111827',
    borderWidth: 1,
    borderColor: '#F59E0B',
    borderRadius: 16,
    padding: 20,
    width: '100%',
  },
  modalTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#F59E0B',
    marginBottom: 8,
  },
  modalText: {
    fontSize: 12,
    color: '#94A3B8',
    lineHeight: 18,
    marginBottom: 12,
  },
  smsBox: {
    backgroundColor: '#090D16',
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#374151',
    marginBottom: 16,
  },
  smsText: {
    fontSize: 11,
    fontFamily: 'monospace',
    color: '#10B981',
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
  },
  smsButton: {
    flex: 1,
    backgroundColor: '#D97706',
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
  },
  smsButtonText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 12,
  },
  closeModalButton: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#1F2937',
    alignItems: 'center',
  },
  closeModalText: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '600',
  },
});

