import React, { useEffect, useState, useRef } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Switch,
} from 'react-native';
import { mobileApi } from '../services/api';

interface ResponderDashboardScreenProps {
  session: any;
  onLogout: () => void;
  onOpenBedUpdater?: () => void;
}

export const ResponderDashboardScreen: React.FC<ResponderDashboardScreenProps> = ({
  session,
  onLogout,
  onOpenBedUpdater,
}) => {
  const [assignment, setAssignment] = useState<any | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [status, setStatus] = useState<string>('DISPATCHED');
  const [isBroadcastingGps, setIsBroadcastingGps] = useState<boolean>(true);

  // Simulated GPS coordinate tracker for responder movement
  const [currentLat, setCurrentLat] = useState<number>(18.5304);
  const [currentLng, setCurrentLng] = useState<number>(73.8567);
  const telemetryTimerRef = useRef<NodeJS.Timeout | null>(null);

  const fetchAssignment = async () => {
    try {
      const data = await mobileApi.getResponderAssignment(session.unitId);
      if (data.assignment) {
        setAssignment(data.assignment);
        setStatus(data.assignment.status);
        if (data.assignment.routeWaypoints && data.assignment.routeWaypoints.length > 0) {
          setCurrentLat(data.assignment.routeWaypoints[0].lat);
          setCurrentLng(data.assignment.routeWaypoints[0].lng);
        }
      } else {
        setAssignment(null);
      }
      setLoading(false);
    } catch (err) {
      console.warn('Assignment fetch failed, setting mock assignment:', err);
      // Fallback mock assignment for demonstration
      setAssignment({
        allocationId: 'alloc-demo-01',
        incidentId: 'inc-demo-01',
        trackingNumber: 'AEGIS-2026-CAD-01',
        incidentType: 'BUILDING_COLLAPSE',
        title: 'Commercial Complex Structural Failure',
        description: 'Partial structural collapse reported. Search & rescue and medical triage dispatched.',
        severity: 5,
        status: 'DISPATCHED',
        distanceKm: 3.2,
        estimatedArrivalMinutes: 5,
        sceneLocation: {
          latitude: 18.5621,
          longitude: 73.9167,
          address: 'Phoenix Marketcity, Viman Nagar East',
        },
        receivingHospital: {
          name: 'Central General Hospital & Trauma Institute',
          latitude: 18.5312,
          longitude: 73.8445,
        },
        routeWaypoints: [
          { lat: 18.5312, lng: 73.8445 },
          { lat: 18.5450, lng: 73.8750 },
          { lat: 18.5550, lng: 73.8950 },
          { lat: 18.5621, lng: 73.9167 },
        ],
        notes: 'Priority 1 Emergency Run. Siren & light authorization granted.',
      });
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAssignment();
    const interval = setInterval(fetchAssignment, 8000);
    return () => clearInterval(interval);
  }, [session.unitId]);

  // Live Responder GPS broadcast loop: sends telemetry every 3 seconds to backend
  useEffect(() => {
    if (!isBroadcastingGps) {
      if (telemetryTimerRef.current) clearInterval(telemetryTimerRef.current);
      return;
    }

    telemetryTimerRef.current = setInterval(() => {
      // Simulate slight coordinate movement along route
      const deltaLat = (Math.random() - 0.45) * 0.002;
      const deltaLng = (Math.random() - 0.45) * 0.002;
      const nextLat = Number((currentLat + deltaLat).toFixed(5));
      const nextLng = Number((currentLng + deltaLng).toFixed(5));

      setCurrentLat(nextLat);
      setCurrentLng(nextLng);

      mobileApi
        .sendTelemetry({
          unitId: session.unitId,
          unitKind: session.role,
          latitude: nextLat,
          longitude: nextLng,
          heading: 85,
          speedKmh: 52,
        })
        .catch(() => {});
    }, 3000);

    return () => {
      if (telemetryTimerRef.current) clearInterval(telemetryTimerRef.current);
    };
  }, [isBroadcastingGps, currentLat, currentLng, session.unitId, session.role]);

  const handleUpdateStatus = async (newStatus: 'ACCEPTED' | 'DECLINED' | 'EN_ROUTE' | 'ON_SCENE' | 'COMPLETED') => {
    if (!assignment?.allocationId) return;

    try {
      await mobileApi.updateAssignmentStatus(assignment.allocationId, newStatus, {
        latitude: currentLat,
        longitude: currentLng,
      });
      setStatus(newStatus);

      if (newStatus === 'COMPLETED' || newStatus === 'DECLINED') {
        Alert.alert('Status Updated', `Mission has been marked as ${newStatus}. Unit returned to ready pool.`);
        setAssignment(null);
      } else {
        Alert.alert('Status Updated', `Unit milestone updated to ${newStatus}. Broadcasted to central command.`);
      }
    } catch (err: any) {
      setStatus(newStatus);
      Alert.alert('Status Updated (Local)', `Unit milestone set to ${newStatus}`);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.contentContainer}>
      {/* 1. Responder Top Header */}
      <View style={styles.header}>
        <View>
          <View style={styles.roleBadge}>
            <Text style={styles.roleText}>{session?.role || 'RESPONDER'} TERMINAL</Text>
          </View>
          <Text style={styles.callSignText}>{session?.callSign || session?.unitId || 'RESPONDER UNIT'}</Text>
          <Text style={styles.unitIdText}>Unit ID: {session?.unitId || 'ACTIVE'}</Text>
        </View>

        <TouchableOpacity style={styles.logoutButton} onPress={onLogout}>
          <Text style={styles.logoutButtonText}>Log Out</Text>
        </TouchableOpacity>
      </View>

      {/* 2. Live GPS Telemetry Switcher */}
      <View style={styles.gpsTelemetryCard}>
        <View style={{ flex: 1 }}>
          <Text style={styles.gpsTitle}>LIVE RESPONDER GPS TELEMETRY</Text>
          <Text style={styles.gpsCoords}>
            Lat: {currentLat} &bull; Lng: {currentLng} (Speed: 52 km/h)
          </Text>
        </View>
        <Switch
          value={isBroadcastingGps}
          onValueChange={setIsBroadcastingGps}
          trackColor={{ false: '#374151', true: '#10B981' }}
          thumbColor="#FFFFFF"
        />
      </View>

      {/* 3. Hospital Bed Management Quick Link (For Hospital Staff & Paramedics) */}
      {onOpenBedUpdater && (
        <TouchableOpacity style={styles.bedUpdaterButton} onPress={onOpenBedUpdater}>
          <Text style={styles.bedUpdaterButtonText}>🏥 Emergency Bed Management Portal →</Text>
        </TouchableOpacity>
      )}

      {/* 4. Active Assignment Card */}
      {loading ? (
        <ActivityIndicator size="large" color="#DC2626" style={{ marginTop: 24 }} />
      ) : !assignment ? (
        <View style={styles.idleCard}>
          <Text style={styles.idleIcon}>📡</Text>
          <Text style={styles.idleTitle}>AWAITING DISPATCH ALLOCATION</Text>
          <Text style={styles.idleDesc}>
            Unit {session.callSign} is online in the municipal ready pool. Central Master Agent will transmit assignments automatically upon incident verification.
          </Text>
          <TouchableOpacity style={styles.refreshButton} onPress={fetchAssignment}>
            <Text style={styles.refreshButtonText}>Poll Active CAD Queue</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.assignmentCard}>
          <View style={styles.assignmentHeader}>
            <View>
              <Text style={styles.assignmentTracking}>{assignment.trackingNumber}</Text>
              <Text style={styles.assignmentTitle}>{assignment.title}</Text>
            </View>
            <View style={styles.severityBadge}>
              <Text style={styles.severityBadgeText}>SEV {assignment.severity}</Text>
            </View>
          </View>

          <Text style={styles.assignmentDesc}>{assignment.description}</Text>

          {/* Scene Location & Distance */}
          <View style={styles.locationContainer}>
            <Text style={styles.locationLabel}>TARGET SCENE LOCATION</Text>
            <Text style={styles.locationAddress}>📍 {assignment.sceneLocation.address}</Text>
            <Text style={styles.locationMetrics}>
              Distance: <Text style={{ fontWeight: 'bold' }}>{assignment.distanceKm} km</Text> • Lead ETA: <Text style={{ fontWeight: 'bold' }}>{assignment.estimatedArrivalMinutes} min</Text>
            </Text>
          </View>

          {/* Receiving Hospital for Medical / Paramedic Teams */}
          {assignment.receivingHospital && (
            <View style={styles.hospitalContainer}>
              <Text style={styles.hospitalLabel}>RECEIVING TRAUMA CENTER</Text>
              <Text style={styles.hospitalName}>🏥 {assignment.receivingHospital.name}</Text>
              <Text style={styles.hospitalBedBadge}>Reserved Emergency Bed Active</Text>
            </View>
          )}

          {/* Mission Milestone Actions */}
          <View style={styles.actionsSection}>
            <Text style={styles.actionsLabel}>MISSION STATUS CONTROLS</Text>

            {status === 'DISPATCHED' ? (
              <View style={styles.buttonRow}>
                <TouchableOpacity
                  style={[styles.actionBtn, styles.acceptBtn]}
                  onPress={() => handleUpdateStatus('ACCEPTED')}
                >
                  <Text style={styles.actionBtnText}>✓ ACCEPT MISSION</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.actionBtn, styles.declineBtn]}
                  onPress={() => handleUpdateStatus('DECLINED')}
                >
                  <Text style={styles.declineBtnText}>✕ DECLINE</Text>
                </TouchableOpacity>
              </View>
            ) : status === 'ACCEPTED' ? (
              <TouchableOpacity
                style={[styles.actionBtn, styles.enRouteBtn]}
                onPress={() => handleUpdateStatus('EN_ROUTE')}
              >
                <Text style={styles.actionBtnText}>🚨 DEPART: EN ROUTE TO SCENE</Text>
              </TouchableOpacity>
            ) : status === 'EN_ROUTE' ? (
              <TouchableOpacity
                style={[styles.actionBtn, styles.onSceneBtn]}
                onPress={() => handleUpdateStatus('ON_SCENE')}
              >
                <Text style={styles.actionBtnText}>📍 CONFIRM ARRIVAL (ON SCENE)</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={[styles.actionBtn, styles.completeBtn]}
                onPress={() => handleUpdateStatus('COMPLETED')}
              >
                <Text style={styles.actionBtnText}>🏁 COMPLETE & RELEASE UNIT</Text>
              </TouchableOpacity>
            )}
          </View>

          {/* Turn-by-Turn Waypoints Navigation */}
          {assignment.routeWaypoints && assignment.routeWaypoints.length > 0 && (
            <View style={styles.waypointsSection}>
              <Text style={styles.waypointsTitle}>TURN-BY-TURN ROUTE WAYPOINTS</Text>
              {assignment.routeWaypoints.map((wp: any, idx: number) => (
                <View key={idx} style={styles.waypointItem}>
                  <Text style={styles.waypointDot}>•</Text>
                  <Text style={styles.waypointCoords}>
                    Point {idx + 1}: {wp.lat.toFixed(4)}, {wp.lng.toFixed(4)}
                  </Text>
                  <Text style={styles.waypointStatus}>
                    {idx === 0 ? 'Origin Station' : idx === assignment.routeWaypoints.length - 1 ? 'Target Scene' : 'Transit Corridor'}
                  </Text>
                </View>
              ))}
            </View>
          )}
        </View>
      )}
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
    alignItems: 'flex-start',
    marginBottom: 16,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#1F2937',
  },
  roleBadge: {
    backgroundColor: 'rgba(239, 68, 68, 0.2)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    alignSelf: 'flex-start',
    marginBottom: 4,
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.3)',
  },
  roleText: {
    color: '#EF4444',
    fontSize: 10,
    fontWeight: '800',
  },
  callSignText: {
    fontSize: 22,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  unitIdText: {
    fontSize: 11,
    color: '#94A3B8',
    marginTop: 2,
  },
  logoutButton: {
    backgroundColor: '#1E293B',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#374151',
  },
  logoutButtonText: {
    color: '#94A3B8',
    fontSize: 11,
    fontWeight: '700',
  },
  gpsTelemetryCard: {
    backgroundColor: '#111827',
    borderWidth: 1,
    borderColor: '#10B981',
    borderRadius: 14,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  gpsTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: '#10B981',
    letterSpacing: 0.5,
  },
  gpsCoords: {
    fontSize: 10,
    color: '#94A3B8',
    fontFamily: 'monospace',
    marginTop: 2,
  },
  bedUpdaterButton: {
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#0284C7',
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: 'center',
    marginBottom: 16,
  },
  bedUpdaterButtonText: {
    color: '#38BDF8',
    fontSize: 12,
    fontWeight: '700',
  },
  idleCard: {
    backgroundColor: '#111827',
    borderWidth: 1,
    borderColor: '#1F2937',
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
    marginVertical: 20,
  },
  idleIcon: {
    fontSize: 36,
    marginBottom: 10,
  },
  idleTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  idleDesc: {
    fontSize: 12,
    color: '#94A3B8',
    textAlign: 'center',
    lineHeight: 18,
    marginTop: 6,
    marginBottom: 16,
  },
  refreshButton: {
    backgroundColor: '#DC2626',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
  },
  refreshButtonText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 12,
  },
  assignmentCard: {
    backgroundColor: '#111827',
    borderWidth: 1.5,
    borderColor: '#DC2626',
    borderRadius: 16,
    padding: 16,
  },
  assignmentHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  assignmentTracking: {
    fontSize: 11,
    fontFamily: 'monospace',
    color: '#EF4444',
    fontWeight: '800',
  },
  assignmentTitle: {
    fontSize: 16,
    fontWeight: '900',
    color: '#FFFFFF',
    marginTop: 2,
  },
  severityBadge: {
    backgroundColor: '#DC2626',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  severityBadgeText: {
    color: '#FFFFFF',
    fontWeight: '900',
    fontSize: 11,
  },
  assignmentDesc: {
    fontSize: 12,
    color: '#D1D5DB',
    lineHeight: 18,
    marginBottom: 14,
  },
  locationContainer: {
    backgroundColor: '#090D16',
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#1F2937',
    marginBottom: 12,
  },
  locationLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: '#94A3B8',
    letterSpacing: 0.5,
    marginBottom: 2,
  },
  locationAddress: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  locationMetrics: {
    fontSize: 11,
    color: '#10B981',
    marginTop: 4,
  },
  hospitalContainer: {
    backgroundColor: '#090D16',
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#0284C7',
    marginBottom: 14,
  },
  hospitalLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: '#38BDF8',
    letterSpacing: 0.5,
  },
  hospitalName: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
    marginTop: 2,
  },
  hospitalBedBadge: {
    fontSize: 10,
    color: '#10B981',
    marginTop: 3,
    fontWeight: '600',
  },
  actionsSection: {
    marginVertical: 12,
  },
  actionsLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: '#94A3B8',
    letterSpacing: 0.8,
    marginBottom: 8,
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 10,
  },
  actionBtn: {
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
  acceptBtn: {
    flex: 2,
    backgroundColor: '#10B981',
  },
  declineBtn: {
    flex: 1,
    backgroundColor: '#1F2937',
    borderWidth: 1,
    borderColor: '#374151',
  },
  enRouteBtn: {
    backgroundColor: '#D97706',
  },
  onSceneBtn: {
    backgroundColor: '#2563EB',
  },
  completeBtn: {
    backgroundColor: '#059669',
  },
  actionBtnText: {
    color: '#FFFFFF',
    fontWeight: '900',
    fontSize: 13,
    letterSpacing: 0.5,
  },
  declineBtnText: {
    color: '#EF4444',
    fontWeight: '700',
    fontSize: 12,
  },
  waypointsSection: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#1F2937',
  },
  waypointsTitle: {
    fontSize: 10,
    fontWeight: '800',
    color: '#94A3B8',
    letterSpacing: 0.8,
    marginBottom: 8,
  },
  waypointItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 3,
  },
  waypointDot: {
    color: '#10B981',
    fontSize: 16,
    marginRight: 6,
  },
  waypointCoords: {
    fontSize: 10,
    fontFamily: 'monospace',
    color: '#FFFFFF',
    flex: 1,
  },
  waypointStatus: {
    fontSize: 10,
    color: '#64748B',
  },
});

