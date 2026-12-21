import type { ClientAiClause, ScanAnswers } from "../core/index.js";

/**
 * The questionnaire (`--answers`) covers what a repo scan cannot see: headcount, how AI tools are paid,
 * client contract clauses, US data transfer and current spend. Answers only feed existing checks
 * (F5, E5, E7) and are always labelled "déclaré / declared".
 */

/** Tools paid with a personal account or used on a free tier: outside company control (E7). */
export function unmanagedTools(a: ScanAnswers | null | undefined): string[] {
  return [
    ...new Set(
      (a?.aiTools ?? []).filter((t) => t.billing === "personal" || t.billing === "free").map((t) => t.tool),
    ),
  ];
}

/** Tools the CTO declared, whatever the billing. */
export function declaredTools(a: ScanAnswers | null | undefined): string[] {
  return [...new Set((a?.aiTools ?? []).map((t) => t.tool))];
}

/** A clause that forbids AI or makes it wait for the client's approval: same cap as `client-restricted`. */
export const restrictsAi = (c: ClientAiClause | null | undefined) => c === "banned" || c === "prior-approval";

/** Commented, bilingual template written by `hx scan init-answers`. Empty values mean "not answered". */
export function answersTemplate(): string {
  return `# hadru-scan : réponses du CTO / CTO answers
#
# FR : ce que le scan d'un dépôt ne peut pas voir. Remplissez ce que vous savez, laissez vide le reste,
#      puis lancez : hadru-scan <dépôt> --answers answers.yaml
#      Les constats tirés de ce fichier sont marqués « déclaré » dans le rapport.
#      Ce fichier reste sur votre machine ; rien n'est envoyé.
# EN : what a repo scan cannot see. Fill in what you know, leave the rest empty,
#      then run: hadru-scan <repo> --answers answers.yaml
#      Findings built from this file are marked "declared" in the report.
#      This file stays on your machine; nothing is sent.

# 1. Combien de développeurs compte l'équipe ? (remplace le comptage des auteurs git)
#    How many developers are on the team? (replaces counting git authors)
teamSize:

# 2. Quels outils IA sont utilisés, et comment sont-ils payés ?
#    Which AI tools are used, and how are they paid for?
#    billing: company (sièges société / company seats) | personal (comptes personnels / personal accounts)
#             | free (offre gratuite / free tier) | unknown
#    Exemple / example:
#      - tool: GitHub Copilot
#        billing: company
#        users: 8
#      - tool: ChatGPT
#        billing: personal
aiTools:

# 3. Un contrat client restreint-il ou encadre-t-il l'usage de l'IA ?
#    Does any client contract restrict or regulate AI use?
#    none (aucun) | disclosure (déclaration exigée / disclosure required)
#    | prior-approval (accord préalable / prior approval) | banned (interdit) | unknown (ne sait pas)
clientAiClause:

# 4. Le code ou les données clients peuvent-ils être envoyés à des fournisseurs IA américains ?
#    May code or client data be sent to US AI providers?
#    yes (oui) | no (non) | unknown (ne sait pas)
usDataTransfer:

# 5. Dépense IA mensuelle actuelle, si connue, en TND
#    Current monthly AI spend, if known, in TND
monthlySpendTnd:
`;
}
