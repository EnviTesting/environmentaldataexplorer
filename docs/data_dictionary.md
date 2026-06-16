# Data Dictionary — Structured Workbook Model

## Observations
One row per reported value. This table powers charts and filtered exports.

Key fields:
- `observation_id`
- `indicator_id`
- `data_year`
- `raw_value`
- `value_numeric`
- `value_type`
- `unit_id`
- `source_id`
- `report_id`
- `geography_id`
- `qa_status`
- `source_note`
- `base_hex`

## Indicators
One row per canonical indicator. This powers the indicator catalogue and chart behaviour.

Key fields:
- `indicator_id`
- `indicator_name`
- `short_name`
- `theme_id`
- `theme_name`
- `nep_alignment`
- `measurement_type`
- `unit_id`
- `unit_symbol`
- `source_provider`
- `first_year`
- `latest_year`
- `usable_record_count`
- `coverage_class`
- `analysis_strength`
- `default_chart`
- `base_hex`
- `render_hex`

## Themes
Theme-level knowledge hub information.

Key fields:
- `theme_id`
- `theme_name`
- `nep_alignment`
- `indicator_count`
- `observation_count`
- `coverage_profile`
- `public_summary`
- `internal_note`
- `theme_hex`

## Compatibility Rules
Rules that rank recommended comparisons.

Key fields:
- `primary_indicator_id`
- `recommended_indicator_id`
- `compatibility_score`
- `relationship_class`
- `recommended_chart_mode`
- `raw_comparison_allowed`
- `overlap_year_count`
- `auto_reasons`
- `warnings`
- `public_note`
- `internal_note`

## Coverage classes
Coverage is based on observed usable reporting years, not only first-to-latest span.

- Long-term series: 30+ usable observations
- Medium-term series: 10–29 usable observations
- Short series: 5–9 usable observations
- Limited series: 3–4 usable observations
- Newly reported: 1–2 usable observations
