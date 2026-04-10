import { CLAUDE_API_KEY } from '../constants/config';
import {
  AIDifficulty,
  DebateFeedback,
  DebateRoom,
  RoomVerdict,
  ScoreBreakdown,
} from '../types';

const MODEL = 'claude-sonnet-4-20250514';
let claudeQueue: Promise<unknown> = Promise.resolve();
const inFlightByKey = new Map<string, Promise<string | null>>();

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function zeroScores(): ScoreBreakdown {
  return {
    argument_clarity: 0,
    evidence_quality: 0,
    persuasiveness: 0,
    rebuttal_effectiveness: 0,
    total: 0,
  };
}

function perfectScores(): ScoreBreakdown {
  return {
    argument_clarity: 100,
    evidence_quality: 100,
    persuasiveness: 100,
    rebuttal_effectiveness: 100,
    total: 100,
  };
}

function isBlank(text: string | null | undefined): boolean {
  return !text || text.trim().length < 5;
}

function clampScore(value: unknown): number {
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric)) return 0;
  return Math.min(100, Math.max(0, Math.round(numeric)));
}

function normalizeScores(scores: Partial<ScoreBreakdown> | null | undefined): ScoreBreakdown {
  const argumentClarity = clampScore(scores?.argument_clarity);
  const evidenceQuality = clampScore(scores?.evidence_quality);
  const persuasiveness = clampScore(scores?.persuasiveness);
  const rebuttalEffectiveness = clampScore(scores?.rebuttal_effectiveness);

  return {
    argument_clarity: argumentClarity,
    evidence_quality: evidenceQuality,
    persuasiveness,
    rebuttal_effectiveness: rebuttalEffectiveness,
    total: Math.round(
      (argumentClarity + evidenceQuality + persuasiveness + rebuttalEffectiveness) / 4,
    ),
  };
}

function resolveWinnerSide(
  preferredWinner: 'for' | 'against',
  forTotal: number,
  againstTotal: number,
): 'for' | 'against' {
  if (forTotal > againstTotal) return 'for';
  if (againstTotal > forTotal) return 'against';
  return preferredWinner;
}

function buildWinnerReasoning(
  winnerSide: 'for' | 'against',
  loserSide: 'for' | 'against',
): string {
  return `${winnerSide.toUpperCase()} wins because that side delivered the stronger overall football case. ${loserSide.toUpperCase()} had moments, but the winning side was clearer, better supported, and more convincing across the debate.`;
}

function countMatches(text: string, pattern: RegExp): number {
  return text.match(pattern)?.length ?? 0;
}

