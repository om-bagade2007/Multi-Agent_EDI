import React from 'react';
import { StyleSheet, Text, View, SafeAreaView, TouchableOpacity } from 'react-native';
import { StatusBar } from 'expo-status-bar';

export default function App() {
  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="light" />
      <View style={styles.header}>
        <Text style={styles.title}>AEGIS EMERGENCY</Text>
        <Text style={styles.subtitle}>Autonomous Citizen & Responder Network</Text>
      </View>

      <View style={styles.content}>
        {/* Large SOS Trigger Button */}
        <TouchableOpacity style={styles.sosButton} activeOpacity={0.8}>
          <Text style={styles.sosText}>SOS</Text>
          <Text style={styles.sosSubtext}>TAP FOR IMMEDIATE DISPATCH</Text>
        </TouchableOpacity>

        <View style={styles.statusCard}>
          <Text style={styles.statusHeading}>SYSTEM STATUS: ONLINE</Text>
          <Text style={styles.statusDescription}>
            Connected to 5-Agent Central Emergency Grid (Hospital, Police, Fire, Disaster, Master).
          </Text>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#090D16',
  },
  header: {
    padding: 24,
    borderBottomWidth: 1,
    borderBottomColor: '#1F2937',
  },
  title: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#FFFFFF',
    letterSpacing: 1,
  },
  subtitle: {
    fontSize: 12,
    color: '#94A3B8',
    marginTop: 4,
  },
  content: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  sosButton: {
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: '#DC2626',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#DC2626',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.5,
    shadowRadius: 20,
    elevation: 15,
    borderWidth: 4,
    borderColor: '#EF4444',
  },
  sosText: {
    fontSize: 48,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  sosSubtext: {
    fontSize: 10,
    fontWeight: '600',
    color: '#FEE2E2',
    marginTop: 6,
    textAlign: 'center',
  },
  statusCard: {
    marginTop: 40,
    backgroundColor: '#111827',
    padding: 18,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1F2937',
    width: '100%',
  },
  statusHeading: {
    fontSize: 13,
    fontWeight: '700',
    color: '#10B981',
    marginBottom: 4,
  },
  statusDescription: {
    fontSize: 12,
    color: '#94A3B8',
    lineHeight: 18,
  },
});

