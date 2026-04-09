import { Alert } from 'react-native';
import { Audio } from 'expo-av';

export async function requestMicPermission(): Promise<boolean> {
  const { granted } = await Audio.requestPermissionsAsync();
  return granted;
}

export async function startRecording(): Promise<Audio.Recording | null> {
  try {
    const granted = await requestMicPermission();
    if (!granted) {
      Alert.alert(
        'Microphone needed',
        'Please enable microphone access in Settings to debate',
      );
      return null;
    }

    await Audio.setAudioModeAsync({
      allowsRecordingIOS: true,
      playsInSilentModeIOS: true,
    });

    const recording = new Audio.Recording();
    await recording.prepareToRecordAsync({
      ...Audio.RecordingOptionsPresets.HIGH_QUALITY,
      isMeteringEnabled: true,
    });
    await recording.startAsync();
    return recording;
  } catch (err) {
    console.warn('startRecording error:', err);
    return null;
  }
}

export async function stopRecording(
  recording: Audio.Recording,
): Promise<string | null> {
  try {
    await recording.stopAndUnloadAsync();
    const uri = recording.getURI();
    await Audio.setAudioModeAsync({
      allowsRecordingIOS: false,
      playsInSilentModeIOS: true,
    });
    return uri ?? null;
  } catch (err) {
    console.warn('stopRecording error:', err);
    return null;
  }
}

export async function getAudioLevel(
  recording: Audio.Recording,
): Promise<number> {
  try {
    const status = await recording.getStatusAsync();
    return status.metering ?? -60;
  } catch {
    return -60;
  }
}
