// A posting that holds these words fits too badly to be added.
const FITS_NOBODY = "This job fits nobody";
const FITTING_SCORE = 80;
const UNFITTING_SCORE = 10;

// A sort of one job sends its title first, and a split of a post only its text.
const POST_START = "<posting>\nDescription: ";
const ROLE_START = "Role: ";
const ROLE_FITS_NOBODY = "fits nobody";

function sortOf(isUnfit: boolean) {
  const fit = isUnfit ? UNFITTING_SCORE : FITTING_SCORE;
  return { isOpenToHome: "yes", ruledOut: "", fit };
}

// A role's line reads "Role: <title> | <place>", the place left out or not.
function roleOf(line: string) {
  const [title = "", location = ""] = line.slice(ROLE_START.length).split("|");
  return {
    title: title.trim(),
    location: location.trim(),
    salary: null,
    ...sortOf(line.includes(ROLE_FITS_NOBODY)),
  };
}

// The company is the post's first line, up to the first "|".
function fakeSplit(post: string) {
  const lines = post.replace(/\n<\/posting>$/, "").split("\n");
  const [company = ""] = (lines[0] ?? "").split("|");
  return {
    company: company.trim(),
    roles: lines.filter((line) => line.startsWith(ROLE_START)).map(roleOf),
  };
}

export function fakeBoardSort(userText: string) {
  const [, post] = userText.split(POST_START);
  return post === undefined
    ? sortOf(userText.includes(FITS_NOBODY))
    : fakeSplit(post);
}
