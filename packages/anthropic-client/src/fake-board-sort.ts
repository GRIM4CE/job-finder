// A posting that holds these words fits too badly to be added.
const FITS_NOBODY = "This job fits nobody";
const FITTING_SCORE = 80;
const UNFITTING_SCORE = 10;

export function fakeBoardSort(userText: string) {
  const fit = userText.includes(FITS_NOBODY) ? UNFITTING_SCORE : FITTING_SCORE;
  return { isOpenToHome: "yes", ruledOut: "", fit };
}
