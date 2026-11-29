import React, { useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Alert,
} from 'react-native';
import { mobileApi } from '../services/api';

interface ResponderLoginScreenProps {
  onLoginSuccess: (session: any) => void;
  onSwitchToCitizen: () => void;
}

export const ResponderLoginScreen: React.FC<ResponderLoginScreenProps> = ({
  onLoginSuccess,
  onSwitchToCitizen,
}) => {
  const [identifier, setIdentifier] = useState<string>('MEDIC-101');
  const [password, setPassword] = useState<string>('emergency123');
  const [loading, setLoading] = useState<boolean>(false);

  const handleLogin = async (customId?: string) => {
    const idToUse = customId || identifier;
    setLoading(true);
    try {
      const result = await mobileApi.loginResponder(idToUse, password);
      const session = result.session || {
        unitId: result.unitId || result.user?.organizationId || idToUse,
        role: result.role || result.user?.role || 'RESPONDER',
        callSign: result.callSign || result.user?.callSign || result.user?.fullName || idToUse,
        user: result.user,
        token: result.accessToken || result.token,
      };
      onLoginSuccess(session);
    } catch (err: any) {
      Alert.alert('Authentication Failed', err.message || 'Check identifier or role credentials');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.contentContainer}>
      <View style={styles.header}>
        <View style={styles.logoBadge}>
          <Text style={styles.logoText}>RESPONDER CAD</Text>
        </View>
        <Text style={styles.title}>EMERGENCY CREW LOGIN</Text>
        <Text style={styles.subtitle}>
          Secure dispatch portal for Paramedics, Police Officers, Firefighters, and Disaster Battalions
        </Text>
      </View>

      {/* Manual Login Input */}
      <View style={styles.card}>
        <Text style={styles.label}>VEHICLE CALL SIGN OR OPERATOR EMAIL</Text>
        <TextInput
          style={styles.textInput}
          placeholder="e.g. MEDIC-101, PATROL-11, TENDER-01"
          placeholderTextColor="#64748B"
          value={identifier}
          onChangeText={setIdentifier}
          autoCapitalize="characters"
        />

        <Text style={[styles.label, { marginTop: 12 }]}>PASSWORD / PASSCODE</Text>
        <TextInput
          style={styles.textInput}
          placeholder="Security PIN or Password"
          placeholderTextColor="#64748B"
          secureTextEntry
          value={password}
          onChangeText={setPassword}
        />

        <TouchableOpacity
          style={[styles.loginButton, loading && styles.loginButtonDisabled]}
          onPress={() => handleLogin()}
          disabled={loading}
        >
          <Text style={styles.loginButtonText}>{loading ? 'AUTHENTICATING...' : 'ACCESS CAD DISPATCH'}</Text>
        </TouchableOpacity>
      </View>

      {/* Quick Field Preset Buttons */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>QUICK FIELD PRESETS (ONE-TAP DEMO)</Text>
        <View style={styles.presetGrid}>
          <TouchableOpacity
            style={[styles.presetCard, { borderColor: '#EF4444' }]}
            onPress={() => {
              setIdentifier('MEDIC-101');
              handleLogin('MEDIC-101');
            }}
          >
            <Text style={styles.presetIcon}>🚑</Text>
            <Text style={styles.presetName}>Paramedic (ALS)</Text>
            <Text style={styles.presetCode}>MEDIC-101</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.presetCard, { borderColor: '#3B82F6' }]}
            onPress={() => {
              setIdentifier('PATROL-11');
              handleLogin('PATROL-11');
            }}
          >
            <Text style={styles.presetIcon}>🚓</Text>
            <Text style={styles.presetName}>Police Patrol</Text>
            <Text style={styles.presetCode}>PATROL-11</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.presetCard, { borderColor: '#F97316' }]}
            onPress={() => {
              setIdentifier('TENDER-01');
              handleLogin('TENDER-01');
            }}
          >
            <Text style={styles.presetIcon}>🚒</Text>
            <Text style={styles.presetName}>Fire Engine</Text>
            <Text style={styles.presetCode}>TENDER-01</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.presetCard, { borderColor: '#10B981' }]}
            onPress={() => {
              setIdentifier('NDRF-BAT-05');
              handleLogin('NDRF-BAT-05');
            }}
          >
            <Text style={styles.presetIcon}>🛡️</Text>
            <Text style={styles.presetName}>Disaster Battalion</Text>
            <Text style={styles.presetCode}>NDRF-BAT-05</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Switch to Citizen Mode */}
      <TouchableOpacity style={styles.switchButton} onPress={onSwitchToCitizen}>
        <Text style={styles.switchButtonText}>← Switch to Citizen SOS Mode</Text>
      </TouchableOpacity>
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
    alignItems: 'center',
    marginVertical: 20,
  },
  logoBadge: {
    backgroundColor: 'rgba(239, 68, 68, 0.2)',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.4)',
    marginBottom: 8,
  },
  logoText: {
    color: '#EF4444',
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1,
  },
  title: {
    fontSize: 20,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  subtitle: {
    fontSize: 12,
    color: '#94A3B8',
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
    maxWidth: 300,
  },
  card: {
    backgroundColor: '#111827',
    borderWidth: 1,
    borderColor: '#1F2937',
    borderRadius: 16,
    padding: 18,
    marginBottom: 24,
  },
  label: {
    fontSize: 10,
    fontWeight: '800',
    color: '#94A3B8',
    letterSpacing: 0.8,
    marginBottom: 6,
  },
  textInput: {
    backgroundColor: '#090D16',
    borderWidth: 1,
    borderColor: '#374151',
    borderRadius: 10,
    color: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
  },
  loginButton: {
    backgroundColor: '#DC2626',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 18,
  },
  loginButtonDisabled: {
    opacity: 0.6,
  },
  loginButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  section: {
    marginBottom: 20,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: '#94A3B8',
    letterSpacing: 0.8,
    marginBottom: 12,
  },
  presetGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    justifyContent: 'space-between',
  },
  presetCard: {
    width: '48%',
    backgroundColor: '#111827',
    borderWidth: 1.5,
    borderRadius: 12,
    padding: 12,
    alignItems: 'center',
  },
  presetIcon: {
    fontSize: 24,
    marginBottom: 4,
  },
  presetName: {
    fontSize: 12,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  presetCode: {
    fontSize: 11,
    fontFamily: 'monospace',
    color: '#94A3B8',
    marginTop: 2,
  },
  switchButton: {
    paddingVertical: 12,
    alignItems: 'center',
  },
  switchButtonText: {
    color: '#38BDF8',
    fontSize: 12,
    fontWeight: '700',
  },
});

