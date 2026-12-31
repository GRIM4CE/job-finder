// The free rules that drop a job from a board by its title, before any model
// reads it: the title names a wanted kind of work and no unwanted one.
const WANTED =
  /front.?end|full.?stack|react|vue|design (system|engineer)|product engineer|\bui\b|ux engineer|web|javascript|typescript|software engineer|software developer/i;
const UNWANTED =
  /back.?end|\bios\b|android|\bjava\b|\.net|c#|data engineer|machine learning|devops|site reliability|security|embedded|manager|director|intern\b|qa\b|test engineer|php|python|golang|new grad|early career|infrastructure|sales|recruit/i;

export function isTitleWanted(title: string): boolean {
  return WANTED.test(title) && !UNWANTED.test(title);
}
