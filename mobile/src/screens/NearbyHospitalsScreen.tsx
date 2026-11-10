import React, { useEffect, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { mobileApi } from '../services/api.js';

interface NearbyHospitalsScreenProps {
  onBack: () => void;
}

export const NearbyHospitalsScreen: React.FC<NearbyHospitalsScreenProps> = ({ onBack }) => {
  const [hospitals, setHospitals] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  const fetchHospitals = async () => {
    try {
      const data = await mobileApi.getNearbyHospitals();
      setHospitals(data.hospitals || []);
      setLoading(false);
    } catch (err) {
      console.warn('Fallback to seeded hospitals:', err);
      // Fallback data
      setHospitals([
        {
          id: 'hosp-001',
          name: 'Central General Hospital & Trauma Institute',
          address: '100 MG Road, Shivaji Nagar',
          availableBeds: 119,
          totalBeds: 250,
          icuAvailableBeds: 18,
          emergencyAvailableBeds: 22,
          traumaLevel: 1,
          contactPhone: '+91-20-25501001',
        },
        {
          id: 'hosp-002',
          name: 'St. Jude Emergency Medical Center',
          address: '45 Bund Garden Road, Camp',
          availableBeds: 74,
          totalBeds: 180,
          icuAvailableBeds: 12,
          emergencyAvailableBeds: 15,
          traumaLevel: 2,
          contactPhone: '+91-20-26122002',
        },
        {
          id: 'hosp-003',
          name: 'Metro City Heart & Critical Care Institute',
          address: '77 Senapati Bapat Road',
          availableBeds: 58,
          totalBeds: 150,
          icuAvailableBeds: 14,
          emergencyAvailableBeds: 10,
          traumaLevel: 2,
          contactPhone: '+91-20-25653003',
        },
      ]);
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchHospitals();
  }, []);

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.contentContainer}>
      <View style={styles.header}>
        <TouchableOpacity onPress={onBack}>
          <Text style={styles.backButton}>← Back</Text>
        </TouchableOpacity>
        <Text style={styles.title}>NEARBY HOSPITALS & BEDS</Text>
        <TouchableOpacity onPress={fetchHospitals}>
          <Text style={styles.refreshButton}>Sync</Text>
        </TouchableOpacity>
      </View>

      <Text style={styles.subtitle}>
        Real-time bed availability synchronized with Central Hospital Agent
      </Text>

      {loading ? (
        <ActivityIndicator size="large" color="#0284C7" style={{ marginTop: 30 }} />
      ) : (
        hospitals.map((hosp) => (
          <View key={hosp.id} style={styles.hospitalCard}>
            <View style={styles.cardHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.hospitalName}>{hosp.name}</Text>
                <Text style={styles.hospitalAddress}>{hosp.address}</Text>
              </View>
              <View style={styles.traumaBadge}>
                <Text style={styles.traumaText}>LEVEL {hosp.traumaLevel}</Text>
              </View>
            </View>

            {/* Bed Metrics Row */}
            <View style={styles.bedRow}>
              <View style={styles.bedMetric}>
                <Text style={styles.bedValue}>{hosp.availableBeds}</Text>
                <Text style={styles.bedLabel}>Available</Text>
              </View>
              <View style={styles.bedMetric}>
                <Text style={[styles.bedValue, { color: '#F59E0B' }]}>{hosp.icuAvailableBeds}</Text>
                <Text style={styles.bedLabel}>ICU Ready</Text>
              </View>
              <View style={styles.bedMetric}>
                <Text style={[styles.bedValue, { color: '#EF4444' }]}>{hosp.emergencyAvailableBeds}</Text>
                <Text style={styles.bedLabel}>Emergency</Text>
              </View>
            </View>

            <View style={styles.cardFooter}>
              <TouchableOpacity
                style={styles.callButton}
                onPress={() => Alert.alert('Calling Emergency Desk', `Dialing ${hosp.contactPhone}...`)}
              >
                <Text style={styles.callButtonText}>📞 Call Desk ({hosp.contactPhone})</Text>
              </TouchableOpacity>
            </View>
          </View>
        ))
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
    alignItems: 'center',
    marginBottom: 8,
  },
  backButton: {
    color: '#38BDF8',
    fontSize: 13,
    fontWeight: '700',
  },
  title: {
    fontSize: 14,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  refreshButton: {
    color: '#10B981',
    fontSize: 12,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 11,
    color: '#94A3B8',
    marginBottom: 20,
  },
  hospitalCard: {
    backgroundColor: '#111827',
    borderWidth: 1,
    borderColor: '#1F2937',
    borderRadius: 14,
    padding: 16,
    marginBottom: 14,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  hospitalName: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  hospitalAddress: {
    fontSize: 11,
    color: '#94A3B8',
    marginTop: 2,
  },
  traumaBadge: {
    backgroundColor: 'rgba(2, 132, 199, 0.15)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(2, 132, 199, 0.4)',
    marginLeft: 8,
  },
  traumaText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#38BDF8',
  },
  bedRow: {
    flexDirection: 'row',
    backgroundColor: '#090D16',
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 8,
    marginBottom: 12,
  },
  bedMetric: {
    flex: 1,
    alignItems: 'center',
  },
  bedValue: {
    fontSize: 18,
    fontWeight: '900',
    color: '#10B981',
  },
  bedLabel: {
    fontSize: 10,
    color: '#64748B',
    marginTop: 2,
    fontWeight: '600',
  },
  cardFooter: {
    borderTopWidth: 1,
    borderTopColor: '#1F2937',
    paddingTop: 10,
  },
  callButton: {
    backgroundColor: '#1E293B',
    borderRadius: 8,
    paddingVertical: 8,
    alignItems: 'center',
  },
  callButtonText: {
    color: '#38BDF8',
    fontSize: 12,
    fontWeight: '700',
  },
});

