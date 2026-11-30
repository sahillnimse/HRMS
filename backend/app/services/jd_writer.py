"""Phase D2: JD writer/improver and deterministic inclusive-language checker."""

import re
from typing import Any, Dict, List, Optional

# Deterministic inclusive-language rule table: (pattern, category, suggestion)
INCLUSIVE_RULES: List[tuple[str, str, str]] = [
    (r"\brockstar(s)?\b", "jargon / gendered-coded", "Use 'experienced engineer' or 'high-impact specialist'."),
    (r"\bninja(s)?\b", "jargon / gendered-coded", "Use 'specialist' or 'skilled practitioner'."),
    (r"\bguru(s)?\b", "jargon / cultural", "Use 'subject-matter expert' or 'advisor'."),
    (r"\bdigital native(s)?\b", "age-coded", "Specify the exact tools or technical proficiency required."),
    (r"\byoung\b", "age-coded", "Describe the career stage or skills instead of age."),
    (r"\benergetic\b", "age / ability-coded", "Use 'enthusiastic', 'proactive', or 'self-motivated'."),
    (r"\bguys\b", "gendered", "Use 'team', 'folks', or 'colleagues'."),
    (r"\bmanpower\b", "gendered", "Use 'workforce', 'staffing', or 'team capacity'."),
    (r"\bchairman\b", "gendered", "Use 'chair' or 'chairperson'."),
    (r"\baggressive\b", "gendered-coded", "Use 'ambitious', 'proactive', or 'goal-oriented'."),
    (r"\bdominant\b", "gendered-coded", "Use 'market-leading' or 'influential'."),
    (r"\bnative english speaker\b", "origin / language-coded", "Use 'fluent in English (written and spoken)'."),
    (r"\bcultural fit\b", "bias-prone", "Use 'values alignment' or 'culture add' with concrete traits."),
    (r"\bhe/him\b|\bhe or she\b", "gendered", "Use gender-neutral 'they/them' or 'you'."),
]


def check_inclusive_language(text: str) -> List[Dict[str, str]]:
    """Return deterministic inclusive-language warnings with neutral suggestions."""
    flags: List[Dict[str, str]] = []
    if not text:
        return flags
    seen: set[str] = set()
    for pattern, category, suggestion in INCLUSIVE_RULES:
        for match in re.finditer(pattern, text, flags=re.IGNORECASE):
            term = match.group(0)
            key = term.lower()
            if key in seen:
                continue
            seen.add(key)
            flags.append(
                {
                    "term": term,
                    "category": category,
                    "suggestion": suggestion,
                }
            )
    return flags


def build_deterministic_jd(
    *,
    title: str,
    department: str = "",
    location: str = "",
    required_skills: Optional[List[str]] = None,
    nice_to_have_skills: Optional[List[str]] = None,
    existing_text: str = "",
    mode: str = "draft",
) -> str:
    """Build or refine a structured, inclusive job description without requiring external APIs."""
    req = required_skills or []
    nice = nice_to_have_skills or []
    if mode == "improve" and existing_text.strip():
        improved = existing_text.strip()
        replacements = [
            (r"\brockstar(s)?\b", "high-impact engineer"),
            (r"\bninja(s)?\b", "specialist"),
            (r"\bguru(s)?\b", "subject-matter expert"),
            (r"\bdigital native(s)?\b", "digitally fluent professional"),
            (r"\bguys\b", "team members"),
            (r"\bmanpower\b", "team capacity"),
            (r"\baggressive\b", "ambitious"),
            (r"\bcultural fit\b", "culture add"),
            (r"\bnative english speaker\b", "fluent in English"),
        ]
        for pat, rep in replacements:
            improved = re.sub(pat, rep, improved, flags=re.IGNORECASE)
        if "Equal Opportunity" not in improved:
            improved += (
                "\n\n## Equal Opportunity\n"
                "We welcome applicants of all backgrounds and evaluate candidates based on role-relevant skills and experience."
            )
        return improved

    dept_line = f" within our {department} team" if department else ""
    loc_line = f" ({location})" if location else ""
    req_block = "\n".join(f"- Hands-on experience with {s}" for s in req) or "- Relevant hands-on experience in the core domain"
    nice_block = (
        "\n\n## Nice to Have\n" + "\n".join(f"- Familiarity with {s}" for s in nice)
        if nice
        else ""
    )
    return (
        f"# {title}{loc_line}\n\n"
        f"## About the Role\n"
        f"We are looking for a {title} to join us{dept_line}. You will partner across teams to deliver reliable, "
        f"measurable outcomes and grow our engineering and operational standards.\n\n"
        f"## What You'll Do\n"
        f"- Design, build, and maintain scalable solutions aligned with product goals.\n"
        f"- Collaborate transparently across functions through clear documentation and reviews.\n"
        f"- Continuously improve quality, performance, and user experience.\n\n"
        f"## Core Qualifications\n"
        f"{req_block}"
        f"{nice_block}\n\n"
        f"## Equal Opportunity\n"
        f"We welcome applicants of all backgrounds and encourage you to apply even if you do not meet every listed qualification."
    )
