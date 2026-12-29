"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { searchSkills } from "@/lib/skill-search";
import { SKILL_TYPE_LABELS } from "@/lib/skills";

const RESULTS_SHOWN = 8;

function describeMatches(query: string, count: number): string {
  if (query === "") {
    return "";
  }
  if (count === 0) {
    return `No skill we track matches “${query}”.`;
  }
  return count > RESULTS_SHOWN ? `First ${RESULTS_SHOWN} of ${count} matches.` : `${count} ${count === 1 ? "match" : "matches"}.`;
}

export function SkillSearch() {
  const router = useRouter();
  const [text, setText] = useState("");
  const query = text.trim();
  const matches = searchSkills(query);

  function openFirstMatch(event: FormEvent) {
    event.preventDefault();
    if (matches.length > 0) {
      router.push(`/skills/${matches[0].key}`);
    }
  }

  return (
    <form role="search" onSubmit={openFirstMatch} className="mt-6 max-w-2xl">
      <label htmlFor="skill-search" className="eyebrow">
        Find a skill
      </label>
      <input
        id="skill-search"
        type="search"
        autoComplete="off"
        value={text}
        onChange={(event) => setText(event.target.value)}
        className="card mt-2 block w-full bg-canvas px-4 py-3 text-base [&::-webkit-search-cancel-button]:grayscale"
      />
      <p role="status" className="mt-2 min-h-5 text-sm text-muted">
        {describeMatches(query, matches.length)}
      </p>
      {matches.length > 0 && (
        <ul aria-label="Matching skills" className="card mt-2 divide-y divide-line">
          {matches.slice(0, RESULTS_SHOWN).map(({ key, label, type }) => (
            <li key={key}>
              <Link href={`/skills/${key}`} className="flex items-baseline justify-between gap-4 px-4 py-3 text-sm hover:bg-raised">
                <span className="font-bold">{label}</span>
                <span className="text-right text-xs text-muted">{SKILL_TYPE_LABELS[type]}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}
