# Deployment Notes

This package is a static site designed for GitHub Pages.

## Best structure

```
/
├── index.html
├── README.md
├── .nojekyll
├── data/
│   ├── environmental_data.json
│   └── environmental_data.csv
├── assets/
│   ├── css/styles.css
│   └── js/app.js
├── source_data/
│   └── Data.xlsx
└── docs/
    └── data_dictionary.md
```

## Public vs internal use

This prototype separates views by interface mode rather than authentication.

For real EMA deployment, recommended next steps are:

1. Public GitHub Pages / web version for approved indicators.
2. Internal authenticated version using SharePoint, Power BI, Supabase, CKAN, or a lightweight internal web server.
3. Controlled data publishing workflow with review status fields.
4. Data provenance, metadata, and revision logs for ISO-aligned knowledge management.

## Privacy note

Do not publish restricted, draft, personal, or internal-only datasets to a public GitHub repository.
