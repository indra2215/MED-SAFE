# FDA drug label lookup

MedSafe's Label Checker displays excerpts from manufacturers' Structured Product
Labeling submissions published through the U.S. Food and Drug Administration's
openFDA API at `https://api.fda.gov/drug/label.json`.

- [Drug Labeling API overview](https://open.fda.gov/apis/drug/label/)
- [Drug label searchable fields](https://open.fda.gov/apis/drug/label/searchable-fields/)
- [openFDA search syntax](https://open.fda.gov/apis/query-syntax/)
- [openFDA Terms of Service](https://open.fda.gov/terms/)
- [Authentication and usage limits](https://open.fda.gov/apis/authentication/)

The checker searches by generic name or exact brand name and examines up to 25
returned records per name. It searches the `drug_interactions` text for the
other drug's names and recorded pharmacologic class in both directions.
The response includes the original excerpts, label names, and label set IDs
when available. `fetchedAt` is the UTC timestamp of the oldest label lookup
used in the response, including cached lookups.

The data and the selected sections are incomplete. A mention can refer to a
drug class or occur in a different context. It does not establish the severity
or clinical relevance of a combination. Some products lack an interaction
section and brands outside the U.S. may have no matching label. openFDA advises
against relying on its data to make medical decisions.

Only drug names are sent to openFDA as search terms. Profile and allergy
information stays in the browser. Each upstream attempt has a five-second
maximum. A retry can use the remaining time in the 7.5-second lookup budget.
The backend caches lookups for up to 24 hours per warm serverless instance and
permits 10 checks per minute per client IP per instance. An optional
`OPENFDA_API_KEY` can be set as a Vercel environment variable. openFDA also
applies its own quotas.
