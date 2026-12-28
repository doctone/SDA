# 6. Call a skill rising or falling only when its change is clear

Date: 2026-12-28. Status: accepted. Builds on [ADR 4](0004-one-set-of-figures.md), whose rule
for which places the change covers stays.

## Context

Rising and falling needed only 10 posts, so most of what the pages listed was within chance.
The latest share also sat beside a change worked out from different posts, and read as its end
point.

## Decision

- **A change is shown with the two average shares it compares,** both from the same posts as the
  change. The latest share is labelled as covering every source, with its number of posts.
- **A skill rises or falls only when its change is clear at 99%.** At 95%, 2 or 3 of 50 skills
  would pass by luck. Anything else is "no clear change", with its figures but no arrow.
- **The employer is the unit of evidence, not the post.** Each employer's posts, in every month
  and from every source, are added up into one contribution to the change. The change is clear
  when it is more than 2.576 times the square root of the sum of the squared contributions.
- **At least 10 employers must name the skill in one of the halves.** The test is not reliable
  with fewer. This replaces the minimum of 10 posts.
- **Employers are matched by name,** ignoring case, punctuation, web addresses, legal endings
  such as Ltd, and anything in brackets. A post without a name counts as its own employer.
- **The latest month is marked as unfinished until it ends,** in UTC. It still counts in change.

An employer's contribution is the sum over its posts of `weight × (1 if the post names the skill,
otherwise 0, − average share)`. The weight is 1 / (months read in the half × posts in the month),
negative in the earlier half. The average share is the mean of the two halves. The contributions
add up to exactly the change. One employer alone can never make a change clear, however much it
posts, because the change is then no larger than its own contribution.

This was chosen over resampling employers at random because it gives the same answer on every
page load and needs one query.

## Consequences

- The lists are often short or empty. That is the honest answer for a year of posts.
- Out of 50 skills, about one in every two sets of figures still passes by luck, so a lone
  skill in a list can be chance.
- A skill close to the limit can come and go as posts are added.
- An employer that posts under two unrelated names counts twice. Unrelated employers that both
  hide their name, such as "Confidential", count once.
- The test covers chance in which employers post. It cannot tell a lasting trend from a season.
