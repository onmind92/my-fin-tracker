"""Build the English study from the published results. Requires ReportLab 4.4.9."""
import csv
from pathlib import Path
from statistics import mean, stdev

from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfgen.canvas import Canvas
from reportlab.platypus import Paragraph

HERE = Path(__file__).resolve().parent
DEST = HERE.parents[1] / "output" / "pdf" / "expense-anomalies.pdf"
INK, TEAL, MUTED = "#122e30", "#007667", "#425c66"
W, H = A4
LEFT, RIGHT = 46, W - 46
WIDTH = RIGHT - LEFT
REPO = "https://github.com/onmind92/my-fin-tracker"


def label(x, y, value, size=10, color=INK, bold=False, right=False):
    pdf.setFillColor(HexColor(color))
    pdf.setFont("Helvetica-Bold" if bold else "Helvetica", size)
    draw = pdf.drawRightString if right else pdf.drawString
    draw(x, y, value)


def block(top, content, size=11, color=INK):
    style = ParagraphStyle("text", fontName="Helvetica", fontSize=size,
                           leading=size * 1.4, textColor=HexColor(color))
    text = Paragraph(content, style)
    _, height = text.wrap(WIDTH, H)
    text.drawOn(pdf, LEFT, top - height)
    return top - height - 14


def title(y, value):
    label(LEFT, y, value, 15, TEAL, True)
    return y - 10


def page(number, section, heading):
    if number > 1:
        pdf.showPage()
    label(LEFT, 795, "PERSONAL FINANCE TRACKER     /     RESEARCH", 9, TEAL, True)
    label(RIGHT, 795, section.upper(), 9, MUTED, True, True)
    pdf.setStrokeColor(HexColor("#afcac6"))
    for y in (780, 54):
        pdf.line(LEFT, y, RIGHT, y)
    label(LEFT, 34, "onmind92/my-fin-tracker     /     Synthetic expense histories", 9, MUTED)
    pdf.linkURL(REPO, (LEFT, 30, RIGHT - 100, 48))
    label(RIGHT, 34, f"0{number}    /    03", 9, TEAL, True, True)
    label(LEFT, 739, heading, 24, INK, True)


def table():
    with (HERE / "runs.csv").open(encoding="utf-8") as file:
        rows = [r for r in csv.DictReader(file)
                if r["features"] == "context" and float(r["rate"]) == 0.02]
    data = [("Detector", "AP +/- SD", "Precision", "Recall", "TP", "FP", "FN")]
    for model in ("Z-score", "Isolation Forest", "IQR", "MAD", "LOF"):
        sample = [r for r in rows if r["method"] == model]
        assert len(sample) == 5
        ap = [float(r["average_precision"]) for r in sample]
        data.append((model, f"{mean(ap):.3f} +/- {stdev(ap):.3f}",
                     *(f"{mean(float(r[key]) for r in sample):.3f}"
                       for key in ("precision", "recall")),
                     *(str(sum(int(r[key]) for r in sample)) for key in ("tp", "fp", "fn"))))
    for i, row in enumerate(data):
        y = 677 - 22 * i
        pdf.setFillColor(HexColor(INK if not i else "#e1f4ef" if i == 1
                                  else "#f2f6f7" if i % 2 else "#ffffff"))
        pdf.rect(LEFT, y - 7, WIDTH, 22, fill=1, stroke=0)
        for j, (x, value) in enumerate(zip((8, 205, 279, 344, 395, 444, 494), row)):
            label(LEFT + x, y, value, 10, INK if i else "#ffffff", i < 2, j > 0)


