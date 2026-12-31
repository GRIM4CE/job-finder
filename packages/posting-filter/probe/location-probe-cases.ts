import type { FilterOutcome } from "@job-finder/database/filter-verdict-queries";

// A stand-in: the owner's real home is never sent.
export const PROBE_HOME = {
  city: "Columbus",
  region: "Ohio",
  country: "United States",
};

export type ProbeCase = {
  readonly name: string;
  readonly location: string | undefined;
  readonly description: string;
  readonly expected: FilterOutcome;
};

// Invented companies and jobs.
export const PROBE_CASES: readonly ProbeCase[] = [
  {
    name: "1 remote, USA",
    location: "Remote; USA; Applicants in USA",
    description:
      "Quillmark Payments is hiring an engineer for its payments team. This is a remote role. You will work with a small team on card processing.",
    expected: "pass",
  },
  {
    name: "2 remote, Germany",
    location: "Remote; Germany; Applicants in Germany",
    description:
      "Tallow & Pine is hiring a platform engineer. This is a remote role. Applicants must live in Germany.",
    expected: "filtered",
  },
  {
    name: "3 on-site, Berlin",
    location: "Berlin, Germany",
    description:
      "Brightwater Studio needs a product designer in its studio. The role is on-site five days a week in Berlin. Remote work is not offered.",
    expected: "filtered",
  },
  {
    name: "4 remote, EU only",
    location: "Remote",
    description:
      "Fernhill Software is hiring a support engineer. The role is remote. Applicants must be based in the European Union.",
    expected: "filtered",
  },
  {
    name: "5 remote, anywhere",
    location: "Remote",
    description:
      "Copperline Labs is hiring a developer. The role is remote. You can work from anywhere in the world.",
    expected: "pass",
  },
  {
    name: "6 hybrid, Columbus",
    location: "Columbus, Ohio, USA",
    description:
      "Marlow Analytics is hiring a data analyst. The role is hybrid, three days a week in the Columbus office. The other two days are at home.",
    expected: "pass",
  },
  {
    name: "7 on-site, San Francisco",
    location: "San Francisco, California, USA",
    description:
      "Sablewood Robotics is hiring a firmware engineer. The role is on-site five days a week in San Francisco. There is no remote option.",
    expected: "filtered",
  },
  {
    name: "8 remote, Canada only",
    location: "Remote; Toronto, Ontario, CAN; Applicants in CAN",
    description:
      "Ironbridge Grocers is hiring a mobile engineer. The role is remote within Canada. Applicants must live in Canada.",
    expected: "filtered",
  },
  {
    name: "9 remote, USA or Canada",
    location: "Remote; USA; Ontario, CAN; Applicants in USA, CAN",
    description:
      "Lantern Health is hiring a backend engineer. The role is remote in the United States or Canada. The team works across both countries.",
    expected: "pass",
  },
  {
    name: "10 hybrid, New York, remote considered",
    location: "New York, NY (Hybrid)",
    description:
      "Gilded Pixel is hiring a web engineer. The role is hybrid in New York. Remote candidates in the US are considered.",
    expected: "pass",
  },
  {
    name: "11 no place, remote US",
    location: undefined,
    description:
      "Oakhollow Insurance is hiring a QA engineer. This role is fully remote within the United States. The team meets online each morning.",
    expected: "pass",
  },
  {
    name: "12 no place, office in London",
    location: undefined,
    description:
      "Pennant & Rowe is hiring a finance engineer. The team has an office in London. You will be there four days a week.",
    expected: "filtered",
  },
  {
    name: "13 hybrid, Dublin, Ohio",
    location: "Dublin, Ohio, USA",
    description:
      "Bluefinch Logistics is hiring a systems engineer. The role is hybrid, two days a week in the Dublin, Ohio office. The rest of the week is remote.",
    expected: "pass",
  },
  {
    name: "14 remote, US time zones",
    location: "Remote (US time zones)",
    description:
      "Stonecrest Media is hiring a frontend engineer. This is a remote role. You will work US hours.",
    expected: "pass",
  },
  {
    name: "15 remote, India",
    location: "Remote, India",
    description:
      "Mangrove Education is hiring a backend engineer. The role is remote. It is for candidates in India.",
    expected: "filtered",
  },
  {
    name: "16 hybrid, Columbus, Georgia",
    location: "Columbus, GA, USA",
    description:
      "Peachstone Labs is hiring a web engineer. The role is hybrid, three days a week in the Columbus, Georgia office. There is no remote work.",
    expected: "filtered",
  },
  {
    name: "17 on-site, Columbus, Indiana",
    location: "Columbus, IN",
    description:
      "Rollerbank Motors is hiring a controls engineer. The role is on-site five days a week in Columbus, Indiana.",
    expected: "filtered",
  },
  {
    name: "18 hybrid, Columbus, short form",
    location: "Columbus, OH",
    description:
      "Marrow & Finch is hiring a product engineer. The role is hybrid, in the Columbus, Ohio office.",
    expected: "pass",
  },
  {
    name: "19 hybrid, Cleveland",
    location: "Cleveland, OH",
    description:
      "Lakeside Tally is hiring a data engineer. The role is hybrid, four days a week in Cleveland. There is no remote work.",
    expected: "filtered",
  },
  {
    name: "20 remote, three states",
    location: "Remote, US",
    description:
      "Fable & Rye is hiring a backend engineer. The role is remote. The company hires only in Ohio, Michigan and Texas.",
    expected: "pass",
  },
];
