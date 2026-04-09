import { CLAUDE_API_KEY } from '../constants/config';
import { OpponentMode, PrototypeDifficulty } from '../types';

const TONES = [
  'confident',
  'dismissive',
  'analytical',
  'sarcastic',
  'fiery',
] as const;

type OpponentTone = (typeof TONES)[number];

function pickTone(
  preferMeasured = false,
  difficulty: PrototypeDifficulty = 'adaptive',
): OpponentTone {
  if (difficulty === 'harder') {
    return Math.random() > 0.5 ? 'fiery' : 'dismissive';
  }

  if (difficulty === 'easier') {
    return Math.random() > 0.5 ? 'analytical' : 'confident';
  }

  if (preferMeasured) {
    return Math.random() > 0.5 ? 'analytical' : 'confident';
  }

  return TONES[Math.floor(Math.random() * TONES.length)];
}

function inferFallbackCounter(topic: string, userTranscript: string) {
  const combined = `${topic} ${userTranscript}`.toLowerCase();

  if (combined.includes('salah')) {
    return 'You are acting like consistency ends the debate, but Henry changed how Premier League forwards were judged and Shearer still owns the record.';
  }

  if (combined.includes('messi')) {
    return 'That sounds nice, but greatness arguments fall apart when you ignore context, rivals, and how much people stretch nostalgia into proof.';
  }

  if (combined.includes('ronaldo')) {
    return 'You are leaning too hard on output without dealing with the rest of the game, and that is exactly why these debates never get settled by goals alone.';
  }

  if (combined.includes('premier league')) {
    return 'Popularity is not the same thing as quality, and pace alone does not make the Premier League automatically better than every other league.';
  }

  if (combined.includes('manchester city')) {
    return 'You cannot rewrite football history off emotion alone. If you want titles stripped, you need a cleaner sporting case than outrage and suspicion.';
  }

  return 'You are speaking with confidence, but the argument is thinner than you think once you push on the evidence and the alternative side properly.';
}

function buildFallbackResponse(
  topic: string,
  userTranscript: string,
  tone: OpponentTone,
  difficulty: PrototypeDifficulty,
): string {
  const opener =
    tone === 'sarcastic'
      ? 'Come on, that is way too generous.'
      : tone === 'fiery'
        ? 'No, that is not it at all.'
        : tone === 'dismissive'
          ? 'I do not buy that argument.'
          : tone === 'analytical'
            ? 'That sounds neat, but the logic does not really hold up.'
            : 'I strongly disagree with that.';

  if (difficulty === 'harder') {
    return `${opener} ${inferFallbackCounter(
      topic,
      userTranscript,
    )} You need a stronger case than that to survive this debate.`;
  }

  if (difficulty === 'easier') {
    return `${opener} ${inferFallbackCounter(topic, userTranscript)}`;
  }

  return `${opener} ${inferFallbackCounter(topic, userTranscript)}`;
}

export async function generateOpponentResponse(
  topic: string,
  userTranscript: string,
  difficulty: PrototypeDifficulty = 'adaptive',
): Promise<string> {
  const tone = pickTone(userTranscript.length < 120, difficulty);
  const difficultyInstruction =
    difficulty === 'harder'
      ? 'Push harder than usual. Use sharper rebuttals, stronger examples, and more pressure, but still sound like a believable fan.'
      : difficulty === 'easier'
        ? 'Keep the response a little more beatable. Use one or two solid counters, but do not sound hyper-polished or overwhelming.'
        : 'Keep the response balanced and believable for a strong everyday debate opponent.';

  console.log('Opponent generation user transcript:', userTranscript);
  console.log('Opponent generation tone used:', tone);
  console.log('Opponent generation difficulty used:', difficulty);

  if (!CLAUDE_API_KEY) {
    const fallback = buildFallbackResponse(
      topic,
      userTranscript,
      tone,
      difficulty,
    );
    console.log('Opponent response:', fallback);
    return fallback;
  }

  const prompt = `You are a passionate football fan arguing in a debate.

Topic: ${topic}

The other person said:
${userTranscript}

Your tone for this response: ${tone}
Opponent difficulty target: ${difficulty}

Your job:
- Strongly disagree with or challenge their argument
- Be confident and opinionated
- Use football knowledge, examples, or stats if useful
- Sound natural, like a real fan speaking out loud
- Keep it under 80 to 120 words
- Directly attack the logic or evidence from the other person's argument
- Keep the quality human and believable, not superhuman or perfect
- ${difficultyInstruction}

Do NOT:
- sound robotic
- be neutral
- write a long essay
- say "on the other hand"
- use bullet points
- be toxic or abusive

Return ONLY the response text.`;

  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': CLAUDE_API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-3-5-haiku-latest',
        max_tokens: 180,
        temperature: 0.8,
        messages: [{ role: 'user', content: prompt }],
      }),
    });

    if (!response.ok) {
      console.warn('Opponent generation API error:', response.status);
      const fallback = buildFallbackResponse(
        topic,
        userTranscript,
        tone,
        difficulty,
      );
      console.log('Opponent response:', fallback);
      return fallback;
    }

    const data = await response.json();
    const generated = String(data?.content?.[0]?.text ?? '')
      .replace(/```(?:text)?/g, '')
      .trim();

    const cleaned =
      generated.length > 0
        ? generated
        : buildFallbackResponse(topic, userTranscript, tone, difficulty);

    console.log('Opponent response:', cleaned);
    return cleaned;
  } catch (error) {
    console.warn('generateOpponentResponse failed:', error);
    const fallback = buildFallbackResponse(
      topic,
      userTranscript,
      tone,
      difficulty,
    );
    console.log('Opponent response:', fallback);
    return fallback;
  }
}

export const PROTOTYPE_OPPONENT_MODE: OpponentMode = 'mock_opponent';
