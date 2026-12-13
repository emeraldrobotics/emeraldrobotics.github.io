/* Where each person is in their own photograph, measured from the picture: the top
   of their head, and the middle of the crest on their chest, in percent. With
   those two, portraits shot from very different distances can be framed alike.
   `printed` photos already have the crest on the shirt; the rest get it drawn. */
export type Portrait = { width: number; height: number; x: number; crest: number; top: number; printed?: boolean };

const PORTRAITS: Record<string, Portrait> = {
  'alex-xu': { width: 1229, height: 1280, x: 50, crest: 65, top: 13.1 },
  'arnav-gupta': { width: 1132, height: 1389, x: 50, crest: 61, top: 8.1 },
  'arpit-panda': { width: 1122, height: 1402, x: 51, crest: 76, top: 8.3 },
  'aryan-guddala': { width: 1086, height: 1448, x: 52, crest: 76, top: 19.1 },
  'corey-wan': { width: 1128, height: 1394, x: 51, crest: 73, top: 16.1 },
  'david-zhang': { width: 1128, height: 1394, x: 50, crest: 72, top: 8.6 },
  'fadhil-kudbudeen': { width: 1086, height: 1448, x: 51, crest: 55, top: 22.1 },
  'gautham-ramalingam': { width: 1210, height: 1300, x: 51, crest: 56, top: 9.8 },
  'guhan-bala': { width: 1213, height: 1296, x: 51, crest: 56, top: 6.2 },
  'hussam-bajwa': { width: 1214, height: 1295, x: 51, crest: 56, top: 7.7 },
  'ishita-singh': { width: 1064, height: 1478, x: 50, crest: 68, top: 15.4 },
  'nithya-ganni': { width: 1136, height: 1385, x: 50, crest: 79, top: 15.6 },
  'raghav-shah': { width: 970, height: 1622, x: 50, crest: 40, top: 5.7 },
  'rithik-reddy-kesani': { width: 964, height: 1632, x: 52, crest: 56, top: 16.7 },
  'ryan-hoang': { width: 1229, height: 1280, x: 52, crest: 84, top: 12.2 },
  'varshil-kaipu': { width: 1160, height: 1356, x: 51, crest: 68, top: 14.2 },
  'viraj-jaura': { width: 1203, height: 1308, x: 50, crest: 52, top: 10.4 },
  'vivek-vasishta': { width: 1207, height: 1303, x: 50, crest: 54, top: 12.6 },
  'varun': { width: 1089, height: 1445, x: 51, crest: 73, top: 15.8, printed: true },
  'vivaan': { width: 1110, height: 1417, x: 46, crest: 46, top: 7.1, printed: true },
  'kevin': { width: 1087, height: 1446, x: 47, crest: 69, top: 17.7, printed: true },
  'deep': { width: 1130, height: 1392, x: 50, crest: 76, top: 2, printed: true },
};

export const portraitOf = (photo: string): Portrait | undefined =>
  PORTRAITS[photo.split('/').pop()?.replace(/\.\w+(\?.*)?$/, '') ?? ''];
