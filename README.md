# EMA Environmental Data Explorer — GitHub Pages Prototype v0.2

This package updates the static website to use the structured workbook:

`source_data/EMA_Environmental_Data_Explorer_Structured_Workbook_v0_2.xlsx`

The site is designed for GitHub Pages and does not require Python, Streamlit, or a server.

## What changed in v0.2

- Uses the new structured workbook model rather than a single flat data sheet.
- Loads layered static data from `data/workbook_data.json`.
- Separates observations, indicators, themes, sources, reports, units, compatibility rules, chart presets, method notes, and QA/QC issues.
- Starts with one selected indicator instead of all records/all indicators.
- Replaces global year-range emphasis with latest reporting year and coverage profile.
- Adds an indicator catalogue with coverage classes.
- Adds an indicator workspace with profile, chart, stats, hidden record preview, and exports.
- Adds compare mode in the main filter bar.
- Adds compatibility recommendations and comparison safeguards.
- Adds a context-aware insight panel.
- Adds optional advanced statistical tools, including mean, median, moving average, standard deviation band, histogram, boxplot and year-on-year change.
- Adds chart settings and per-session export controls.
- Keeps source hex colours as defaults but adjusts chart colours for readability when needed.
- Adds provenance fields separating source providers from the Annual Report reporting pathway.

## Deployment

1. Create a new GitHub repository or open the existing repository.
2. Upload the unzipped contents of this folder to the repository root.
3. Go to **Settings → Pages**.
4. Set **Source** to **Deploy from branch**.
5. Select the `main` branch and `/root`.
6. Save and wait for GitHub Pages to publish.

## Data files

The website uses:

- `data/workbook_data.json` — full data package used by the app.
- `data/observations.csv`
- `data/indicators.csv`
- `data/themes.csv`
- `data/sources.csv`
- `data/reports.csv`
- `data/units.csv`
- `data/compatibility_rules.csv`
- `data/chart_presets.csv`
- `data/method_notes.csv`
- `data/qa_issues.csv`

The original structured workbook is preserved in:

- `source_data/EMA_Environmental_Data_Explorer_Structured_Workbook_v0_2.xlsx`

## Notes

This is still a prototype. The Annual Report references currently include placeholders where exact report year, page, section, figure/table and data receipt date need to be filled in.
