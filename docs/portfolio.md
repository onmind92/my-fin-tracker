# Personal Finance Tracker | CS and AI portfolio

[Interactive demo](https://fin-tracker-research.determinedgown.chatgpt.site) · [Three-page study](../output/pdf/expense-anomalies.pdf) · [Architecture review](architecture-audit.md) · [Reproduction guide](../research/ml/README.md)

## Suggested GitHub description

A Go and PostgreSQL personal ledger with a bilingual React dashboard and a reproducible study comparing five expense anomaly detectors on synthetic histories.

## Short project summary for an academic portfolio

How should a personal ledger prioritize unusual purchases when a user can review only a small fraction of them? This project connects a transactional finance application to a controlled comparison of three statistical rules and two machine learning models. Each method uses a common validation alert budget. Across five simulated histories with 2% injected events, mean average precision was 0.297 for Z-score and 0.280 for Isolation Forest. At 0.5%, Isolation Forest led on a sample of only 41 positives. The interactive demo lets a reader inspect disagreements, reveal the original synthetic labels and reverse review decisions.

**Contribution statement to keep with this summary.** The project owner set the goals, approved the direction and required synthetic data. An AI assistant implemented the engineering changes in this series, designed and ran the experiments, created the demo and drafted the report. Independent replication and authorship of those changes by the owner are not claimed.

## Two-minute walkthrough for a CS or AI interview

| Time | Show | Explain |
| --- | --- | --- |
| 0–25 s | Open Overview and move the transfer slider. | A transfer subtracts and adds the same integer amount. Net worth stays at RUB 93,000. The chart and the review replay are separate examples. |
| 25–60 s | Open Expense review. Select the first Shopping alert and compare the gauges. | Z-score is below its own threshold while Isolation Forest is above its threshold. Each model has its own scale. Setting the time channel to its training mean reduces the forest score by about 0.1853. This tests sensitivity, without establishing a cause. |
| 60–80 s | Reveal Generator label. Mark the purchase expected and undo it. | A synthetic intervention can still be an expected purchase. Feedback changes the review queue. Model weights stay fixed. |
| 80–105 s | Show Table 1 and Figure 1 of the study. | AP describes ranking across cutoffs. The chosen Z-score cutoff found 55 interventions and raised 126 false alerts. Timing helps in part because the simulator changes timestamps. |
| 105–120 s | Show the protocol and the next experiment. | Recalibrate bounded time features on development seeds, freeze the protocol, then evaluate on fresh seeds. |

## Preparation for an MBZUAI interview

- **Why split by time?** Training on the future would let later spending influence earlier alerts. Fit references on 180 days, calibrate on the next 60, then measure on the final 60.
- **Why can precision fall as anomalies become rare?** At a fixed false positive rate, many ordinary purchases can swamp a small number of true positives. Reconstruct the equation on page 3 of the study.
- **Why keep a simple rule in Go?** It is explainable and needs no model service. The study leaves real-world accuracy unknown and the live rule has a different calibration.
- **What would constitute independent work?** Run the study in a clean environment, manually check one seed, and design one new experiment before seeing its results. Save the commit, commands, actual outputs, discrepancies and any AI assistance. Describe only completed work as personal contributions.

## Reproduce the artifacts

From `frontend` run `npm ci`, `npm run build:portfolio`, `npx --no-install playwright install chromium` and `node portfolio/smoke.mjs`. Serve `dist-portfolio` at the origin root. The static build includes the checked-in study. The [full demo](../README.md#run-the-synthetic-demo) separately requires Go and PostgreSQL.

To regenerate the PDF from the published CSV and figures, use a separate Python environment with `reportlab==4.4.9`. Run `python research/ml/paper.py` from the repository root. Table 1 reads the primary rows directly. The discussion and figure captions describe the pinned experiment at `cf75cf1`. Recheck those passages if changing the experiment. ReportLab is optional for document generation and stays outside the application and benchmark environments.
