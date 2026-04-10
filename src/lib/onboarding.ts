import AsyncStorage from '@react-native-async-storage/async-storage';

const HAS_SEEN_ONBOARDING_KEY = 'hasSeenOnboarding';
const SHOW_HOME_COACHMARK_KEY = 'showHomeCoachmark';

export async function getHasSeenOnboarding() {
  try {
    return (await AsyncStorage.getItem(HAS_SEEN_ONBOARDING_KEY)) === 'true';
  } catch (error) {
    console.warn('getHasSeenOnboarding failed:', error);
    return false;
  }
}

export async function completeOnboarding() {
  try {
    await AsyncStorage.multiSet([
      [HAS_SEEN_ONBOARDING_KEY, 'true'],
      [SHOW_HOME_COACHMARK_KEY, 'true'],
    ]);
  } catch (error) {
    console.warn('completeOnboarding failed:', error);
  }
}

export async function resetOnboarding() {
  try {
    await AsyncStorage.multiRemove([
      HAS_SEEN_ONBOARDING_KEY,
      SHOW_HOME_COACHMARK_KEY,
    ]);
  } catch (error) {
    console.warn('resetOnboarding failed:', error);
  }
}

export async function consumeHomeCoachmark() {
  try {
    const shouldShow = (await AsyncStorage.getItem(SHOW_HOME_COACHMARK_KEY)) === 'true';

    if (shouldShow) {
      await AsyncStorage.removeItem(SHOW_HOME_COACHMARK_KEY);
    }

    return shouldShow;
  } catch (error) {
    console.warn('consumeHomeCoachmark failed:', error);
    return false;
  }
}
