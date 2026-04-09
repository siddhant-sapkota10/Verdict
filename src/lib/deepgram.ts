import { readAsStringAsync, EncodingType } from 'expo-file-system/legacy';

import { DEEPGRAM_API_KEY } from '../constants/config';
import { TranscriptSource } from '../types';

const DEEPGRAM_URL = 'https://api.deepgram.com/v1/listen?model=nova-2&language=en';

const FALLBACK_TRANSCRIPT =
  'I believe this topic matters because consistency, impact, and context should weigh more than a single headline stat.';

export type TranscriptResult = {
  transcript: string;
  source: TranscriptSource;
};

export function buildFallbackTranscriptResult(
  source: Extract<
    TranscriptSource,
    'fallback_no_audio' | 'fallback_missing_api_key' | 'fallback_api_error'
  >,
): TranscriptResult {
  return {
    transcript: FALLBACK_TRANSCRIPT,
    source,
  };
}

export async function transcribeAudio(audioUri: string): Promise<TranscriptResult> {
  try {
    if (!DEEPGRAM_API_KEY) {
      console.warn('Deepgram API key missing, using fallback transcript.');
      return buildFallbackTranscriptResult('fallback_missing_api_key');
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
        'Content-Type': 'audio/m4a',
      },
      body: buffer,
    });

    if (!response.ok) {
      console.warn('Deepgram error:', response.status, await response.text());
      return buildFallbackTranscriptResult('fallback_api_error');
    }

    const data = await response.json();
    const transcript: string =
      data?.results?.channels?.[0]?.alternatives?.[0]?.transcript ?? '';

    const cleanedTranscript = transcript.trim();
    if (!cleanedTranscript) {
      return buildFallbackTranscriptResult('fallback_api_error');
    }

    return {
      transcript: cleanedTranscript,
      source: 'deepgram',
    };
  } catch (err) {
    console.warn('transcribeAudio error:', err);
    return buildFallbackTranscriptResult('fallback_api_error');
  }
}
