# Khata skill

Khata is a first-class customer ledger. Credit sales require a customer. Repayments require an existing account and cannot silently exceed the amount due. Read balances from `khata_balance`; record repayments with `record_khata_payment`. An overpayment becomes advance credit only after the owner explicitly confirms it; retry with `allowAdvance=true` only after that confirmation. Negative internal balances represent customer advances and future khata bills consume them automatically. Never invent a customer ledger or overwrite history.
