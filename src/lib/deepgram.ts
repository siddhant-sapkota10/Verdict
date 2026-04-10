import { readAsStringAsync, EncodingType } from 'expo-file-system/legacy';

import { DEEPGRAM_API_KEY } from '../constants/config';
import { TranscriptSource } from '../types';

const DEEPGRAM_URL =
  'https://api.deepgram.com/v1/listen' +
  '?model=nova-2' +
  '&language=en' +
  '&smart_format=true' +
  '&punctuate=true' +
  '&disfluencies=false' +
  '&filler_words=false';

export type TranscriptResult = {
  transcript: string;
  source: TranscriptSource;
};

function getAudioMimeType(audioUri: string): string {
  const cleanUri = audioUri.split('?')[0]?.toLowerCase() ?? '';
  if (cleanUri.endsWith('.m4a') || cleanUri.endsWith('.mp4')) return 'audio/mp4';
  if (cleanUri.endsWith('.aac')) return 'audio/aac';
  if (cleanUri.endsWith('.wav')) return 'audio/wav';
  if (cleanUri.endsWith('.caf')) return 'audio/x-caf';
  if (cleanUri.endsWith('.3gp')) return 'audio/3gpp';
  return 'application/octet-stream';
}

export async function transcribeAudio(audioUri: string): Promise<TranscriptResult> {
  try {
    if (!DEEPGRAM_API_KEY) {
      console.warn('Deepgram API key missing.');
      return { transcript: '', source: 'fallback_missing_api_key' };
    }

    const base64 = await readAsStringAsync(audioUri, {
      encoding: EncodingType.Base64,
    });

    const binaryString = atob(base64);
    const buffer = new Uint8Array(binaryString.length);
    for (let i = 0; i < binaryString.length; i++) {
      buffer[i] = binaryString.charCodeAt(i);
    }

    const response = await fetch(DEEPGRAM_URL, {
      method: 'POST',
      headers: {
        Authorization: `Token ${DEEPGRAM_API_KEY}`,
        'Content-Type': getAudioMimeType(audioUri),
      },
      body: buffer,
    });

    if (!response.ok) {
      console.warn('Deepgram error:', response.status, await response.text());
      return { transcript: '', source: 'fallback_api_error' };
    }

    const data = await response.json();
    const transcript: string =
      data?.results?.channels?.[0]?.alternatives?.[0]?.transcript ?? '';

    return {
      transcript: transcript.trim(),
      source: 'deepgram',
    };
  } catch (err) {
    console.warn('transcribeAudio error:', err);
    return { transcript: '', source: 'fallback_api_error' };
  }
}