def study():
    page(1, "Design", "Ranking unusual expenses")
    label(LEFT, 710, "A paired comparison of statistical rules and machine learning", 15, MUTED)
    y = block(680, "<b>Abstract.</b> Do learned detectors rank injected events higher than simple rules "
              "under the same alert budget? On five synthetic histories, Z-score led at 2% injection "
              "with mean average precision (AP) of 0.297. Isolation Forest reached 0.280 and led "
              "in the rarer 0.5% scenario. Timing improved all five methods. Even the leading rule "
              "sent 126 ordinary purchases to review among 181 alerts at the primary setting.", 12)
    y = title(y - 12, "Study population and temporal split")
    y = block(y, "The v1 simulator produces 300 days of purchases for eight fictional owners per seed "
              "(211, 223, 227, 229 and 233). Interventions increase an amount, move a purchase into "
              "the night or repeat it after a short delay. Ordinary purchases can also look unusual.")
    for i, (name, note) in enumerate([("01   Fit", "180 days  /  clean"),
                                       ("02   Calibrate", "60 days  /  2% injected"),
                                       ("03   Evaluate", "60 days  /  three rates")]):
        x = LEFT + i * (WIDTH + 6) / 3
        pdf.setFillColor(HexColor(("#edf3f5", "#dbf2ed", "#bfe5dd")[i]))
        pdf.rect(x, y - 57, (WIDTH - 12) / 3, 57, fill=1, stroke=0)
        label(x + 11, y - 22, name, 12, INK, True)
        label(x + 11, y - 42, note, 10, MUTED)
    y = block(y - 70, "We sort validation scores from high to low. For N expenses we take the score "
              "at zero-based index floor(0.02 x N) and flag strictly higher values. Ties can reduce "
              "the alert count. Each method keeps its cutoff across the three test scenarios. "
              "Test alert rates can therefore differ. Labels enter evaluation only.")
    y = title(y - 10, "What a detector observes")
    y = block(y, "<b>Amount</b> uses log kopecks relative to an owner's category history. "
              "<b>Time</b> is circular distance from 14:30 UTC in minutes. <b>Gap</b> uses "
              "-log(1 + elapsed seconds) since the owner's previous expense. Short intervals "
              "give larger values. The two time references pool training observations across owners.")
    y = block(y, "Z-score divides a deviation from the mean by the standard deviation. The robust "
              "rules use the interquartile range (IQR) or median absolute deviation (MAD). Each rule "
              "takes the largest one-sided channel score. Both learned methods use standardized "
              "channels and can also flag low values. This difference favors rules aligned with the injections.")
    y = block(y, "Isolation Forest uses 100 randomized trees with 256 training rows per tree. "
              "Shorter isolation paths indicate unusual points. Local Outlier Factor (LOF) compares "
              "local density with 20 training neighbors in novelty mode. We reverse the sign of both "
              "estimators' sample scores so larger values indicate stronger evidence.")
    assert y > 52, y

    page(2, "Primary outcome", "Which alerts deserve attention?")
    label(LEFT, 711, "TABLE 1     /     All three features at 2% injection, 8,420 held-out expenses", 10, TEAL, True)
    table()
    y = block(546, "Means give equal weight to each seed. SD is the sample standard deviation. Counts "
              "pool detections (TP), false alerts (FP) and missed interventions (FN) across the five seeds.", 10, MUTED)
    y = block(y, "Average precision sums the precision at each score threshold weighted by the gain in "
              "recall. It measures ranking quality. The calibrated cutoff answers a separate question. "
              "Of 168 injected events, Z-score found 55 and missed 113. A reviewer would see more than "
              "two ordinary expenses for each detected intervention.")
    y = block(y, "Z-score ranked above Isolation Forest on four seeds. Its mean paired AP advantage "
              "was 0.017. Isolation Forest led by 0.019 on seed 229. With five paired histories, the "
              "ordering remains uncertain on fresh simulations.")
    y = title(y - 9, "How much does timing add?")
    height = WIDTH * 688 / 1440
    pdf.drawImage(str(HERE / "features.png"), LEFT, y - height, WIDTH, height)
    y = block(y - height - 6, "<b>Figure 1.</b> Mean AP across five histories. For Isolation Forest, adding "
              "time of day to amount raised AP from 0.123 to 0.235. Adding both timing channels gave "
              "0.280. Two of the three interventions directly change timestamps.", 10, MUTED)
    assert y > 52, y

    page(3, "Interpretation", "When unusual events are rare")
    height = WIDTH * 672 / 1600
    pdf.drawImage(str(HERE / "prevalence.png"), LEFT, 717 - height, WIDTH, height)
    y = block(717 - height - 5, "<b>Figure 2.</b> Each line joins three simulated test settings with frozen "
              "cutoffs. At 0.5%, only 41 positives were available. Isolation Forest led on AP (0.144). "
              "At 5%, Z-score led (0.512). Redrawing interventions also changes their difficulty.", 10, MUTED)
    y = block(y, "Let p denote prevalence, r recall and f the false positive rate. Then "
              "<b>precision = pr / (pr + (1 - p)f)</b>. As p falls, ordinary expenses dominate the "
              "queue. Z-score produced 126 false positives at both 0.5% and 2% injection, yet mean "
              "precision rose from 0.089 to 0.304.")
    y = title(y - 8, "Why did two methods miss every night event?")
    y = block(y, "Circular time distance cannot exceed 720 minutes. On seed 211, that maximum "
              "gives an IQR score of 1.715 against a cutoff of 1.751. The MAD maximum is 2.998 "
              "against 3.076. This post-hoc check held for both rules on all five seeds. Only amount "
              "or gap could have triggered those alerts. A follow-up should calibrate channels separately "
              "on development histories and evaluate on fresh seeds.")
    y = title(y - 8, "Scope and reproducibility")
    y = block(y, "The study assumes clean training data, known owners and shared UTC patterns. "
              "Synthetic interventions cannot establish real fraud detection performance. The 300 "
              "evaluations reuse five histories. The live tracker uses a separate rolling rule and its "
              "accuracy remains unmeasured.", 10.5)
    y = block(y, f'<b>Materials.</b> <link href="{REPO}/tree/57ae315/research/ml" color="{TEAL}">'
              'Protocol and code (57ae315)</link>  /  '
              f'<link href="{REPO}/tree/cf75cf1/research/ml" color="{TEAL}">Results and run data (cf75cf1)</link>. '
              'Use Python 3.12 with research/ml/requirements.txt and run <b>python -m research.ml</b>. '
              'The pipeline checks AP against scikit-learn on every evaluation. Estimator references in scikit-learn 1.7 include '
              f'<link href="https://scikit-learn.org/1.7/modules/generated/sklearn.ensemble.IsolationForest.html" color="{TEAL}">Isolation Forest</link> and '
              f'<link href="https://scikit-learn.org/1.7/modules/generated/sklearn.neighbors.LocalOutlierFactor.html" color="{TEAL}">Local Outlier Factor</link>.', 9.5, MUTED)
    y = block(y, "<b>Contributions.</b> The owner specified the portfolio goals and synthetic-data "
              "constraint. OpenAI Codex designed and implemented the experiments, ran the checks, "
              "analyzed the outputs and prepared this report. Independent replication by the owner is pending.", 9.5, MUTED)
    assert y > 52, y


if __name__ == "__main__":
    DEST.parent.mkdir(parents=True, exist_ok=True)
    pdf = Canvas(str(DEST), pagesize=A4, invariant=True)
    pdf.setTitle("Ranking unusual expenses | A paired comparison on synthetic data")
    pdf.setAuthor("OpenAI Codex for the Personal Finance Tracker project")
    study()
    pdf.save()
