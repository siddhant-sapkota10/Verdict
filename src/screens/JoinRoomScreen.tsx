import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  SafeAreaView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';

import { useAuth } from '../hooks/useAuth';
import { joinRoom } from '../lib/roomDebate';
import { RootStackParamList } from '../types';

type Props = NativeStackScreenProps<RootStackParamList, 'JoinRoom'>;

const GREEN = '#1DB954';
const BG = '#0d0d0d';
const CARD_BG = '#1a1a1a';
const BORDER = '#2a2a2a';
const TEXT = '#ffffff';
const TEXT_MUTED = '#888888';

export default function JoinRoomScreen({ navigation }: Props) {
  const { currentUserId, sessionMode } = useAuth();
  const [code, setCode] = useState('');
  const [joining, setJoining] = useState(false);

  async function handleJoin() {
    const trimmed = code.trim().toUpperCase();
    if (trimmed.length !== 6) {
      Alert.alert('Invalid code', 'Room codes are 6 characters long.');
      return;
    }

    if (!currentUserId || sessionMode !== 'supabase') {
      Alert.alert(
        'Not signed in',
        'You need a Supabase session to join a live room. Check your connection.',
      );
      return;
    }

    setJoining(true);
    const { room, error } = await joinRoom(trimmed, currentUserId);
    setJoining(false);

    if (error || !room) {
      Alert.alert('Could not join', error ?? 'Unknown error.');
      return;
    }

    navigation.replace('DebateRoom', {
      topicMotion: room.topic_motion,
      topicId: room.topic_id ?? undefined,
      roomId: room.id,
    });
  }

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" backgroundColor={BG} />
      <KeyboardAvoidingView
        style={styles.kav}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <View style={styles.inner}>
          <TouchableOpacity
            style={styles.backBtn}
            onPress={() => navigation.goBack()}
            activeOpacity={0.7}
          >
            <Text style={styles.backBtnText}>← Back</Text>
          </TouchableOpacity>

          <Text style={styles.title}>Join a Room</Text>
          <Text style={styles.subtitle}>
            Enter the 6-character room code your opponent shared.
          </Text>

          <View style={styles.inputCard}>
            <TextInput
              style={styles.input}
              value={code}
              onChangeText={(t) => setCode(t.toUpperCase())}
              placeholder="e.g. A3R7KP"
              placeholderTextColor={TEXT_MUTED}
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={6}
              returnKeyType="done"
              onSubmitEditing={handleJoin}
            />
          </View>

          <TouchableOpacity
            style={[styles.joinBtn, joining && styles.joinBtnDisabled]}
            onPress={handleJoin}
            disabled={joining}
            activeOpacity={0.85}
          >
            {joining ? (
              <ActivityIndicator size="small" color="#000" />
            ) : (
              <Text style={styles.joinBtnText}>Join Room</Text>
            )}
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: BG,
  },
  kav: {
    flex: 1,
  },
  inner: {
    flex: 1,
    padding: 24,
    justifyContent: 'center',
  },
  backBtn: {
    position: 'absolute',
    top: 16,
    left: 24,
  },
  backBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: GREEN,
  },
  title: {
    fontSize: 32,
    fontWeight: '900',
    color: '#fff',
    letterSpacing: -1,
    marginBottom: 10,
  },
  subtitle: {
    fontSize: 14,
    fontWeight: '500',
    color: TEXT_MUTED,
    lineHeight: 20,
    marginBottom: 32,
  },
  inputCard: {
    backgroundColor: CARD_BG,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 14,
    marginBottom: 16,
  },
  input: {
    fontSize: 28,
    fontWeight: '800',
    color: '#fff',
    letterSpacing: 6,
    textAlign: 'center',
    paddingVertical: 20,
    paddingHorizontal: 16,
  },
  joinBtn: {
    backgroundColor: GREEN,
    borderRadius: 14,
    paddingVertical: 18,
    alignItems: 'center',
  },
  joinBtnDisabled: {
    opacity: 0.6,
  },
  joinBtnText: {
    fontSize: 17,
    fontWeight: '800',
    color: '#000',
  },
});
