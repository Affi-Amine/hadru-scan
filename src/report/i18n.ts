export type Lang = "en" | "fr";

export const messages = {
  en: {
    title: (runId: string) => `Eval report: ${runId}`,
    meta: (agent: string, runs: number, tasks: number) =>
      `Agent: ${agent} · ${runs} run${runs === 1 ? "" : "s"} · ${tasks} task${tasks === 1 ? "" : "s"}`,
    headlineSection: "Headline",
    resultsSection: "Results per variant",
    tasksSection: "Results per task (passed / runs, then mean cost and steps)",
    caveatsSection: "Caveats",
    cols: {
      variant: "Variant",
      runs: "Runs",
      passRate: "Pass rate (95% CI)",
      dPass: "Δ pass",
      meanCost: "Mean cost",
      medianCost: "Median cost",
      dCost: "Δ cost",
      tokens: "Mean tokens",
      dTokens: "Δ tokens",
      duration: "Mean duration",
      medianDuration: "Median duration",
      dDuration: "Δ duration",
      task: "Task",
      passHat: (k: number) => `pass^${k}`,
      steps: "Mean steps",
      metric: "Metric",
      comparison: "Comparison",
      estimate: "Estimate",
      ci: "95% CI",
      p: "p",
      pHolm: "p (Holm)",
      wlt: "W/L/T",
      cmh: "CMH p",
      costOf: (v: string) => `Cost \`${v}\``,
      stepsOf: (v: string) => `Steps \`${v}\``,
    },
    baselineTag: "(baseline)",
    pp: "pp",
    na: "n/a",
    headlineCompare: (v: string, pv: string, nv: string, b: string, pb: string, nb: string, dpp: string) =>
      `With \`${v}\`, the agent passed ${pv} of runs (${nv}) vs ${pb} (${nb}) for \`${b}\` (${dpp})`,
    headlineSingle: (v: string, p: string, n: string) =>
      `With \`${v}\`, the agent passed ${p} of runs (${n})`,
    costMore: (pct: string) => `, at ${pct} higher mean cost per run`,
    costLess: (pct: string) => `, at ${pct} lower mean cost per run`,
    costSame: ", at the same mean cost per run",
    bestOf: (n: number) => ` Best of ${n} non-baseline variants by pass rate.`,
    caveatSample: (perVariant: string, trials: string) =>
      `Small sample: ${perVariant} runs per variant (${trials} trials per task). Read the 95% intervals, not just the point estimates.`,
    caveatEstimated:
      "Some costs are **estimated** from token counts and a dated list-price table; they are not billed amounts.",
    caveatReported: "Costs are as reported by the agent CLI, in USD.",
    caveatNoCost: "No run reported a cost.",
    caveatMock:
      "Agent `mock` is a scripted fake: these numbers demonstrate the pipeline, not real agent behaviour.",
    caveatFailures: (errors: number, timeouts: number) =>
      `${errors} run(s) errored and ${timeouts} timed out; they count as failures.`,
    caveatFx: (rate: string, date: string) =>
      `Costs are recorded in USD and shown in TND at 1 USD = ${rate} TND (rate as of ${date}).`,
    caveatNoFx: "Costs are in USD (pass `--usd-tnd <rate>` to show TND).",
    caveatDuration:
      "Durations are agent wall-clock time on one machine, excluding workspace setup and grading.",
    metricNames: {
      passRate: "Pass rate",
      costUsd: "Cost per run",
      steps: "Steps (tool calls)",
      tokens: "Tokens",
      durationMs: "Duration",
    },
    preregSection: "Pre-registered primary endpoints",
    preregNote: (path: string) =>
      `Fixed before the run in \`${path}\`. Everything else in this report is secondary.`,
    preregNone:
      "No paired comparison could be computed for the primary endpoints (need at least 2 paired tasks).",
    secondaryLabel: "Secondary endpoint (pass rate): ",
    pairedSection: "Paired comparison (task-clustered)",
    pairedNote: (resamples: string, seed: number) =>
      `Unit of analysis: the task. Per-task means over trials, then paired differences (pass rate, in pp) or geometric-mean ratios (other metrics). 95% CI: task-clustered bootstrap, ${resamples} resamples (seed ${seed}). p: two-sided sign-flip permutation test over tasks, Holm-adjusted within each metric. W/L/T: tasks where the first variant did better / worse / the same. CMH: Cochran–Mantel–Haenszel test stratified by task (robustness check).`,
    pairedNone: "Not enough paired tasks (at least 2) for a paired comparison.",
    vs: "vs",
    caveatDescriptive:
      "Per-variant pass-rate intervals are descriptive (Wilson, unpaired). Inference comes from the paired comparison table.",
    caveatCaseStudy: (n: number) =>
      `Only ${n} task${n === 1 ? "" : "s"}: read this as a case study. Under 20 tasks, no difference here should be called significant.`,
    providerLine: (provider: string, host: string, models: string) =>
      `Provider: ${provider} · endpoint host \`${host}\` · models ${models}`,
    modelsSeen: (ids: string) => `Model ids reported by the agent: ${ids}`,
    naFlat: "n/a (flat-rate plan)",
    naSubscription: "n/a (subscription)",
    caveatSubscription:
      "Cost is **n/a (subscription)**: the model runs on a flat-rate Claude subscription. The cost-side metrics are tokens (input, output, cache) and steps/turns.",
    apiEquivalent: (list: string) =>
      `API-price equivalent (Claude Code's \`total_cost_usd\`, Anthropic list prices; descriptive only, not money spent), mean per run: ${list}.`,
    caveatFlatRate:
      "Cost is **not applicable**: the model runs on a flat-rate plan, and the agent CLI's USD figure uses another vendor's list prices. The cost-side metrics are tokens (input, output, cache) and steps/turns.",
    caveatFlatEstimated: (path: string, date: string) =>
      `Costs are **estimated** from tokens with the price table \`${path}\` (prices as of ${date}); the plan itself is flat-rate.`,
    tokensMore: (pct: string) => `, with ${pct} more tokens per run (mean)`,
    tokensLess: (pct: string) => `, with ${pct} fewer tokens per run (mean)`,
    usageSection: "Tokens and steps per variant (cost-side metrics)",
    usageCols: {
      input: "Input",
      output: "Output",
      cache: "Cache (read + write)",
      medianTokens: "Median tokens",
      medianSteps: "Median steps",
      turns: "Mean turns",
    },
    html: {
      charts: "Charts",
      passChart: "Pass rate per variant (Wilson 95% interval, descriptive)",
      tokensChart: "Median tokens per run, per variant",
      stepsChart: "Median steps (tool calls) per run, per variant",
      pairedChart: "Mean tokens per run, per task (one dot per variant; a line joins the same task)",
      pairedNote: "Filled dot: at least half of that task's runs passed. Hollow: fewer.",
      noData: "No data.",
      tablesNote: "Every chart's numbers are in the tables below.",
      legend: "Variants",
      offline:
        "No script or image is loaded from the network; the Hadru fonts come from Google Fonts when online, system fonts otherwise.",
      generatedBy: "Generated by hadru report",
    },
  },
  fr: {
    title: (runId: string) => `Rapport d'évaluation : ${runId}`,
    meta: (agent: string, runs: number, tasks: number) =>
      `Agent : ${agent} · ${runs} exécution${runs > 1 ? "s" : ""} · ${tasks} tâche${tasks > 1 ? "s" : ""}`,
    headlineSection: "En bref",
    resultsSection: "Résultats par variante",
    tasksSection: "Résultats par tâche (réussies / exécutions, puis coût et étapes moyens)",
    caveatsSection: "Limites",
    cols: {
      variant: "Variante",
      runs: "Exécutions",
      passRate: "Taux de réussite (IC 95 %)",
      dPass: "Δ réussite",
      meanCost: "Coût moyen",
      medianCost: "Coût médian",
      dCost: "Δ coût",
      tokens: "Tokens moyens",
      dTokens: "Δ tokens",
      duration: "Durée moyenne",
      medianDuration: "Durée médiane",
      dDuration: "Δ durée",
      task: "Tâche",
      passHat: (k: number) => `pass^${k}`,
      steps: "Étapes moyennes",
      metric: "Mesure",
      comparison: "Comparaison",
      estimate: "Estimation",
      ci: "IC 95 %",
      p: "p",
      pHolm: "p (Holm)",
      wlt: "G/P/É",
      cmh: "p CMH",
      costOf: (v: string) => `Coût \`${v}\``,
      stepsOf: (v: string) => `Étapes \`${v}\``,
    },
    baselineTag: "(référence)",
    pp: "pts",
    na: "n.d.",
    headlineCompare: (v: string, pv: string, nv: string, b: string, pb: string, nb: string, dpp: string) =>
      `Avec \`${v}\`, l'agent réussit ${pv} des exécutions (${nv}) contre ${pb} (${nb}) pour \`${b}\` (${dpp})`,
    headlineSingle: (v: string, p: string, n: string) =>
      `Avec \`${v}\`, l'agent réussit ${p} des exécutions (${n})`,
    costMore: (pct: string) => `, pour un coût moyen par exécution supérieur de ${pct}`,
    costLess: (pct: string) => `, pour un coût moyen par exécution inférieur de ${pct}`,
    costSame: ", pour un coût moyen par exécution identique",
    bestOf: (n: number) =>
      ` Meilleure des ${n} variantes comparées à la référence, selon le taux de réussite.`,
    caveatSample: (perVariant: string, trials: string) =>
      `Petit échantillon : ${perVariant} exécutions par variante (${trials} essais par tâche). Lisez les intervalles à 95 %, pas seulement les valeurs ponctuelles.`,
    caveatEstimated:
      "Certains coûts sont **estimés** à partir des tokens et d'une grille tarifaire datée ; ce ne sont pas des montants facturés.",
    caveatReported: "Les coûts sont ceux rapportés par la CLI de l'agent, en USD.",
    caveatNoCost: "Aucune exécution n'a rapporté de coût.",
    caveatMock:
      "L'agent `mock` est un faux agent scripté : ces chiffres illustrent la chaîne de mesure, pas le comportement d'un vrai agent.",
    caveatFailures: (errors: number, timeouts: number) =>
      `${errors} exécution(s) en erreur et ${timeouts} hors délai ; elles comptent comme des échecs.`,
    caveatFx: (rate: string, date: string) =>
      `Les coûts sont enregistrés en USD et affichés en TND à 1 USD = ${rate} TND (taux du ${date}).`,
    caveatNoFx: "Coûts en USD (ajoutez `--usd-tnd <taux>` pour afficher les TND).",
    caveatDuration:
      "Les durées sont le temps réel de l'agent sur une seule machine, hors préparation de l'espace de travail et notation.",
    metricNames: {
      passRate: "Taux de réussite",
      costUsd: "Coût par exécution",
      steps: "Étapes (appels d'outils)",
      tokens: "Tokens",
      durationMs: "Durée",
    },
    preregSection: "Critères principaux (pré-enregistrés)",
    preregNote: (path: string) =>
      `Fixés avant l'exécution dans \`${path}\`. Tout le reste de ce rapport est secondaire.`,
    preregNone:
      "Aucune comparaison appariée n'a pu être calculée pour les critères principaux (il faut au moins 2 tâches appariées).",
    secondaryLabel: "Critère secondaire (taux de réussite) : ",
    pairedSection: "Comparaison appariée (par tâche)",
    pairedNote: (resamples: string, seed: number) =>
      `Unité d'analyse : la tâche. Moyennes par tâche sur les essais, puis différences appariées (taux de réussite, en points) ou rapports de moyennes géométriques (autres mesures). IC 95 % : bootstrap groupé par tâche, ${resamples} rééchantillonnages (graine ${seed}). p : test de permutation par inversion de signe sur les tâches, bilatéral, ajusté par Holm pour chaque mesure. G/P/É : tâches où la première variante fait mieux / moins bien / pareil. CMH : test de Cochran–Mantel–Haenszel stratifié par tâche (contrôle de robustesse).`,
    pairedNone: "Pas assez de tâches appariées (au moins 2) pour une comparaison appariée.",
    vs: "contre",
    caveatDescriptive:
      "Les intervalles de taux de réussite par variante sont descriptifs (Wilson, non appariés). L'inférence repose sur le tableau de comparaison appariée.",
    caveatCaseStudy: (n: number) =>
      `Seulement ${n} tâche${n > 1 ? "s" : ""} : à lire comme une étude de cas. En dessous de 20 tâches, aucune différence ne doit être qualifiée de significative.`,
    providerLine: (provider: string, host: string, models: string) =>
      `Fournisseur : ${provider} · hôte du point d'accès \`${host}\` · modèles ${models}`,
    modelsSeen: (ids: string) => `Identifiants de modèle rapportés par l'agent : ${ids}`,
    naFlat: "n.d. (forfait)",
    naSubscription: "n.d. (abonnement)",
    caveatSubscription:
      "Le coût est **n.d. (abonnement)** : le modèle tourne sur un abonnement Claude forfaitaire. Les mesures côté coût sont les tokens (entrée, sortie, cache) et les étapes/tours.",
    apiEquivalent: (list: string) =>
      `Équivalent au prix de l'API (\`total_cost_usd\` de Claude Code, tarifs publics Anthropic ; descriptif, pas une dépense), moyenne par exécution : ${list}.`,
    caveatFlatRate:
      "Le coût est **sans objet** : le modèle tourne sur un forfait, et le montant en USD de la CLI repose sur la grille tarifaire d'un autre fournisseur. Les mesures côté coût sont les tokens (entrée, sortie, cache) et les étapes/tours.",
    caveatFlatEstimated: (path: string, date: string) =>
      `Les coûts sont **estimés** à partir des tokens avec la grille \`${path}\` (tarifs du ${date}) ; l'abonnement lui-même est forfaitaire.`,
    tokensMore: (pct: string) => `, avec ${pct} de tokens en plus par exécution (moyenne)`,
    tokensLess: (pct: string) => `, avec ${pct} de tokens en moins par exécution (moyenne)`,
    usageSection: "Tokens et étapes par variante (mesures côté coût)",
    usageCols: {
      input: "Entrée",
      output: "Sortie",
      cache: "Cache (lecture + écriture)",
      medianTokens: "Tokens médians",
      medianSteps: "Étapes médianes",
      turns: "Tours moyens",
    },
    html: {
      charts: "Graphiques",
      passChart: "Taux de réussite par variante (intervalle de Wilson à 95 %, descriptif)",
      tokensChart: "Tokens médians par exécution, par variante",
      stepsChart: "Étapes médianes (appels d'outils) par exécution, par variante",
      pairedChart:
        "Tokens moyens par exécution, par tâche (un point par variante ; une ligne relie la même tâche)",
      pairedNote:
        "Point plein : au moins la moitié des exécutions de la tâche réussies. Point creux : moins.",
      noData: "Aucune donnée.",
      tablesNote: "Les chiffres de chaque graphique figurent dans les tableaux ci-dessous.",
      legend: "Variantes",
      offline:
        "Aucun script ni image n'est chargé depuis le réseau ; les polices Hadru viennent de Google Fonts en ligne, sinon les polices système.",
      generatedBy: "Généré par hadru report",
    },
  },
} as const;
