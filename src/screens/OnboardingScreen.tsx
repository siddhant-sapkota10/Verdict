import React, { useEffect, useRef, useState } from 'react';
import {
  SafeAreaView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';

import { trackEvent } from '../lib/analytics';
import { completeOnboarding } from '../lib/onboarding';
import { RootStackParamList } from '../types';

type Props = NativeStackScreenProps<RootStackParamList, 'Onboarding'>;

const BG = '#0d0d0d';
const CARD_BG = '#151515';
const BORDER = '#2a2a2a';
const TEXT = '#ffffff';
const TEXT_MUTED = '#8a8a8a';
const GREEN = '#1DB954';

const SLIDES = [
  {
    title: 'Argue. Win. Get the verdict.',
    subtitle: 'Debate anything. AI decides who wins.',
    visualTitle: 'DEBATE',
    visualPrimary: 'You make the case.',
    visualSecondary: 'ProveBall scores the round.',
  },
  {
    title: 'Speak your argument',
    subtitle: 'You get 60 seconds to make your case',
    visualTitle: '60 SECONDS',
    visualPrimary: 'Talk like a real fan.',
    visualSecondary: 'Fast, direct, no typing needed.',
  },
  {
    title: 'Climb the ranks',
    subtitle: 'Win debates, increase your ELO, build your streak',
    visualTitle: 'PROGRESSION',
    visualPrimary: '+ ELO for big wins',
    visualSecondary: 'Streaks make every rematch matter.',
  },
] as const;

export default function OnboardingScreen({ navigation }: Props) {
  const [index, setIndex] = useState(0);
  const hasTrackedStartRef = useRef(false);
  const [submitting, setSubmitting] = useState(false);

  const slide = SLIDES[index];
  const isLastSlide = index === SLIDES.length - 1;

  useEffect(() => {
    if (hasTrackedStartRef.current) {
      return;
    }

    hasTrackedStartRef.current = true;
    void trackEvent('onboarding_started');
  }, []);

  async function finishOnboarding(eventName: 'onboarding_completed' | 'onboarding_skipped') {
    if (submitting) {
      return;
    }

    setSubmitting(true);
    await completeOnboarding();
    void trackEvent(eventName, { completed_screen_index: index });
    navigation.reset({ index: 0, routes: [{ name: 'MainTabs' }] });
  }

  function handleNext() {
    if (isLastSlide) {
      void finishOnboarding('onboarding_completed');
      return;
    }

    setIndex((current) => Math.min(current + 1, SLIDES.length - 1));
  }

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" backgroundColor={BG} />
      <View style={styles.container}>
        <View style={styles.topRow}>
          <Text style={styles.progressText}>
            {index + 1} / {SLIDES.length}
          </Text>
          <TouchableOpacity
            onPress={() => {
              void finishOnboarding('onboarding_skipped');
            }}
            disabled={submitting}
            activeOpacity={0.75}
          >
            <Text style={styles.skipText}>Skip</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.content}>
          <View style={styles.visualCard}>
            <Text style={styles.visualLabel}>{slide.visualTitle}</Text>
            <View style={styles.mockArena}>
              <View style={styles.mockLane}>
                <Text style={styles.mockLaneLabel}>YOU</Text>
                <View style={styles.mockBarPrimary} />
              </View>
              <View style={styles.mockVs}>
                <Text style={styles.mockVsText}>VS</Text>
              </View>
              <View style={styles.mockLane}>
                <Text style={styles.mockLaneLabel}>VERDICT</Text>
                <View style={styles.mockBarSecondary} />
              </View>
            </View>
            <Text style={styles.visualPrimary}>{slide.visualPrimary}</Text>
            <Text style={styles.visualSecondary}>{slide.visualSecondary}</Text>
          </View>

          <View style={styles.copyBlock}>
            <Text style={styles.title}>{slide.title}</Text>
            <Text style={styles.subtitle}>{slide.subtitle}</Text>
          </View>
        </View>

        <View style={styles.footer}>
          <View style={styles.dotsRow}>
            {SLIDES.map((item, slideIndex) => (
              <View
                key={item.title}
                style={[
                  styles.dot,
                  slideIndex === index && styles.dotActive,
                ]}
              />
            ))}
          </View>

          <TouchableOpacity
            style={styles.primaryButton}
            onPress={handleNext}
            disabled={submitting}
            activeOpacity={0.85}
          >
            <Text style={styles.primaryButtonText}>
              {isLastSlide ? 'Start debating' : 'Next'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: BG,
  },
  container: {
    flex: 1,
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 24,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 18,
  },
  progressText: {
    fontSize: 12,
    fontWeight: '800',
    color: GREEN,
    letterSpacing: 1,
  },
  skipText: {
    fontSize: 14,
    fontWeight: '700',
    color: TEXT_MUTED,
  },
  content: {
    flex: 1,
    justifyContent: 'center',
  },
  visualCard: {
    backgroundColor: CARD_BG,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 22,
    padding: 20,
    marginBottom: 28,
  },
  visualLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: GREEN,
    letterSpacing: 1.4,
    marginBottom: 16,
  },
  mockArena: {
    backgroundColor: '#101010',
    borderWidth: 1,
    borderColor: '#1f1f1f',
    borderRadius: 18,
    padding: 16,
    marginBottom: 16,
  },
  mockLane: {
    backgroundColor: '#181818',
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 14,
    padding: 12,
  },
  mockLaneLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: TEXT_MUTED,
    letterSpacing: 1.2,
    marginBottom: 8,
  },
  mockBarPrimary: {
    height: 12,
    width: '72%',
    borderRadius: 999,
    backgroundColor: GREEN,
  },
  mockBarSecondary: {
    height: 12,
    width: '60%',
    borderRadius: 999,
    backgroundColor: '#3a3a3a',
  },
  mockVs: {
    alignItems: 'center',
    paddingVertical: 12,
  },
  mockVsText: {
    fontSize: 12,
    fontWeight: '900',
    color: TEXT,
    letterSpacing: 1.8,
  },
  visualPrimary: {
    fontSize: 18,
    fontWeight: '800',
    color: TEXT,
    marginBottom: 6,
  },
  visualSecondary: {
    fontSize: 13,
    fontWeight: '500',
    color: TEXT_MUTED,
    lineHeight: 18,
  },
  copyBlock: {
    gap: 12,
  },
  title: {
    fontSize: 38,
    fontWeight: '900',
    color: TEXT,
    letterSpacing: -1.1,
    lineHeight: 42,
  },
  subtitle: {
    fontSize: 16,
    fontWeight: '500',
    color: TEXT_MUTED,
    lineHeight: 23,
    maxWidth: 320,
  },
  footer: {
    gap: 16,
  },
  dotsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 999,
    backgroundColor: '#2f2f2f',
  },
  dotActive: {
    width: 26,
    backgroundColor: GREEN,
  },
  primaryButton: {
    backgroundColor: GREEN,
    borderRadius: 16,
    paddingVertical: 18,
    alignItems: 'center',
  },
  primaryButtonText: {
    fontSize: 17,
    fontWeight: '900',
    color: '#000000',
    letterSpacing: 0.2,
  },
});
