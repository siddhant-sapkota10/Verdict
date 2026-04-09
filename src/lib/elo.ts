export function calculateEloChange(
  userElo: number,
  opponentElo: number,
  didWin: boolean,
  scoreDifference: number,
) {
  void userElo;
  void opponentElo;

  let change = 10;

  if (scoreDifference > 15) {
    change += 5;
  } else if (scoreDifference < 5) {
    change -= 2;
  }

  const clamped = Math.max(5, Math.min(20, change));
  return didWin ? clamped : -clamped;
}
