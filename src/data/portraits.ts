/* Where each person is in their own photograph, measured from the picture: the top
   of their head, and the middle of their chest (where a shirt logo sits), in
   percent. With those two, portraits shot from very different distances can be
   framed alike, and the frame can stop above the logo. */
export type Portrait = { width: number; height: number; x: number; chest: number; top: number };

const PORTRAITS: Record<string, Portrait> = {
  'alex-xu': { width: 1229, height: 1280, x: 50, chest: 65, top: 7.4 },
  'arnav-gupta': { width: 1132, height: 1389, x: 50, chest: 61, top: 8.1 },
  'arpit-panda': { width: 1122, height: 1402, x: 51, chest: 76, top: 8.3 },
  'aryan-guddala': { width: 1086, height: 1448, x: 52, chest: 76, top: 19.1 },
  'corey-wan': { width: 1128, height: 1394, x: 51, chest: 73, top: 16.1 },
  'david-zhang': { width: 1128, height: 1394, x: 50, chest: 72, top: 8.6 },
  'fadhil-kudbudeen': { width: 1086, height: 1448, x: 51, chest: 55, top: 22.1 },
  'gautham-ramalingam': { width: 1210, height: 1300, x: 51, chest: 56, top: 9.8 },
  'guhan-bala': { width: 1213, height: 1296, x: 51, chest: 56, top: 6.2 },
  'hussam-bajwa': { width: 1214, height: 1295, x: 51, chest: 56, top: 7.7 },
  'ishita-singh': { width: 1064, height: 1478, x: 50, chest: 68, top: 15.4 },
  'nithya-ganni': { width: 1136, height: 1385, x: 50, chest: 79, top: 15.6 },
  'raghav-shah': { width: 970, height: 1622, x: 50, chest: 40, top: 5.7 },
  'rithik-reddy-kesani': { width: 964, height: 1632, x: 52, chest: 56, top: 16.7 },
  'ryan-hoang': { width: 1229, height: 1280, x: 52, chest: 84, top: 12.2 },
  'varshil-kaipu': { width: 1160, height: 1356, x: 51, chest: 68, top: 14.2 },
  'viraj-jaura': { width: 1203, height: 1308, x: 50, chest: 52, top: 10.4 },
  'vivek-vasishta': { width: 1207, height: 1303, x: 50, chest: 54, top: 12.6 },
  'varun': { width: 1089, height: 1445, x: 51, chest: 73, top: 15.8 },
  'vivaan': { width: 1110, height: 1417, x: 46, chest: 46, top: 7.1 },
  'kevin': { width: 1087, height: 1446, x: 47, chest: 69, top: 9.8 },
  'deep': { width: 1130, height: 1392, x: 50, chest: 76, top: 2 },
};

export const portraitOf = (photo: string): Portrait | undefined =>
  PORTRAITS[photo.split('/').pop()?.replace(/\.\w+(\?.*)?$/, '') ?? ''];
