import React, { useState, useEffect } from 'react';
import {
  StyleSheet,
  Text,
  View,
  SafeAreaView,
  TouchableOpacity,
  Image,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';

import { CitizenHomeScreen } from './src/screens/CitizenHomeScreen';
import { CitizenReportScreen } from './src/screens/CitizenReportScreen';
import { CitizenTrackingScreen } from './src/screens/CitizenTrackingScreen';
import { NearbyHospitalsScreen } from './src/screens/NearbyHospitalsScreen';
import { ResponderLoginScreen } from './src/screens/ResponderLoginScreen';
import { ResponderDashboardScreen } from './src/screens/ResponderDashboardScreen';
import { HospitalBedUpdateScreen } from './src/screens/HospitalBedUpdateScreen';
import { notificationService, PushNotificationMessage } from './src/services/notificationService';

export default function App() {
  const [appMode, setAppMode] = useState<'CITIZEN' | 'RESPONDER'>('CITIZEN');

  // Citizen Navigation State
  const [citizenTab, setCitizenTab] = useState<'HOME' | 'REPORT' | 'TRACKING' | 'HOSPITALS'>('HOME');
  const [selectedInitialType, setSelectedInitialType] = useState<string>('MEDICAL_EMERGENCY');
  const [activeTrackingId, setActiveTrackingId] = useState<string>('AEGIS-2026-LIVE');

  // Responder Navigation State
  const [responderSession, setResponderSession] = useState<any | null>(null);
  const [isBedUpdaterOpen, setIsBedUpdaterOpen] = useState<boolean>(false);

  // Active push notification banner
  const [activeNotification, setActiveNotification] = useState<PushNotificationMessage | null>(null);

  useEffect(() => {
    const unsubscribe = notificationService.subscribe((notif) => {
      setActiveNotification(notif);
      setTimeout(() => setActiveNotification(null), 6000);
    });
    return () => unsubscribe();
  }, []);

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="light" />

      {/* Top Application Bar */}
      <View style={styles.topBar}>
        <Image
          source={require('./assets/aegis-crest.png')}
          style={styles.brandImage}
          accessibilityLabel="Aegis Metropolis Emergency Crest"
        />
        <View style={styles.brandGroup}>
          <Text style={styles.brandTitle}>AEGIS EMERGENCY</Text>
          <Text style={styles.brandSubtitle}>Central Autonomous Grid</Text>
        </View>

        {/* Mode Switcher Pill */}
        <View style={styles.modeToggle}>
          <TouchableOpacity
            style={[styles.modeButton, appMode === 'CITIZEN' && styles.modeButtonActive]}
            onPress={() => setAppMode('CITIZEN')}
          >
            <Text style={[styles.modeText, appMode === 'CITIZEN' && styles.modeTextActive]}>
              Citizen
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.modeButton, appMode === 'RESPONDER' && styles.modeButtonActive]}
            onPress={() => setAppMode('RESPONDER')}
          >
            <Text style={[styles.modeText, appMode === 'RESPONDER' && styles.modeTextActive]}>
              Responder
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Active Push Notification Toast Banner */}
      {activeNotification && (
        <View style={styles.toastBanner}>
          <Text style={styles.toastTitle}>{activeNotification.title}</Text>
          <Text style={styles.toastBody}>{activeNotification.body}</Text>
        </View>
      )}

      {/* Mode Views */}
      <View style={styles.body}>
        {appMode === 'CITIZEN' ? (
          citizenTab === 'HOME' ? (
            <CitizenHomeScreen
              onNavigateToReport={(type) => {
                if (type) setSelectedInitialType(type);
                setCitizenTab('REPORT');
              }}
              onNavigateToTracking={(id) => {
                setActiveTrackingId(id);
                setCitizenTab('TRACKING');
              }}
              onNavigateToHospitals={() => setCitizenTab('HOSPITALS')}
            />
          ) : citizenTab === 'REPORT' ? (
            <CitizenReportScreen
              initialType={selectedInitialType}
              onSubmitted={(id) => {
                setActiveTrackingId(id);
                setCitizenTab('TRACKING');
              }}
              onCancel={() => setCitizenTab('HOME')}
            />
          ) : citizenTab === 'TRACKING' ? (
            <CitizenTrackingScreen
              incidentIdOrTracking={activeTrackingId}
              onBack={() => setCitizenTab('HOME')}
            />
          ) : (
            <NearbyHospitalsScreen onBack={() => setCitizenTab('HOME')} />
          )
        ) : !responderSession ? (
          <ResponderLoginScreen
            onLoginSuccess={(session) => setResponderSession(session)}
            onSwitchToCitizen={() => setAppMode('CITIZEN')}
          />
        ) : isBedUpdaterOpen ? (
          <HospitalBedUpdateScreen
            hospitalId={responderSession?.organizationId || responderSession?.unitId || 'hosp-001'}
            onBack={() => setIsBedUpdaterOpen(false)}
          />
        ) : (
          <ResponderDashboardScreen
            session={responderSession}
            onLogout={() => setResponderSession(null)}
            onOpenBedUpdater={() => setIsBedUpdaterOpen(true)}
          />
        )}
      </View>

      {/* Citizen Bottom Navigation Bar */}
      {appMode === 'CITIZEN' && (
        <View style={styles.bottomNav}>
          <TouchableOpacity
            style={styles.navItem}
            onPress={() => setCitizenTab('HOME')}
          >
            <Text style={[styles.navIcon, citizenTab === 'HOME' && styles.navIconActive]}>🚨</Text>
            <Text style={[styles.navText, citizenTab === 'HOME' && styles.navTextActive]}>SOS</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.navItem}
            onPress={() => setCitizenTab('REPORT')}
          >
            <Text style={[styles.navIcon, citizenTab === 'REPORT' && styles.navIconActive]}>📝</Text>
            <Text style={[styles.navText, citizenTab === 'REPORT' && styles.navTextActive]}>Report</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.navItem}
            onPress={() => setCitizenTab('TRACKING')}
          >
            <Text style={[styles.navIcon, citizenTab === 'TRACKING' && styles.navIconActive]}>📍</Text>
            <Text style={[styles.navText, citizenTab === 'TRACKING' && styles.navTextActive]}>Track</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.navItem}
            onPress={() => setCitizenTab('HOSPITALS')}
          >
            <Text style={[styles.navIcon, citizenTab === 'HOSPITALS' && styles.navIconActive]}>🏥</Text>
            <Text style={[styles.navText, citizenTab === 'HOSPITALS' && styles.navTextActive]}>Hospitals</Text>
          </TouchableOpacity>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#090D16',
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#1F2937',
    backgroundColor: '#0F172A',
  },
  brandGroup: {
    flex: 1,
  },
  brandImage: {
    width: 42,
    height: 42,
    marginRight: 10,
    borderRadius: 8,
  },
  brandTitle: {
    fontSize: 16,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  brandSubtitle: {
    fontSize: 10,
    color: '#94A3B8',
    marginTop: 1,
  },
  modeToggle: {
    flexDirection: 'row',
    backgroundColor: '#1E293B',
    borderRadius: 8,
    padding: 2,
    borderWidth: 1,
    borderColor: '#374151',
  },
  modeButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
  },
  modeButtonActive: {
    backgroundColor: '#DC2626',
  },
  modeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#94A3B8',
  },
  modeTextActive: {
    color: '#FFFFFF',
  },
  toastBanner: {
    backgroundColor: '#DC2626',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#EF4444',
  },
  toastTitle: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '900',
  },
  toastBody: {
    color: '#FEE2E2',
    fontSize: 11,
    marginTop: 2,
  },
  body: {
    flex: 1,
  },
  bottomNav: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: '#1F2937',
    backgroundColor: '#0F172A',
    paddingVertical: 8,
  },
  navItem: {
    alignItems: 'center',
  },
  navIcon: {
    fontSize: 18,
    opacity: 0.6,
  },
  navIconActive: {
    opacity: 1,
  },
  navText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#94A3B8',
    marginTop: 2,
  },
  navTextActive: {
    color: '#EF4444',
  },
});
