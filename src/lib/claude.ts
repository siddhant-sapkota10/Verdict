import { CLAUDE_API_KEY } from '../constants/config';
import { DebateVerdict } from '../types/verdict';

const FALLBACK: DebateVerdict = {
  user: {
    argument_clarity: 72,
    evidence_quality: 68,
    persuasiveness: 75,
    rebuttal_effectiveness: 70,
    total: 71,
  },
  opponent: {
    argument_clarity: 65,
    evidence_quality: 60,
    persuasiveness: 63,
    rebuttal_effectiveness: 58,
    total: 62,
  },
  winner: 'user',
  winner_reasoning:
    'The user made a clearer and more structured argument. Their use of specific examples gave them the edge.',
};

export async function judgeDebate(
  topic: string,
  transcript1: string,
  transcript2: string,
): Promise<DebateVerdict> {
  if (!CLAUDE_API_KEY) {
    console.warn('Claude API key missing, using fallback verdict.');
    return FALLBACK;
  }

  const prompt = `Two people debated this topic: ${topic}

Debater 1 (User) said: ${transcript1}
Debater 2 (Opponent) said: ${transcript2}

Score each debater from 0 to 100 on:
- argument_clarity
- evidence_quality
- persuasiveness
- rebuttal_effectiveness

Compute total as the average of all 4 scores.
You are judging a debate and must deliver a verdict that is:
- confident
- slightly dramatic
- emotionally engaging
- memorable in tone

The winner_reasoning must:
- be exactly 2 sentences
- clearly state WHO won
- include a strong reason why
- feel like something someone would screenshot and share

Examples of tone:
- "You controlled the debate from the start..."
- "The opponent never recovered after your main point..."
- "This wasn't even close..."

Do NOT:
- be neutral
- hedge by saying both sides were equally good
- be overly long
- be toxic or insulting

Return ONLY this raw JSON, no markdown, no explanation:
{
  "user": {
    "argument_clarity": number,
    "evidence_quality": number,
    "persuasiveness": number,
    "rebuttal_effectiveness": number,
    "total": number
  },
  "opponent": {
    "argument_clarity": number,
    "evidence_quality": number,
    "persuasiveness": number,
    "rebuttal_effectiveness": number,
    "total": number
  },
  "winner": "user" | "opponent",
  "winner_reasoning": string
}`;

  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': CLAUDE_API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-sonnet-4-6',
        max_tokens: 1000,
        messages: [{ role: 'user', content: prompt }],
      }),
    });

    if (!response.ok) {
      console.warn('Claude API error:', response.status);
      return FALLBACK;
    }

    const data = await response.json();
    const raw: string = data?.content?.[0]?.text ?? '';

    // Strip accidental markdown code fences
    const cleaned = raw.replace(/```(?:json)?/g, '').trim();

    const parsed = JSON.parse(cleaned) as DebateVerdict;
    return parsed;
  } catch (err) {
    console.warn('judgeDebate failed, using fallback:', err);
    return FALLBACK;
  }
}
