const SPEAKS_TO_THE_READER =
  /\b(?:you(?:['’](?:ll|ve|re|d)| will| have| are| should| would| must| might| own| use| build| understand| know)|(?:this|the|your|each|these|both) roles?|as (?:an?|our) (?:[\w/&+-]+,? ){0,6}(?:engineer|developer|scientist|architect|manager|lead|director|analyst|designer|head)|(?:ideal|successful|strong) candidates?)\b/i;

const ASKS_FOR_PEOPLE =
  /\b(?:(?:we|i)(?: now)?(?:['’]re| are|['’]m| am)? (?:\w+ )?(?:looking for|looking to (?:add|hire|build|grow)|hiring|seeking|recruiting|want|need)|looking for|now hiring|join (?:us|our|the) (?:as|team)|open (?:roles?|positions?)|requirements?|responsibilit(?:y|ies)|nice to have|bonus points|must[- ]have|exposure to|(?:is |are )?an? (?:big |huge |strong |real |major )?(?:plus|bonus)|preferred|ideally|experience (?:with|in|of|using|building|running|shipping|designing|deploying|developing)|experienced (?:with|in)|hands-on|familiar(?:ity)? with|proficien\w+|fluen(?:t|cy) (?:in|with)|comfort(?:able)? (?:with|using)|knowledge of|understanding of|expertise (?:in|with)|interest(?:ed)? in|years? of)\b/i;

const DESCRIBES_HOW_WE_WORK =
  /\b(?:we(?:['’]ve| have)? (?:\w+ )?(?:use|adopted|work with|spend|rely on|run|expect)|we(?:['’]re| are) (?:\w+ )?using|(?:tech|our) stack|(?:stack|technologies|skills)(?=:)|our (?:\w+ )?(?:engineers|developers|teams?) (?:use|build|work|ship|run|own)s?)\b/i;

const JOB_TITLE =
  /\b(?:Engineer|Developer|Scientist|Architect|Manager|Lead|Director|Analyst|Designer|Researcher|Head of|Technologist|Programmer|Consultant|Administrator|Specialist|Strategist|Builders?|Intern|CTO|SWE|SRE|SDET|FDE)\b/;

const STARTS_WITH_WORK = /^\W*work(?:ing)? (?:on|at|with|across)\b/i;

const LIST_OF_TOOLS = /^(?:[^\s,.:][^,.:]{0,29},\s*){3}/;

const WORK_CUES = [SPEAKS_TO_THE_READER, ASKS_FOR_PEOPLE, DESCRIBES_HOW_WE_WORK, JOB_TITLE, STARTS_WITH_WORK, LIST_OF_TOOLS];

const COMPANY_HEADING =
  /^\W*(?:about (?!(?:the|this|your?)\b(?! (?:company|business)\b))[\w&.() -]+|who we are|what we do|our (?:story|mission|company|product|vision)|(?:the )?company(?: (?:overview|description))?)\W*$/i;

const ROLE_HEADING =
  /^\W*(?:about (?:the|this|your?)\b.*|(?:the|your|this) (?:role|job|team|position|opportunity|impact|mission)\b.*|(?:job|role|position)\b.*|(?:key |core |main )?(?:responsibilities|requirements|duties|skills|qualifications)\b.*|what (?:you|we['’]re looking|we are looking|will you)\b.*|who you are|(?:who|what) we need)\W*$/i;

const LONGEST_HEADING = 70;
const MOST_WORDS_IN_A_FRAGMENT = 4;

const WE_DO = "build(?:ing)?|mak(?:e|ing)|creat(?:e|ing)|develop(?:ing)?|provid(?:e|ing)|offer(?:ing)?|sell(?:ing)?|help(?:ing)?|bring(?:ing)?|enabl(?:e|ing)|empower(?:ing)?|pioneer(?:ing)?";

const COMPANY_DOES = "builds|makes|creates|develops|provides|offers|sells|helps|brings|lets|enables|empowers|pioneers";

const COMPANY_SENTENCE = new RegExp(
  [
    `^\\W*[Ww]e(?:['’]re| are)? (?:\\w+ly )?(?:${WE_DO})\\b(?!.*\\binto our\\b)`,
    "^\\W*[Ww]e(?:['’]re| are) (?:an?|the)\\b",
    `^\\W*(?!(?:This|That|It|There|What|Here)\\b)[A-Z][\\w.]*(?: [A-Z][\\w.]*){0,2} (?:is (?:an?|the|building|creating|developing|pioneering|making)|${COMPANY_DOES})\\b`,
    "^\\W*[Oo]ur (?:[\\w-]+ ){0,4}(?:agents?|platform|products?|technology)\\b",
  ].join("|"),
);

const isHeading = (segment: string) => segment.length <= LONGEST_HEADING && !/[.!,;]$/.test(segment);

const isFragment = (segment: string) => segment.split(/\s+/).length <= MOST_WORDS_IN_A_FRAGMENT;

export function findSegmentsAboutTheCompany(segments: string[]): boolean[] {
  let isInCompanySection = true;
  return segments.map((segment) => {
    const isAboutTheWork = WORK_CUES.some((cue) => cue.test(segment));
    const isHeader = segment.includes("|");
    if (isHeading(segment) && COMPANY_HEADING.test(segment)) {
      isInCompanySection = true;
    } else if (!isHeader && (isAboutTheWork || (isHeading(segment) && ROLE_HEADING.test(segment)))) {
      isInCompanySection = false;
    }
    return !isAboutTheWork && ((isInCompanySection && !isFragment(segment)) || COMPANY_SENTENCE.test(segment));
  });
}