function heuristicScoreTranscript(transcript: string): ScoreBreakdown {
  const clean = transcript.trim();
  if (!clean) return zeroScores();

  const words = clean.split(/\s+/).filter(Boolean);
  const wordCount = words.length;
  const sentenceCount = clean.split(/[.!?]+/).filter((part) => part.trim().length > 0).length;
  const numberMentions = countMatches(clean, /\b\d+(?:\.\d+)?\b/g);
  const footballTerms = countMatches(
    clean,
    /\b(goal|assist|trophy|champions league|world cup|premier league|la liga|ballon d'or|final|season|match|club|player|manager|stat|league)\b/gi,
  );
  const rebuttalTerms = countMatches(
    clean,
    /\bbut|however|although|yet|still|while|because|unlike|instead|whereas\b/gi,
  );

  const argumentClarity = clampScore(
    45 + Math.min(25, sentenceCount * 5) + Math.min(15, wordCount / 12),
  );
  const evidenceQuality = clampScore(
    35 + Math.min(22, footballTerms * 4) + Math.min(18, numberMentions * 6),
  );
  const persuasiveness = clampScore(
    42 + Math.min(24, wordCount / 10) + Math.min(12, rebuttalTerms * 4),
  );
  const rebuttalEffectiveness = clampScore(
    28 + Math.min(32, rebuttalTerms * 7) + Math.min(12, footballTerms * 2),
  );

  return normalizeScores({
    argument_clarity: argumentClarity,
    evidence_quality: evidenceQuality,
    persuasiveness,
    rebuttal_effectiveness: rebuttalEffectiveness,
  });
}

function strongestPoint(transcript: string): string {
  const clean = transcript.trim();
  if (!clean) return 'No meaningful argument was submitted.';
  const sentence =
    clean.split(/(?<=[.!?])\s+/).find((part) => part.trim().length > 24) ?? clean;
  return sentence.trim();
}

function biggestWeakness(transcript: string): string {
  const wordCount = transcript.trim().split(/\s+/).filter(Boolean).length;
  if (wordCount < 30) {
    return 'The argument was too brief to develop its best point with enough detail.';
  }
  if (!/\b\d+(?:\.\d+)?\b/.test(transcript) && !/\b(goal|assist|trophy|league|season|final|club|player)\b/i.test(transcript)) {
    return 'The case needed more specific football examples or evidence to fully land.';
  }
  if (!/\bbut|however|although|yet|still|while|unlike|instead|whereas\b/i.test(transcript)) {
    return 'The argument made its own case well enough but did not directly rebut the other side strongly.';
  }
  return 'The argument was solid overall, but a few points could have been stated more sharply.';
}

function buildFallbackAIArgument(
  aiSide: 'for' | 'against',
  difficulty: AIDifficulty,
  topic: string,
): string {
  const opener =
    aiSide === 'for'
      ? 'I am backing the FOR side here because the football evidence points that way.'
      : 'I am taking the AGAINST side because that claim does not hold up under proper football scrutiny.';

  const difficultyLine: Record<AIDifficulty, string> = {
    easy: 'At the simplest level, the stronger view is the one that matches the clearest football reality.',
    medium: 'When you compare impact, consistency, and context, the stronger side becomes pretty clear.',
    hard: 'Once you look at the details instead of the headline claim, the stronger football case is obvious.',
    legendary: 'Strip away the hype and judge this on elite football standards, and the better side is unmistakable.',
  };

  return `${opener} ${difficultyLine[difficulty]} On this topic, ${topic.toLowerCase()} and the best argument is the one backed by clearer examples, stronger context, and the more convincing football logic.`;
}

function fallbackAIVerdict(
  userSide: 'for' | 'against',
  userTranscript: string,
  aiTranscript: string,
): {
  winnerSide: 'for' | 'against';
  winnerReasoning: string;
  userScores: ScoreBreakdown;
  aiScores: ScoreBreakdown;
  userTotal: number;
  aiTotal: number;
  userBest?: string;
  userWorst?: string;
  aiBest?: string;
  aiWorst?: string;
} {
  const userScores = heuristicScoreTranscript(userTranscript);
  const aiScores = heuristicScoreTranscript(aiTranscript);
  const aiSide: 'for' | 'against' = userSide === 'for' ? 'against' : 'for';
  const winnerSide = userScores.total >= aiScores.total ? userSide : aiSide;
  const winnerReasoning =
    winnerSide === userSide
      ? 'FOR' === winnerSide.toUpperCase()
        ? 'FOR wins on the strength of the clearer and more convincing football case. The winning side combined better structure with stronger substance.'
        : 'AGAINST wins on the strength of the clearer and more convincing football case. The winning side combined better structure with stronger substance.'
      : 'The opposing side wins because its argument was more complete and better supported. It made the sharper football case across the full debate.';

  return {
    winnerSide,
    winnerReasoning,
    userScores,
    aiScores,
    userTotal: userScores.total,
    aiTotal: aiScores.total,
    userBest: strongestPoint(userTranscript),
    userWorst: biggestWeakness(userTranscript),
    aiBest: strongestPoint(aiTranscript),
    aiWorst: biggestWeakness(aiTranscript),
  };
}

function extractJson(raw: string): string {
  const trimmed = raw.trim();
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    return trimmed;
  }
  return trimmed.slice(firstBrace, lastBrace + 1);
}

async function callClaude(prompt: string): Promise<string | null> {
  return callClaudeQueued('global', prompt);
}

function callClaudeQueued(key: string, prompt: string): Promise<string | null> {
  const existing = inFlightByKey.get(key);
  if (existing) {
    return existing;
  }

  const task = claudeQueue.then(() => callClaudeInternal(prompt));
  claudeQueue = task.catch(() => null);
  inFlightByKey.set(key, task);
  task.finally(() => {
    if (inFlightByKey.get(key) === task) {
      inFlightByKey.delete(key);
    }
  });
  return task;
}

