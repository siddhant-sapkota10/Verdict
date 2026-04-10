import React from 'react';
import { StyleSheet, View } from 'react-native';

type Props = {
  level: number;
  bars?: number;
  color?: string;
  inactiveColor?: string;
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export default function AudioLevelBars({
  level,
  bars = 12,
  color = '#E63946',
  inactiveColor = '#3a3a3a',
}: Props) {
  const normalized = clamp((level + 60) / 60, 0, 1);

  return (
    <View style={styles.row}>
      {Array.from({ length: bars }, (_, index) => {
        const variance = 0.45 + ((index % 4) * 0.16);
        const height = 10 + normalized * 54 * variance;
        const isActive = normalized > index / bars;

        return (
          <View
            key={index}
            style={[
              styles.bar,
              {
                height,
                backgroundColor: isActive ? color : inactiveColor,
                opacity: isActive ? 1 : 0.65,
              },
            ]}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 6,
    height: 72,
    marginBottom: 16,
  },
  bar: {
    width: 8,
    borderRadius: 999,
  },
});
