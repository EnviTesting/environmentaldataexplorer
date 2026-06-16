# EMA Environmental Data Explorer — GitHub Pages Static Prototype

This is a **GitHub upload-ready** static website prototype for an environmental data explorer based on the EMA Annual Report demo data provided in `source_data/Data.xlsx`.

It does **not** require Streamlit, Python, Node, databases, or server hosting. Upload the repository contents to GitHub and enable GitHub Pages.

## What it includes

- Public / Internal staff mode switch
- Simple / Advanced analysis mode switch
- Tabbed pages:
  - Overview
  - Indicator Explorer
  - Compare
  - Advanced Analysis
  - Knowledge Library
  - QA/QC
  - Method Notes
- Interactive charts using Chart.js from a CDN
- Data-driven colours from the workbook hex codes
- Advanced statistics in the browser:
  - mean
  - median
  - min / max / range
  - variance
  - standard deviation
  - coefficient of variation
  - skewness
  - year-on-year change
  - z-score screening
- Local browser annotations for internal users
- CSV export for filtered data and annotation notes

## Dataset snapshot

- Records: 104
- Indicators: 16
- Thematic areas: 4
- Years: 1956–2025

## GitHub upload instructions

1. Create a new GitHub repository.
2. Upload **all files and folders** from this package to the repository root.
3. Go to **Settings → Pages**.
4. Under **Build and deployment**, choose:
   - Source: `Deploy from a branch`
   - Branch: `main`
   - Folder: `/root`
5. Save.
6. Open the GitHub Pages URL once it is published.

## Data update workflow

When you have new Annual Report data:

1. Keep the column structure the same as the demo workbook:
   - year
   - Indicator
   - Value Reported
   - Unit
   - Source
   - National Environmental Policy 2018
   - Thematic Area Alignment
   - Hex Code
2. Convert the workbook into `data/environmental_data.json` and `data/environmental_data.csv`.
3. Replace the existing data files.
4. Commit the changes to GitHub.

For this prototype, the included `environmental_data.json` is already generated from the supplied workbook.

## Notes

The site uses CDN links for Chart.js. For a fully offline or intranet version, vendor the Chart.js file into `assets/vendor/` and update the script tag in `index.html`.

