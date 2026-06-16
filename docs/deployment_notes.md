# Deployment Notes

This website is a static GitHub Pages package.

## Required root files
- `index.html`
- `.nojekyll`
- `assets/css/styles.css`
- `assets/js/app.js`
- `data/workbook_data.json`

## Dependencies
The website uses Chart.js from CDN:

`https://cdn.jsdelivr.net/npm/chart.js@4.4.9/dist/chart.umd.min.js`

If the site is used in a restricted/offline setting, download Chart.js and reference it locally.

## Updating the data
1. Update the structured workbook.
2. Regenerate the JSON and CSV files.
3. Replace the files in the `data/` folder.
4. Replace the workbook in `source_data/`.
5. Commit and push to GitHub.

## Known prototype limitations
- Exact Annual Report page/section references still need to be filled in.
- SVG export is implemented for the selected single-indicator line chart.
- Boxplot is rendered as an internal SVG summary rather than a Chart.js plugin.
- Statistical interpretation is rule-guided but not a substitute for expert review.
