# Legal source register (checked 2 December 2026)

This register informs product design. It is not legal advice. A source must be checked again before a deadline is shown to a user.

| Jurisdiction | Source | Verified rule | Product consequence |
| --- | --- | --- | --- |
| EU GDPR | [Regulation 2016/679, Article 12(3)](https://eur-lex.europa.eu/eli/reg/2016/679/) | Action on requests under Articles 15–22: without undue delay, within one month; possible extension by two further months when necessary, with notice within the first month. | Use calendar months and expose extension as conditional, never as the default. |
| California CCPA/CPRA | [California Privacy Protection Agency, regulations § 7021(b)](https://cppa.ca.gov/regulations/pdf/ccpa_statute_eff_20260101.pdf) | Delete, correct, and know requests: 45 calendar days; another 45 days if necessary with notice and explanation. Receipt confirmation within 10 business days under § 7021(a). | 45 calendar days is the base response window; show the possible extension separately. |
| Indonesia UU PDP | [UU No. 27 Tahun 2022, Pasal 30, 32, 40, 41, 43–46](https://peraturan.bpk.go.id/Details/229798/uu-no-27-tahun-) | 3×24 hours is stated for correction (Pasal 30), access (32), stopping processing after consent withdrawal (40), restriction (41), and breach notification (46). Pasal 43–45 address deletion/destruction and notice, but do **not** state a general 3×24 hour deletion deadline. | Calculate 72 hours only for the named rights. For deletion, return `deadline: null` until a qualified, sourced rule is established; never silently reuse 72 hours. |
| UK GDPR | [UK GDPR as amended by Data (Use and Access) Act 2025](https://www.legislation.gov.uk/eur/2016/679/body) | Article 12/12A establishes an applicable period generally beginning with one month and a possible two month extension with notice. | Keep UK distinct from EU; review current text and conditions before implementation. |

The current plan's shorthand “GDPR 30 days” is imprecise: one **calendar month** can have 28–31 days. The plan's “UU PDP 3×24 hours” applies to specific rights, not all DSAR types. The product must encode the right and triggering event with every rule.
