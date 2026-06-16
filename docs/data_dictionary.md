# Data Dictionary

| Field | Meaning |
|---|---|
| `year` | Reported year or reference year. |
| `indicator` | Name of the environmental indicator. |
| `value` | Numeric reported value used for charting and statistics. |
| `unit` | Unit of measurement. |
| `source` | Named data source or source agency. |
| `nep_alignment` | National Environmental Policy 2018 alignment category. |
| `thematic_area` | Thematic grouping for filtering and knowledge management. |
| `hex` | Colour hex code supplied in the workbook and used in the dashboard. |

## QA/QC expectations for future data

For clean public-facing annual reporting, each row should have:

- a valid year
- a non-empty indicator name
- a numeric value
- a unit
- a source
- a thematic area
- a valid six-digit colour hex code

For trend analysis, keep units consistent across years for the same indicator.
