import { Alert } from 'react-native';
import { Audio } from 'expo-av';

const RECORDING_OPTIONS: Audio.RecordingOptions = {
  ...Audio.RecordingOptionsPresets.HIGH_QUALITY,
  isMeteringEnabled: true,
};

let activeRecording: Audio.Recording | null = null;
let startInFlight: Promise<Audio.Recording | null> | null = null;

export async function requestMicPermission(): Promise<boolean> {
  const { granted } = await Audio.requestPermissionsAsync();
  return granted;
}

export async function startRecording(): Promise<Audio.Recording | null> {
  if (startInFlight) return null;

  startInFlight = (async () => {
    try {
      const granted = await requestMicPermission();
      if (!granted) {
        Alert.alert(
          'Microphone needed',
          'Please enable microphone access in Settings to debate',
        );
        return null;
      }

      if (activeRecording) {
        await discardRecording(activeRecording);
      }

      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
        staysActiveInBackground: false,
        shouldDuckAndroid: true,
        playThroughEarpieceAndroid: false,
      });

      const recording = new Audio.Recording();
      recording.setProgressUpdateInterval(120);
      await recording.prepareToRecordAsync(RECORDING_OPTIONS);
      await recording.startAsync();
      activeRecording = recording;
      return recording;
    } catch (err) {
      console.warn('startRecording error:', err);
      return null;
    } finally {
      startInFlight = null;
    }
  })();

  return startInFlight;
}

export async function stopRecording(
  recording: Audio.Recording,
): Promise<string | null> {
  try {
    await recording.stopAndUnloadAsync();
    const uri = recording.getURI();
    if (activeRecording === recording) {
      activeRecording = null;
    }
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

export async function discardRecording(
  recording: Audio.Recording | null,
): Promise<void> {
  if (!recording) return;

  try {
    await recording.stopAndUnloadAsync();
  } catch {
    // Best-effort cleanup; stale recorders should not block the next turn.
  } finally {
    if (activeRecording === recording) {
      activeRecording = null;
    }
  }

  await Audio.setAudioModeAsync({
    allowsRecordingIOS: false,
    playsInSilentModeIOS: true,
  });
}

export async function getAudioLevel(
  recording: Audio.Recording,
): Promise<number> {
  try {
    const status = await recording.getStatusAsync();
    if (!status.isRecording) {
      return -60;
    }
    return typeof status.metering === 'number' ? status.metering : -60;
  } catch {
    return -60;
  }
}
