/** A course code the way registrars print one: "STAT 201", "CS-101", "COMP 110.001", "ENGL 105W". */
const CODE_RE = /^[A-Za-z&]{2,10}[\s.-]?\d{1,4}[A-Za-z.\d]{0,6}$/;

/** `class_name` is stored as "CODE - Name". A name with no code-shaped first part is all name. */
export function parseClassName(className: string): { code: string; name: string } {
  const at = className.indexOf(' - ');
  if (at > 0) {
    const head = className.slice(0, at).trim();
    const tail = className.slice(at + 3).trim();
    // A registrar's department in words ("English and Creative Writing 101") is a code too: its first four letters and the number.
    const worded = /^([A-Za-z]+)(?: [A-Za-z&]+)* (\d{3,4}[A-Za-z]?)$/.exec(head);
    if (worded && worded[1]!.length > 4 && tail) return { code: `${worded[1]!.slice(0, 4).toUpperCase()} ${worded[2]}`, name: tail };
    if (CODE_RE.test(head) && tail) return { code: head, name: tail };
  }
  return { code: '', name: className.trim() };
}
