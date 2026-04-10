import { supabase } from './supabase';

export async function trackEvent(
  eventName: string,
  properties: Record<string, any> = {},
): Promise<void> {
  try {
    console.log('[analytics]', eventName, properties);

    const {
      data: { user },
    } = await supabase.auth.getUser();

    const { error } = await supabase.from('analytics_events').insert({
      user_id: user?.id ?? null,
      event_name: eventName,
      properties,
    });

    if (error) {
      console.warn('[analytics] insert failed:', error.message);
    }
  } catch (error) {
    console.warn('[analytics] trackEvent failed:', error);
  }
}
