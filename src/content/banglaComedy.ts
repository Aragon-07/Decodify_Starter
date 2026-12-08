/**
 * Bangladeshi / Dhaka comedy callouts, taunts, and flavor lines used across
 * gameplay events, boss fights, pause breaks, and victory/game-over screens.
 */

export const BANGLA_POPUPS = {
  stomp: ['DHISHUM!', 'CHAPPA!', 'BHORTA!', 'KOP!', 'MAMA OUT!', 'CHUP!'],
  spring: ['URE BABA!', 'ROCKET MAMA!', 'SIUUUU!', 'UPORE JAO!'],
  dash: ['CHOLEN BHAI!', 'ZOOOM!', 'BYPASS!', 'HAAWA!'],
  coin: ['TAKA!', 'CHA BILL!', 'EKSHOH!', 'BKASH!', 'CHANDA!'],
  hurt: ['AARE MAMA!', 'ORE BAAP RE!', 'CHOT!', 'BETHAAA!'],
  carBoard: ['CHOLEN MAMA!', 'CHEPE JAA!', 'GULISTAN EXPRESS!'],
  carFlip: ['WHEEE MAMA!', 'DHAKA STUNT!', 'BAAP RE BAAP!'],
  bossDodge: [
    'MISS KORSO!',
    'EITO SIDE!',
    'PARBA NA BHAI!',
    'NOOB SHOT!',
    'CATCH ME MAMA!',
  ],
  bossAttack: ['KHA EIBAR!', 'BLADE NAW!', 'JUMP DE BHAI!', 'GURUM!'],
  bossHit: ['OUCH MAMA!', 'LAGSE TOH!', 'KOTHAY?!', 'EITA KI MARLA!'],
  bossLevelUp: ['EIBAR ASOL KHELA!', 'FULL GOROM MAMA!'],
} as const;

export const BANGLA_PAUSE_LINES = [
  'Cha-Biskut Break! Thanda hoye jabe kintu!',
  'Shahbag signal e atke gesi bhai...',
  'Loadshedding na, ektu chill korchi!',
  'Singara-Somucha order dichi, wait koro!',
] as const;

export const BANGLA_VICTORY_LINES = [
  'SHABASH! Ekdom joss khelso!',
  'OP LEVEL CLEAR! Ajke amar treat!',
  'DHAKA RECORD BROKEN! Chacha proud of you!',
] as const;

export const BANGLA_GAMEOVER_LINES = [
  'Aare mama! Ek cup lal cha kheye abar asho!',
  'Effort kom hoise bhai — Retry chapo!',
  'Jibonjuddhe atke gelam! Abar try koro champion!',
] as const;

export function pickFunny(list: readonly string[]): string {
  return list[Math.floor(Math.random() * list.length)] ?? list[0] ?? '';
}
