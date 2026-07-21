import { StyleSheet, Text, View } from 'react-native';

export function ScoreCard({
  label,
  risk = false,
  score,
}: {
  label: string;
  risk?: boolean;
  score: number;
}) {
  const warning = risk && score > 20 && score <= 40;
  const danger = risk && score > 40;
  return (
    <View
      style={[
        styles.card,
        warning && styles.warningCard,
        danger && styles.dangerCard,
      ]}
    >
      <Text style={styles.score}>{score}</Text>
      <Text style={styles.label}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#111f19',
    borderColor: '#223a2f',
    borderRadius: 14,
    borderWidth: 1,
    minWidth: '30%',
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  warningCard: { backgroundColor: '#2a2415', borderColor: '#65552a' },
  dangerCard: { backgroundColor: '#281918', borderColor: '#54302c' },
  score: { color: '#f2fff8', fontSize: 20, fontWeight: '900' },
  label: { color: '#879b91', fontSize: 11, marginTop: 4 },
});
