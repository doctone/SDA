export type UkLocation = "yes" | "no" | "unclear";

const ELSEWHERE = String.raw`(?!\s*,?\s*(?:Ontario|ON|Canada|MA|Massachusetts|NH|New Hampshire|NJ|AL|Alabama|PA|OH|Ohio|CT|Connecticut|KY|Kentucky|WA|Washington|MS|CA|California|TX|Texas|NY)\b)`;

const UK_COUNTRY = /\b(?:UK|GB|GBR|UKI|U\.K\.?|United Kin\w+|Great Britain|Britain|England|Scotland|(?<!New South )Wales|Northern Ireland)(?!\w)/;

const UK_PLACE = new RegExp(
  String.raw`\b(?:London|Manchester|Edinburgh|Glasgow|Bristol|Cambridge|Oxford|Leeds|Belfast|Cardiff|Birmingham|Brighton|Reading|Newcastle|Nottingham|Liverpool|Sheffield|Aberdeen|Dundee|Bath|Southampton|Portsmouth|Leicester|Coventry|Solihull|Milton Keynes|Slough|Swansea|Worksop|Hemel Hempstead|York|Guildford|Exeter|Norwich|Cheltenham|Swindon|Derby)\b${ELSEWHERE}`,
);

const NOT_A_PLACE =
  /\b(?:remote|hybrid|on-?site|in-?office|office|offices|home|based|flexible|anywhere|global|globally|worldwide|international|various|multiple|locations?|any|all|every|or|and|in|first|friendly|fully|eligible|emea|europe|european|eu|region|tbd|n\/a|distributed|field|mobile|\d+)\b|[^\p{L}]+/giu;

function findUk(place: string): UkLocation {
  if (UK_COUNTRY.test(place) || UK_PLACE.test(place.replace(/\bNew York\b/g, "NYC"))) {
    return "yes";
  }
  return place.replace(NOT_A_PLACE, "") === "" ? "unclear" : "no";
}

function combinePlaces(places: UkLocation[]): UkLocation {
  return places.find((place) => place === "yes") ?? places.find((place) => place === "no") ?? "unclear";
}

export function decideUkLocation(location: string, offices: string[]): UkLocation {
  const stated = findUk(location);
  if (stated !== "unclear") {
    return stated;
  }
  return combinePlaces(offices.map(findUk));
}

export type Place = { name: string; country: string | null };

export function decideUkPlaces(places: Place[]): UkLocation {
  return combinePlaces(
    places.map(({ name, country }) => {
      const inCountry = country === null ? "unclear" : findUk(country);
      if (inCountry === "no") {
        return UK_COUNTRY.test(name) ? "yes" : "no";
      }
      return inCountry === "yes" ? "yes" : findUk(name);
    }),
  );
}

const SOFTWARE_TITLE = /\b(?:software (?:engineer|developer)|(?<!business )developers?|engineering manager)\b/i;

const NOT_TECH_TITLE =
  /\b(?:sales|pre-?sales|account|accounts|accountant|accounting|recruit\w*|talent|sourcer|marketing|marketer|legal|counsel|lawyer|paralegal|finance|financial|payroll|tax|audit\w*|compliance|HR|people|customer|client|partnerships?|partner|business develop\w*|commercial|office|facilities|procurement|buyer|copywriter|content|brand|communications|product manager|product owner|product marketing|designer|trader|(?:head|vp|director) of product|multi-?\s?skilled|mechanical|electrical|civil|manufacturing|maintenance|supply chain|warehouse|driver|nurse|clinician|therapist|clinical|teacher|chef|solutions? (?:engineer|consultant|architect)|programme manager|program manager|project manager|executive assistant)\b/i;

const TECH_TITLE =
  /\b(?:software|developers?|devops|devsecops|sre|reliability|engineers?|engineering|programmer|data (?:scientist|analyst|architect|science|analytics)|machine learning|ML|deep learning|computer vision|front-?\s?end|back-?\s?end|full-?\s?stack|infrastructure|cloud|kubernetes|QA|SDET|cyber\w*|penetration|security (?:analyst|architect|researcher)|architect|technical (?:lead|staff|architect)|tech lead|CTO|sysadmin|systems? administrator|database|DBA|network|firmware|embedded|FPGA|ASIC|verification|android|iOS|quantitative developer|technologist|research scientist|applied scientist)\b/i;

const TECH_DEPARTMENT =
  /\b(?:engineering|engineers|technology|tech|software|data science|data engineering|machine learning|ML|AI|R&D|infrastructure|devops|cyber\s?security|platform development|IT)\b/i;

const NOT_TECH_DEPARTMENT = /\b(?:sales|field|marketing|people|real estate|recruiting|legal|finance|commercial|customer|operations)\b/i;

export function isTechJob(title: string, departments: string[]): boolean {
  if (SOFTWARE_TITLE.test(title)) {
    return true;
  }
  if (NOT_TECH_TITLE.test(title)) {
    return false;
  }
  return TECH_TITLE.test(title) || departments.some((department) => TECH_DEPARTMENT.test(department) && !NOT_TECH_DEPARTMENT.test(department));
}
