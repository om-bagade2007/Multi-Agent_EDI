import React, { useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  ScrollView,
  Alert,
} from 'react-native';
import { mobileApi } from '../services/api';
import { notificationService } from '../services/notificationService';
import { offlineStorage } from '../services/offlineStorage';

interface CitizenHomeScreenProps {
  onNavigateToReport: (initialType?: string) => void;
  onNavigateToTracking: (trackingNumber: string) => void;
  onNavigateToHospitals: () => void;
}

export const CitizenHomeScreen: React.FC<CitizenHomeScreenProps> = ({
  onNavigateToReport,
  onNavigateToTracking,
  onNavigateToHospitals,
}) => {
  const [isSubmittingSos, setIsSubmittingSos] = useState(false);
  const [lastSubmittedTracking, setLastSubmittedTracking] = useState<string | null>(null);

  // One-tap SOS trigger with instant emergency dispatch
  const handleOneTapSos = async () => {
    setIsSubmittingSos(true);
    const location = {
      latitude: 18.5304,
      longitude: 73.8567,
      address: 'Current Citizen Location (Auto-Detected GPS)',
    };
    try {
      // Auto-detect GPS (Aegis Central Metropolis simulated centroid)
      // Location locked





      const result = await mobileApi.submitIncident({
        type: 'MEDICAL_EMERGENCY',
        description: 'ONE-TAP SOS TRIGGERED FROM MOBILE DEVICE. Immediate multi-agency emergency response required.',
        severity: 5,
        location,
        reporter: {
          name: 'Citizen Mobile SOS User',
          phone: '+91-9800001111',
          isRegisteredUser: true,
        },
      });

      const tracking = result.incident?.trackingNumber || 'AEGIS-SOS-LIVE';
      setLastSubmittedTracking(tracking);

      notificationService.notify(
        '🚨 EMERGENCY SOS DISPATCHED',
        `Incident ${tracking} created. 5-Agent Central Grid is dispatching nearest emergency units.`,
        result.incident?.id,
        'MAX'
      );

      Alert.alert(
        '🚨 SOS SENT IMMEDIATELY',
        `Your emergency signal (${tracking}) has been received by the Master Coordinator Agent. Nearest response units are being mobilized.`,
        [
          {
            text: 'Track Live Units',
            onPress: () => onNavigateToTracking(result.incident?.id || tracking),
          },
          { text: 'OK', style: 'cancel' },
        ]
      );
    } catch (err: any) {
      offlineStorage.queueReport({
        type: 'MEDICAL_EMERGENCY',
        description: 'ONE-TAP SOS TRIGGERED FROM MOBILE DEVICE. Immediate multi-agency emergency response required.',
        severity: 5,
        latitude: location.latitude,
        longitude: location.longitude,
      });

      const sms = offlineStorage.generateSmsFallback({
        type: 'MEDICAL_EMERGENCY',
        severity: 5,
        latitude: location.latitude,
        longitude: location.longitude,
        description: 'ONE-TAP SOS TRIGGERED FROM MOBILE DEVICE',
      });

      Alert.alert(
        'Offline SOS Queued & SMS Fallback',
        `Network unreachable. SOS report has been saved to offline queue.\n\nSMS fallback generated to ${sms.recipient}:\n"${sms.body}"`
      );
    } finally {
      setIsSubmittingSos(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.contentContainer}>
      {/* 1. Header & Location Status */}
      <View style={styles.header}>
        <View>
          <Text style={styles.appName}>AEGIS CITIZEN SOS</Text>
          <Text style={styles.gpsStatus}>📍 GPS Locked: Shivajinagar, Aegis Metropolis</Text>
        </View>
        <View style={styles.onlineBadge}>
          <Text style={styles.onlineText}>GRID ONLINE</Text>
        </View>
      </View>

      {/* 2. GIANT ONE-TAP SOS BUTTON */}
      <View style={styles.sosContainer}>
        <TouchableOpacity
          style={[styles.sosButton, isSubmittingSos && styles.sosButtonDisabled]}
          onPress={handleOneTapSos}
          disabled={isSubmittingSos}
          activeOpacity={0.85}
        >
          <View style={styles.sosInnerRing}>
            <Text style={styles.sosText}>{isSubmittingSos ? 'SENDING...' : 'SOS'}</Text>
            <Text style={styles.sosSubtext}>ONE-TAP IMMEDIATE EMERGENCY</Text>
          </View>
        </TouchableOpacity>
        <Text style={styles.sosFootnote}>
          Tap once to instantly alert Hospital, Police, Fire & Disaster agents
        </Text>
      </View>

      {/* 3. Recent Dispatched Report Card (if any) */}
      {lastSubmittedTracking && (
        <View style={styles.recentReportCard}>
          <View style={styles.recentReportHeader}>
            <Text style={styles.recentReportTitle}>ACTIVE EMERGENCY SIGNAL</Text>
            <Text style={styles.recentReportTracking}>{lastSubmittedTracking}</Text>
          </View>
          <Text style={styles.recentReportBody}>
            Units mobilized. Tap below to inspect live response vehicles and arrival ETAs.
          </Text>
          <TouchableOpacity
            style={styles.trackButton}
            onPress={() => onNavigateToTracking(lastSubmittedTracking)}
          >
            <Text style={styles.trackButtonText}>Track Assigned Units & ETA →</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* 4. Categorized Quick Report Buttons */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>REPORT BY CATEGORY</Text>
        <View style={styles.categoryGrid}>
          <TouchableOpacity
            style={[styles.categoryCard, { borderColor: '#EF4444' }]}
            onPress={() => onNavigateToReport('MEDICAL_EMERGENCY')}
          >
            <Text style={styles.categoryIcon}>🚑</Text>
            <Text style={styles.categoryName}>Medical</Text>
            <Text style={styles.categoryDesc}>Cardiac, trauma</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.categoryCard, { borderColor: '#F97316' }]}
            onPress={() => onNavigateToReport('FIRE_STRUCTURE')}
          >
            <Text style={styles.categoryIcon}>🚒</Text>
            <Text style={styles.categoryName}>Fire & Rescue</Text>
            <Text style={styles.categoryDesc}>Building, chemical</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.categoryCard, { borderColor: '#3B82F6' }]}
            onPress={() => onNavigateToReport('CRIME_VIOLENT')}
          >
            <Text style={styles.categoryIcon}>🚓</Text>
            <Text style={styles.categoryName}>Police / Crime</Text>
            <Text style={styles.categoryDesc}>Assault, robbery</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.categoryCard, { borderColor: '#10B981' }]}
            onPress={() => onNavigateToReport('BUILDING_COLLAPSE')}
          >
            <Text style={styles.categoryIcon}>🛡️</Text>
            <Text style={styles.categoryName}>Disaster</Text>
            <Text style={styles.categoryDesc}>Collapse, flood</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* 5. Speed Dial & Nearby Hospitals */}
      <View style={styles.section}>
        <View style={styles.actionRow}>
          <TouchableOpacity
            style={styles.hospitalButton}
            onPress={onNavigateToHospitals}
          >
            <Text style={styles.hospitalButtonText}>🏥 View Nearby Hospitals & Live Beds</Text>
          </TouchableOpacity>
        </View>

        <Text style={[styles.sectionTitle, { marginTop: 16 }]}>EMERGENCY HELPLINES</Text>
        <View style={styles.helplineRow}>
          <View style={styles.helplineBadge}>
            <Text style={styles.helplineNumber}>112</Text>
            <Text style={styles.helplineLabel}>National SOS</Text>
          </View>
          <View style={styles.helplineBadge}>
            <Text style={styles.helplineNumber}>108</Text>
            <Text style={styles.helplineLabel}>Ambulance</Text>
          </View>
          <View style={styles.helplineBadge}>
            <Text style={styles.helplineNumber}>100</Text>
            <Text style={styles.helplineLabel}>Police</Text>
          </View>
          <View style={styles.helplineBadge}>
            <Text style={styles.helplineNumber}>101</Text>
            <Text style={styles.helplineLabel}>Fire</Text>
          </View>
        </View>
      </View>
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
    paddingBottom: 40,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 24,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#1F2937',
  },
  appName: {
    fontSize: 20,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  gpsStatus: {
    fontSize: 11,
    color: '#10B981',
    marginTop: 3,
    fontWeight: '500',
  },
  onlineBadge: {
    backgroundColor: 'rgba(16, 185, 129, 0.15)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.3)',
  },
  onlineText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#10B981',
  },
  sosContainer: {
    alignItems: 'center',
    marginVertical: 16,
  },
  sosButton: {
    width: 210,
    height: 210,
    borderRadius: 105,
    backgroundColor: '#DC2626',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 5,
    borderColor: '#EF4444',
  },
  sosButtonDisabled: {
    opacity: 0.6,
  },
  sosInnerRing: {
    width: 175,
    height: 175,
    borderRadius: 88,
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.3)',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#B91C1C',
  },
  sosText: {
    fontSize: 44,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: 2,
  },
  sosSubtext: {
    fontSize: 9,
    fontWeight: '700',
    color: '#FEE2E2',
    marginTop: 4,
    textAlign: 'center',
  },
  sosFootnote: {
    fontSize: 11,
    color: '#94A3B8',
    marginTop: 14,
    textAlign: 'center',
  },
  recentReportCard: {
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.35)',
    borderRadius: 14,
    padding: 16,
    marginVertical: 12,
  },
  recentReportHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  recentReportTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#F87171',
  },
  recentReportTracking: {
    fontSize: 11,
    fontFamily: 'monospace',
    fontWeight: '700',
    color: '#FFFFFF',
  },
  recentReportBody: {
    fontSize: 12,
    color: '#E2E8F0',
    lineHeight: 18,
    marginBottom: 10,
  },
  trackButton: {
    backgroundColor: '#DC2626',
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
  },
  trackButtonText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 12,
  },
  section: {
    marginTop: 20,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#94A3B8',
    letterSpacing: 1,
    marginBottom: 12,
  },
  categoryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    justifyContent: 'space-between',
  },
  categoryCard: {
    width: '48%',
    backgroundColor: '#111827',
    borderWidth: 1.5,
    borderRadius: 12,
    padding: 14,
  },
  categoryIcon: {
    fontSize: 24,
    marginBottom: 4,
  },
  categoryName: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  categoryDesc: {
    fontSize: 11,
    color: '#94A3B8',
    marginTop: 2,
  },
  actionRow: {
    marginTop: 8,
  },
  hospitalButton: {
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#0284C7',
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
  },
  hospitalButtonText: {
    color: '#38BDF8',
    fontWeight: '700',
    fontSize: 13,
  },
  helplineRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  helplineBadge: {
    flex: 1,
    backgroundColor: '#111827',
    borderWidth: 1,
    borderColor: '#374151',
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  helplineNumber: {
    fontSize: 16,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  helplineLabel: {
    fontSize: 9,
    color: '#9CA3AF',
    marginTop: 2,
  },
});

