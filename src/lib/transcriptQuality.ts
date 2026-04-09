export type TranscriptValidationResult = {
  isValid: boolean;
  reason?: string;
};

const FILLER_WORDS = new Set([
  'um',
  'uh',
  'like',
  'you',
  'know',
  'sort',
  'kind',
  'basically',
  'literally',
  'hmm',
  'huh',
  'ah',
  'er',
  'mm',
]);

function normalizeWhitespace(text: string) {
  return text.replace(/\s+/g, ' ').trim();
}

function splitWords(text: string) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9'\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

function countMeaningfulWords(words: string[]) {
  return words.filter((word) => word.length > 2 && !FILLER_WORDS.has(word)).length;
}

function hasRepeatedNonsense(words: string[]) {
  if (words.length < 6) {
    return false;
  }

  let repeatedPairs = 0;
  for (let i = 0; i < words.length - 1; i += 1) {
    if (words[i] === words[i + 1]) {
      repeatedPairs += 1;
    }
  }

  const uniqueCount = new Set(words).size;
  return repeatedPairs >= 2 || uniqueCount <= Math.ceil(words.length / 3);
}

function looksLikeSentence(text: string) {
  return /[a-zA-Z].+\s[a-zA-Z]/.test(text);
}

export function cleanTranscript(transcript: string): string {
  const trimmed = normalizeWhitespace(transcript);
  if (!trimmed) {
    return '';
  }

  const words = splitWords(trimmed);
  const cleanedWords = words.filter((word, index) => {
    const prev = words[index - 1];
    if (FILLER_WORDS.has(word) && prev === word) {
      return false;
    }
    return true;
  });

  const rebuilt = normalizeWhitespace(cleanedWords.join(' '));
  if (!rebuilt) {
    return '';
  }

  const withCapital = rebuilt.charAt(0).toUpperCase() + rebuilt.slice(1);
  return /[.!?]$/.test(withCapital) ? withCapital : `${withCapital}.`;
}

export function validateTranscript(transcript: string): TranscriptValidationResult {
  const cleaned = normalizeWhitespace(transcript);
  const words = splitWords(cleaned);
  const meaningfulWords = countMeaningfulWords(words);

  if (!cleaned) {
    return {
      isValid: false,
      reason: 'No transcript was captured.',
    };
  }

  if (meaningfulWords < 9) {
    return {
      isValid: false,
      reason: 'Your argument was too short to judge fairly.',
    };
  }

  if (!looksLikeSentence(cleaned)) {
    return {
      isValid: false,
      reason: 'We could not detect a clear argument structure.',
    };
  }

  const fillerRatio = words.length === 0 ? 1 : (words.length - meaningfulWords) / words.length;
  if (fillerRatio > 0.45) {
    return {
      isValid: false,
      reason: 'The transcript sounded mostly like filler words.',
    };
  }

  if (hasRepeatedNonsense(words)) {
    return {
      isValid: false,
      reason: 'The transcript repeated too much to judge reliably.',
    };
  }

  return { isValid: true };
}

export function shouldWarnAboutTranscriptQuality(
  rawTranscript: string,
  cleanedTranscript: string,
): boolean {
  const rawWords = splitWords(rawTranscript);
  const cleanedWords = splitWords(cleanedTranscript);

  if (rawWords.length === 0 || cleanedWords.length === 0) {
    return false;
  }

  return rawWords.length - cleanedWords.length >= 3 || cleanedTranscript.length < 90;
}