async function callClaudeInternal(prompt: string): Promise<string | null> {
  if (!CLAUDE_API_KEY) {
    console.warn('Claude API key missing.');
    return null;
  }

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': CLAUDE_API_KEY,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        body: JSON.stringify({
          model: MODEL,
          max_tokens: 2048,
          messages: [{ role: 'user', content: prompt }],
        }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.warn('Claude API error:', MODEL, response.status, errorText);

        if (response.status === 529 && attempt < 2) {
          await sleep(700 * (attempt + 1));
          continue;
        }

        if (response.status === 401) {
          console.warn(
            'Claude key fingerprint:',
            CLAUDE_API_KEY ? `...${CLAUDE_API_KEY.slice(-6)}` : '(missing)',
          );
        }

        return null;
      }

      const data = await response.json();
      const raw: string = data?.content?.[0]?.text ?? '';
      return raw.replace(/```(?:json)?/g, '').trim();
    } catch (err) {
      console.warn('callClaude failed:', MODEL, err);
      if (attempt < 2) {
        await sleep(700 * (attempt + 1));
        continue;
      }
    }
  }

  return null;
}

export async function generateAIArgument(
  topic: string,
  aiSide: 'for' | 'against',
  userTranscript: string,
  difficulty: AIDifficulty,
): Promise<string> {
  const fallback =
    aiSide === 'for'
      ? 'The FOR side is clearly correct on this topic. The evidence overwhelmingly supports this position and any serious analysis of the facts makes this obvious.'
      : "The AGAINST position is the only defensible one here. When you look at the actual evidence and real-world outcomes, the opposing view simply doesn't hold up.";

  const difficultyGuide: Record<AIDifficulty, string> = {
    easy: 'Sound like a casual football fan. Keep the argument simple, use one example at most, and do not rebut aggressively.',
    medium: 'Sound solid and informed. Make a clear case with one or two examples and a light rebuttal.',
    hard: 'Sound sharp and competitive. Use specific football examples and directly challenge the opponent where possible.',
    legendary: 'Sound elite and relentless. Be highly structured, specific, and forceful with strong rebuttal pressure.',
  };

  const prompt = `You are an AI football debate opponent. You are arguing the ${aiSide.toUpperCase()} side of this debate topic.

TOPIC: "${topic}"

Your opponent just argued:
"${userTranscript}"

Difficulty: ${difficulty.toUpperCase()}
Style guide: ${difficultyGuide[difficulty]}

Deliver a 30-45 second spoken argument for the ${aiSide.toUpperCase()} side. Rules:
- Write as spoken word with no bullet points or headers
- Be confident and direct, with no hedging
- Reference at least one specific example, player, club, or statistic
- If possible, briefly counter one point the opponent made
- Keep it under 120 words

Return only the argument text.`;

  const raw = await callClaudeQueued(
    `ai-argument:${difficulty}:${aiSide}:${topic}`,
    prompt,
  );
  return raw ?? buildFallbackAIArgument(aiSide, difficulty, topic) ?? fallback;
}

export async function judgeAIDebate(
  topic: string,
  userSide: 'for' | 'against',
  userTranscript: string,
  aiTranscript: string,
  aiDifficulty: AIDifficulty,
): Promise<{
  winnerSide: 'for' | 'against';
  winnerReasoning: string;
  userScores: ScoreBreakdown;
  aiScores: ScoreBreakdown;
  userTotal: number;
  aiTotal: number;
  userBest?: string;
  userWorst?: string;
  aiBest?: string;
  aiWorst?: string;
}> {
  const aiSide: 'for' | 'against' = userSide === 'for' ? 'against' : 'for';

  const aiFallback = {
    winnerSide: 'for' as const,
    winnerReasoning: 'The verdict could not be determined because the judge failed to respond.',
    userScores: zeroScores(),
    aiScores: zeroScores(),
    userTotal: 0,
    aiTotal: 0,
  };

  if (isBlank(userTranscript) && isBlank(aiTranscript)) {
    return {
      ...aiFallback,
      winnerReasoning: 'Neither side submitted an argument, so no winner could be determined.',
    };
  }

  if (isBlank(userTranscript)) {
    return {
      winnerSide: aiSide,
      winnerReasoning: 'The AI wins by default because you submitted no argument.',
      userScores: zeroScores(),
      aiScores: perfectScores(),
      userTotal: 0,
      aiTotal: 100,
    };
  }

  if (isBlank(aiTranscript)) {
    return {
      winnerSide: userSide,
      winnerReasoning: 'You win by default because the AI submitted no argument.',
      userScores: perfectScores(),
      aiScores: zeroScores(),
      userTotal: 100,
      aiTotal: 0,
    };
  }

  const forTranscript = userSide === 'for' ? userTranscript : aiTranscript;
  const againstTranscript = userSide === 'for' ? aiTranscript : userTranscript;
  const calibrationGuide: Record<AIDifficulty, string> = {
    easy: 'The AI difficulty is EASY. Reward the human for clear core reasoning and do not require elite polish to earn strong scores.',
    medium: 'The AI difficulty is MEDIUM. Use a balanced standard and reward substance over perfect wording.',
    hard: 'The AI difficulty is HARD. Keep standards competitive, but still judge the human argument on substance rather than machine-like polish.',
    legendary: 'The AI difficulty is LEGENDARY. Keep the verdict fair, but avoid over-penalising the human for transcript roughness, delivery polish, or not sounding like generated prose.',
  };

  const prompt = `You are judging a football debate between a human player and an AI opponent.

TOPIC: "${topic}"

SIDE FOR argued:
"${forTranscript}"

SIDE AGAINST argued:
"${againstTranscript}"

Judge only the quality of the arguments in the transcript. Do not reward or punish either side for speaking first, speaking second, being human, or being AI.
This is PLAYER VS AI mode, so calibrate scores fairly for a human speaker debating a generated AI response.
${calibrationGuide[aiDifficulty]}

Score each side 0-100 on four dimensions:
- argument_clarity
- evidence_quality
- persuasiveness
- rebuttal_effectiveness

winner_reasoning must be exactly 2 sentences. Name the winning SIDE in capitals: FOR or AGAINST.

for_best / against_best: one sentence naming the single strongest point made.
for_worst / against_worst: one sentence naming the single biggest weakness.

Return only raw JSON:
{
  "for": { "argument_clarity": number, "evidence_quality": number, "persuasiveness": number, "rebuttal_effectiveness": number },
  "against": { "argument_clarity": number, "evidence_quality": number, "persuasiveness": number, "rebuttal_effectiveness": number },
  "winner_side": "for" | "against",
  "winner_reasoning": string,
  "for_best": string,
  "for_worst": string,
  "against_best": string,
  "against_worst": string
}`;

  const raw = await callClaudeQueued(
    `ai-judge:${aiDifficulty}:${topic}:${userSide}`,
    prompt,
  );
  if (!raw) return fallbackAIVerdict(userSide, userTranscript, aiTranscript);

  try {
    const parsed = JSON.parse(extractJson(raw)) as {
      for: ScoreBreakdown;
      against: ScoreBreakdown;
      winner_side: 'for' | 'against';
      winner_reasoning: string;
      for_best: string;
      for_worst: string;
      against_best: string;
      against_worst: string;
    };

    const forScores = normalizeScores(parsed.for);
    const againstScores = normalizeScores(parsed.against);
    const userScores = userSide === 'for' ? forScores : againstScores;
    const aiScores = userSide === 'for' ? againstScores : forScores;

    const resolvedWinnerSide = resolveWinnerSide(
      parsed.winner_side,
      forScores.total,
      againstScores.total,
    );
    const winnerReasoning =
      resolvedWinnerSide === parsed.winner_side
        ? parsed.winner_reasoning
        : buildWinnerReasoning(
            resolvedWinnerSide,
            resolvedWinnerSide === 'for' ? 'against' : 'for',
          );

    return {
      winnerSide: resolvedWinnerSide,
      winnerReasoning,
      userScores,
      aiScores,
      userTotal: userScores.total,
      aiTotal: aiScores.total,
      userBest: userSide === 'for' ? parsed.for_best : parsed.against_best,
      userWorst: userSide === 'for' ? parsed.for_worst : parsed.against_worst,
      aiBest: userSide === 'for' ? parsed.against_best : parsed.for_best,
      aiWorst: userSide === 'for' ? parsed.against_worst : parsed.for_worst,
    };
  } catch (err) {
    console.warn('judgeAIDebate parse failed:', err, raw);
    return aiFallback;
  }
}

export async function judgeRoomDebate(room: DebateRoom): Promise<RoomVerdict> {
  const forSide = room.host_side === 'for' ? 'host' : 'guest';
  const forTranscript =
    forSide === 'host' ? room.host_transcript : room.guest_transcript;
  const againstTranscript =
    forSide === 'host' ? room.guest_transcript : room.host_transcript;

  const speaker1Slot = room.speaker_order?.[0] ?? 'host';
  const speaker1Side =
    speaker1Slot === 'host' ? room.host_side : room.guest_side;

  const bothBlank = isBlank(forTranscript) && isBlank(againstTranscript);
  const forBlank = isBlank(forTranscript);
  const againstBlank = isBlank(againstTranscript);

  if (bothBlank) {
    return {
      winner_side: 'for',
      winner_user_id: null,
      winner_reasoning: 'Neither side submitted an argument, so no winner could be determined.',
      host_scores: zeroScores(),
      guest_scores: zeroScores(),
      host_total: 0,
      guest_total: 0,
    };
  }

  if (forBlank || againstBlank) {
    const winnerSide: 'for' | 'against' = forBlank ? 'against' : 'for';
    return {
      winner_side: winnerSide,
      winner_user_id: null,
      winner_reasoning: `The ${winnerSide.toUpperCase()} side wins by default because their opponent submitted no argument.`,
      host_scores: room.host_side === winnerSide ? perfectScores() : zeroScores(),
      guest_scores: room.guest_side === winnerSide ? perfectScores() : zeroScores(),
      host_total: room.host_side === winnerSide ? 100 : 0,
      guest_total: room.guest_side === winnerSide ? 100 : 0,
    };
  }

  const prompt = `You are judging a live 1v1 voice football debate.

TOPIC: "${room.topic_motion}"

SIDE FOR argued:
"${forTranscript ?? '(no argument submitted)'}"

SIDE AGAINST argued:
"${againstTranscript ?? '(no argument submitted)'}"

Note: ${speaker1Slot} (arguing ${speaker1Side ?? 'unknown'}) spoke first.

Judge only the quality of the arguments in the transcript. Do not reward or punish either side for speaking first, speaking second, or player identity.

Score each side 0-100 on four dimensions:
- argument_clarity: How clear and structured the argument was
- evidence_quality: Use of facts, stats, examples
- persuasiveness: Overall persuasive impact
- rebuttal_effectiveness: How well they countered the opposing position

winner_reasoning must be exactly 2 sentences. Name the winning SIDE in capitals: FOR or AGAINST. Give one specific reason.

for_best / against_best: one sentence naming the single strongest point they made.
for_worst / against_worst: one sentence naming the single biggest weakness in their argument.

Return only raw JSON:
{
  "for": { "argument_clarity": number, "evidence_quality": number, "persuasiveness": number, "rebuttal_effectiveness": number },
  "against": { "argument_clarity": number, "evidence_quality": number, "persuasiveness": number, "rebuttal_effectiveness": number },
  "winner_side": "for" | "against",
  "winner_reasoning": string,
  "for_best": string,
  "for_worst": string,
  "against_best": string,
  "against_worst": string
}`;

  const roomFallback: RoomVerdict = {
    winner_side: 'for',
    winner_user_id: null,
    winner_reasoning: 'The verdict could not be determined because the judge failed to respond.',
    host_scores: zeroScores(),
    guest_scores: zeroScores(),
    host_total: 0,
    guest_total: 0,
  };

  const roomKey = `room-judge:${room.id}:${room.updated_at}`;
  const raw = await callClaudeQueued(roomKey, prompt);
  if (!raw) return roomFallback;

  try {
    const parsed = JSON.parse(extractJson(raw)) as {
      for: ScoreBreakdown;
      against: ScoreBreakdown;
      winner_side: 'for' | 'against';
      winner_reasoning: string;
      for_best: string;
      for_worst: string;
      against_best: string;
      against_worst: string;
    };

    const hostIsFor = room.host_side === 'for';
    const forScores = normalizeScores(parsed.for);
    const againstScores = normalizeScores(parsed.against);
    const hostScores = hostIsFor ? forScores : againstScores;
    const guestScores = hostIsFor ? againstScores : forScores;

    const feedback: DebateFeedback = {
      host_best: hostIsFor ? parsed.for_best : parsed.against_best,
      host_worst: hostIsFor ? parsed.for_worst : parsed.against_worst,
      guest_best: hostIsFor ? parsed.against_best : parsed.for_best,
      guest_worst: hostIsFor ? parsed.against_worst : parsed.for_worst,
    };

    const resolvedWinnerSide = resolveWinnerSide(
      parsed.winner_side,
      forScores.total,
      againstScores.total,
    );
    const winnerReasoning =
      resolvedWinnerSide === parsed.winner_side
        ? parsed.winner_reasoning
        : buildWinnerReasoning(
            resolvedWinnerSide,
            resolvedWinnerSide === 'for' ? 'against' : 'for',
          );

    return {
      winner_side: resolvedWinnerSide,
      winner_user_id: null,
      winner_reasoning: winnerReasoning,
      host_scores: hostScores,
      guest_scores: guestScores,
      host_total: hostScores.total,
      guest_total: guestScores.total,
      feedback,
    };
  } catch (err) {
    console.warn('judgeRoomDebate parse failed:', err, raw);
    return roomFallback;
  }
}
